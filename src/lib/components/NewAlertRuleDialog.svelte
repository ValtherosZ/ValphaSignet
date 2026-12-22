<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import * as Select from '$lib/components/ui/select';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Badge } from '$lib/components/ui/badge';
	import Plus from '@lucide/svelte/icons/plus';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { useAlertRuleMutations, type NewAlertRuleInput } from '$lib/queries/alert-rules.svelte';
	import { useNotificationPreferences } from '$lib/queries/notification-preferences.svelte';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import { INVESTOR_ONLY_ALERT_METRICS } from '$shared/alert-rules';
	import type { AlertMetric, AlertOperator, AlertChannel } from '$lib/db/types';

	let { disabled = false }: { disabled?: boolean } = $props();

	let open = $state(false);

	let symbol = $state('');
	let metric = $state<AlertMetric>('price');
	let operator = $state<AlertOperator>('gt');
	let threshold = $state<number | ''>('');
	let cooldown = $state<number | ''>(60);
	let oneShot = $state(false);
	let channels = $state<Set<AlertChannel>>(new Set<AlertChannel>(['in_app']));
	let submitting = $state(false);
	let error = $state<string | null>(null);

	const mutations = useAlertRuleMutations();
	const notifPrefs = useNotificationPreferences();
	const isLineLinked = $derived(!!notifPrefs.data?.line_user_id);
	const isTelegramLinked = $derived(!!notifPrefs.data?.telegram_chat_id);

	// Symbol choices are scoped to what the user already tracks — watchlist
	// ∪ open positions (stocks AND crypto). Deduped by symbol, sorted.
	const watchlistQ = useWatchlist();
	const portfolioQ = usePortfolio();
	const trackedSymbols = $derived.by(() => {
		const map = new Map<string, string>();
		for (const r of watchlistQ.data ?? []) map.set(r.symbol.toUpperCase(), r.name ?? r.symbol);
		for (const p of portfolioQ.data?.positions ?? []) {
			if (p.is_active) map.set(p.symbol.toUpperCase(), p.name ?? p.symbol);
		}
		return [...map.entries()]
			.map(([symbol, name]) => ({ symbol, name }))
			.sort((a, b) => a.symbol.localeCompare(b.symbol));
	});

	const METRICS: { value: AlertMetric; label: string; hint: string }[] = [
		{ value: 'price', label: 'Price', hint: 'Last trade price ($)' },
		{ value: 'change_percent', label: 'Day Change %', hint: "Today's % move" },
		{ value: 'rsi', label: 'RSI (14)', hint: 'Relative Strength Index, 0–100' },
		{ value: 'pe_ratio', label: 'P/E Ratio', hint: 'Price / trailing EPS' },
		{ value: 'volume', label: 'Volume', hint: 'Today\'s share volume' },
		{ value: 'market_cap', label: 'Market Cap', hint: 'Shares × price ($)' },
		{ value: 'dividend_yield', label: 'Dividend Yield', hint: 'Annual yield (%)' }
	];

	const subscription = useSubscription();
	const isInvestor = $derived(subscription.data?.status === 'investor');
	// RSI/PE are Investor-tier fundamentals alerts — hide for lower tiers.
	// The same list is enforced by both APIs; this only keeps the form honest.
	const availableMetrics = $derived(
		METRICS.filter(
			(m) => isInvestor || !(INVESTOR_ONLY_ALERT_METRICS as readonly string[]).includes(m.value)
		)
	);

	const OPERATORS: { value: AlertOperator; label: string }[] = [
		{ value: 'gt', label: 'rises above' },
		{ value: 'lt', label: 'falls below' },
		{ value: 'gte', label: 'reaches or exceeds' },
		{ value: 'lte', label: 'drops to or below' },
		{ value: 'crosses_above', label: 'crosses above' },
		{ value: 'crosses_below', label: 'crosses below' },
		{ value: 'eq', label: 'equals' }
	];

	const CHANNELS: { value: AlertChannel; label: string }[] = [
		{ value: 'in_app', label: 'In-app' },
		{ value: 'email', label: 'Email' },
		{ value: 'line', label: 'LINE' },
		{ value: 'telegram', label: 'Telegram' }
	];

	const metricHint = $derived(availableMetrics.find((m) => m.value === metric)?.hint ?? '');
	const isCrossing = $derived(operator === 'crosses_above' || operator === 'crosses_below');

	const canSubmit = $derived(
		!!symbol &&
			trackedSymbols.length > 0 &&
			threshold !== '' &&
			Number.isFinite(Number(threshold)) &&
			channels.size > 0 &&
			!submitting
	);

	function toggleChannel(c: AlertChannel): void {
		const next = new Set(channels);
		if (next.has(c)) next.delete(c);
		else next.add(c);
		channels = next;
	}

	function reset(): void {
		symbol = '';
		metric = 'price';
		operator = 'gt';
		threshold = '';
		cooldown = 60;
		oneShot = false;
		channels = new Set<AlertChannel>(['in_app']);
		submitting = false;
		error = null;
	}

	async function submit(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		error = null;
		if (!symbol || threshold === '') {
			error = 'Pick a symbol and enter a threshold.';
			return;
		}
		const payload: NewAlertRuleInput = {
			symbol: symbol.toUpperCase(),
			metric,
			operator,
			threshold: Number(threshold),
			channels: [...channels],
			cooldown_minutes: cooldown === '' ? 60 : Math.max(1, Math.floor(Number(cooldown) || 60)),
			one_shot: oneShot
		};
		submitting = true;
		// runMutation resolves with { ok } — failure feedback (limit/upgrade
		// toasts included) comes from the shared helper, not this catch.
		const res = await mutations.create(payload);
		submitting = false;
		if (res.ok) {
			open = false;
			reset();
		}
	}
