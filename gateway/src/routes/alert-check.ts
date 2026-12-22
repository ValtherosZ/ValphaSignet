/**
 * Alert evaluation pipeline — runs every 5 min via Cloudflare Cron.
 *
 * Architecture:
 *   1. Fetch active alert_rules from Supabase (price / change_percent only —
 *      the Worker has D1 cached quotes, not fundamentals).
 *   2. Fetch LINE-linked users (user_notification_preferences join).
 *   3. Read D1 cached_quotes (instant — no Finnhub call).
 *   4. Evaluate each rule's condition (gt/lt/crosses_above/…).
 *   5. For triggered rules (not in cooldown):
 *      a. |change%| >= 3% → fetch D1 news → Nemotron AI insight via OpenRouter.
 *      b. Else → template text.
 *      c. Create in-app notification in Supabase.
 *      d. Send LINE Flex push (if user linked).
 *      e. Update rule state (last_triggered_at, trigger_count).
 *   6. For non-triggered: persist last_evaluated_value (crossing detection).
 *
 * The Vercel `evaluate-alerts` cron stays for email delivery + fundamentals-
 * based metrics (rsi, pe_ratio, …). Cooldown prevents double in-app.
 */
import type { CachedQuote, Env, NewsItem } from '../env';
import { readFreshQuotes } from '../lib/d1-in';
import { getActiveAlertRules, getLineLinkedUsers, getTelegramLinkedUsers, getEmailOptedInUsers, getAlertRuleSymbols, createNotification, updateRule, updateRulesBatch, tryClaimRule, getUserSubscriptionStatus, type RuleTouchPatch } from '../lib/supabase-rest';
import { sendLineAlert } from '../lib/line-push';
import { sendTelegramAlert, telegramCountToday, logTelegramSent } from '../lib/telegram-push';
import { tierLimits } from '../lib/tiers';
	import { getUserEmail, sendAlertEmail, emailCountToday, logEmailSent, lineCountToday, logLineSent } from '../lib/email-push';
import { isMarketOpen, isCryptoSymbol } from '../market-hours';
import { withBudget } from '../providers/finnhub';
import { getLlamaInsight } from '../lib/llama-ai';
import { getCachedInsight, cacheInsight, stockCacheKey } from '../lib/ai-cache';
import { structuredInsight } from '../lib/ai';

/** Metrics the Worker can resolve from D1 cached_quotes alone. */
const WORKER_METRICS = new Set(['price', 'change_percent']);

/** Absolute change_percent threshold for AI news analysis. */
const BIG_MOVE_THRESHOLD = 3.0;

/**
 * Max age (seconds) of a cached quote to count as fresh for alert evaluation.
 * The every-minute warm writes new rows before alert-check runs (chained in
 * `scheduled`), so 90s comfortably covers one warm cycle plus slack — a slow
 * cycle skips that tick and self-heals the next minute.
 */
const ALERT_FRESHNESS_SECS = 90;

export interface AlertCheckResult {
	ok: boolean;
	rules: number;
	evaluated: number;
	triggered: number;
	linePushed: number;
	telegramPushed: number;
	emailsSent: number;
	aiAnalyzed: number;
	errors: number;
	ms: number;
	skipped?: boolean;
	reason?: string;
}

