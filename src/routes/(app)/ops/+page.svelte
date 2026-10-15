<svelte:head>
	<title>Ops — ValphaSignet</title>
</svelte:head>

<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { Card, CardContent, CardHeader } from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import { Skeleton } from '$lib/components/ui/skeleton';

	interface OpsStats {
		ok: boolean;
		ts: string;
		worker: {
			warm: { runsLastHour: number; latest: string | null; failRuns: number } | null;
			quotes: { total: number; latest: string | null; stale5m: number; stale1h: number } | null;
			aiToday: { total: number; daily: number; economic: number; stock: number } | null;
			stamps: Array<{ job: string; lastRunMs: number | null; ageMs: number | null; maxAgeMs: number }>;
		} | null;
		emails: { today: number; alert: number; economic: number; cap: number } | null;
		prefs: { emailOptedIn: number; digestOptedIn: number; lineLinked: number; total: number } | null;
		tiers: Record<string, number> | null;
		notifications: { today: number; byType: Record<string, number> } | null;
	}

	const query = createQuery(() => ({
		queryKey: ['ops'],
		queryFn: async (): Promise<OpsStats> => {
			const res = await fetch('/api/admin/ops');
			if (!res.ok) throw new Error(`/api/admin/ops → ${res.status}`);
			return res.json();
		},
		refetchInterval: 30_000,
		staleTime: 15_000
	}));

	const d = $derived(query.data);

	function fmtAge(ms: number | null | undefined): string {
		if (ms == null) return 'unknown';
		const s = Math.max(0, Math.floor(ms / 1000));
		if (s < 90) return `${s}s ago`;
		const m = Math.floor(s / 60);
		if (m < 90) return `${m}m ago`;
		const h = Math.floor(m / 60);
		return `${h}h ${m % 60}m ago`;
	}

	function ageMsOf(iso: string | null | undefined): number | null {
		if (!iso) return null;
		const t = new Date(iso).getTime();
		return Number.isFinite(t) ? Date.now() - t : null;
	}

	/** green → amber at 70% → red past 90% of budget */
	function barTone(pct: number): string {
		if (pct >= 90) return 'bg-red-500';
		if (pct >= 70) return 'bg-amber-500';
		return 'bg-emerald-500';
	}
	function toneText(pct: number): string {
		if (pct >= 90) return 'text-red-500';
		if (pct >= 70) return 'text-amber-500';
		return 'text-emerald-600';
	}
	function chipTone(ok: boolean): 'default' | 'destructive' | 'secondary' {
		return ok ? 'default' : 'destructive';
	}

	const emailPct = $derived(d?.emails ? Math.min(100, (d.emails.today / d.emails.cap) * 100) : 0);
	const warmAge = $derived(ageMsOf(d?.worker?.warm?.latest ?? null));
	const warmTone = $derived(
		warmAge == null ? 'text-red-500' : warmAge < 3 * 60_000 ? 'text-emerald-600' : warmAge < 10 * 60_000 ? 'text-amber-500' : 'text-red-500'
	);
	const quotesAge = $derived(ageMsOf(d?.worker?.quotes?.latest ?? null));
</script>

