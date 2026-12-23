<script lang="ts">
	import { fade, fly } from 'svelte/transition';
	import { untrack } from 'svelte';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { t } from '$lib/i18n';
	import { readChatPrefs, clearChatHistory, chatHistoryVersion } from '$lib/chat/chat-store';
	import XIcon from '@lucide/svelte/icons/x';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import CrownIcon from '@lucide/svelte/icons/crown';
	import { goto } from '$app/navigation';

	/**
	 * Floating AI Chat widget — draggable circular FAB + anchored panel,
	 * mounted once in the (app) layout so it exists on every page.
	 *
	 * Drag: pointer capture on the FAB; <6px movement = click (toggle), more =
	 * drag (viewport-clamped, FREE placement — stays wherever it is dropped,
	 * even while the panel is open; the panel re-anchors beside it live).
	 * Position persists per user in localStorage and is re-clamped on resize.
	 */
	const SIZE = 56; // size-14
	const EDGE = 12; // min distance from viewport edge
	const PANEL_W = 380;
	const PANEL_GAP = 12;

	const auth = useAuth();

	let open = $state(false);
	// Loaded on first open. The panel brings in the markdown renderer, and as
	// a static import that was in every page's bundle although most visits
	// never open the chat.
	let panelModule: Promise<typeof import('$lib/components/ChatPanel.svelte')> | null = null;
	function loadPanel(): Promise<typeof import('$lib/components/ChatPanel.svelte')> {
		panelModule ??= import('$lib/components/ChatPanel.svelte');
		return panelModule;
	}
	/** null = never dragged → default bottom-right via CSS. */
	let pos = $state<{ x: number; y: number } | null>(null);
	let dragging = $state(false);
	let dragMoved = $state(false);
	let remaining = $state<number | null | undefined>(undefined);
	/** Set on 429 — the panel body swaps to the upgrade takeover until closed. */
	let exhausted = $state<{ message: string; resetAt?: string } | null>(null);
	/** Set on 402 — lifetime ฿ budget exhausted; shows the budget card (no reset promise). */
	let budget = $state<{ spentThb: number; budgetThb: number } | null>(null);

	let vw = $state(0);
	let vh = $state(0);

	let dragStart = { px: 0, py: 0, x: 0, y: 0 };
	let posLoadedFor: string | null = null;

	function defaultPos(): { x: number; y: number } {
		return { x: window.innerWidth - SIZE - 24, y: window.innerHeight - SIZE - 24 };
	}

	function clamp(p: { x: number; y: number }): { x: number; y: number } {
		const maxX = Math.max(EDGE, window.innerWidth - SIZE - EDGE);
		const maxY = Math.max(EDGE, window.innerHeight - SIZE - EDGE);
		return { x: Math.min(Math.max(EDGE, p.x), maxX), y: Math.min(Math.max(EDGE, p.y), maxY) };
	}

	// Restore saved position once auth resolves.
	$effect(() => {
		const uid = auth.userId;
		if (!uid || posLoadedFor || !browserPosReady()) return;
		posLoadedFor = uid;
		try {
			const raw = localStorage.getItem(`vsl-chat-pos-${uid}`);
			if (raw) {
				const p = JSON.parse(raw) as { x: number; y: number };
				if (typeof p?.x === 'number' && typeof p?.y === 'number') pos = clamp(p);
			}
		} catch {
			/* corrupted position — default */
		}
	});

	function browserPosReady(): boolean {
		return typeof window !== 'undefined' && window.innerWidth > 0;
	}

	// Re-clamp on resize so the bubble can never end up off-screen.
	// `pos` is read untracked — this effect would otherwise read+write the same
	// $state into an infinite loop (clamp() always returns a fresh object,
	// which re-triggers the effect). Assigning only when a coordinate actually
	// changed keeps it converging.
	$effect(() => {
		void vw;
		void vh;
		if (vw <= 0 || vh <= 0) return;
		const p = untrack(() => pos);
		if (!p) return;
		const c = clamp(p);
		if (c.x !== p.x || c.y !== p.y) pos = c;
	});

	function onPointerDown(e: PointerEvent) {
		// Drag works whether the panel is open or closed — a <6px movement is
		// still a click (toggles the panel), anything more moves the FAB.
		if (!pos) pos = defaultPos();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		dragStart = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
		dragging = true;
		dragMoved = false;
	}

	function onPointerMove(e: PointerEvent) {
		if (!dragging || !pos) return;
		const dx = e.clientX - dragStart.px;
		const dy = e.clientY - dragStart.py;
		if (Math.abs(dx) > 6 || Math.abs(dy) > 6) dragMoved = true;
		if (dragMoved) pos = clamp({ x: dragStart.x + dx, y: dragStart.y + dy });
	}

	function onPointerUp() {
		if (!dragging) return;
		dragging = false;
		if (!pos) return;
		if (dragMoved) {
			// Free placement: stay exactly where dropped (on-screen clamp only).
			pos = clamp({ x: pos.x, y: pos.y });
			const uid = auth.userId;
			if (uid) {
				try {
					localStorage.setItem(`vsl-chat-pos-${uid}`, JSON.stringify(pos));
				} catch {
					/* non-fatal */
				}
			}
		} else {
			toggleOpen();
		}
	}

	function toggleOpen() {
		if (open) {
			open = false;
			return;
		}
		if (!pos) pos = defaultPos();
		// Re-arm the takeovers — they only show again on the next 402/429.
		exhausted = null;
		budget = null;
		// "Start a new chat every time" preference → wipe the transcript on open.
		if (readChatPrefs(auth.userId).freshEachOpen) chatHistoryVersion.update((v) => v + 1);
		open = true;
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open) open = false;
	}

	// Panel anchor: beside the FAB, flipping left/right + above/below to fit.
	const panelStyle = $derived.by(() => {
		if (!open || !pos || vw === 0) return '';
		if (vw < 640) return ''; // mobile: full-width bottom sheet via classes
		const w = Math.min(PANEL_W, vw - 24);
		const h = Math.min(vh * 0.7, 600);
		const fitsRight = pos.x + SIZE + PANEL_GAP + w <= vw - EDGE;
		const left = fitsRight ? pos.x + SIZE + PANEL_GAP : Math.max(EDGE, pos.x - w - PANEL_GAP);
		const top = Math.min(Math.max(EDGE, pos.y), Math.max(EDGE, vh - h - EDGE));
		return `left:${left}px;top:${top}px;width:${w}px;height:${Math.round(h)}px`;
	});

	const badgeVisible = $derived(typeof remaining === 'number' && (remaining as number) <= 2);