export async function handleAlertCheck(env: Env, force = false): Promise<Response> {
	const start = Date.now();

	// Skip when Supabase isn't configured.
	if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) {
		const result: AlertCheckResult = {
			ok: false, rules: 0, evaluated: 0, triggered: 0, linePushed: 0, telegramPushed: 0, emailsSent: 0, aiAnalyzed: 0, errors: 0,
			ms: Date.now() - start, skipped: true, reason: 'SUPABASE_URL / SUPABASE_SERVICE_KEY not set'
		};
		return Response.json(result);
	}

	// Crypto alert rules evaluate 24/7 (Yahoo quotes are warmed continuously);
	// stock rules evaluate only during US market hours to spare the Finnhub
	// budget and avoid stale-quote alerts. The partition is applied below after
	// the rule fetch. (force=true from the HTTP test path bypasses the gate.)

	// --- Fetch rules + LINE/Telegram users + email opt-ins in parallel ---
	const [allRules, lineUsers, telegramUsers, emailUsers] = await Promise.all([
		getActiveAlertRules(env),
		getLineLinkedUsers(env),
		getTelegramLinkedUsers(env),
		getEmailOptedInUsers(env)
	]);

	// Filter to metrics the Worker can evaluate (price, change_percent).
	const workerRules = allRules.filter((r) => WORKER_METRICS.has(r.metric));
	const marketOpen = force || isMarketOpen();
	// Crypto rules (BTC-USD, …) evaluate 24/7; stock rules only during US
	// market hours. When closed, we drop stock rules entirely so a closed
	// market doesn't keep re-firing stale-price alerts.
	const rules = marketOpen
		? workerRules
		: workerRules.filter((r) => isCryptoSymbol(r.symbol));
	if (rules.length === 0) {
		const result: AlertCheckResult = {
			ok: true, rules: 0, evaluated: 0, triggered: 0, linePushed: 0, telegramPushed: 0, emailsSent: 0, aiAnalyzed: 0, errors: 0,
			ms: Date.now() - start,
			...(marketOpen ? {} : { skipped: true, reason: 'market closed (no crypto rules)' })
		};
		console.log(`[alert-check] no ${marketOpen ? '' : 'crypto '}price/change_percent rules to evaluate`);
		return Response.json(result);
	}

	// --- Read D1 cached quotes for all rule symbols ---
	const symbols = [...new Set(rules.map((r) => r.symbol.toUpperCase()))];
	const quoteMap = await readD1Quotes(env, symbols);

	let evaluated = 0;
	let triggeredCount = 0;
	let linePushed = 0;
	let telegramPushed = 0;
	let emailsSent = 0;
	// Device-push payloads (in-app rides) — one BFF dispatch per tick.
	const pushItems: Array<{ user_id: string; title: string; body: string; url: string; tag: string }> = [];
	let aiAnalyzed = 0;
	let errors = 0;
	// Non-blocking D1 writes (last_evaluated_value + trigger_count) collected
	// here and flushed once at the end so they don't serialize the per-rule
	// loop. handleAlertCheck runs under the scheduled() ctx.waitUntil, so the
	// awaited flush is guaranteed to complete before the tick ends.
	const deferred: Promise<unknown>[] = [];
	// Batched rule touches (P1-7): last_evaluated_value (every evaluated rule)
	// + trigger_count bumps (triggered rules) coalesce into ONE
	// batch_touch_rules RPC at flush time, falling back to per-rule PATCHes
	// when migration 025 isn't applied yet. Was one PATCH per rule per minute.
	const touches = new Map<string, RuleTouchPatch>();
	// Per-run subscription-status cache for the tiered email cap — a user
	// with several triggered rules resolves their tier once per tick.
	const tierCache = new Map<string, string>();

	for (const rule of rules) {
		const sym = rule.symbol.toUpperCase();
		const quote = quoteMap.get(sym);

		if (!quote) {
			// No cached quote — can't evaluate. Skip silently.
			continue;
		}

		const currentValue = resolveValue(rule.metric, quote);
		if (currentValue === null) continue;
		evaluated++;

		const lastEvaluated = rule.last_evaluated_value;
		const isTriggered = evaluateCondition(rule.operator, currentValue, rule.threshold, lastEvaluated);

		// Persist last_evaluated_value every run (crossing detection) —
		// batched at flush time (see `touches` above).
		touches.set(rule.id, { ...(touches.get(rule.id) ?? { id: rule.id }), last_evaluated_value: currentValue });

		if (!isTriggered) continue;

		// Atomically claim the rule (sets last_triggered_at only if cooldown
		// has elapsed). Prevents duplicate notifications from overlapping cron
		// ticks — if another tick already claimed it, we skip.
		const claimed = await tryClaimRule(env, rule.id, rule.cooldown_minutes);
		if (!claimed) continue;

		// --- Triggered! Build the alert ---
		const absChange = Math.abs(quote.change_percent);
		const isBigMove = absChange >= BIG_MOVE_THRESHOLD;

		let fastInsight: string;
		let sources: string | undefined;
		let newsCount = 0;
		let companyNews: NewsItem[] | null = null;

		if (isBigMove) {
			const sKey = stockCacheKey(rule.symbol);
			const cached = await getCachedInsight(env, sKey, 'llama').catch(() => null);
			if (cached) {
				fastInsight = cached.insight;
				sources = cached.sources ?? undefined;
				newsCount = cached.newsCount;
				aiAnalyzed++;
			} else {
				companyNews = await fetchCompanyNews(env, rule.symbol).catch(() => null);
				if (companyNews && companyNews.length > 0) {
					const llama = await getLlamaInsight(env, rule.symbol, quote, companyNews).catch(() => null);
					if (llama) {
						fastInsight = llama.text;
						sources = llama.sources;
						newsCount = llama.newsCount;
						aiAnalyzed++;
						await cacheInsight(env, sKey, 'llama', llama.text, llama.sources, llama.newsCount);
					} else {
						fastInsight = buildTemplateInsight(rule.symbol, quote);
					}
				} else {
					fastInsight = buildTemplateInsight(rule.symbol, quote);
				}
			}
		} else {
			fastInsight = buildTemplateInsight(rule.symbol, quote);
		}

		const condition = buildConditionLabel(rule);
		const priceLabel = `$${quote.price.toFixed(2)}`;

		const title = `${rule.symbol} ${rule.metric === 'price' ? 'Price' : '% Change'} Alert`;
		const message = `${rule.symbol} ${rule.metric.replace('_', ' ')} is now ${currentValue.toFixed(2)} (${condition}). ${fastInsight}`;

		// Mock-parity delivery tracking (migration 017): collect which channels
		// actually succeeded, then write the in-app row LAST so `channels`
		// reflects reality. bestInsight upgrades to Nemotron when it runs.
		const delivered: string[] = [];
		let bestInsight = fastInsight;

		// Send email — only if the user opted into email globally, the rule
		// selected the email channel, and today's per-rule count is still
		// under the tier cap (free 1 / premium 5 / investor 10).
		if (rule.channels.includes('email') && emailUsers.has(rule.user_id)) {
			// Per-run tier cache: a user with several triggered rules resolves once.
			let tier = tierCache.get(rule.user_id);
			if (tier === undefined) {
				tier = await getUserSubscriptionStatus(env, rule.user_id).catch(() => 'free');
				tierCache.set(rule.user_id, tier);
			}
			const sentToday = await emailCountToday(env, rule.user_id, rule.id);
			if (sentToday < tierLimits(tier).alertEmailsPerDay) {
				const email = await getUserEmail(env, rule.user_id);
				if (email) {
					const sent = await sendAlertEmail(env, {
						to: email,
						symbol: rule.symbol,
						title,
						message,
						severity: isBigMove ? 'warning' : 'info',
						actionPath: `/stock/${encodeURIComponent(rule.symbol)}`,
						price: quote.price,
						changePercent: quote.change_percent,
						condition,
						isCrypto: isCryptoSymbol(rule.symbol),
						dayLow: quote.low,
						dayHigh: quote.high,
						openPrice: quote.open,
						previousClose: quote.previous_close
					});
					if (sent) {
						emailsSent++;
						delivered.push('email');
						await logEmailSent(env, rule.user_id, rule.id, rule.symbol, quote.price);
					}
				}
			}
		}

		// Send LINE push — uses Nemotron (higher quality) if available, falls
		// back to Llama's fastInsight. Nemotron runs here (not backgrounded)
		// because LINE is the last step and we can afford to wait.
		if (rule.channels.includes('line')) {
			// Unlinked user → skip the LINE push only — never `continue`
			// past this block: the in-app insert + trigger bookkeeping
			// below must still run.
			const lineUserId = lineUsers.get(rule.user_id);
			let userTier = tierCache.get(rule.user_id);
			if (userTier === undefined) {
				userTier = await getUserSubscriptionStatus(env, rule.user_id).catch(() => 'free');
				tierCache.set(rule.user_id, userTier);
			}
			// Tiered LINE delivery (was premium-only): the free tier's 1 LINE
			// rule delivers too — capped per day via the line_logs ledger
			// (free 1 / premium 5 / investor 10). Fail-closed ledger.
			const lineSentToday = await lineCountToday(env, rule.user_id, rule.id);
			if (lineUserId && lineSentToday < tierLimits(userTier).lineAlertsPerDay) {
				let lineInsight = fastInsight;
				let lineSources = sources;
				let lineNewsCount = newsCount;

				if (isBigMove && env.OPENROUTER_API_KEY) {
					const sKey = stockCacheKey(rule.symbol);
					const cachedNemotron = await getCachedInsight(env, sKey, 'nemotron').catch(() => null);
					if (cachedNemotron) {
						lineInsight = cachedNemotron.insight;
						lineSources = cachedNemotron.sources ?? undefined;
						lineNewsCount = cachedNemotron.newsCount;
					} else if (companyNews && companyNews.length > 0) {
						const nemotron = await getNemotronInsight(env, rule.symbol, quote, companyNews).catch(() => null);
						if (nemotron) {
							lineInsight = nemotron.text;
							lineSources = nemotron.sources;
							lineNewsCount = nemotron.newsCount;
							await cacheInsight(
								env,
								sKey,
								'nemotron',
								nemotron.text,
								nemotron.sources,
								nemotron.newsCount,
								nemotron.sentiment,
								nemotron.confidence
							);
						}
					}
				}

				const sent = await sendLineAlert(env, lineUserId, {
					symbol: rule.symbol,
					priceLabel,
					changePercent: quote.change_percent,
					dollarChange: quote.change,
					dayLow: quote.low,
					dayHigh: quote.high,
					openPrice: quote.open,
					previousClose: quote.previous_close,
					insight: lineInsight,
					sources: lineSources,
					newsCount: lineNewsCount,
					condition
				});
				if (sent) {
					linePushed++;
					delivered.push('line');
					bestInsight = lineInsight;
					await logLineSent(env, rule.user_id, rule.id, rule.symbol);
				}
			}
		}

		// Send Telegram push — free-form sendMessage (no templates, no billing).
		// Mirrors the LINE tiered delivery via the telegram_logs ledger
		// (free 1 / premium 5 / investor 10 — spam control, not cost).
		// Reuses bestInsight (Nemotron when the LINE path fetched it).
		if (rule.channels.includes('telegram')) {
			// Unlinked user → skip the Telegram push only — never `continue`
			// past this block: the in-app insert + trigger bookkeeping below
			// must still run.
			const tgChatId = telegramUsers.get(rule.user_id);
			let tgTier = tierCache.get(rule.user_id);
			if (tgTier === undefined) {
				tgTier = await getUserSubscriptionStatus(env, rule.user_id).catch(() => 'free');
				tierCache.set(rule.user_id, tgTier);
			}
			const tgSentToday = await telegramCountToday(env, rule.user_id, rule.id);
			if (tgChatId && tgSentToday < tierLimits(tgTier).telegramAlertsPerDay) {
				const sent = await sendTelegramAlert(env, tgChatId, {
					symbol: rule.symbol,
					condition,
					priceLabel,
					changePercent: quote.change_percent,
					dayLow: quote.low,
					dayHigh: quote.high,
					insight: bestInsight
				});
				if (sent) {
					telegramPushed++;
					delivered.push('telegram');
					await logTelegramSent(env, rule.user_id, rule.id, rule.symbol);
				}
			}
		}

		// Create in-app notification — after the sends so `channels` records
		// what actually delivered (mock parity: "LINE · delivered 14:32").
		// Only when the user selected the in-app channel (email/LINE-only
		// rules must not spam the bell).
		if (rule.channels.includes('in_app')) {
			// Device push rides on the in-app channel — collected here, one
			// batched dispatch to the BFF after the loop (web-push needs Node
			// crypto, which the Worker doesn't have; INTERNAL_API_SECRET
			// mirrors the evaluate-alerts tick pattern).
			//
			// createNotification reports a failure as `false` — it never
			// throws, so the old try/catch counted nothing, and a failed
			// insert still queued a device push with no notification row
			// behind it.
			const stored = await createNotification(env, {
				user_id: rule.user_id,
				alert_rule_id: rule.id,
				symbol: rule.symbol,
				title,
				message,
				metric: rule.metric,
				current_value: currentValue,
				threshold_value: rule.threshold,
				is_read: false,
				type: 'price_alert',
				severity: isBigMove ? 'warning' : 'info',
				action_url: `/stock/${encodeURIComponent(rule.symbol)}`,
				condition,
				delta_value: quote.change,
				delta_percent: quote.change_percent,
				channels: [...delivered, 'in_app'],
				insight: bestInsight
			}).catch(() => false);
			if (stored) {
				pushItems.push({
					user_id: rule.user_id,
					title,
					body: `${rule.symbol} ${condition} — now ${priceLabel}`,
					url: `/stock/${encodeURIComponent(rule.symbol)}`,
					tag: `rule:${rule.id}`
				});
			} else {
				console.error(`[alert-check] notification insert failed for rule ${rule.id}`);
				errors++;
			}
		}

		// Update trigger count (last_triggered_at already set by tryClaimRule) —
		// non-blocking; flushed at the end of the loop. Stays per-rule: bumps
		// only happen on actual triggers (rare), unlike the every-rule
		// last_evaluated_value write which is batched below.
		// One-shot rules self-deactivate right after their first trigger —
		// the rules list shows them as paused ("fired").
		deferred.push(
			updateRule(env, rule.id, {
				trigger_count: rule.trigger_count + 1,
				...(rule.one_shot ? { is_active: false } : {})
			}).catch(() => {})
		);

		triggeredCount++;
	}

	// --- Device push dispatch (one batched BFF call per tick) ---
	// Non-blocking by design: a slow/failed push fan-out must never delay
	// rule bookkeeping. Fire-and-forget with a catch — failures only log.
	// The BFF origin is normalized to www (the apex 308-redirects; POST
	// bodies survive 308s but why pay a redirect hop on every tick).
	if (pushItems.length > 0 && env.INTERNAL_API_SECRET && env.SITE_ORIGIN) {
		const dispatchBase = env.SITE_ORIGIN.startsWith('https://www.')
			? env.SITE_ORIGIN
			: env.SITE_ORIGIN.replace('https://', 'https://www.');
		try {
			await fetch(`${dispatchBase}/api/push/dispatch`, {
				method: 'POST',
				headers: {
					Authorization: `Bearer ${env.INTERNAL_API_SECRET}`,
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({ items: pushItems.slice(0, 50) }),
				signal: AbortSignal.timeout(8_000)
			});
		} catch (e) {
			console.error('[alert-check] push dispatch failed:', e);
		}
	}

	// Flush batched rule touches: the per-minute last_evaluated_value writes
	// (one per EVALUATED rule — the actual write amplification) coalesce into
	// ONE batch_touch_rules RPC per tick, falling back to per-rule PATCHes
	// when migration 025 isn't applied yet. Trigger-count bumps stay on the
	// legacy path (rare — only on actual triggers).
	const patchList = [...touches.values()];
	if (patchList.length > 0) {
		const batched = await updateRulesBatch(env, patchList).catch(() => false);
		if (!batched) {
			deferred.push(
				...patchList.map((p) =>
					updateRule(env, p.id, { last_evaluated_value: p.last_evaluated_value ?? null }).catch(() => {})
				)
			);
		}
	}
	await Promise.all(deferred);

	const ms = Date.now() - start;
	const result: AlertCheckResult = {
		ok: true,
		rules: rules.length,
		evaluated,
		triggered: triggeredCount,
		linePushed,
		telegramPushed,
		emailsSent,
		aiAnalyzed,
		errors,
		ms
	};
	console.log(
		`[alert-check] ${rules.length} rules | eval ${evaluated} | trig ${triggeredCount} | LINE ${linePushed} | TG ${telegramPushed} | email ${emailsSent} | AI ${aiAnalyzed} | ${ms}ms`
	);
	return Response.json(result);
}

