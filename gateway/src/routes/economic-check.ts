/**
 * Economic event alert checker — runs every 4 hours from the Worker cron.
 *
 * 1. Reads cached economic events from D1 (refreshed from Forex Factory)
 * 2. Filters for High-impact events in the next 24h
 * 3. For each LINE-linked user, sends a Flex Bubble + creates in-app notification
 * 4. Sends email alerts (once per event per day)
 * 5. Dedup via `economic_alerts_sent` table prevents duplicate alerts
 */
import type { Env } from '../env';
import type { EconomicEvent } from '../providers/forex-factory';
import { fetchEconomicEvents } from '../providers/forex-factory';
import { analyzeEconomicImpact } from '../lib/economic-ai';
import { analyzeEconomicLlama } from '../lib/llama-ai';
import { getCachedInsight, cacheInsight, economicCacheKey } from '../lib/ai-cache';
import { sendEconomicLineAlert } from '../lib/line-push';
import { getLineLinkedUsers, getAllUserNotifPrefs, getPremiumUserIds, createNotification } from '../lib/supabase-rest';
import { readSentPairs, countSentSince } from '../lib/d1-in';
	import { getUserEmail, sendEconomicEmail, logEmailSent, emailCountToday } from '../lib/email-push';

const FREE_TIER_DAILY_LIMIT = 3;
/**
 * Global Resend budget (P1-4). Resend free tier = 100 emails/day TOTAL
 * (shared with support mail etc.). Without a cap, one 4h tick × all
 * opted-in users × M upcoming events could burn the whole day's quota in
 * minutes. The KV counter (`resend:sent:<UTC date>`) bounds the day; the
 * per-tick cap additionally keeps any single tick's duration sane.
 */
const RESEND_DAILY_CAP = 80;
const RESEND_TICK_CAP = 25;