</script>

<svelte:window bind:innerWidth={vw} bind:innerHeight={vh} onkeydown={onKeydown} />

{#if open}
	<!-- click-catcher: any click outside the panel/FAB closes -->
	<div class="fixed inset-0 z-40" transition:fade={{ duration: 120 }} onclick={() => (open = false)} aria-hidden="true"></div>

	<div
		transition:fly={{ y: 16, duration: 160 }}
		class="fixed z-50 flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xl
			inset-x-3 bottom-3 h-[70dvh] max-h-[600px]
			sm:inset-auto sm:bottom-auto"
		style={panelStyle}
		role="dialog"
		aria-label={$t('chat.title')}
	>
		<div class="flex items-center gap-2 border-b p-2.5">
			<img src="/logo-square.png" alt="" class="size-8 shrink-0 rounded-full object-cover" />
			<div class="min-w-0 flex-1">
				<p class="truncate text-sm font-semibold leading-tight">{$t('chat.title')}</p>
				<p class="truncate text-[11px] text-muted-foreground">{$t('chat.subtitle')}</p>
			</div>
			{#if remaining === null}
				<Badge variant="secondary" class="shrink-0 text-[10px]">{$t('chat.unlimited')}</Badge>
			{:else if remaining !== undefined}
				<Badge variant={remaining === 0 ? 'destructive' : 'secondary'} class="shrink-0 text-[10px]">
					{$t('chat.leftToday', { n: remaining })}
				</Badge>
			{/if}
			<Button
				variant="ghost"
				size="icon"
				class="size-8 shrink-0"
				title={$t('chat.newChat')}
				onclick={() => clearChatHistory(auth.userId)}
			>
				<RotateCcwIcon class="size-4" />
			</Button>
			<Button variant="ghost" size="icon" class="size-8 shrink-0" title={$t('chat.stop')} onclick={() => (open = false)}>
				<XIcon class="size-4" />
			</Button>
		</div>
		{#if budget}
			<!-- Lifetime ฿ budget exhausted — upsell card (NO reset promise) -->
			<div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
				<div class="flex size-12 items-center justify-center rounded-full bg-destructive/10">
					<CrownIcon class="size-6 text-destructive" />
				</div>
				<p class="font-semibold">{$t('chat.budget.title')}</p>
				<p class="text-2xl font-bold tracking-tight">฿{budget.spentThb.toFixed(2)}<span class="text-base font-normal text-muted-foreground"> / ฿{budget.budgetThb.toFixed(2)}</span></p>
				<p class="text-sm text-muted-foreground">{$t('chat.budget.body')}</p>
				<Button
					class="mt-1 w-full rounded-full"
					onclick={() => {
						budget = null;
						open = false;
						void goto('/pricing');
					}}
				>
					<CrownIcon class="size-4" />{$t('chat.upgrade')}
				</Button>
				<button class="text-xs text-muted-foreground underline underline-offset-2" onclick={() => (open = false)}>
					{$t('chat.limit.later')}
				</button>
			</div>
		{:else if exhausted}
			<!-- Daily limit reached — upsell takeover -->
			<div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
				<div class="flex size-12 items-center justify-center rounded-full bg-destructive/10">
					<CrownIcon class="size-6 text-destructive" />
				</div>
				<p class="font-semibold">{$t('chat.limit.title')}</p>
				<p class="text-sm text-muted-foreground">{exhausted.message}</p>
				{#if exhausted.resetAt}
					<p class="text-xs text-muted-foreground">
						{$t('chat.limit.reset', { time: new Date(exhausted.resetAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}
					</p>
				{/if}
				<Button
					class="mt-1 w-full rounded-full"
					onclick={() => {
						exhausted = null;
						open = false;
						void goto('/pricing');
					}}
				>
					<CrownIcon class="size-4" />{$t('chat.upgrade')}
				</Button>
				<button class="text-xs text-muted-foreground underline underline-offset-2" onclick={() => (open = false)}>
					{$t('chat.limit.later')}
				</button>
			</div>
		{:else}
			{#await loadPanel()}
				<!-- The first open only: the panel and its markdown library load here. -->
			{:then { default: ChatPanel }}
				<ChatPanel
					onquota={(r) => (remaining = r)}
					onexhausted={(info) => (exhausted = info)}
					onbudget={(info) => (budget = info)}
				/>
			{/await}
		{/if}
	</div>
{/if}

<!-- Draggable circular FAB -->
<button
	type="button"
	class="fixed z-50 flex touch-none select-none items-center justify-center overflow-hidden rounded-full border bg-card shadow-lg transition-shadow hover:shadow-xl {dragging
		? 'cursor-grabbing'
		: 'cursor-grab'} {open ? 'rotate-90' : 'hover:scale-105'}"
	class:transition-all={!dragging}
	class:size-14={!pos}
	style={pos ? `left:${pos.x}px;top:${pos.y}px;width:${SIZE}px;height:${SIZE}px` : ''}
	onpointerdown={onPointerDown}
	onpointermove={onPointerMove}
	onpointerup={onPointerUp}
	onpointercancel={onPointerUp}
	aria-label={$t(open ? 'chat.stop' : 'chat.title')}
>
	{#if open}
		<XIcon class="size-6 text-foreground" />
	{:else}
		<img src="/logo-square.png" alt="" class="size-[62%] object-contain" />
	{/if}
	{#if badgeVisible && !open}
		<span class="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white shadow">
			{remaining}
		</span>
	{/if}
</button>