</script>

<Dialog.Root
	bind:open
	onOpenChange={(v) => {
		if (!v) reset();
	}}
>
	<Button class="gap-1.5" onclick={() => (open = true)} {disabled}>
		<Plus class="h-4 w-4" />
		<span class="hidden sm:inline">New Rule</span>
	</Button>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>New Alert Rule</Dialog.Title>
			<Dialog.Description>
				Get notified when a stock hits your condition.
			</Dialog.Description>
		</Dialog.Header>

		<form onsubmit={submit} class="flex flex-col gap-4">
			<!-- Symbol — scoped to what the user tracks (watchlist + positions) -->
			<div class="flex flex-col gap-1.5">
				<Label>Symbol</Label>
				{#if watchlistQ.isPending || portfolioQ.isPending}
					<p class="text-xs text-muted-foreground">Loading your symbols…</p>
				{:else if trackedSymbols.length === 0}
					<p class="rounded-md bg-muted/50 p-2.5 text-xs text-muted-foreground">
						Track a stock or crypto first — add one to your watchlist or open a position,
						then create an alert on it.
					</p>
				{:else}
					<Select.Root type="single" bind:value={symbol}>
						<Select.Trigger class="w-full">
							{symbol || 'Pick a symbol you track…'}
						</Select.Trigger>
						<Select.Content>
							{#each trackedSymbols as t (t.symbol)}
								<Select.Item value={t.symbol} label={t.symbol}>{t.symbol} — {t.name}</Select.Item>
							{/each}
						</Select.Content>
					</Select.Root>
					<p class="text-xs text-muted-foreground">Only symbols you track (watchlist + positions)</p>
				{/if}
			</div>

			<!-- Condition row -->
			<div class="flex flex-col gap-1.5">
				<Label>Condition</Label>
				<div class="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
					<Select.Root type="single" bind:value={metric}>
						<Select.Trigger class="w-full">{availableMetrics.find((m) => m.value === metric)?.label}</Select.Trigger>
						<Select.Content>
							{#each availableMetrics as m (m.value)}
								<Select.Item value={m.value} label={m.label}>{m.label}</Select.Item>
							{/each}
						</Select.Content>
					</Select.Root>
					<Select.Root type="single" bind:value={operator}>
						<Select.Trigger class="w-full">{OPERATORS.find((o) => o.value === operator)?.label}</Select.Trigger>
						<Select.Content>
							{#each OPERATORS as o (o.value)}
								<Select.Item value={o.value} label={o.label}>{o.label}</Select.Item>
							{/each}
						</Select.Content>
					</Select.Root>
				</div>
			</div>

			<!-- Threshold -->
			<div class="flex flex-col gap-1.5">
				<Label for="ar-threshold">Threshold</Label>
				<Input
					id="ar-threshold"
					type="number"
					step="any"
					bind:value={threshold}
					placeholder="0.00"
					class="h-9"
				/>
				<p class="text-xs text-muted-foreground">{metricHint}</p>
			</div>

			{#if isCrossing}
				<div class="flex items-start gap-2 rounded-md bg-muted/50 p-2.5">
					<span class="text-xs text-muted-foreground">
						Crossing alerts fire only on the day the metric moves past your threshold — not every day it stays above/below.
					</span>
				</div>
			{:else}
				<div class="flex items-start gap-2 rounded-md bg-muted/50 p-2.5">
					<span class="text-xs text-muted-foreground">
						Level alerts fire once when the condition first becomes true, then re-arm after it clears — no repeat pings while it stays true.
					</span>
				</div>
			{/if}

			<!-- Cooldown -->
			<div class="flex flex-col gap-1.5">
				<Label for="ar-cooldown">Cooldown (minutes)</Label>
				<Input
					id="ar-cooldown"
					type="number"
					min="1"
					step="1"
					bind:value={cooldown}
					placeholder="60"
					class="h-9"
				/>
				<p class="text-xs text-muted-foreground">Minimum gap before this rule can fire again — guards against rapid re-crossings (trigger → clears → triggers again within the gap stays quiet).</p>
			</div>

			<!-- One-shot -->
			<div class="flex items-start gap-2 rounded-md bg-muted/50 p-2.5">
				<button
					type="button"
					role="switch"
					aria-checked={oneShot}
					aria-label="Fire once"
					onclick={() => (oneShot = !oneShot)}
					class="relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors
						{oneShot ? 'bg-primary' : 'bg-input'}"
				>
					<span
						class="pointer-events-none inline-block size-4 transform rounded-full bg-background shadow-lg ring-0 transition-transform
							{oneShot ? 'translate-x-4' : 'translate-x-0'}"
					></span>
				</button>
				<div class="min-w-0">
					<span class="text-sm font-medium">Fire once</span>
					<p class="text-xs text-muted-foreground">
						Alert fires a single time, then the rule pauses itself (shows ⏸ fired). Re-enable anytime from the rules list.
					</p>
				</div>
			</div>

			<!-- Channels -->
			<div class="flex flex-col gap-1.5">
				<Label>Channels</Label>
				<div class="flex gap-2">
					{#each CHANNELS.filter((c) => (c.value !== 'line' || isLineLinked) && (c.value !== 'telegram' || isTelegramLinked)) as c (c.value)}
						<button
							type="button"
							onclick={() => toggleChannel(c.value)}
							class="flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors
								{channels.has(c.value)
								? 'border-foreground/20 bg-foreground text-background'
								: 'border-input bg-background hover:bg-accent'}"
						>
							{c.label}
						</button>
					{/each}
				</div>
				{#if !isLineLinked || !isTelegramLinked}
					<p class="text-xs text-muted-foreground">
						Link your LINE or Telegram account in Settings to enable those channels.
					</p>
				{/if}
			</div>

			<!-- Summary -->
			{#if symbol && threshold !== ''}
				<div class="rounded-lg border bg-muted/40 p-3 text-sm">
					<span class="text-muted-foreground">Notify me when </span>
					<span class="font-semibold">{symbol}</span>
					<span class="text-muted-foreground"> {OPERATORS.find((o) => o.value === operator)?.label} </span>
					<span class="font-semibold tabular-nums">{threshold}</span>
					<div class="mt-1 flex flex-wrap gap-1">
						<Badge variant="secondary" class="text-[10px]">{availableMetrics.find((m) => m.value === metric)?.label}</Badge>
						{#each [...channels] as c (c)}
							<Badge variant="outline" class="text-[10px]">{CHANNELS.find((x) => x.value === c)?.label}</Badge>
						{/each}
					</div>
				</div>
			{/if}

			{#if error}
				<p class="text-xs text-destructive">{error}</p>
			{/if}

			<div class="flex justify-end gap-2 pt-1">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={submitting}>
					Cancel
				</Button>
				<Button type="submit" disabled={!canSubmit}>
					{#if submitting}Creating…{:else}Create Rule{/if}
				</Button>
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
