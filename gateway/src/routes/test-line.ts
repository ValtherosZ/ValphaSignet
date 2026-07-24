/**
 * `GET /test-line` (authed) — sends test LINE messages to all linked users.
 *
 * Tests 3 LINE message types:
 * 1. Flex Bubble (stock alert format from alert-check)
 * 2. Simple text (economic alert format)
 * 3. Reply confirmation
 *
 * Returns per-user delivery results.
 */
import type { Env } from '../env';
import { getLineLinkedUsers } from '../lib/supabase-rest';
import { sendLineAlert, sendEconomicLineAlert } from '../lib/line-push';
import type { EconomicEvent } from '../providers/forex-factory';

export async function handleTestLine(env: Env): Promise<Response> {
	const lineUsers = await getLineLinkedUsers(env);
	if (lineUsers.size === 0) {
		return Response.json({ ok: false, error: 'No LINE-linked users found' });
	}

	const results: { userId: string; bubble: boolean; economic: boolean; text: boolean }[] = [];

	// Sample NVDA data for Flex Bubble test
	const sampleAlert = {
		symbol: 'NVDA',
		priceLabel: '$207.37',
		changePercent: -2.21,
		dollarChange: -4.68,
		dayLow: 206.10,
		dayHigh: 212.50,
		openPrice: 211.80,
		previousClose: 212.05,
		insight: 'Test alert — NVDA dropped 2.21% today. This is a LINE delivery test from ValphaSignet.',
		sources: 'Test',
		newsCount: 0,
		condition: 'test trigger'
	};

	// Sample economic event for Flex Bubble test
	const sampleEvent: EconomicEvent = {
		title: 'Test: ECB Interest Rate Decision',
		currency: 'EUR',
		date: new Date().toISOString(),
		impact: 'High',
		forecast: '2.40%',
		previous: '2.40%',
		actual: ''
	};

	for (const [userId, lineUserId] of lineUsers) {
		const r = { userId, bubble: false, economic: false, text: false };

		// 1. Test Flex Bubble (stock alert format)
		r.bubble = await sendLineAlert(env, lineUserId, sampleAlert);

		// 2. Test economic Flex Bubble
		r.economic = await sendEconomicLineAlert(
			env,
			lineUserId,
			sampleEvent,
			'Test economic alert — ECB rate decision preview. This is a LINE delivery test.'
		);

		// 3. Test simple text push
		if (env.LINE_CHANNEL_ACCESS_TOKEN) {
			try {
				const res = await fetch('https://api.line.me/v2/bot/message/push', {
					method: 'POST',
					headers: {
						Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
						'Content-Type': 'application/json'
					},
					body: JSON.stringify({
						to: lineUserId,
						messages: [{
							type: 'text',
							text: '✅ LINE delivery test complete — all 3 message types sent. You will receive stock alerts, economic event alerts, and text notifications via LINE.'
						}]
					}),
					signal: AbortSignal.timeout(8_000)
				});
				r.text = res.ok;
			} catch {}
		}

		results.push(r);
	}

	const summary = {
		ok: true,
		users: lineUsers.size,
		results,
		summary: {
			bubbleOk: results.filter((r) => r.bubble).length,
			economicOk: results.filter((r) => r.economic).length,
			textOk: results.filter((r) => r.text).length
		}
	};

	console.log(`[test-line] ${lineUsers.size} users | bubble: ${summary.summary.bubbleOk} | economic: ${summary.summary.economicOk} | text: ${summary.summary.textOk}`);

	return Response.json(summary);
}