// ─── Helpers ────────────────────────────────────────────────

/** Read D1 cached quotes fresher than the alert window (prevents stale-data alerts). */
export async function readD1Quotes(env: Env, symbols: string[]): Promise<Map<string, CachedQuote>> {
	const cutoff = new Date(Date.now() - ALERT_FRESHNESS_SECS * 1000).toISOString();
	// ONE bound parameter however many symbols (D1 caps a query at 100). With
	// one `?` per symbol the statement threw "too many SQL variables" above
	// the cap, and the catch turned that into an empty map: every rule skipped
	// and the tick still reported ok — a silent alert blackout.
	const rows = await readFreshQuotes<CachedQuote>(env.DB, symbols, cutoff).catch(() => []);
	const map = new Map<string, CachedQuote>();
	for (const row of rows) map.set(row.symbol.toUpperCase(), row);
	return map;
}

/** Resolve the metric value from a cached quote. */
function resolveValue(metric: string, quote: CachedQuote): number | null {
	switch (metric) {
		case 'price':
			return quote.price;
		case 'change_percent':
			return quote.change_percent;
		default:
			return null;
	}
}

/**
 * Evaluate an alert condition (mirrors the Vercel cron logic exactly).
 *
 * LEVEL OPERATORS (gt/lt/gte/lte/eq) ARE EPISODE-BASED (2026-10): they fire
 * on the RISING edge of the condition — when it first becomes true — and
 * re-arm only after it goes false once. A rule that sits permanently true
 * (AMD < 1565 forever) fires ONCE instead of re-spamming every cooldown;
 * last_evaluated_value (persisted every run) carries the previous state.
 * First evaluation (lastEvaluated null) fires immediately if already true.
 */
