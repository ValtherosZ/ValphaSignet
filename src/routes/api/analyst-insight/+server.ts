import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { isMarketOpen } from '$lib/market-hours';

/**
 * BFF proxy for the gateway's /analyst-insight (OpenRouter).
 *
 * Assembles the AI context server-side: latest + prior-month consensus from
 * the (in-process cached) recommendations route, plus the day's close stats
 * from the gateway quotes batch — but only when the US market is closed
 * (per product decision: intraday reads stay analyst-only).
 * Premium-gated to match the pricing matrix ("AI insights" = Premium+).
 */
export const GET: RequestHandler = async (event) => {
	const { url } = event;

	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const { isAtLeast } = await import('@/lib/server/subscription');
	const status = await getSubscriptionStatus(userId);
	if (!isAtLeast(status, 'premium')) {
		return Response.json(
			{ error: 'AI analyst insights are available on Premium and Investor plans.' },
			{ status: 403 }
		);
	}

	const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
	const worker = env.WORKER_URL || env.VITE_WORKER_URL || '';
	const secret = env.INTERNAL_API_SECRET || '';
	if (!symbol || !worker || !secret) {
		return Response.json({ insight: null, symbol });
	}

	// --- Context assembly (fail-soft: whatever we get, we get) ------------
	const parts: string[] = [];

	try {
		const recRes = await event.fetch(`/api/finnhub/recommendations?symbol=${encodeURIComponent(symbol)}`);
		if (recRes.ok) {
			const rec = (await recRes.json()) as {
				period: string | null;
				strongBuy: number;
				buy: number;
				hold: number;
				sell: number;
				strongSell: number;
				total: number;
				trend?: { period: string; score: number; total: number }[];
			};
			if (rec.total > 0) {
				parts.push(
					`Ratings ${rec.period ?? 'latest'}: Strong Buy ${rec.strongBuy}, Buy ${rec.buy}, Hold ${rec.hold}, Sell ${rec.sell}, Strong Sell ${rec.strongSell} (of ${rec.total} analysts).`
				);
				const trend = rec.trend ?? [];
				if (trend.length >= 2) {
					const prev = trend[trend.length - 2];
					const cur = trend[trend.length - 1];
					parts.push(`Consensus score ${cur.score.toFixed(1)}/5 this month vs ${prev.score.toFixed(1)}/5 last month.`);
				}
			}
		}
	} catch {
		/* context is best-effort */
	}

	// Day stats only after the US close.
	if (!isMarketOpen()) {
		try {
			const qRes = await fetch(`${worker.replace(/\/+$/, '')}/quotes/batch?symbols=${encodeURIComponent(symbol)}`, {
				headers: { Authorization: `Bearer ${secret}` },
				signal: AbortSignal.timeout(4_000)
			});
			if (qRes.ok) {
				const quotes = (await qRes.json()) as Record<string, { price?: number; changePercent?: number }>;
				const q = quotes[symbol];
				if (q && typeof q.price === 'number') {
					const pct = typeof q.changePercent === 'number' ? `${q.changePercent >= 0 ? '+' : ''}${q.changePercent.toFixed(2)}%` : 'n/a';
					parts.push(`Today's close: $${q.price.toFixed(2)} (${pct} on the day).`);
				}
			}
		} catch {
			/* quote context is optional */
		}
	}

	const ctx = encodeURIComponent(parts.join(' '));
	try {
		const res = await fetch(
			`${worker.replace(/\/+$/, '')}/analyst-insight?symbol=${encodeURIComponent(symbol)}&ctx=${ctx}`,
			{
				headers: { Authorization: `Bearer ${secret}` },
				signal: AbortSignal.timeout(20_000)
			}
		);
		if (res.ok) {
			const data = (await res.json()) as { insight: string | null };
			return Response.json({ insight: data.insight ?? null, symbol });
		}
	} catch {
		/* fall through */
	}
	return Response.json({ insight: null, symbol });
};
