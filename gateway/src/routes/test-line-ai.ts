/**
 * `GET /test-line-ai?symbol=NVDA` (authed) — end-to-end test of the real
 * AI-insight LINE pipeline (the alert-check big-move path, on demand):
 *
 *   D1 cached quote → Finnhub company news → Nemotron via OpenRouter
 *   → LINE Flex bubble (sparkline + insight + sources)
 *
 * Differences vs `/test-line`: that route sends hardcoded sample messages;
 * this one exercises the ACTUAL AI generation path. Optional `userId=`
 * targets a single LINE-linked user instead of all of them.
 */
import type { Env } from '../env';
import { getLineLinkedUsers } from '../lib/supabase-rest';
import { sendLineAlert } from '../lib/line-push';
import { readD1Quotes, getNemotronInsight, fetchCompanyNews } from './alert-check';

export async function handleTestLineAi(env: Env, search: URLSearchParams): Promise<Response> {
	const symbol = (search.get('symbol') || 'NVDA').toUpperCase().trim();
	if (!/^[A-Z0-9.-]{1,10}$/.test(symbol)) {
		return Response.json({ ok: false, error: 'invalid symbol' }, { status: 400 });
	}
	if (!env.OPENROUTER_API_KEY) {
		return Response.json({ ok: false, error: 'OPENROUTER_API_KEY not set' }, { status: 503 });
	}

	// 1. Quote from D1 cache — a test route must never burn Finnhub budget.
	const quoteMap = await readD1Quotes(env, [symbol]);
	const quote = quoteMap.get(symbol);
	if (!quote) {
		return Response.json(
			{ ok: false, error: `no fresh cached quote for ${symbol} (try again after the next warm tick)` },
			{ status: 404 }
		);
	}

	// 2. Company news (budget-gated) → 3. real Nemotron insight.
	const news = await fetchCompanyNews(env, symbol).catch(() => null);
	let insight = `Test insight — AI generation unavailable for ${symbol} (no news returned or AI failed).`;
	let sources: string | undefined;
	let newsCount = 0;
	if (news && news.length > 0) {
		const ai = await getNemotronInsight(env, symbol, quote, news).catch(() => null);
		if (ai) {
			insight = ai.text;
			sources = ai.sources;
			newsCount = ai.newsCount;
		}
	}

	// 4. Deliver via the production Flex bubble to LINE-linked users.
	const allUsers = await getLineLinkedUsers(env);
	if (allUsers.size === 0) {
		return Response.json({ ok: false, error: 'No LINE-linked users found', insight, sources, newsCount });
	}
	const target = search.get('userId');
	const targets = target && allUsers.has(target) ? [[target, allUsers.get(target)!] as const] : allUsers;

	const results: { userId: string; sent: boolean }[] = [];
	for (const [userId, lineUserId] of targets) {
		const sent = await sendLineAlert(env, lineUserId, {
			symbol,
			priceLabel: `$${quote.price.toFixed(2)}`,
			changePercent: quote.change_percent,
			dollarChange: quote.change,
			dayLow: quote.low,
			dayHigh: quote.high,
			openPrice: quote.open,
			previousClose: quote.previous_close,
			insight,
			sources,
			newsCount,
			condition: 'test ai insight'
		});
		results.push({ userId, sent });
	}

	const sentCount = results.filter((r) => r.sent).length;
	console.log(
		`[test-line-ai] ${symbol} | ${sentCount}/${results.length} sent | news ${newsCount} | insight: ${insight.slice(0, 60)}...`
	);
	return Response.json({ ok: true, symbol, users: results.length, sent: sentCount, insight, sources, newsCount, results });
}