function evaluateCondition(
	operator: string,
	current: number,
	threshold: number,
	lastEvaluated: number | null
): boolean {
	const wasTrue = (prev: number): boolean => {
		switch (operator) {
			case 'gt':
				return prev > threshold;
			case 'lt':
				return prev < threshold;
			case 'gte':
				return prev >= threshold;
			case 'lte':
				return prev <= threshold;
			case 'eq':
				return Math.abs(prev - threshold) <= Math.max(0.01, Math.abs(threshold) * 0.001);
			default:
				return false;
		}
	};
	const isTrue = wasTrue(current);

	switch (operator) {
		case 'gt':
		case 'lt':
		case 'gte':
		case 'lte':
		case 'eq':
			// Rising edge: true now AND (never evaluated → allow the first fire,
			// OR previously false → the condition just became true).
			return isTrue && (lastEvaluated === null || !wasTrue(lastEvaluated));
		case 'crosses_above':
			if (lastEvaluated === null) return false;
			return lastEvaluated <= threshold && current > threshold;
		case 'crosses_below':
			if (lastEvaluated === null) return false;
			return lastEvaluated >= threshold && current < threshold;
		default:
			return false;
	}
}

/** Build a human-readable condition label (e.g. "crossed above $200"). */
function buildConditionLabel(rule: { operator: string; threshold: number; metric: string }): string {
	const unit = rule.metric === 'price' ? '$' : '';
	const val = `${unit}${rule.threshold}`;
	const labels: Record<string, string> = {
		gt: `> ${val}`,
		lt: `< ${val}`,
		gte: `>= ${val}`,
		lte: `<= ${val}`,
		eq: `= ${val}`,
		crosses_above: `crossed above ${val}`,
		crosses_below: `crossed below ${val}`
	};
	return labels[rule.operator] ?? rule.operator;
}

