/**
 * `GET /daily-insight` — once-daily AI market briefing for the digest email.
 *
 * Gathers the day's market data (broad indices, top movers, news headlines,
 * economic events) and asks Workers AI (Llama 3.3 70B) to write a concise
 * newspaper-style briefing. Cached in D1 by calendar day so all users share
 * one generation (one AI call per day max).
 *
 * Returns `{ insight: string; sources: string } | null`.
 */
import type { Env, NewsItem } from '../env';
import { getCachedInsight, cacheInsight } from '../lib/ai-cache';
import { readCachedNews, upsertCachedNews } from '../db';
import { fetchMarketNews } from '../providers/finnhub';

const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const DAILY_TTL = 86400;

function dailyKey(): string {
	return `daily-briefing:${new Date().toISOString().slice(0, 10)}`;
}

interface MarketData {
	spyPct: number | null;
	qqqPct: number | null;
	topGainers: { symbol: string; pct: number }[];
	topLosers: { symbol: string; pct: number }[];
	headlines: { headline: string; source: string }[];
	events: { currency: string; title: string; forecast: string; previous: string }[];
}

async function gatherMarketData(env: Env): Promise<MarketData> {
	// Broad market quotes
	const indices = await env.DB
		.prepare(
			`SELECT symbol, change_percent FROM cached_quotes
			WHERE symbol IN ('SPY', 'QQQ') AND updated_at > ?`
		)
		.bind(new Date(Date.now() - 3600_000).toISOString())
		.all<{ symbol: string; change_percent: number }>()
		.catch(() => null);
	const idxMap = new Map<string, number>();
	for (const r of indices?.results ?? []) idxMap.set(r.symbol, r.change_percent);

	// Top movers (exclude crypto + ETFs, by absolute % change)
	const movers = await env.DB
		.prepare(
			`SELECT symbol, change_percent FROM cached_quotes
			WHERE symbol NOT LIKE '%-USD' AND updated_at > ?
			ORDER BY ABS(change_percent) DESC LIMIT 10`
		)
		.bind(new Date(Date.now() - 600_000).toISOString())
		.all<{ symbol: string; change_percent: number }>()
		.catch(() => null);
	const moverList = (movers?.results ?? [])
		.filter((m) => Math.abs(m.change_percent) >= 2);
	const gainers = moverList
		.filter((m) => m.change_percent > 0)
		.slice(0, 5)
		.map((m) => ({ symbol: m.symbol, pct: m.change_percent }));
	const losers = moverList
		.filter((m) => m.change_percent < 0)
		.slice(0, 5)
		.map((m) => ({ symbol: m.symbol, pct: m.change_percent }));

	// Market news (top 8 headlines). Nothing refreshes `cached_news` on a
	// schedule — the /news route only fills it when a client calls it, and
	// none does — and this read used to take whatever row existed, however
	// old. "Today's top market headlines" was therefore absent, or days old.
	// The briefing refreshes the row itself when it is older than 3 hours.
	const newsCutoff = new Date(Date.now() - 3 * 3_600_000).toISOString();
	let newsItems: NewsItem[] | null = await readCachedNews(env.DB, 'general', newsCutoff).catch(() => null);
	if (!newsItems || newsItems.length === 0) {
		newsItems = await fetchMarketNews(env, 'general').catch(() => null);
		if (newsItems && newsItems.length > 0) {
			await upsertCachedNews(env.DB, 'general', newsItems).catch(() => {});
		}
	}
	const headlines: { headline: string; source: string }[] = (newsItems ?? [])
		.slice(0, 8)
		.map((n) => ({ headline: n.headline || '', source: n.source || '' }));

	// High-impact economic events today
	const todayStart = new Date().toISOString().slice(0, 10);
	const eventsRow = await env.DB
		.prepare('SELECT events FROM economic_events WHERE id = 1')
		.first<{ events: string }>()
		.catch(() => null);
	let events: { currency: string; title: string; forecast: string; previous: string }[] = [];
	if (eventsRow) {
		try {
			const all = JSON.parse(eventsRow.events) as Array<{
				title: string; currency: string; date: string;
				impact: string; forecast: string; previous: string;
			}>;
			events = all
				.filter((e) => e.impact === 'High' && e.date.slice(0, 10) === todayStart)
				.slice(0, 5)
				.map((e) => ({
					currency: e.currency,
					title: e.title,
					forecast: e.forecast || 'N/A',
					previous: e.previous || 'N/A'
				}));
		} catch {}
	}

	return {
		spyPct: idxMap.get('SPY') ?? null,
		qqqPct: idxMap.get('QQQ') ?? null,
		topGainers: gainers,
		topLosers: losers,
		headlines,
		events
	};
}

