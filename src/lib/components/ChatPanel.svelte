<script lang="ts">
	import { tick } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { Textarea } from '$lib/components/ui/textarea';
	import { Avatar, AvatarFallback } from '$lib/components/ui/avatar';
	import ScrollArea from '$lib/components/ui/scroll-area/scroll-area.svelte';
	import ChatMarkdown from '$lib/components/ChatMarkdown.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { t } from '$lib/i18n';
	import { chatHistoryVersion, historyKey } from '$lib/chat/chat-store';
	import SendIcon from '@lucide/svelte/icons/send';
	import SquareIcon from '@lucide/svelte/icons/square';
	import ThumbsUpIcon from '@lucide/svelte/icons/thumbs-up';
	import ThumbsDownIcon from '@lucide/svelte/icons/thumbs-down';
	import CrownIcon from '@lucide/svelte/icons/crown';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';

	/**
	 * The chat engine (streaming, quick replies, rating, localStorage history,
	 * quota 429 handling) — presentation-agnostic so the floating widget (and
	 * any future surface) renders it inside its own shell. The widget shell
	 * owns the header (title / remaining badge / new-chat / close); this
	 * component is the transcript + composer.
	 */
	interface ChatMessage {
		id: string;
		role: 'user' | 'assistant';
		content: string;
		rating?: 'up' | 'down';
	}

	interface Props {
		/** Reports quota state up to the shell (undefined=unknown, null=unlimited, n=left today). */
		onquota?: (remaining: number | null | undefined) => void;
		/** Fired when the daily quota is exhausted (429) — the shell swaps to the upgrade takeover. */
		onexhausted?: (info: { message: string; resetAt?: string }) => void;
		/** Fired when the lifetime ฿ budget is exhausted (402) — the shell swaps to the budget card. */
		onbudget?: (info: { spentThb: number; budgetThb: number }) => void;
	}

	let { onquota, onexhausted, onbudget }: Props = $props();

	const HISTORY_CAP = 50;
	const API_HISTORY = 12; // matches the route's zod cap

	const auth = useAuth();

	let messages = $state<ChatMessage[]>([]);
	let input = $state('');
	let streaming = $state(false);
	let error = $state<string | null>(null);
	let quotaBlocked = $state(false);
	/** undefined = not known yet; null = unlimited; n = remaining today. */
	let remaining = $state<number | null | undefined>(undefined);
	/** Set when the whole fallback chain was throttled (503 ai_busy) — shows the retry card. */
	let aiBusy = $state(false);
	/** Draft of the last failed send — the retry button resends it verbatim. */
	let lastFailed = $state<string | null>(null);
	let scrollRoot = $state<HTMLDivElement | null>(null);

	let loadedFor: string | null = null;
	let abortCtl: AbortController | null = null;

	// Burst cooldown (seconds) — client feel for the server's 10/min gate,
	// plus a gentle 6s gap after every send so the composer can't be spammed.
	let cooldown = $state(0);
	let cooldownTimer: ReturnType<typeof setInterval> | null = null;

	function startCooldown(sec: number) {
		cooldown = Math.max(1, Math.round(sec));
		if (cooldownTimer) clearInterval(cooldownTimer);
		cooldownTimer = setInterval(() => {
			cooldown = cooldown - 1;
			if (cooldown <= 0) {
				if (cooldownTimer) clearInterval(cooldownTimer);
				cooldownTimer = null;
				cooldown = 0;
			}
		}, 1000);
	}

	// Report quota changes up to the shell (FAB badge / header badge).
	$effect(() => {
		onquota?.(remaining);
	});

	// Restore history once the auth state resolves (client only).
	$effect(() => {
		const uid = auth.userId;
		if (!uid || loadedFor) return;
		loadedFor = uid;
		try {
			const raw = localStorage.getItem(historyKey(uid));
			if (raw) {
				const parsed = JSON.parse(raw) as ChatMessage[];
				if (Array.isArray(parsed)) messages = parsed.slice(-HISTORY_CAP);
			}
		} catch {
			/* corrupted cache — start fresh */
		}
	});

	// History wiped from anywhere (Settings "Clear history", fresh-each-open)
	// → drop the in-memory transcript too. The initial 0 never resets.
	let seenVersion = 0;
	$effect(() => {
		const v = $chatHistoryVersion;
		if (v === seenVersion) return;
		seenVersion = v;
		if (v === 0) return;
		messages = [];
		error = null;
		quotaBlocked = false;
		input = '';
		remaining = undefined;
	});

	function persist() {
		const uid = auth.userId;
		if (!uid) return;
		try {
			localStorage.setItem(historyKey(uid), JSON.stringify(messages.slice(-HISTORY_CAP)));
		} catch {
			/* storage full/blocked — non-fatal */
		}
	}

	function newChat() {
		if (streaming) abortCtl?.abort();
		messages = [];
		error = null;
		persist();
	}

	function rate(id: string, value: 'up' | 'down') {
		const m = messages.find((x) => x.id === id);
		if (!m) return;
		m.rating = m.rating === value ? undefined : value;
		messages = messages;
		persist();
	}

	// Auto-scroll to the newest content while messages grow/stream.
	$effect(() => {
		const count = messages.length;
		const len = messages[count - 1]?.content.length ?? 0;
		void len;
		if (count === 0) return;
		void tick().then(() => {
			const vp = scrollRoot?.querySelector('[data-slot="scroll-area-viewport"]') as HTMLElement | null;
			if (vp) vp.scrollTop = vp.scrollHeight;
		});
	});

	async function send(text: string) {
		const content = text.trim();
		if (!content || streaming || quotaBlocked || cooldown > 0) return;
		error = null;
		aiBusy = false;
		lastFailed = content;

		const userMsg: ChatMessage = { id: crypto.randomUUID(), role: 'user', content };
		const aiMsg: ChatMessage = { id: crypto.randomUUID(), role: 'assistant', content: '' };
		messages = [...messages, userMsg, aiMsg];
		const ai = messages[messages.length - 1]; // proxy — mutate this, not aiMsg
		input = '';
		streaming = true;
		const ctrl = new AbortController();
		abortCtl = ctrl;

		const dropPlaceholder = () => {
			messages = messages.filter((m) => m.id !== aiMsg.id);
		};

		try {
			const res = await fetch('/api/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					messages: messages
						.filter((m) => m.id !== aiMsg.id)
						.slice(-API_HISTORY)
						.map((m) => ({ role: m.role, content: m.content }))
				}),
				signal: ctrl.signal
			});

			if (res.status === 503) {
				const d = (await res.json().catch(() => ({}))) as { type?: string };
				messages = messages.filter((m) => m.id !== userMsg.id && m.id !== aiMsg.id);
				input = content; // give the draft back — retry resends it verbatim
				if (d.type === 'ai_busy') {
					aiBusy = true;
					error = $t('chat.aiBusy.title');
				} else {
					error = $t('chat.errorGeneric');
				}
				return;
			}
			if (res.status === 429) {
				const d = (await res.json().catch(() => ({}))) as {
					type?: string;
					error?: string;
					retryAfterSec?: number;
					resetAt?: string;
				};
				messages = messages.filter((m) => m.id !== userMsg.id && m.id !== aiMsg.id);
				input = content; // give the draft back
				if (d.type === 'rate') {
					// Burst throttle — inline countdown, NOT the pricing takeover.
					error = $t('chat.rate.tooFast', { n: d.retryAfterSec ?? 60 });
					startCooldown(d.retryAfterSec ?? 60);
				} else {
					error = d.error ?? $t('chat.quotaExhausted');
					quotaBlocked = true;
					remaining = 0;
					onexhausted?.({ message: d.error ?? error, resetAt: d.resetAt });
				}
				return;
			}
			if (res.status === 402) {
				const d = (await res.json().catch(() => ({}))) as { spentThb?: number; budgetThb?: number };
				messages = messages.filter((m) => m.id !== userMsg.id && m.id !== aiMsg.id);
				input = content;
				quotaBlocked = true;
				remaining = 0;
				onbudget?.({ spentThb: d.spentThb ?? 0, budgetThb: d.budgetThb ?? 0 });
				return;
			}
			if (!res.ok || !res.body) {
				dropPlaceholder();
				error = $t('chat.errorGeneric');
				return;
			}

			const reader = res.body.getReader();
			const decoder = new TextDecoder();
			let buffer = '';
			for (;;) {
				const { done, value } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				const frames = buffer.split('\n\n');
				buffer = frames.pop() ?? '';
				for (const frame of frames) {
					const line = frame.trim();
					if (!line.startsWith('data:')) continue;
					let evt: { delta?: string; done?: boolean; remaining?: number | null; error?: string };
					try {
						evt = JSON.parse(line.slice(5).trim());
					} catch {
						continue;
					}
					if (evt.delta) ai.content += evt.delta;
					if (evt.done) {
						remaining = evt.remaining ?? null;
						lastFailed = null;
					}
					if (evt.error) {
						error = evt.error;
						if (!ai.content) dropPlaceholder();
					}
				}
			}
		} catch (e) {
			const aborted = e instanceof Error && e.name === 'AbortError';
			if (!aborted) {
				error = $t('chat.errorGeneric');
				if (!ai.content) dropPlaceholder();
			}
			// aborted: keep the partial answer
		} finally {
			streaming = false;
			abortCtl = null;
			if (cooldown === 0) startCooldown(6); // anti-spam gap after every exchange
			persist();
		}
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			void send(input);
		}
	}

	const quickReplies = $derived([
		$t('chat.quick.portfolio'),
		$t('chat.quick.symbol'),
		$t('chat.quick.sector')
	]);