/** Check for upcoming high-impact economic events and alert users. */
export async function handleEconomicCheck(env: Env): Promise<{
	checked: number;
	alerted: number;
	skipped: number;
	/** Set when a storage read failed and the tick did nothing. The caller leaves the run unstamped, so the next minute retries. */
	failed?: boolean;
}> {
	if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) {
		return { checked: 0, alerted: 0, skipped: 1 };
	}

	// Fetch fresh events (or fall back to D1 cache inside the provider)
	const allEvents = await fetchEconomicEvents();
	if (allEvents.length === 0) {
		// Try D1 cache
		const cached = await env.DB
			.prepare('SELECT events FROM economic_events WHERE id = 1')
			.first<{ events: string }>()
			.catch(() => null);
		if (cached) {
			try {
				const parsed = JSON.parse(cached.events) as EconomicEvent[];
				allEvents.push(...parsed);
			} catch {}
		}
	}

	// Update D1 cache with fresh data
	if (allEvents.length > 0) {
		await env.DB
			.prepare(
				`INSERT INTO economic_events (id, events, updated_at) VALUES (1, ?, ?)
				ON CONFLICT(id) DO UPDATE SET events = excluded.events, updated_at = excluded.updated_at`
			)
			.bind(JSON.stringify(allEvents), new Date().toISOString())
			.run()
			.catch(() => {});
	}

	// Filter: High impact, happening in next 24h
	const now = Date.now();
	const in24h = now + 24 * 60 * 60 * 1000;
	const upcoming = allEvents.filter((e) => {
		if (e.impact !== 'High') return false;
		const ts = new Date(e.date).getTime();
		return ts >= now && ts <= in24h;
	});

	if (upcoming.length === 0) {
		return { checked: allEvents.length, alerted: 0, skipped: 0 };
	}

	// Get ALL users with notification preferences (not just LINE-linked).
	const allUsers = await getAllUserNotifPrefs(env);
	if (allUsers.size === 0) {
		return { checked: allEvents.length, alerted: 0, skipped: 0 };
	}

	// LINE user IDs (subset of allUsers who have LINE linked).
	const lineUsers = await getLineLinkedUsers(env);

	// Get premium user IDs (premium = unlimited, free = 3/day)
	const premiumIds = await getPremiumUserIds(env);
	const todayStart = new Date().toISOString().split('T')[0];

	// Resend daily budget (KV counter, best-effort — a KV blip degrades to
	// today's local count only, and the per-tick cap still bounds damage).
	const resendDayKey = `resend:sent:${todayStart}`;
	const emailsSentToday = Number((await env.API_CACHE.get(resendDayKey).catch(() => null)) ?? '0');
	let emailsSentThisTick = 0;

	// --- Bulk pre-computes to collapse the N+1 (events × users) loop -----
	// Previously each (event,user) pair did its own dedup SELECT + free-tier
	// COUNT, which was hundreds of D1 round-trips per 4h tick.
	const allUserIds = [...allUsers.keys()];
	const allEventKeys = upcoming.map((e) => `${e.date.slice(0, 10)}:${e.title}`);

	// (a) Which (event_key, user_id) pairs were already alerted in prior ticks.
	//
	// ONE bound parameter per list, however long (d1-in.ts). With one `?` per
	// event and per user, the statement threw "too many SQL variables" past
	// D1's 100-parameter cap; the catch turned that into an empty set, so
	// every 4h tick re-sent LINE, in-app and email for the same events.
	// A FAILED read now aborts the tick: without the dedupe set, sending
	// would re-alert every user.
	const sentPairs = new Set<string>();
	try {
		for (const r of await readSentPairs(env.DB, allEventKeys, allUserIds)) {
			sentPairs.add(`${r.event_key}|${r.user_id}`);
		}
	} catch (e) {
		console.error(
			'[economic-check] dedupe read failed — skipping this tick instead of re-alerting:',
			e instanceof Error ? e.message : e
		);
		return { checked: allEvents.length, alerted: 0, skipped: upcoming.length, failed: true };
	}

	// (b) Free-tier per-user sent-today counts (premium users are unlimited).
	// Mutated in-loop as we send, so several events for one user in a single
	// tick still respect the FREE_TIER_DAILY_LIMIT. Unknown counts (read
	// failed) hold free-tier sends for the tick — the daily cap must not be
	// voided by a storage blip.
	const todayCounts = new Map<string, number>();
	let freeCountsKnown = true;
	const freeUserIds = allUserIds.filter((uid) => !premiumIds.has(uid));
	try {
		for (const r of await countSentSince(env.DB, todayStart, freeUserIds)) {
			todayCounts.set(r.user_id, r.cnt);
		}
	} catch (e) {
		freeCountsKnown = false;
		console.error('[economic-check] free-tier count read failed — holding free-tier sends:', e instanceof Error ? e.message : e);
	}

	let alerted = 0;
	let skippedFree = 0;

	for (const event of upcoming) {
		const eventKey = `${event.date.slice(0, 10)}:${event.title}`;

		for (const [userId, prefs] of allUsers) {
			// Dedup check (bulk-precomputed above; prevents re-alerting on the
			// next 4h tick).
			if (sentPairs.has(`${eventKey}|${userId}`)) continue;

			// Free tier limit: max 3 economic alerts per day (count precomputed
			// in bulk; incremented in-loop as we send).
			if (!premiumIds.has(userId)) {
				if (!freeCountsKnown || (todayCounts.get(userId) ?? 0) >= FREE_TIER_DAILY_LIMIT) {
					skippedFree++;
					continue;
				}
			}

			// Generate AI analysis — dual model with 7-day D1 cache.
			// Economic events don't change, so the analysis is reused across
			// the 4-hour cron ticks.
			const eKey = economicCacheKey(event.title, event.date);
			const ECON_TTL = 7 * 86400;

			const cachedLlama = await getCachedInsight(env, eKey, 'llama', ECON_TTL).catch(() => null);
			let fastInsight: string | null;
			if (cachedLlama) {
				fastInsight = cachedLlama.insight;
			} else {
				fastInsight = await analyzeEconomicLlama(env, event);
				if (fastInsight) await cacheInsight(env, eKey, 'llama', fastInsight, undefined, 0);
			}

			const cachedNemotron = await getCachedInsight(env, eKey, 'nemotron', ECON_TTL).catch(() => null);
			let lineInsight: string | null;
			if (cachedNemotron) {
				lineInsight = cachedNemotron.insight;
			} else {
				lineInsight = await analyzeEconomicImpact(env, event);
				if (lineInsight) await cacheInsight(env, eKey, 'nemotron', lineInsight, undefined, 0);
			}

		// Send LINE push — only if user has LINE linked. Tier gate mirrors
		// alert-check: LINE delivery is premium+ — free users still get
		// in-app + email via the blocks below.
		const econDelivered: string[] = [];
		const lineUserId = lineUsers.get(userId);
		if (lineUserId && premiumIds.has(userId)) {
			const sent = await sendEconomicLineAlert(env, lineUserId, event, lineInsight ?? fastInsight);
			if (sent) {
				alerted++;
				econDelivered.push('line');
			}
		}

			// Create in-app notification — always (all users). channels +
			// insight are mock-parity extras (migration 017; legacy fallback
			// inside createNotification keeps this safe pre-migration).
			await createNotification(env, {
				user_id: userId,
				alert_rule_id: null,
				symbol: event.currency,
				title: `${event.impact} Impact: ${event.title}`,
				message: `Forecast: ${event.forecast || 'N/A'} | Previous: ${event.previous || 'N/A'}${fastInsight ? `\n\n${fastInsight}` : ''}`,
				metric: 'economic_event',
				current_value: null,
				threshold_value: null,
				is_read: false,
				type: 'economic',
				severity: event.impact === 'High' ? 'critical' : 'info',
				action_url: '/calendar',
				channels: [...econDelivered, 'in_app'],
				insight: lineInsight ?? fastInsight
			}).catch(() => {});

			// Record in dedup table (channel = 'all' — covers in-app + email + LINE).
			await env.DB
				.prepare(
					'INSERT OR IGNORE INTO economic_alerts_sent (event_key, user_id, channel, sent_at) VALUES (?, ?, ?, ?)'
				)
				.bind(eventKey, userId, 'all', new Date().toISOString())
				.run()
				.catch(() => {});
			// Keep the in-memory free-tier counter in sync with the insert so a
			// second event for this user in the same tick still counts.
			if (!premiumIds.has(userId)) todayCounts.set(userId, (todayCounts.get(userId) ?? 0) + 1);

			// Send email — only if user opted into email globally AND the
			// global Resend budget has room (daily cap + per-tick cap).
			if (
				prefs.emailEnabled &&
				emailsSentToday + emailsSentThisTick < RESEND_DAILY_CAP &&
				emailsSentThisTick < RESEND_TICK_CAP &&
				(await emailCountToday(env, userId, null)) < 1
			) {
				const email = await getUserEmail(env, userId);
				if (email) {
					const emailSent = await sendEconomicEmail(env, {
						to: email,
						title: event.title,
						currency: event.currency,
						impact: event.impact,
						date: event.date,
						forecast: event.forecast,
						previous: event.previous,
						aiInsight: fastInsight
					});
					if (emailSent) {
						await logEmailSent(env, userId, null, event.currency, null);
						emailsSentThisTick++;
						await env.API_CACHE.put(resendDayKey, String(emailsSentToday + emailsSentThisTick), {
							expirationTtl: 2 * 86_400
						}).catch(() => {});
					}
				}
			}
		}
	}

	console.log(
		`[economic-check] ${allEvents.length} events | ${upcoming.length} upcoming high-impact | ${alerted} alerts sent | ${skippedFree} free-tier skipped`
	);

	return { checked: allEvents.length, alerted, skipped: 0 };
}
