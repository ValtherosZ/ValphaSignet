<svelte:head>
	<title>Ops — ValphaSignet</title>
</svelte:head>

<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { useQueryClient } from '@tanstack/svelte-query';
	import { toast } from 'svelte-sonner';
	import { Card, CardContent, CardHeader } from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as Dialog from '$lib/components/ui/dialog';
	import Trash2 from '@lucide/svelte/icons/trash-2';

	interface OpsStats {
		ok: boolean;
		ts: string;
		worker: {
			warm: { runsLastHour: number; latest: string | null; failRuns: number } | null;
			quotes: { total: number; latest: string | null; stale5m: number; stale1h: number } | null;
			aiToday: { total: number; daily: number; economic: number; stock: number } | null;
			stamps: Array<{ job: string; lastRunMs: number | null; ageMs: number | null; maxAgeMs: number }>;
			quota: {
				emailToday: number;
				lineMonth: number;
				topEmail: Array<{ user_id: string; n: number }>;
				topLine: Array<{ user_id: string; n: number }>;
			} | null;
			vercel: { warmFails: number; reachable: boolean } | null;
		} | null;
		emails: { today: number; alert: number; economic: number; cap: number } | null;
		prefs: { emailOptedIn: number; digestOptedIn: number; lineLinked: number; total: number } | null;
		tiers: Record<string, number> | null;
		notifications: { today: number; byType: Record<string, number> } | null;
		users: Array<{
			userId: string;
			name: string | null;
			email: string;
			tier: string;
			stripe: boolean;
			created: string | null;
			emailsToday: number;
			lineMonth: number;
			telegram: boolean;
			pushDevices: number;
			lastActiveMs: number | null;
			presence: 'online' | 'recent' | 'idle' | 'unknown';
			noClerk: boolean;
		}> | null;
		adminId: string | null;
	}

	const qc = useQueryClient();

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
	const lineMonth = $derived(d?.worker?.quota?.lineMonth ?? 0);
	const linePct = $derived(Math.min(100, (lineMonth / 200) * 100));
	const warmAge = $derived(ageMsOf(d?.worker?.warm?.latest ?? null));
	const warmTone = $derived(
		warmAge == null ? 'text-red-500' : warmAge < 3 * 60_000 ? 'text-emerald-600' : warmAge < 10 * 60_000 ? 'text-amber-500' : 'text-red-500'
	);
	const quotesAge = $derived(ageMsOf(d?.worker?.quotes?.latest ?? null));

	// Users card
	let userTab = $state<'paying' | 'online' | 'all'>('paying');

	// --- User channel detail dialog (click a row) ---
	interface UserDetail {
		ok: boolean;
		userId: string;
		prefs: {
			line: { enabled: boolean; linked: boolean; since: string | null };
			telegram: { enabled: boolean; linked: boolean; since: string | null };
			email: { enabled: boolean; digest: boolean };
		} | null;
		sends: Record<
			'email' | 'line' | 'telegram',
			{ today: number; week: number; last: string | null } | null
		>;
		push: Array<{ platform: string; created_at: string; last_used_at: string | null }> | null;
		rules: Array<{
			symbol: string;
			metric: string;
			operator: string;
			threshold: number;
			channels: string[];
			is_active: boolean;
			trigger_count: number;
			last_triggered_at: string | null;
		}> | null;
		recent: Array<{
			created_at: string;
			symbol: string;
			title: string;
			type: string;
			channels: string[];
		}> | null;
	}
	let detailOpen = $state(false);
	let detailLoading = $state(false);
	let detailUser = $state<{ name: string; email: string; tier: string } | null>(null);
	let detail = $state<UserDetail | null>(null);

	async function openDetail(u: {
		userId: string;
		name: string | null;
		email: string;
		tier: string;
	}) {
		detailUser = { name: u.name ?? u.email.split('@')[0], email: u.email, tier: u.tier };
		detailOpen = true;
		detailLoading = true;
		detail = null;
		try {
			const res = await fetch(`/api/admin/ops/user/${encodeURIComponent(u.userId)}`);
			if (res.ok) detail = (await res.json()) as UserDetail;
		} catch {
			/* dialog shows the empty state */
		}
		detailLoading = false;
	}

	function fmtDT(iso: string | null | undefined): string {
		if (!iso) return '—';
		const t = new Date(iso);
		return Number.isFinite(t.getTime())
			? t.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
			: '—';
	}
	function chName(c: string): string {
		return c === 'telegram' ? 'tg' : c === 'line' ? 'LINE' : c === 'in_app' ? 'in-app' : c;
	}

	const shownUsers = $derived.by(() => {
		const all = d?.users ?? [];
		if (userTab === 'paying') return all.filter((u) => u.tier !== 'free');
		if (userTab === 'online') return all.filter((u) => u.presence === 'online');
		return all;
	});
	const onlineCount = $derived((d?.users ?? []).filter((u) => u.presence === 'online').length);
	let deleting = $state<string | null>(null);

	function presenceMeta(p: string): { dot: string; label: string } {
		if (p === 'online') return { dot: 'bg-emerald-500', label: 'online now' };
		if (p === 'recent') return { dot: 'bg-amber-400', label: 'active <1h' };
		if (p === 'idle') return { dot: 'bg-muted-foreground/40', label: 'idle' };
		return { dot: 'bg-muted-foreground/20', label: 'unknown' };
	}

	async function deleteUser(userId: string, email: string) {
		const label = email === '(no cached email)' ? userId.slice(0, 14) + '…' : email;
		if (!window.confirm(`Delete ${label}?\n\nThis cancels their Stripe subscription and permanently erases ALL data (PDPA). This cannot be undone.`)) return;
		deleting = userId;
		try {
			const res = await fetch('/api/admin/delete-user', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ userId, confirm: 'DELETE' })
			});
			if (!res.ok) {
				const body = await res.json().catch(() => ({}));
				throw new Error(body.error ?? `HTTP ${res.status}`);
			}
			toast.success(`User ${label} deleted.`);
			qc.invalidateQueries({ queryKey: ['ops'] });
		} catch (e) {
			toast.error(`Delete failed: ${e instanceof Error ? e.message : 'unknown'}`);
		} finally {
			deleting = null;
		}
	}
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

		<!-- LINE quota (month) -->
		<Card>
			<CardHeader class="pb-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">LINE quota (month)</p>
			</CardHeader>
			<CardContent>
				{#if d?.worker?.quota}
					<div class="flex items-baseline justify-between">
						<span class="text-2xl font-semibold {toneText(linePct)}">{d.worker.quota.lineMonth}</span>
						<span class="text-xs text-muted-foreground">/ 200 OA messages</span>
					</div>
					<div class="mt-2 h-2 rounded-full bg-muted">
						<div class="h-2 rounded-full {barTone(linePct)}" style="width:{Math.max(2, linePct)}%"></div>
					</div>
					<p class="mt-2 text-[11px] text-muted-foreground">Owner LINE alert at ≥150.</p>
				{:else}
					<Skeleton class="h-8 w-24" />
				{/if}
			</CardContent>
		</Card>

		<!-- Vercel health -->
		<Card>
			<CardHeader class="pb-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Vercel health</p>
			</CardHeader>
			<CardContent>
				{#if d?.worker?.vercel}
					<div class="flex items-center justify-between gap-2">
						<Badge variant={chipTone(d.worker.vercel.reachable)}>
							{d.worker.vercel.reachable ? 'reachable' : 'unreachable'}
						</Badge>
						<span class="text-xs text-muted-foreground">{d.worker.vercel.warmFails} warm-fail streak</span>
					</div>
					<p class="mt-2 text-[11px] leading-snug text-muted-foreground">
						Keep-warm pings every 5 min; ≥3 consecutive failures alert you on LINE. Digest cron-misses also alert (catch-up covers delivery).
					</p>
				{:else}
					<Skeleton class="h-8 w-24" />
				{/if}
			</CardContent>
		</Card>

		<!-- Top consumers -->
		<Card>
			<CardHeader class="pb-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Top consumers</p>
			</CardHeader>
			<CardContent class="space-y-3">
				{#if d?.worker?.quota}
					<div>
						<p class="mb-1 text-[11px] text-muted-foreground">Email today ({d.worker.quota.emailToday})</p>
						{#each d.worker.quota.topEmail as t (t.user_id)}
							<div class="flex items-center justify-between text-xs">
								<span class="font-mono">{t.user_id.slice(0, 14)}…</span>
								<span class="num">{t.n}</span>
							</div>
						{:else}
							<p class="text-xs text-muted-foreground">none</p>
						{/each}
					</div>
					<div>
						<p class="mb-1 text-[11px] text-muted-foreground">LINE this month ({d.worker.quota.lineMonth})</p>
						{#each d.worker.quota.topLine as t (t.user_id)}
							<div class="flex items-center justify-between text-xs">
								<span class="font-mono">{t.user_id.slice(0, 14)}…</span>
								<span class="num">{t.n}</span>
							</div>
						{:else}
							<p class="text-xs text-muted-foreground">none</p>
						{/each}
					</div>
				{:else}
					<Skeleton class="h-20 w-full" />
				{/if}
			</CardContent>
		</Card>
	</div>

	<!-- Users & plans (full width) -->
	<Card class="mt-4">
		<CardHeader class="pb-2">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<p class="text-xs font-medium uppercase tracking-wider text-muted-foreground">Users &amp; plans</p>
				<div class="flex rounded-md border">
					<button
						type="button"
						class="rounded-md px-3 py-1 text-xs font-medium transition-colors {userTab === 'paying'
							? 'bg-foreground text-background'
							: 'text-muted-foreground hover:text-foreground'}"
						onclick={() => (userTab = 'paying')}
					>
						Paying
					</button>
					<button
						type="button"
						class="rounded-md px-3 py-1 text-xs font-medium transition-colors {userTab === 'online'
							? 'bg-foreground text-background'
							: 'text-muted-foreground hover:text-foreground'}"
						onclick={() => (userTab = 'online')}
					>
						Online {onlineCount}
					</button>
					<button
						type="button"
						class="rounded-md px-3 py-1 text-xs font-medium transition-colors {userTab === 'all'
							? 'bg-foreground text-background'
							: 'text-muted-foreground hover:text-foreground'}"
						onclick={() => (userTab = 'all')}
					>
						All
					</button>
				</div>
			</div>
		</CardHeader>
		<CardContent>
			{#if d?.users}
				{#if shownUsers.length === 0}
					<p class="py-6 text-center text-sm text-muted-foreground">
						{userTab === 'paying' ? 'No paying users yet.' : userTab === 'online' ? 'Nobody online right now.' : 'No users.'}
					</p>
				{:else}
					<div class="divide-y">
						{#each shownUsers as u (u.userId)}
							{@const p = presenceMeta(u.presence)}
							<div
								class="flex cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60"
								role="button"
								tabindex="0"
								title="Channel detail"
								onclick={() => openDetail(u)}
								onkeydown={(e) => e.key === 'Enter' && openDetail(u)}
							>
								<div class="flex min-w-0 flex-1 items-center gap-2.5">
									<span class="relative flex size-2.5 shrink-0" title={p.label}>
										<span class="absolute inline-flex h-full w-full rounded-full opacity-60 {p.dot}"></span>
									</span>
									<div class="min-w-0">
										<p class="truncate text-sm font-medium">
											{u.name ?? u.email.split('@')[0]}
											{#if u.noClerk}<span class="ml-1 text-[10px] text-red-500">no Clerk ⚠</span>{/if}
										</p>
										<p class="truncate text-[11px] text-muted-foreground">
											{u.email} · <span class="font-mono">{u.userId.slice(0, 14)}…</span> · {p.label}
										</p>
									</div>
								</div>
								<div class="flex flex-wrap items-center gap-1.5">
									<Badge variant={u.tier === 'investor' ? 'default' : 'secondary'}>{u.tier}</Badge>
									{#if u.stripe}<Badge variant="outline">stripe</Badge>{/if}
									<span class="flex items-center gap-1 text-[11px]" title="Notification channels">
										{#if u.telegram}<span title="Telegram linked">✈️</span>{/if}
										{#if u.lineMonth > 0 || u.emailsToday > 0 || true}
											<!-- channel icons: email/LINE inferred from badges below -->
										{/if}
										{#if u.pushDevices > 0}<span title="{u.pushDevices} push device(s)">📲</span>{/if}
									</span>
									{#if u.emailsToday > 0}<Badge variant="secondary">✉ {u.emailsToday}</Badge>{/if}
									{#if u.lineMonth > 0}<Badge variant="secondary">LINE {u.lineMonth}</Badge>{/if}
									{#if u.userId !== d.adminId}
										<Button
											variant="ghost"
											size="sm"
											aria-label="Delete user"
											title="Delete user (Stripe cancelled, all data erased)"
											disabled={deleting === u.userId}
											onclick={(e) => {
												e.stopPropagation();
												deleteUser(u.userId, u.email);
											}}
										>
											<Trash2 class="h-3.5 w-3.5 text-red-500" />
										</Button>
									{/if}
								</div>
							</div>
						{/each}
					</div>
					<p class="mt-2 text-[11px] text-muted-foreground">
						Presence from Clerk last-active (green &lt;5m, amber &lt;1h). Delete = Stripe cancel + full PDPA erasure. Your own row has no delete.
					</p>
				{/if}
			{:else}
				<Skeleton class="h-32 w-full" />
			{/if}
		</CardContent>
	</Card>
</div>

<!-- User channel detail dialog — click a Users row to open -->
<Dialog.Root bind:open={detailOpen}>
	<Dialog.Content class="max-h-[85vh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{detailUser?.name ?? 'User'}</Dialog.Title>
			<Dialog.Description class="truncate">
				{detailUser?.email} · {detailUser?.tier}
			</Dialog.Description>
		</Dialog.Header>

		{#if detailLoading}
			<div class="space-y-2 py-4">
				<Skeleton class="h-8 w-full" />
				<Skeleton class="h-8 w-full" />
				<Skeleton class="h-8 w-2/3" />
			</div>
		{:else if !detail}
			<p class="py-4 text-center text-sm text-muted-foreground">
				Could not load channel details.
			</p>
		{:else}
			<div class="space-y-5">
				<!-- Channels -->
				<section>
					<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
						Notification channels
					</h3>
					<div class="space-y-1.5 text-sm">
						<div class="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
							<span>✈️ Telegram</span>
							{#if detail.prefs?.telegram?.linked}
								<span class="text-right text-xs text-muted-foreground">
									Linked {fmtDT(detail.prefs.telegram.since)}<br />
									{detail.sends.telegram
										? `sent ${detail.sends.telegram.today} today · ${detail.sends.telegram.week} (7d) · last ${fmtDT(detail.sends.telegram.last)}`
										: 'no sends yet'}
								</span>
							{:else}
								<span class="text-xs text-muted-foreground">not linked</span>
							{/if}
						</div>
						<div class="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
							<span>💬 LINE</span>
							{#if detail.prefs?.line?.linked}
								<span class="text-right text-xs text-muted-foreground">
									Linked {fmtDT(detail.prefs.line.since)}<br />
									{detail.sends.line
										? `sent ${detail.sends.line.today} today · ${detail.sends.line.week} (7d) · last ${fmtDT(detail.sends.line.last)}`
										: 'no sends yet'}
								</span>
							{:else}
								<span class="text-xs text-muted-foreground">not linked</span>
							{/if}
						</div>
						<div class="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
							<span>📧 Email</span>
							<span class="text-right text-xs text-muted-foreground">
								{detail.prefs?.email?.enabled ? 'opted-in' : 'off'}
								{#if detail.prefs?.email?.digest}· digest{/if}<br />
								{detail.sends.email
									? `sent ${detail.sends.email.today} today · ${detail.sends.email.week} (7d) · last ${fmtDT(detail.sends.email.last)}`
									: 'no sends yet'}
							</span>
						</div>
						<div class="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
							<span>📲 Device push</span>
							<span class="text-right text-xs text-muted-foreground">
								{#if detail.push && detail.push.length > 0}
									{detail.push.length} device ({detail.push[0].platform})<br />
									last used {fmtDT(detail.push[0].last_used_at)}
								{:else}
									no devices
								{/if}
							</span>
						</div>
					</div>
				</section>

				<!-- Rules -->
				<section>
					<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
						Alert rules ({detail.rules?.length ?? 0})
					</h3>
					{#if detail.rules && detail.rules.length > 0}
						<div class="space-y-1 text-xs">
							{#each detail.rules as r}
								<div class="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5">
									<span class="font-medium">{r.symbol} {r.operator} {r.threshold}</span>
									<span class="text-muted-foreground">
										{r.channels.map(chName).join('·')}
										{r.is_active ? '' : ' · ⏸'}
									</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="text-xs text-muted-foreground">No rules.</p>
					{/if}
				</section>

				<!-- Recent deliveries -->
				<section>
					<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
						Recent deliveries
					</h3>
					{#if detail.recent && detail.recent.length > 0}
						<div class="space-y-1 text-xs">
							{#each detail.recent as n}
								<div class="flex items-center justify-between gap-2 rounded-md border px-3 py-1.5">
									<span class="truncate">{n.symbol} — {n.title}</span>
									<span class="shrink-0 text-muted-foreground">
										{n.channels.map(chName).join('·')} · {fmtDT(n.created_at)}
									</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="text-xs text-muted-foreground">No deliveries yet.</p>
					{/if}
				</section>
			</div>
		{/if}
	</Dialog.Content>
</Dialog.Root>
