<script lang="ts">
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Separator } from '$lib/components/ui/separator';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Badge } from '$lib/components/ui/badge';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as Alert from '$lib/components/ui/alert/index.js';
	import * as Select from '$lib/components/ui/select';

	import NotificationPreferences from '$lib/components/NotificationPreferences.svelte';
	import { SignOutButton } from 'svelte-clerk';
	import { t } from '$lib/i18n';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { createPortalSession } from '$lib/stripe-fetch';
	import { queryKeys } from '$lib/queries/keys';
	import { useQueryClient } from '@tanstack/svelte-query';
	import { page } from '$app/state';
	import { toast } from 'svelte-sonner';
	import LogOut from '@lucide/svelte/icons/log-out';
	import CreditCard from '@lucide/svelte/icons/credit-card';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import Loader2 from '@lucide/svelte/icons/loader-2';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Coins from '@lucide/svelte/icons/coins';
	import { readChatPrefs, saveChatPrefs, clearChatHistory } from '$lib/chat/chat-store';
	import { DISPLAY_CURRENCIES } from '$lib/fx/currencies';
	import { useDisplayCurrency } from '$lib/fx/fx.svelte';
	import { bff } from '$lib/api-client/index';

	const subscription = useSubscription();
	const auth = useAuth();
	const qc = useQueryClient();

	// --- Display currency (wallet_settings.currency via the BFF) ------------
	const displayCurrency = useDisplayCurrency();
	const currencyLabel = $derived(
		DISPLAY_CURRENCIES.find((c) => c.code === displayCurrency.currency)?.label ?? 'USD'
	);
	let currencySaving = $state(false);

	async function saveCurrency(code: string): Promise<void> {
		if (code === displayCurrency.currency) return;
		currencySaving = true;
		try {
			await bff('/api/settings/currency', { method: 'PUT', body: { currency: code } });
			await qc.invalidateQueries({ queryKey: ['auth', auth.userId, 'settings', 'currency'] });
			toast.success(`${$t('page.settings.currency')}: ${code}`);
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Failed to save currency');
		} finally {
			currencySaving = false;
		}
	}

	// --- AI Chat widget preferences (localStorage per user) ------------------
	let chatMode = $state<'history' | 'fresh'>('history');
	let chatLoaded = $state(false);
	let chatCleared = $state(false);

	// Lifetime AI usage (from GET /api/usage — display-only, fails soft)
	interface UsageData {
		messages: number;
		promptTokens: number;
		completionTokens: number;
		spentThb: number;
		budgetThb: number | null;
	}
	let usage = $state<UsageData | null>(null);

	$effect(() => {
		const uid = auth.userId;
		if (!uid || chatLoaded) return;
		chatLoaded = true;
		chatMode = readChatPrefs(uid).freshEachOpen ? 'fresh' : 'history';
		void fetch('/api/usage', { signal: AbortSignal.timeout(10_000) })
			.then((r) => (r.ok ? r.json() : null))
			.then((d) => (usage = d))
			.catch(() => {});
	});

	function setChatMode(mode: 'history' | 'fresh') {
		chatMode = mode;
		const uid = auth.userId;
		if (uid) saveChatPrefs(uid, { freshEachOpen: mode === 'fresh' });
	}

	function onClearChatHistory() {
		clearChatHistory(auth.userId);
		chatCleared = true;
		setTimeout(() => (chatCleared = false), 2500);
	}

	// --- Data & privacy (PDPA) ------------------------------------------------
	let exporting = $state(false);
	let deleteArmed = $state(false);
	let deleteConfirm = $state('');
	let deleting = $state(false);

	async function downloadMyData(): Promise<void> {
		exporting = true;
		try {
			const res = await fetch('/api/account/export');
			if (!res.ok) throw new Error('Export failed');
			const blob = await res.blob();
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = `valphasignet-export-${new Date().toISOString().slice(0, 10)}.json`;
			a.click();
			URL.revokeObjectURL(url);
			toast.success('Data export downloaded');
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Export failed');
		} finally {
			exporting = false;
		}
	}

	async function deleteMyAccount(): Promise<void> {
		if (deleteConfirm !== 'DELETE') return;
		deleting = true;
		try {
			const res = await fetch('/api/account/delete', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ confirm: 'DELETE' })
			});
			const json = await res.json().catch(() => null);
			if (!res.ok) throw new Error(json?.error || 'Deletion failed — contact support');
			toast.success('Account deleted');
			// Clerk session dies with the user server-side — plain reload to /.
			window.location.href = '/';
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Deletion failed');
			deleting = false;
		}
	}

	const status = $derived(subscription.data?.status ?? 'free');
	const planLabel = $derived(status.charAt(0).toUpperCase() + status.slice(1));
	const isPaid = $derived(status === 'premium' || status === 'investor');
	// Suppress the default 'free' fallback while the query is in flight —
	// otherwise the card flashes "Free + Upgrade" before the real tier loads.
	const tierLoading = $derived(subscription.isPending);

	let manageLoading = $state(false);
	let noPortal = $state(false);
	let upgraded = $state(false);

	// Stripe checkout success lands on /settings?upgraded=1 — celebrate + refresh tier.
	$effect(() => {
		if (page.url.searchParams.get('upgraded') === '1') {
			upgraded = true;
			toast.success($t('page.settings.billing.upgraded'));
			qc.invalidateQueries({ queryKey: ['auth'] });
			history.replaceState({}, '', '/settings');
		}
	});

	async function manageBilling(): Promise<void> {
		manageLoading = true;
		noPortal = false;
		try {
			const token = await auth.getToken();
			const url = await createPortalSession(token);
			if (url) window.location.href = url;
		} catch (e) {
			const msg = e instanceof Error ? e.message : 'Failed to open billing portal';
			// No Stripe customer yet (e.g. tier granted outside Stripe) — show a
			// friendly inline note instead of a raw error toast.
			if (/no subscription to manage/i.test(msg)) {
				noPortal = true;
			} else {
				toast.error(msg);
			}
		} finally {
			manageLoading = false;
		}
	}