</script>

<div class="flex min-h-0 flex-1 flex-col">
	<ScrollArea bind:ref={scrollRoot} class="min-h-0 flex-1">
		<div class="space-y-3 p-3">
			{#if messages.length === 0}
				<div class="flex flex-col items-center justify-center gap-2 py-10 text-center">
					<img src="/logo-square.png" alt="" class="size-11 rounded-xl border bg-card object-contain p-1" />
					<p class="text-sm font-medium">{$t('chat.empty.title')}</p>
					<p class="max-w-[280px] text-xs text-muted-foreground">{$t('chat.empty.body')}</p>
				</div>
			{/if}

			{#each messages as m (m.id)}
				<div class="flex gap-2 {m.role === 'user' ? 'justify-end' : 'justify-start'}">
					{#if m.role === 'assistant'}
						<img src="/logo-square.png" alt="" class="size-7 shrink-0 rounded-full border bg-card object-contain p-0.5" />
					{/if}
					<div class="max-w-[82%] space-y-1">
						<div
							class="rounded-2xl px-3 py-2 text-sm {m.role === 'user'
								? 'rounded-br-sm bg-primary text-primary-foreground whitespace-pre-wrap'
								: 'rounded-bl-sm bg-muted'}"
						>
							{#if m.role === 'assistant'}
								<ChatMarkdown text={m.content} />
							{:else}
								{m.content}
							{/if}
							{#if streaming && m.id === messages[messages.length - 1]?.id && !m.content}<span
									class="inline-flex gap-1 py-1.5 align-middle"
								>
									<span class="size-1.5 animate-bounce rounded-full bg-muted-foreground/60"></span>
									<span class="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:150ms]"></span>
									<span class="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:300ms]"></span>
								</span>{/if}
						</div>
						{#if m.role === 'assistant' && m.content && !streaming}
							<div class="flex items-center gap-0.5 pl-1">
								<span class="mr-1 text-[10px] text-muted-foreground">{$t('chat.rateHelpful')}</span>
								<Button
									variant="ghost"
									size="icon"
									class="size-5"
									title={$t('chat.rate.up')}
									onclick={() => rate(m.id, 'up')}
								>
									<ThumbsUpIcon class="size-3 {m.rating === 'up' ? 'text-primary' : 'text-muted-foreground'}" />
								</Button>
								<Button
									variant="ghost"
									size="icon"
									class="size-5"
									title={$t('chat.rate.down')}
									onclick={() => rate(m.id, 'down')}
								>
									<ThumbsDownIcon class="size-3 {m.rating === 'down' ? 'text-destructive' : 'text-muted-foreground'}"
									/>
								</Button>
							</div>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	</ScrollArea>

	{#if aiBusy && lastFailed !== null}
		<div class="mx-3 mb-2 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-600 dark:text-amber-400">
			<CircleAlertIcon class="size-3.5 shrink-0" />
			<span class="flex-1">{error}</span>
			<Button
				variant="outline"
				size="sm"
				class="h-6 rounded-full px-2.5 text-[11px]"
				onclick={() => {
					const draft = lastFailed;
					aiBusy = false;
					lastFailed = null;
					if (draft) void send(draft);
				}}
			>
				{$t('chat.aiBusy.retry')}
			</Button>
		</div>
	{/if}

	{#if error && !aiBusy}
		<div class="mx-3 mb-2 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
			<CircleAlertIcon class="size-3.5 shrink-0" />
			<span class="flex-1">{error}</span>
			{#if quotaBlocked}
				<a href="/pricing" class="flex items-center gap-1 font-medium underline underline-offset-2">
					<CrownIcon class="size-3" />{$t('chat.upgrade')}
				</a>
			{/if}
		</div>
	{/if}

	{#if messages.length === 0 && !quotaBlocked && !streaming}
		<div class="flex flex-wrap gap-1.5 px-3 pb-2">
			{#each quickReplies as q (q)}
				<Button variant="outline" size="sm" class="h-7 rounded-full px-2.5 text-xs" disabled={cooldown > 0} onclick={() => send(q)}>{q}</Button>
			{/each}
		</div>
	{/if}

	<div class="flex items-end gap-1.5 border-t p-2.5">
		<Textarea
			bind:value={input}
			onkeydown={onKeydown}
			rows={1}
			placeholder={cooldown > 0 ? $t('chat.rate.tooFast', { n: cooldown }) : $t('chat.placeholder')}
			class="max-h-28 min-h-10 flex-1 resize-none field-sizing-content text-sm"
			disabled={quotaBlocked || cooldown > 0}
		></Textarea>
		{#if streaming}
			<Button variant="destructive" size="icon" class="size-10 shrink-0" onclick={() => abortCtl?.abort()} title={$t('chat.stop')}>
				<SquareIcon class="size-4" />
			</Button>
		{:else}
			<Button
				size="icon"
				class="size-10 shrink-0"
				onclick={() => send(input)}
				disabled={!input.trim() || quotaBlocked || cooldown > 0}
				title={cooldown > 0 ? $t('chat.rate.tooFast', { n: cooldown }) : $t('chat.send')}
			>
				{#if cooldown > 0}
					<span class="text-xs font-semibold">{cooldown}</span>
				{:else}
					<SendIcon class="size-4" />
				{/if}
			</Button>
		{/if}
	</div>

	<p class="pb-1.5 text-center text-[10px] text-muted-foreground">{$t('chat.disclaimer')}</p>
</div>
