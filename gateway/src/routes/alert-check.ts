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
import { getActiveAlertRules, getLineLinkedUsers, createNotification, updateRule } from '../lib/supabase-rest';
import { sendLineAlert } from '../lib/line-push';
import { getUserEmail, sendAlertEmail, wasEmailedToday, logEmailSent } from '../lib/email-push';
import { isMarketOpen } from '../market-hours';
import { withBudget } from '../providers/finnhub';
import { getLlamaInsight } from '../lib/llama-ai';
import { getCachedInsight, cacheInsight, stockCacheKey } from '../lib/ai-cache';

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
			ok: false, rules: 0, evaluated: 0, triggered: 0, linePushed: 0, emailsSent: 0, aiAnalyzed: 0, errors: 0,
			ms: Date.now() - start, skipped: true, reason: 'SUPABASE_URL / SUPABASE_SERVICE_KEY not set'
		};
		return Response.json(result);
	}

	// Skip when market is closed (cron passes force=false; HTTP test passes force=true).
	if (!force && !isMarketOpen()) {
		const result: AlertCheckResult = {
			ok: true, rules: 0, evaluated: 0, triggered: 0, linePushed: 0, emailsSent: 0, aiAnalyzed: 0, errors: 0,
			ms: Date.now() - start, skipped: true, reason: 'market closed'
		};
		return Response.json(result);
	}

	// --- Fetch rules + LINE users in parallel ---
	const [allRules, lineUsers] = await Promise.all([
		getActiveAlertRules(env),
		getLineLinkedUsers(env)
	]);

	// Filter to metrics the Worker can evaluate (price, change_percent).
	const rules = allRules.filter((r) => WORKER_METRICS.has(r.metric));
	if (rules.length === 0) {
		const result: AlertCheckResult = {
			ok: true, rules: 0, evaluated: 0, triggered: 0, linePushed: 0, emailsSent: 0, aiAnalyzed: 0, errors: 0,
			ms: Date.now() - start
		};
		console.log('[alert-check] no price/change_percent rules to evaluate');
		return Response.json(result);
	}

	// --- Read D1 cached quotes for all rule symbols ---
	const symbols = [...new Set(rules.map((r) => r.symbol.toUpperCase()))];
	const quoteMap = await readD1Quotes(env, symbols);

	let evaluated = 0;
	let triggeredCount = 0;
	let linePushed = 0;
	let emailsSent = 0;
	let aiAnalyzed = 0;
	let errors = 0;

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

		// Persist last_evaluated_value every run (crossing detection).
		await updateRule(env, rule.id, { last_evaluated_value: currentValue }).catch(() => {});

		if (!isTriggered || isInCooldown(rule)) continue;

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

		// Create in-app notification — sent immediately with fast (Llama) insight.
		const title = `${rule.symbol} ${rule.metric === 'price' ? 'Price' : '% Change'} Alert`;
		const message = `${rule.symbol} ${rule.metric.replace('_', ' ')} is now ${currentValue.toFixed(2)} (${condition}). ${fastInsight}`;

		try {
			await createNotification(env, {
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
				action_url: `/stock/${encodeURIComponent(rule.symbol)}`
			});
		} catch (e) {
			console.error(`[alert-check] notification insert failed for rule ${rule.id}:`, e);
			errors++;
		}

		// Send email — sent immediately with fast (Llama) insight.
		if (rule.channels.includes('email') && !(await wasEmailedToday(env, rule.user_id, rule.id))) {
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
					insight: fastInsight
				});
				if (sent) {
					emailsSent++;
					await logEmailSent(env, rule.user_id, rule.id, rule.symbol, quote.price);
				}
			}
		}

		// Send LINE push — uses Nemotron (higher quality) if available, falls
		// back to Llama's fastInsight. Nemotron runs here (not backgrounded)
		// because LINE is the last step and we can afford to wait.
		const lineUserId = lineUsers.get(rule.user_id);
		if (lineUserId && rule.channels.includes('line')) {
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
						await cacheInsight(env, sKey, 'nemotron', nemotron.text, nemotron.sources, nemotron.newsCount);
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
			if (sent) linePushed++;
		}

		// Update rule trigger state.
		await updateRule(env, rule.id, {
			last_triggered_at: new Date().toISOString(),
			trigger_count: rule.trigger_count + 1
		}).catch(() => {});

		triggeredCount++;
	}

	const ms = Date.now() - start;
	const result: AlertCheckResult = {
		ok: true,
		rules: rules.length,
		evaluated,
		triggered: triggeredCount,
		linePushed,
		emailsSent,
		aiAnalyzed,
		errors,
		ms
	};
	console.log(
		`[alert-check] ${rules.length} rules | eval ${evaluated} | trig ${triggeredCount} | LINE ${linePushed} | email ${emailsSent} | AI ${aiAnalyzed} | ${ms}ms`
	);
	return Response.json(result);
}