</script>
<svelte:head>
	<title>Settings — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-semibold">{$t('page.settings.title')}</h1>
		<p class="text-sm text-muted-foreground">{$t('page.settings.subtitle')}</p>
	</div>

	<!-- Notification preferences -->
	<NotificationPreferences />

	<!-- Display currency -->
	<Card>
		<CardHeader>
			<CardTitle class="flex items-center gap-2">
				<Coins class="size-4" />
				{$t('page.settings.currency')}
			</CardTitle>
			<CardDescription>{$t('page.settings.currency.subtitle')}</CardDescription>
		</CardHeader>
		<CardContent class="space-y-3">
			<Select.Root
				type="single"
				value={displayCurrency.currency}
				onValueChange={(v) => { if (v) void saveCurrency(v); }}
			>
				<Select.Trigger class="w-[240px]" disabled={currencySaving}>
					{#if currencySaving}
						<Loader2 class="size-4 animate-spin" />
					{/if}
					{currencyLabel}
				</Select.Trigger>
				<Select.Content>
					{#each DISPLAY_CURRENCIES as c (c.code)}
						<Select.Item value={c.code} label={c.label}>{c.label}</Select.Item>
					{/each}
				</Select.Content>
			</Select.Root>
			<p class="text-xs text-muted-foreground">{$t('page.settings.currency.note')}</p>
		</CardContent>
	</Card>

	<!-- AI Chat widget preferences -->
	<Card>
		<CardHeader>
			<CardTitle class="flex items-center gap-2">
				<Sparkles class="size-4" />
				{$t('chat.title')}
			</CardTitle>
			<CardDescription>{$t('settings.chat.subtitle')}</CardDescription>
		</CardHeader>
		<CardContent class="space-y-4">
			{#if usage}
				<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
					<span class="text-muted-foreground">{$t('settings.chat.usage')}</span>
					<span class="font-medium">
						{$t('settings.chat.usage.value', {
							messages: usage.messages,
							tokens: usage.promptTokens + usage.completionTokens
						})}
					</span>
				</div>
				{#if usage.budgetThb !== null}
					<div class="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
						<span class="text-muted-foreground">{$t('settings.chat.budget')}</span>
						<span class="font-medium">฿{usage.spentThb.toFixed(2)} / ฿{usage.budgetThb.toFixed(2)}</span>
					</div>
				{:else}
					<div class="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2 text-sm">
						<span class="text-muted-foreground">{$t('settings.chat.budget')}</span>
						<span class="font-medium">{$t('chat.unlimited')}</span>
					</div>
				{/if}
			{/if}
			<div class="space-y-2">
				<p class="text-sm font-medium">{$t('settings.chat.mode')}</p>
				<div class="flex flex-wrap gap-2">
					<Button
						variant={chatMode === 'history' ? 'default' : 'outline'}
						size="sm"
						class="rounded-full"
						onclick={() => setChatMode('history')}
					>
						{$t('settings.chat.mode.history')}
					</Button>
					<Button
						variant={chatMode === 'fresh' ? 'default' : 'outline'}
						size="sm"
						class="rounded-full"
						onclick={() => setChatMode('fresh')}
					>
						{$t('settings.chat.mode.fresh')}
					</Button>
				</div>
			</div>
			<Separator />
			<div class="flex items-center justify-between gap-3">
				<p class="text-sm text-muted-foreground">{$t('settings.chat.clearHint')}</p>
				<Button variant="outline" size="sm" onclick={onClearChatHistory}>
					{chatCleared ? $t('settings.chat.cleared') : $t('settings.chat.clear')}
				</Button>
			</div>
		</CardContent>
	</Card>

	<!-- Billing / subscription -->
	<Card>
		<CardHeader>
			<CardTitle class="flex items-center gap-2">
				<CreditCard class="size-4" />
				{$t('page.settings.billing')}
			</CardTitle>
			<CardDescription>{$t('page.settings.billing.subtitle')}</CardDescription>
		</CardHeader>
		<CardContent class="space-y-3">
			{#if upgraded}
				<Alert.Root>
					<CheckCircle2 />
					<Alert.Title>{$t('page.settings.billing.upgraded')}</Alert.Title>
				</Alert.Root>
			{/if}
			<div class="flex items-center justify-between">
				<span class="text-sm text-muted-foreground">{$t('page.settings.billing.plan')}</span>
				{#if tierLoading}
					<Skeleton class="h-5 w-16" />
				{:else}
					<Badge variant={isPaid ? 'default' : 'secondary'}>{planLabel}</Badge>
				{/if}
			</div>
			{#if tierLoading}
				<Skeleton class="h-9 w-full" />
			{:else if isPaid}
				<p class="text-xs text-muted-foreground">{$t('page.settings.billing.manage.hint')}</p>
				<Button class="w-full" onclick={manageBilling} disabled={manageLoading}>
					{#if manageLoading}
						<Loader2 class="size-4 animate-spin" />
					{/if}
					{$t('page.settings.billing.manage')}
				</Button>
				{#if noPortal}
					<Alert.Root>
						<CreditCard />
						<Alert.Title>{$t('page.settings.billing.nostripe.title')}</Alert.Title>
						<Alert.Description>{$t('page.settings.billing.nostripe')}</Alert.Description>
					</Alert.Root>
				{/if}
			{:else}
				<Button variant="outline" class="w-full" href="/pricing" data-sveltekit-preload-data="hover">
					{$t('page.settings.billing.upgrade')}
				</Button>
			{/if}
		</CardContent>
	</Card>

	<!-- Account / session -->
	<Card>
		<CardHeader>
			<CardTitle>{$t('page.settings.account')}</CardTitle>
			<CardDescription>{$t('page.settings.account.subtitle')}</CardDescription>
		</CardHeader>
		<CardContent>
			<SignOutButton redirectUrl="/">
				{#snippet children({ signOut }: { signOut: (e?: MouseEvent) => void | Promise<void> })}
					<Button variant="destructive" class="w-full" onclick={signOut}>
						<LogOut class="size-4" />
						{$t('nav.signOut')}
					</Button>
				{/snippet}
			</SignOutButton>
		</CardContent>
	</Card>

	<!-- Data & privacy (PDPA) -->
	<Card>
		<CardHeader>
			<CardTitle class="flex items-center gap-2">
				<ShieldCheck class="size-4" />
				Data &amp; privacy
			</CardTitle>
			<CardDescription>
				Your data rights under Thailand's PDPA — export everything or delete your account.
			</CardDescription>
		</CardHeader>
		<CardContent class="space-y-4">
			<div class="space-y-2">
				<p class="text-sm text-muted-foreground">
					Download a copy of all your data (portfolio, journal, alerts, logs) as a JSON file.
				</p>
				<Button variant="outline" class="w-full" onclick={downloadMyData} disabled={exporting}>
					{#if exporting}
						<Loader2 class="size-4 animate-spin" />
					{/if}
					Download my data
				</Button>
			</div>
			<Separator />
			<div class="space-y-2">
				<p class="text-sm font-medium text-destructive">Delete my account</p>
				<p class="text-xs text-muted-foreground">
					Permanently deletes your account and ALL data — positions, journal, alerts, history.
					An active subscription is cancelled immediately. This cannot be undone.
				</p>
				{#if deleteArmed}
					<Input placeholder="Type DELETE to confirm" bind:value={deleteConfirm} />
					<div class="flex gap-2">
						<Button
							variant="outline"
							class="flex-1"
							onclick={() => {
								deleteArmed = false;
								deleteConfirm = '';
							}}
							disabled={deleting}
						>
							Cancel
						</Button>
						<Button
							variant="destructive"
							class="flex-1"
							onclick={deleteMyAccount}
							disabled={deleting || deleteConfirm !== 'DELETE'}
						>
							{#if deleting}
								<Loader2 class="size-4 animate-spin" />
							{/if}
							Delete forever
						</Button>
					</div>
				{:else}
					<Button variant="destructive" class="w-full" onclick={() => (deleteArmed = true)}>
						Delete my account…
					</Button>
				{/if}
			</div>
			<Separator />
			<p class="text-xs text-muted-foreground">
				<a class="hover:underline" href="/privacy">Privacy Policy</a> ·
				<a class="hover:underline" href="/terms">Terms of Service</a>
			</p>
		</CardContent>
	</Card>

	<Separator />
</div>