/** Template insight for non-AI alerts (small moves). */
function buildTemplateInsight(symbol: string, quote: CachedQuote): string {
	const dir = quote.change_percent >= 0 ? 'up' : 'down';
	const pct = `${quote.change_percent >= 0 ? '+' : ''}${quote.change_percent.toFixed(2)}%`;
	return `${symbol} is ${dir} ${pct} today, trading at $${quote.price.toFixed(2)}.`;
}

/**
 * Fetch news relevant to the symbol from the cached general feed,
 * then call Nemotron via OpenRouter for a 1-2 sentence explanation.
 */
export async function getNemotronInsight(
	env: Env,
	symbol: string,
	quote: CachedQuote,
	allNews: NewsItem[]
): Promise<{
	text: string;
	sources: string;
	newsCount: number;
	sentiment?: string;
	confidence?: number;
} | null> {
	if (!env.OPENROUTER_API_KEY) return null;

	// Filter news items mentioning this symbol.
	const related = allNews.filter(
		(n) =>
			n.related?.toUpperCase().includes(symbol) ||
			n.headline?.toUpperCase().includes(symbol)
	);
	if (related.length === 0) return null;

	// Take top 5 items for richer context.
	const top = related.slice(0, 5);
	const newsCount = related.length;
	const sources = [...new Set(top.map((n) => n.source).filter(Boolean))].join(', ');

	const direction = quote.change_percent >= 0 ? 'up' : 'down';
	const headlines = top
		.map((n, i) => `${i + 1}. "${n.headline}" — ${n.source}`)
		.join('\n');

	const systemPrompt = `You are a financial news analyst. Write a concise insight about why ${symbol} moved.
Rules:
1. Reference ONLY the provided headlines — never use general knowledge or assumptions
2. Structure: [What happened from the news] → [Why it likely affects ${symbol}]
3. Be specific: mention company names, numbers, and events from the headlines
4. Use hedged language: "likely", "may have", "appeared to", "suggested"
5. 20-30 words total
6. If no headline directly explains the move, say: "No specific catalyst identified in recent news."`;

	const userPrompt = `${symbol} moved ${direction} ${Math.abs(quote.change_percent).toFixed(2)}% to $${quote.price.toFixed(2)}.

Recent news headlines:
${headlines}

Write the insight (20-30 words):`;

	try {
		const result = await structuredInsight(env, {
			system: systemPrompt,
			user: userPrompt,
			xTitle: 'ValphaSignet Alert Engine',
			timeoutMs: 10_000
		});
		if (!result) return null;
		// Log sentiment when the structured path produced it (absent on the
		// legacy fallback) — future notifications can render a badge.
		if (result.sentiment) {
			console.log(`[ai] ${symbol} sentiment=${result.sentiment} confidence=${result.confidence ?? 'n/a'}`);
		}
		return {
			text: result.insight,
			sources,
			newsCount,
			sentiment: result.sentiment,
			confidence: result.confidence
		};
	} catch (e) {
		console.error('[nemotron] threw:', e);
		return null;
	}
}

/** Fetch company-specific news from Finnhub (last 3 days, top 5 items, budget-gated). */
export async function fetchCompanyNews(env: Env, symbol: string): Promise<NewsItem[] | null> {
	if (!env.FINNHUB_API_KEY) return null;
	const today = new Date();
	const from = new Date(today.getTime() - 3 * 24 * 60 * 60 * 1000);
	const fmt = (d: Date) => d.toISOString().slice(0, 10);
	return withBudget(env, async (): Promise<NewsItem[] | null> => {
		const res = await fetch(
			`https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${fmt(from)}&to=${fmt(today)}&token=${env.FINNHUB_API_KEY}`,
			{ signal: AbortSignal.timeout(8_000) }
		);
		if (!res.ok) return null;
		const raw = await res.json();
		if (!Array.isArray(raw) || raw.length === 0) return null;
		return raw.slice(0, 5).map((n: any) => ({
			headline: n.headline || '',
			source: n.source || '',
			url: n.url || '',
			image: n.image || '',
			datetime: n.datetime ?? null,
			summary: n.summary || '',
			related: symbol
		}));
	});
}
