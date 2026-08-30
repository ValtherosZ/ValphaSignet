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
	if (!userId) return Response.json({ error: 'forbidden' }, { status: 403 });

	const { aiGatewayConfigured, buildChatModel, buildSystemPrompt } = await import('$lib/server/chat');
	if (!aiGatewayConfigured()) {
		return Response.json({ error: 'AI chat is not configured yet — set AI_GATEWAY_API_KEY.' }, { status: 503 });
	}

	// --- Quota gate (before any model tokens are spent) ----------------------
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const { tierLimits, aiQuotaReachedMessage } = await import('$shared/tiers');
	const { claimAiUsage } = await import('$lib/db/ai-usage');

	let status: string;
	try {
		status = await getSubscriptionStatus(userId);
	} catch (e) {
		// DB unreachable — hard-stop rather than silently serving unlimited AI.
		console.error('[chat] tier lookup failed:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'AI chat is temporarily unavailable — try again.' }, { status: 503 });
	}
	const limit = tierLimits(status).aiChat;
	const claim = await claimAiUsage(userId, 'aiChat', limit);
	if (!claim.allowed) {
		const resetAt = new Date(new Date(`${claim.day}T00:00:00Z`).getTime() + 24 * 3600_000).toISOString();
		return Response.json(
			{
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
	const system = await buildSystemPrompt(userId);
	// `event.request.signal` aborts upstream generation when the client
	// disconnects or hits the stop button.
	let stream;
	try {
		stream = await model.stream([{ role: 'system', content: system }, ...parsed.messages], {
			signal: event.request.signal
		});
	} catch (e) {
		console.error('[chat] gateway stream init failed:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'AI chat is temporarily unavailable — try again.' }, { status: 502 });
	}

	const encoder = new TextEncoder();
	const sse = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (obj: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
			let streamed = false;
			try {
				for await (const chunk of stream) {
					const c: unknown = chunk.content;
					const text = typeof c === 'string' ? c : Array.isArray(c) ? c.join('') : '';
					if (text) {
						streamed = true;
						send({ delta: text });
					}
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