function buildPrompt(data: MarketData): { system: string; user: string } {
	const system = `You are a financial journalist writing a daily market briefing. Write a concise briefing in markdown with these 3 sections:

## Market Summary
(2-3 sentences: How did US markets perform and what drove the action?)

## Key Drivers
(2-3 bullet points: The main factors behind today's moves)

## Stocks in Focus
(2-3 bullet points: Notable individual stock moves)

Rules:
- Reference ONLY the data provided below — never invent facts
- Use hedged language ("likely", "may have", "appeared to")
- Be specific: mention names, numbers, and percentages from the data
- Keep each section concise
- Write in English`;

	const parts: string[] = [];

	if (data.spyPct !== null) {
		parts.push(`S&P 500 (SPY): ${data.spyPct >= 0 ? '+' : ''}${data.spyPct.toFixed(2)}%`);
	}
	if (data.qqqPct !== null) {
		parts.push(`Nasdaq (QQQ): ${data.qqqPct >= 0 ? '+' : ''}${data.qqqPct.toFixed(2)}%`);
	}

	if (data.topGainers.length > 0) {
		parts.push('\nNotable gainers:');
		for (const g of data.topGainers.slice(0, 5)) {
			parts.push(`  ${g.symbol} +${g.pct.toFixed(2)}%`);
		}
	}
	if (data.topLosers.length > 0) {
		parts.push('\nNotable losers:');
		for (const l of data.topLosers.slice(0, 5)) {
			parts.push(`  ${l.symbol} ${l.pct.toFixed(2)}%`);
		}
	}

	if (data.headlines.length > 0) {
		parts.push('\nToday\'s top market headlines:');
		for (const h of data.headlines) {
			parts.push(`  "${h.headline}" — ${h.source}`);
		}
	}

	if (data.events.length > 0) {
		parts.push('\nHigh-impact economic events today:');
		for (const e of data.events) {
			parts.push(`  ${e.currency} — ${e.title} (Forecast: ${e.forecast}, Previous: ${e.previous})`);
		}
	}

	if (parts.length === 0) {
		parts.push('No market data available for today.');
	}

	return { system, user: parts.join('\n') };
}

export async function handleDailyInsight(env: Env): Promise<Response> {
	// Check D1 cache first (one generation per day)
	const cacheKey = dailyKey();
	const cached = await getCachedInsight(env, cacheKey, 'llama', DAILY_TTL).catch(() => null);
	if (cached) {
		return Response.json({ insight: cached.insight, sources: cached.sources ?? '' });
	}

	// Gather market data
	const data = await gatherMarketData(env);

	// Build prompt
	const { system, user: userPrompt } = buildPrompt(data);

	// Call Workers AI Llama 3.3 70B
	let insight: string | null = null;
	try {
		let attempt = 0;
		for (;;) {
			try {
				const res = await env.AI.run(MODEL, {
					messages: [
						{ role: 'system', content: system },
						{ role: 'user', content: userPrompt }
					],
					max_tokens: 500,
					temperature: 0.3
				}) as { response?: string };
				insight = res.response?.trim() || null;
				break;
			} catch (e) {
				if (++attempt > 1) throw e;
				await new Promise((r) => setTimeout(r, 1000));
			}
		}
	} catch (e) {
		console.error('[daily-insight] AI generation failed:', e);
	}

	if (!insight) {
		return Response.json({ insight: null, sources: '' });
	}

	// Truncate for email safety
	if (insight.length > 1000) insight = insight.slice(0, 997) + '...';

	// Cache for the day
	const sources = data.headlines.slice(0, 5).map((h) => h.source).join(', ');
	await cacheInsight(env, cacheKey, 'llama', insight, sources, data.headlines.length).catch(() => {});

	console.log(`[daily-insight] generated ${insight.length} chars, ${data.headlines.length} headlines, ${data.events.length} events`);

	return Response.json({ insight, sources });
}
