<script lang="ts">
	import type { Notification } from '$lib/db/types';
	import StockLogo from './StockLogo.svelte';
	import Target from '@lucide/svelte/icons/target';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Info from '@lucide/svelte/icons/info';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import Calendar from '@lucide/svelte/icons/calendar';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Mail from '@lucide/svelte/icons/mail';
	import MonitorSmartphone from '@lucide/svelte/icons/monitor-smartphone';
	import X from '@lucide/svelte/icons/x';

	let {
		n,
		time,
		compact = false,
		onclick,
		ondismiss
	}: {
		n: Notification;
		/** Preformatted time string (relative or HH:mm) — the caller owns the format. */
		time?: string;
		/** Dropdown variant: tighter rows, hides the insight clamp at 1 line. */
		compact?: boolean;
		onclick?: (n: Notification) => void;
		/** Hover-dismiss (X) — omit to render a plain card. */
		ondismiss?: (n: Notification) => void;
	} = $props();

	// ── Accent (matches the previous dropdown/page severity logic) ──
	type Accent = { border: string; icon: string; iconEl: typeof Info };
	function accentFor(n: Notification): Accent {
		if (n.type === 'big_move') {
			const isGain = (n.current_value ?? 0) >= 0;
			return {
				border: isGain ? 'border-l-emerald-500' : 'border-l-red-500',
				icon: isGain ? 'text-emerald-500' : 'text-red-500',
				iconEl: isGain ? TrendingUp : TrendingDown
			};
		}
		if (n.type === 'daily_digest')
			return { border: 'border-l-[#FFAA00]', icon: 'text-[#FFAA00]', iconEl: Sparkles };
		if (n.type === 'economic')
			return { border: 'border-l-[#FFAA00]', icon: 'text-[#FFAA00]', iconEl: Calendar };
		const s = (n.severity ?? '').toLowerCase();
		if (s === 'critical' || s === 'danger')
			return { border: 'border-l-red-500', icon: 'text-red-500', iconEl: TriangleAlert };
		if (s === 'warning')
			return { border: 'border-l-amber-500', icon: 'text-amber-500', iconEl: TriangleAlert };
		if (s === 'success' || s === 'healthy')
			return { border: 'border-l-emerald-500', icon: 'text-emerald-500', iconEl: CircleCheck };
		return { border: 'border-l-[#FFAA00]', icon: 'text-[#FFAA00]', iconEl: Info };
	}
	const accent = $derived<Accent>(accentFor(n));
	const Icon = $derived(accent.iconEl);

	// ── Mock-parity fragments (all degrade to hidden pre-migration) ──
	const ruleLabel = $derived.by(() => {
		if (!n.condition) return null;
		const metricLabel = n.metric === 'price' ? 'Price' : n.metric === 'change_percent' ? '% Change' : null;
		// metric is an enum; non-numeric metrics (economic_event etc.) have no
		// "rule" concept — only render the chip for threshold metrics.
		if (!metricLabel) return null;
		return `Rule · ${metricLabel} ${n.condition}`;
	});
	const hasDelta = $derived(
		typeof n.delta_value === 'number' && typeof n.delta_percent === 'number'
	);
	const isGain = $derived((n.delta_value ?? 0) >= 0);
	const insightText = $derived(
		n.insight && n.insight.trim() ? n.insight.trim() : null
	);
	const deliveredChannels = $derived(
		(n.channels ?? []).filter((c) => c === 'line' || c === 'email' || c === 'in_app')
	);

	function fmtVal(v: number): string {
		return Number.isInteger(v) ? String(v) : v.toFixed(2);
	}
	function fmtDelta(v: number, pct: number): string {
		const sign = v >= 0 ? '+' : '';
		return `${sign}${v.toFixed(2)} (${sign}${pct.toFixed(2)}%)`;
	}
</script>

{#snippet deliveryTag()}
	{#if deliveredChannels.length > 0}
		<span class="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-muted-foreground/70">
			{#each deliveredChannels as ch (ch)}
				{#if ch === 'line'}
					<span class="inline-flex items-center gap-1">
						<MessageSquare class="size-3" /> LINE
					</span>
				{:else if ch === 'email'}
					<span class="inline-flex items-center gap-1">
						<Mail class="size-3" /> Email
					</span>
				{:else if ch === 'in_app'}
					<span class="inline-flex items-center gap-1">
						<MonitorSmartphone class="size-3" /> In-app
					</span>
				{/if}
			{/each}
		</span>
	{/if}
{/snippet}

<div class="group relative">
	<button
		type="button"
		class="group/card w-full cursor-pointer rounded-md border-l-[3px] {accent.border} bg-card px-2.5
			{compact ? 'py-2' : 'py-3'} text-left transition-colors hover:bg-accent"
		onclick={() => onclick?.(n)}
	>
	<!-- Row 1: rule chip (mock: "Rule armed · Last ≥ 178.00") + time -->
	<div class="flex items-center justify-between gap-2">
		<span class="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
			<Target class="size-3 shrink-0 text-[#FFAA00]" />
			<span class="num truncate">{ruleLabel ?? n.title}</span>
		</span>
		{#if time}
			<span class="num shrink-0 text-[10px] text-muted-foreground/60">{time}</span>
		{/if}
	</div>

	<!-- Row 2: symbol · price · delta (mock: "NVDA 178.42 +7.21 (+4.21%)") -->
	<div class="mt-1.5 flex items-baseline justify-between gap-3">
		<span class="flex items-center gap-1.5 truncate text-sm font-semibold">
			<StockLogo symbol={n.symbol} size={compact ? 'xs' : 'sm'} />
			<Icon class="size-4 shrink-0 {accent.icon}" />
			{n.symbol}
		</span>
		<span class="flex items-baseline gap-2">
			{#if n.current_value !== null}
				<span class="num text-sm font-semibold">{fmtVal(n.current_value)}</span>
			{/if}
			{#if hasDelta}
				<span class="num text-xs font-medium {isGain ? 'text-emerald-500' : 'text-red-500'}">
					{fmtDelta(n.delta_value!, n.delta_percent!)}
				</span>
			{/if}
		</span>
	</div>

	<!-- Row 3: message (falls back for everything pre-017) -->
	{#if !ruleLabel || !hasDelta}
		<p class="mt-1 line-clamp-{compact ? 1 : 2} text-[11px] leading-relaxed text-muted-foreground">
			{n.message}
		</p>
	{/if}

	<!-- Row 4: AI insight (mock: "Likely: ASML guided Q3 above consensus…") -->
	{#if insightText}
		<p class="mt-1.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
			<Sparkles class="mt-0.5 size-3 shrink-0 text-teal-500" />
			<span class="line-clamp-{compact ? 1 : 2}"><span class="font-medium text-foreground">Likely:</span> {insightText}</span>
		</p>
	{/if}

	{@render deliveryTag()}
	</button>

	{#if ondismiss}
		<!-- Hover-dismiss: revealed on hover (desktop) / always (touch), focusable. -->
		<button
			type="button"
			class="absolute top-1.5 right-1.5 z-10 rounded-md bg-background/80 p-1
				text-muted-foreground/70 opacity-0 backdrop-blur-sm transition-opacity
				hover:bg-destructive/10 hover:text-foreground
				focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
			aria-label="Dismiss notification"
			title="Dismiss"
			onclick={(e) => {
				e.stopPropagation();
				ondismiss(n);
			}}
		>
			<X class="size-3.5" aria-hidden="true" />
		</button>
	{/if}
</div>
