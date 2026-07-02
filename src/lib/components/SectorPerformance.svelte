<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { sectorsQueryOptions } from '$lib/queries/screener';
	import {
		Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle
	} from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Alert, AlertDescription } from '$lib/components/ui/alert';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import { useAuth } from '$lib/auth/clerk.svelte';

	const auth = useAuth();
	const query = createQuery(() => sectorsQueryOptions(() => auth.getToken(), auth.isSignedIn));

	const top6 = $derived(
		[...(query.data ?? [])]
			.sort((a, b) => b.totalMarketCap - a.totalMarketCap)
			.slice(0, 6)
	);

	const RADIAL = { viewBox: 200, center: 100, stroke: 11, gap: 3, outer: 86, count: 6 };
	const ringRadii = $derived(
		Array.from({ length: RADIAL.count }, (_, i) => RADIAL.outer - i * (RADIAL.stroke + RADIAL.gap))
	);
	const maxAbsPct = $derived(Math.max(...top6.map((s) => Math.abs(s.avgChangePercent)), 0.01));
	const positiveCount = $derived(top6.filter((s) => s.avgChangePercent >= 0).length);

	function circumference(r: number): number { return 2 * Math.PI * r; }
	function dashFor(pct: number, r: number): string {
		const frac = Math.abs(pct) / maxAbsPct;
		return `${frac * circumference(r)} ${circumference(r)}`;
	}
	function barColor(pct: number): string {
		return pct >= 0 ? 'rgb(16 185 129)' : 'rgb(239 68 68)';
	}
	function signedPct(n: number): string {
		return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
	}
</script>

<Card>
	<CardHeader class="items-center pb-0">
		<CardTitle>Sector Performance</CardTitle>
		<CardDescription>Top 6 sectors &middot; daily change</CardDescription>
	</CardHeader>
	<CardContent class="flex-1 pb-0">
		{#if query.isPending}
			<Skeleton class="mx-auto aspect-square max-h-[250px] w-full" />
		{:else if query.isError}
			<Alert variant="destructive">
				<AlertCircle class="size-4" />
				<AlertDescription>
					Failed to load sector data. {query.error?.message ?? ''}
				</AlertDescription>
			</Alert>
		{:else if top6.length === 0}
			<p class="py-12 text-center text-sm text-muted-foreground">No sector data available.</p>
		{:else}
			<svg
				viewBox="0 0 {RADIAL.viewBox} {RADIAL.viewBox}"
				class="mx-auto aspect-square max-h-[250px] w-full"
				role="img"
				aria-label="Sector performance radial chart"
			>
				{#each top6 as sector, i (sector.sector)}
					{@const r = ringRadii[i]}
					<circle
						cx={RADIAL.center}
						cy={RADIAL.center}
						{r}
						fill="none"
						stroke="var(--muted)"
						stroke-width={RADIAL.stroke}
						opacity="0.35"
					/>
					<circle
						cx={RADIAL.center}
						cy={RADIAL.center}
						{r}
						fill="none"
						stroke={barColor(sector.avgChangePercent)}
						stroke-width={RADIAL.stroke}
						stroke-linecap="round"
						stroke-dasharray={dashFor(sector.avgChangePercent, r)}
						transform="rotate(-90 {RADIAL.center} {RADIAL.center})"
					>
						<title>{sector.sector}: {signedPct(sector.avgChangePercent)}, P/E {sector.avgPe != null ? sector.avgPe.toFixed(0) : '—'}</title>
					</circle>
				{/each}
				<text
					x={RADIAL.center}
					y={RADIAL.center - 2}
					text-anchor="middle"
					class="fill-foreground text-[11px] font-bold"
				>
					{positiveCount}/{top6.length}
				</text>
				<text
					x={RADIAL.center}
					y={RADIAL.center + 10}
					text-anchor="middle"
					class="fill-muted-foreground text-[6px]"
				>
					positive
				</text>
			</svg>

			<div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5">
				{#each top6 as sector (sector.sector)}
					<div class="flex items-center gap-2 text-xs">
						<span
							class="size-2.5 shrink-0 rounded-[2px]"
							style="background: {barColor(sector.avgChangePercent)}"
						></span>
						<span class="truncate text-muted-foreground">{sector.sector}</span>
						<span
							class="ml-auto font-medium tabular-nums {sector.avgChangePercent >= 0
								? 'text-emerald-600 dark:text-emerald-400'
								: 'text-red-600 dark:text-red-400'}"
						>
							{signedPct(sector.avgChangePercent)}
						</span>
					</div>
				{/each}
			</div>
		{/if}
	</CardContent>
	{#if !query.isPending && !query.isError && top6.length > 0}
		<CardFooter class="flex-col gap-2 text-sm">
			<div class="flex items-center gap-2 font-medium leading-none">
				{positiveCount} of {top6.length} sectors positive this session
				<TrendingUp class="size-4" />
			</div>
			<div class="leading-none text-muted-foreground">
				Aggregated from top-150 US stocks by market cap
			</div>
		</CardFooter>
	{/if}
</Card>