<div class="space-y-4">
	<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
		<h1 class="text-2xl font-semibold">Ops</h1>
		<p class="text-xs text-muted-foreground">
			Live pipeline health + launch quotas · auto-refresh 30s
			{#if d}? · updated {fmtAge(ageMsOf(d.ts))}{/if}
		</p>
	</div>

	{#if query.isError}
		<Card>
			<CardContent class="pt-6 text-sm text-red-500">
				Failed to load ops data: {query.error?.message ?? 'unknown error'}
			</CardContent>
		</Card>
	{/if}

	<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
		<!-- Email quota -->
		<Card>
			<CardHeader class="pb-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Email quota (Resend)</p>
			</CardHeader>
			<CardContent>
				{#if d?.emails}
					<div class="flex items-baseline justify-between">
						<span class="text-2xl font-semibold {toneText(emailPct)}">{d.emails.today}</span>
						<span class="text-xs text-muted-foreground">/ {d.emails.cap} per day</span>
					</div>
					<div class="mt-2 h-2 rounded-full bg-muted">
						<div class="h-2 rounded-full {barTone(emailPct)}" style="width:{Math.max(2, emailPct)}%"></div>
					</div>
					<div class="mt-3 flex flex-wrap gap-2">
						<Badge variant="secondary">alert {d.emails.alert}</Badge>
						<Badge variant="secondary">economic {d.emails.economic}</Badge>
					</div>
					<p class="mt-2 text-[11px] leading-snug text-muted-foreground">
						Digest batch sends bypass email_logs — treat the bar as a floor.
					</p>
				{:else}
					<Skeleton class="h-8 w-24" />
				{/if}
			</CardContent>
		</Card>

		<!-- Warm heartbeat -->
		<Card>
			<CardHeader class="pb-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Warm heartbeat</p>
			</CardHeader>
			<CardContent>
				{#if d?.worker?.warm}
					<div class="flex items-baseline justify-between">
						<span class="text-2xl font-semibold {warmTone}">{fmtAge(warmAge)}</span>
						<span class="text-xs text-muted-foreground">last run</span>
					</div>
					<div class="mt-3 flex flex-wrap gap-2">
						<Badge variant="secondary">{d.worker.warm.runsLastHour}/60 runs·h</Badge>
						<Badge variant={chipTone(d.worker.warm.failRuns === 0)}
							>{d.worker.warm.failRuns} failed</Badge
						>
					</div>
				{:else}
					<Skeleton class="h-8 w-24" />
				{/if}
			</CardContent>
		</Card>

		<!-- Quotes freshness -->
		<Card>
			<CardHeader class="pb-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Quotes freshness</p>
			</CardHeader>
			<CardContent>
				{#if d?.worker?.quotes}
					<div class="flex items-baseline justify-between">
						<span class="text-2xl font-semibold">{fmtAge(quotesAge)}</span>
						<span class="text-xs text-muted-foreground">{d.worker.quotes.total} symbols</span>
					</div>
					<div class="mt-3 flex flex-wrap gap-2">
						<Badge variant="secondary">stale&gt;5m: {d.worker.quotes.stale5m}</Badge>
						<Badge variant="secondary">stale&gt;1h: {d.worker.quotes.stale1h}</Badge>
					</div>
					<p class="mt-2 text-[11px] leading-snug text-muted-foreground">
						Stock rows age naturally while the US market is closed (crypto stays warm 24/7).
					</p>
				{:else}
					<Skeleton class="h-8 w-24" />
				{/if}
			</CardContent>
		</Card>

		<!-- Cron stamps -->
		<Card>
			<CardHeader class="pb-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Cron stamps</p>
			</CardHeader>
			<CardContent class="space-y-2">
				{#if d?.worker?.stamps}
					{#each d.worker.stamps as s (s.job)}
						<div class="flex items-center justify-between gap-2 text-sm">
							<span class="font-mono text-xs">{s.job}</span>
							<Badge variant={chipTone(s.ageMs != null && s.ageMs < s.maxAgeMs)}>
								{fmtAge(s.ageMs)}
							</Badge>
						</div>
					{/each}
				{:else}
					<Skeleton class="h-20 w-full" />
				{/if}
			</CardContent>
		</Card>

		<!-- AI insights -->
		<Card>
			<CardHeader class="pb-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">AI insights today</p>
			</CardHeader>
			<CardContent>
				{#if d?.worker?.aiToday}
					<div class="flex items-baseline justify-between">
						<span class="text-2xl font-semibold">{d.worker.aiToday.total}</span>
						<span class="text-xs text-muted-foreground">generations (UTC day)</span>
					</div>
					<div class="mt-3 flex flex-wrap gap-2">
						<Badge variant="secondary">briefing {d.worker.aiToday.daily}</Badge>
						<Badge variant="secondary">economic {d.worker.aiToday.economic}</Badge>
						<Badge variant="secondary">stock {d.worker.aiToday.stock}</Badge>
					</div>
				{:else}
					<Skeleton class="h-8 w-24" />
				{/if}
			</CardContent>
		</Card>

		<!-- Users -->
		<Card>
			<CardHeader class="pb-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Users</p>
			</CardHeader>
			<CardContent>
				{#if d?.prefs}
					<div class="flex items-baseline justify-between">
						<span class="text-2xl font-semibold">{d.prefs.total}</span>
						<span class="text-xs text-muted-foreground">with notification prefs</span>
					</div>
					<div class="mt-3 flex flex-wrap gap-2">
						{#if d.tiers}
							{#each Object.entries(d.tiers) as [tier, n] (tier)}
								<Badge variant="secondary">{tier}: {n}</Badge>
							{/each}
						{/if}
					</div>
					<div class="mt-2 flex flex-wrap gap-2">
						<Badge variant="secondary">digest on: {d.prefs.digestOptedIn}</Badge>
						<Badge variant="secondary">email on: {d.prefs.emailOptedIn}</Badge>
						<Badge variant="secondary">LINE: {d.prefs.lineLinked}</Badge>
					</div>
					{#if d.notifications}
						<p class="mt-2 text-[11px] text-muted-foreground">
							{d.notifications.today} notifications today
							{#each Object.entries(d.notifications.byType).slice(0, 3) as [t, n] (t)}
								· {t} {n}
							{/each}
						</p>
					{/if}
				{:else}
					<Skeleton class="h-8 w-24" />
				{/if}
			</CardContent>
		</Card>
	</div>
</div>