// ─── Helpers ────────────────────────────────────────────────

/** Read D1 cached quotes fresher than the alert window (prevents stale-data alerts). */
async function readD1Quotes(env: Env, symbols: string[]): Promise<Map<string, CachedQuote>> {
	if (symbols.length === 0) return new Map();
	const cutoff = new Date(Date.now() - ALERT_FRESHNESS_SECS * 1000).toISOString();
	const placeholders = symbols.map(() => '?').join(',');
	const res = await env.DB.prepare(
		`SELECT symbol, price, change, change_percent, high, low, open, previous_close, updated_at
		FROM cached_quotes WHERE symbol IN (${placeholders}) AND updated_at > ?`
	)
		.bind(...symbols, cutoff)
		.all<CachedQuote>()
		.catch(() => null);
	const map = new Map<string, CachedQuote>();
	for (const row of res?.results ?? []) map.set(row.symbol.toUpperCase(), row);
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

/** Evaluate an alert condition (mirrors the Vercel cron logic exactly). */
function evaluateCondition(
	operator: string,
	current: number,
	threshold: number,
	lastEvaluated: number | null
): boolean {
	switch (operator) {
		case 'gt':
			return current > threshold;
		case 'lt':
			return current < threshold;
		case 'gte':
			return current >= threshold;
		case 'lte':
			return current <= threshold;
		case 'eq':
			return Math.abs(current - threshold) < 0.01;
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

/** Check if a rule is still in its cooldown window. */
function isInCooldown(rule: { last_triggered_at: string | null; cooldown_minutes: number }): boolean {
	if (!rule.last_triggered_at) return false;
	const cooldownMs = rule.cooldown_minutes * 60_000;
	return Date.now() - new Date(rule.last_triggered_at).getTime() < cooldownMs;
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
async function getNemotronInsight(
	env: Env,
	symbol: string,
	quote: CachedQuote,
	allNews: NewsItem[]
): Promise<{ text: string; sources: string; newsCount: number } | null> {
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
		let data: any;
		let attempt = 0;
		for (;;) {
			const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
				method: 'POST',
				headers: {
					Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
					'Content-Type': 'application/json',
					'HTTP-Referer': 'https://valphasignet.xyz',
					'X-Title': 'ValphaSignet Alert Engine'
				},
				body: JSON.stringify({
					model: 'nvidia/nemotron-nano-9b-v2:free',
					messages: [
						{ role: 'system', content: systemPrompt },
						{ role: 'user', content: userPrompt }
					],
					max_tokens: 300,
					temperature: 0.2
				}),
				signal: AbortSignal.timeout(10_000)
			});
			if (res.ok) {
				data = await res.json();
				break;
			}
			if ((res.status === 429 || res.status === 503) && attempt < 1) {
				attempt++;
				await new Promise((r) => setTimeout(r, 1000));
				continue;
			}
			console.error(`[nemotron] ${res.status}: ${await res.text().catch(() => '')}`);
			return null;
		}
		let text: string | undefined = data?.choices?.[0]?.message?.content?.trim();
		// Reasoning models (gpt-oss) may put the answer in `reasoning` with
		// `content` null — extract the last meaningful sentence.
		if (!text) {
			const reasoning: string | undefined = data?.choices?.[0]?.message?.reasoning?.trim();
			if (reasoning) {
				const lines = reasoning.split('\n').map((l) => l.trim()).filter((l) => l.length > 20);
				text = lines[lines.length - 1];
			}
		}
		if (!text) return null;
		// Nemotron (reasoning model) often prepends chain-of-thought to content.
		// Extract just the final insight: look for "Draft:"/"Final:" markers, or take the last sentence.
		const draftMatch = text.match(/(?:Draft|Final|Answer|Response|Insight):\s*(.+)/is);
		if (draftMatch) {
			text = draftMatch[1].trim();
		} else if (text.includes('\n')) {
			// Multi-line: take the last non-empty line (the actual answer).
			const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
			const last = lines[lines.length - 1];
			if (last.length > 20 && last.length < text.length) text = last;
		}
		// Truncate for LINE Flex body.
		if (text.length > 200) text = text.slice(0, 197) + '...';
		return { text, sources, newsCount };
	} catch (e) {
		console.error('[nemotron] threw:', e);
		return null;
	}
}

/** Fetch company-specific news from Finnhub (last 3 days, top 5 items, budget-gated). */
async function fetchCompanyNews(env: Env, symbol: string): Promise<NewsItem[] | null> {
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
