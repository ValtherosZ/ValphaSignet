<script lang="ts">
	import { tick } from 'svelte';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { Textarea } from '$lib/components/ui/textarea';
	import { Avatar, AvatarFallback } from '$lib/components/ui/avatar';
	import ScrollArea from '$lib/components/ui/scroll-area/scroll-area.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { t } from '$lib/i18n';
	import SendIcon from '@lucide/svelte/icons/send';
	import SquareIcon from '@lucide/svelte/icons/square';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import ThumbsUpIcon from '@lucide/svelte/icons/thumbs-up';
	import ThumbsDownIcon from '@lucide/svelte/icons/thumbs-down';
	import SparklesIcon from '@lucide/svelte/icons/sparkles';
	import CrownIcon from '@lucide/svelte/icons/crown';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';

	/**
	 * AI Chat — Chat-4-style Svelte port (transcript, quick replies, per-message
	 * rating). No attachments: ling-3.0-flash-fin is text-only. History persists
	 * per user in localStorage (survives restarts; quota itself is server-side).
	 */
	interface ChatMessage {
		id: string;
		role: 'user' | 'assistant';
		content: string;
		rating?: 'up' | 'down';
	}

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
	let scrollRoot = $state<HTMLDivElement | null>(null);

	let loadedFor: string | null = null;
	let abortCtl: AbortController | null = null;

	const storageKey = (uid: string) => `vsl-chat-${uid}`;

	// Restore history once the auth state resolves (client only).
	$effect(() => {
		const uid = auth.userId;
		if (!uid || loadedFor) return;
		loadedFor = uid;
		try {
			const raw = localStorage.getItem(storageKey(uid));
			if (raw) {
				const parsed = JSON.parse(raw) as ChatMessage[];
				if (Array.isArray(parsed)) messages = parsed.slice(-HISTORY_CAP);
			}
		} catch {
			/* corrupted cache — start fresh */
		}
	});

	function persist() {
		const uid = auth.userId;
		if (!uid) return;
		try {
			localStorage.setItem(storageKey(uid), JSON.stringify(messages.slice(-HISTORY_CAP)));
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
		if (!content || streaming || quotaBlocked) return;
		error = null;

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

			if (res.status === 429) {
				const d = (await res.json().catch(() => ({}))) as { error?: string };
				messages = messages.filter((m) => m.id !== userMsg.id && m.id !== aiMsg.id);
				input = content; // give the draft back
				error = d.error ?? $t('chat.quotaExhausted');
				quotaBlocked = true;
				remaining = 0;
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

<div class="space-y-6">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<div>
			<h1 class="text-2xl font-semibold">{$t('chat.title')}</h1>
			<p class="text-sm text-muted-foreground">{$t('chat.subtitle')}</p>
		</div>
		<div class="flex items-center gap-2">
			{#if remaining === null}
				<Badge variant="secondary" class="gap-1"><SparklesIcon class="size-3" />{$t('chat.unlimited')}</Badge>
			{:else if remaining !== undefined}
				<Badge variant={remaining === 0 ? 'destructive' : 'secondary'}>
					{$t('chat.leftToday', { n: remaining })}
				</Badge>
			{/if}
			{#if messages.length > 0}
				<Button variant="outline" size="sm" onclick={newChat}>
					<RotateCcwIcon class="size-4" />{$t('chat.newChat')}
				</Button>
			{/if}
		</div>
	</div>

	<Card class="flex h-[calc(100vh-230px)] min-h-[480px] flex-col gap-0 py-0">
		<CardContent class="flex min-h-0 flex-1 flex-col p-0">
			<ScrollArea bind:ref={scrollRoot} class="min-h-0 flex-1">
				<div class="space-y-4 p-4">
					{#if messages.length === 0}
						<div class="flex h-full flex-col items-center justify-center gap-2 py-16 text-center">
							<div class="flex size-12 items-center justify-center rounded-full bg-primary/10">
								<SparklesIcon class="size-6 text-primary" />
							</div>
							<p class="font-medium">{$t('chat.empty.title')}</p>
							<p class="max-w-sm text-sm text-muted-foreground">{$t('chat.empty.body')}</p>
						</div>
					{/if}

					{#each messages as m (m.id)}
						<div class="flex gap-3 {m.role === 'user' ? 'justify-end' : 'justify-start'}">
							{#if m.role === 'assistant'}
								<Avatar class="size-8 shrink-0 border">
									<AvatarFallback class="bg-primary/10"><SparklesIcon class="size-4 text-primary" /></AvatarFallback>
								</Avatar>
							{/if}
							<div class="max-w-[80%] space-y-1">
								<div
									class="rounded-2xl px-4 py-2.5 text-sm whitespace-pre-wrap {m.role === 'user'
										? 'rounded-br-sm bg-primary text-primary-foreground'
										: 'rounded-bl-sm bg-muted'}"
								>
									{m.content}{#if streaming && m.id === messages[messages.length - 1]?.id && !m.content}<span
											class="inline-flex gap-1 py-2 align-middle"
										>
											<span class="size-1.5 animate-bounce rounded-full bg-muted-foreground/60"></span>
											<span class="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:150ms]"></span>
											<span class="size-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:300ms]"></span>
										</span>{/if}
								</div>
								{#if m.role === 'assistant' && m.content && !streaming}
									<div class="flex items-center gap-1 pl-1">
										<span class="mr-1 text-xs text-muted-foreground">{$t('chat.rateHelpful')}</span>
										<Button
											variant="ghost"
											size="icon"
											class="size-6"
											title={$t('chat.rate.up')}
											onclick={() => rate(m.id, 'up')}
										>
											<ThumbsUpIcon class="size-3.5 {m.rating === 'up' ? 'text-primary' : 'text-muted-foreground'}" />
										</Button>
										<Button
											variant="ghost"
											size="icon"
											class="size-6"
											title={$t('chat.rate.down')}
											onclick={() => rate(m.id, 'down')}
										>
											<ThumbsDownIcon class="size-3.5 {m.rating === 'down' ? 'text-destructive' : 'text-muted-foreground'}"
											/>
										</Button>
									</div>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			</ScrollArea>

			{#if error}
				<div class="mx-4 mb-2 flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
					<CircleAlertIcon class="size-4 shrink-0" />
					<span class="flex-1">{error}</span>
					{#if quotaBlocked}
						<a href="/pricing" class="flex items-center gap-1 font-medium underline underline-offset-2">
							<CrownIcon class="size-3.5" />{$t('chat.upgrade')}
						</a>
					{/if}
				</div>
			{/if}

			{#if messages.length === 0 && !quotaBlocked && !streaming}
				<div class="flex flex-wrap gap-2 px-4 pb-2">
					{#each quickReplies as q (q)}
						<Button variant="outline" size="sm" class="rounded-full" onclick={() => send(q)}>{q}</Button>
					{/each}
				</div>
			{/if}

			<div class="flex items-end gap-2 border-t p-3">
				<Textarea
					bind:value={input}
					onkeydown={onKeydown}
					rows={1}
					placeholder={$t('chat.placeholder')}
					class="max-h-40 min-h-11 flex-1 resize-none field-sizing-content"
					disabled={quotaBlocked}
				></Textarea>
				{#if streaming}
					<Button variant="destructive" size="icon" class="size-11 shrink-0" onclick={() => abortCtl?.abort()} title={$t('chat.stop')}>
						<SquareIcon class="size-4" />
					</Button>
				{:else}
					<Button size="icon" class="size-11 shrink-0" onclick={() => send(input)} disabled={!input.trim() || quotaBlocked} title={$t('chat.send')}>
						<SendIcon class="size-4" />
					</Button>
				{/if}
			</div>
		</CardContent>
	</Card>

	<p class="text-center text-xs text-muted-foreground">{$t('chat.disclaimer')}</p>
</div>
