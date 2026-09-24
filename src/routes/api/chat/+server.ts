import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';

/**
 * AI Chat — streaming endpoint (Vercel AI Gateway, Ling 3.0 Flash Fin).
 *
 * Pipeline: Clerk auth → tier resolution → daily quota claim (migration 021
 * RPC) → SSE stream. Quota lives server-side so clearing localStorage can't
 * bypass it. `null` limit (Investor) skips counting entirely.
 *
 * Wire format: `data: {json}\n\n` frames —
 *   {delta: string}                  text chunk
 *   {done: true, remaining: n|null}  terminal frame (null = unlimited)
 *   {error: string}                  fatal frame, then close
 */
export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const { aiGatewayConfigured, buildChatModel, buildSystemPrompt } = await import('$lib/server/chat');
	if (!aiGatewayConfigured()) {
		return Response.json({ error: 'AI chat is not configured yet — set AI_GATEWAY_API_KEY.' }, { status: 503 });
	}

	// --- Quota gates (before any model tokens are spent) ----------------------
	// Order: BUDGET (lifetime ฿, 402) → RATE (per-minute burst, 429 rate) →
	// DAILY (per-day quota, 429 daily). Each error shape is distinct — the
	// client renders four different UI states.
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const { tierLimits, aiQuotaReachedMessage, aiBudgetReachedMessage, thbToUsd, AI_RATE_PER_MIN } = await import('$shared/tiers');
	const { claimAiUsage, getBudgetStatus, claimRate, recordAiUsage } = await import('$lib/db/ai-usage');

	let status: string;
	try {
		status = await getSubscriptionStatus(userId);
	} catch (e) {
		// DB unreachable — hard-stop rather than silently serving unlimited AI.
		console.error('[chat] tier lookup failed:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'AI chat is temporarily unavailable — try again.' }, { status: 503 });
	}
	const limits = tierLimits(status);

	// 1) Lifetime spend budget (cost accrues only on paid models — ฿0 today).
	const budgetUsd = limits.aiBudgetThb === null ? null : thbToUsd(limits.aiBudgetThb);
	const budget = await getBudgetStatus(userId, budgetUsd);
	if (budget.exceeded) {
		const spentThb = Math.round(budget.costUsd * 35 * 100) / 100;
		return Response.json(
			{
				type: 'budget',
				error: aiBudgetReachedMessage(spentThb, limits.aiBudgetThb ?? 0),
				spentThb,
				budgetThb: limits.aiBudgetThb ?? 0
			},
			{ status: 402 }
		);
	}

	// 2) Burst throttle — requests per rolling minute.
	const rate = await claimRate(userId, 'aiChat', AI_RATE_PER_MIN, 60);
	if (!rate.allowed) {
		return Response.json(
			{ type: 'rate', error: 'too_fast', retryAfterSec: rate.retryAfterSec },
			{ status: 429 }
		);
	}

	// 3) Daily message quota.
	const limit = limits.aiChat;
	const claim = await claimAiUsage(userId, 'aiChat', limit);
	if (!claim.allowed) {
		const resetAt = new Date(new Date(`${claim.day}T00:00:00Z`).getTime() + 24 * 3600_000).toISOString();
		return Response.json(
			{
				type: 'daily',
				error: aiQuotaReachedMessage('aiChat', limit ?? 0),
				remaining: 0,
				resetAt
			},
			{ status: 429 }
		);
	}

	// --- Body validation ------------------------------------------------------
	const bodySchema = z.object({
		messages: z
			.array(
				z.object({
					role: z.enum(['user', 'assistant']),
					content: z.string().min(1).max(4000)
				})
			)
			.min(1)
			.max(12)
	});
	let parsed: z.infer<typeof bodySchema>;
	try {
		parsed = bodySchema.parse(await event.request.json());
	} catch {
		return Response.json({ error: 'invalid body' }, { status: 400 });
	}

	// --- Portfolio-aware stream ----------------------------------------------
	const model = buildChatModel();
	const lang = (event.cookies.get('language') || 'en') as 'en' | 'th';
	const system = await buildSystemPrompt(userId, { tier: status, lang });
	// `event.request.signal` aborts upstream generation when the client
	// disconnects or hits the stop button.
	let stream;
	try {
		stream = await model.stream([{ role: 'system', content: system }, ...parsed.messages], {
			signal: event.request.signal
		});
	} catch (e) {
		// All fallback models failed (typically: gateway free-tier RPM throttle
		// on every model in the chain). Structured ai_busy → the client shows a
		// friendly "try again" card instead of a generic error.
		console.error('[chat] gateway stream init failed (full fallback chain):', e instanceof Error ? e.message : e);
		return Response.json(
			{ type: 'ai_busy', error: 'AI is taking a short break — try again in a minute.', retryAfterSec: 60 },
			{ status: 503 }
		);
	}

	const encoder = new TextEncoder();
	const sse = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (obj: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
			let streamed = false;
			let outChars = 0;
			let servedModel = '';
			// Real usage from the provider rides the final chunk (LangChain
			// aggregates usage_metadata) — fall back to a chars/4 estimate.
			let usage: { input_tokens?: number; output_tokens?: number } | null = null;
			try {
				for await (const chunk of stream) {
					const c: unknown = chunk.content;
					const text = typeof c === 'string' ? c : Array.isArray(c) ? c.join('') : '';
					const meta = (chunk as { usage_metadata?: { input_tokens?: number; output_tokens?: number } }).usage_metadata;
					if (meta) usage = meta;
					// Which model actually served this request? (fallback chains can
					// silently swap — this makes that observable in vercel logs)
					const rm = (chunk as { response_metadata?: { model_name?: string; model?: string } }).response_metadata;
					const mName = rm?.model_name ?? rm?.model;
					if (typeof mName === 'string' && mName) servedModel = mName;
					if (text) {
						streamed = true;
						outChars += text.length;
						send({ delta: text });
					}
				}
				// Ledger write (fire-and-forget semantics inside the helper) —
				// happens only after the stream finished so aborted requests
				// don't record half-unknown usage.
				if (!event.request.signal.aborted) {
					const promptChars = system.length + parsed.messages.reduce((a, m) => a + m.content.length, 0);
					const inTok = usage?.input_tokens ?? Math.ceil(promptChars / 4);
					const outTok = usage?.output_tokens ?? Math.ceil(outChars / 4);
					void recordAiUsage(userId, 'aiChat', inTok, outTok, 0);
					if (servedModel) console.log('[chat] served by:', servedModel);
				}
				if (!streamed) send({ error: 'The model returned an empty answer — try again.' });
				send({ done: true, remaining: claim.remaining });
			} catch (e) {
				// Client aborts land here too (request.signal) — not an error to report.
				const aborted = e instanceof Error && (e.name === 'AbortError' || event.request.signal.aborted);
				if (!aborted) {
					console.error('[chat] stream failed:', e instanceof Error ? e.message : e);
					send({ error: streamed ? 'Stream interrupted.' : 'AI chat is temporarily unavailable — try again.' });
				}
			} finally {
				controller.close();
			}
		},
		cancel() {
			// Client disconnect — LangChain already received the abort signal via
			// `signal`, so upstream generation winds down on its own.
		}
	});

	return new Response(sse, {
		headers: {
			'Content-Type': 'text/event-stream; charset=utf-8',
			'Cache-Control': 'no-cache, no-transform',
			'X-Accel-Buffering': 'no'
		}
	});
};
