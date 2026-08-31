<script lang="ts">
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Separator } from '$lib/components/ui/separator';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as Alert from '$lib/components/ui/alert/index.js';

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
	import Globe from '@lucide/svelte/icons/globe';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import LogOut from '@lucide/svelte/icons/log-out';
	import CreditCard from '@lucide/svelte/icons/credit-card';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import Loader2 from '@lucide/svelte/icons/loader-2';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { readChatPrefs, saveChatPrefs, clearChatHistory } from '$lib/chat/chat-store';

	const subscription = useSubscription();
	const auth = useAuth();
	const qc = useQueryClient();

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
		void fetch('/api/usage')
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

	const status = $derived(subscription.data?.status ?? 'free');
	const planLabel = $derived(status.charAt(0).toUpperCase() + status.slice(1));
	const isPaid = $derived(status === 'premium' || status === 'investor');
	// Suppress the default 'free' fallback while the query is in flight —
	// otherwise the card flashes "Free + Upgrade" before the real tier loads.
	const tierLoading = $derived(subscription.isPending);

	let manageLoading = $state(false);
	let noPortal = $state(false);
	let upgraded = $state(false);

	// Mobile app connection token (90-day vat_ token, gateway-verified).
	let mobileToken = $state<string | null>(null);
	let mobileLoading = $state(false);
	let mobileCopied = $state(false);

	async function generateMobileToken(): Promise<void> {
		mobileLoading = true;
		mobileCopied = false;
		try {
			const res = await fetch('/api/mobile-token');
			if (!res.ok) throw new Error('Failed to generate token');
			const data = (await res.json()) as { token?: string };
			mobileToken = data.token ?? null;
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Failed to generate token');
		} finally {
			mobileLoading = false;
		}
	}

	function copyMobileToken(): void {
		if (!mobileToken) return;
		navigator.clipboard.writeText(mobileToken).then(
			() => {
				mobileCopied = true;
				setTimeout(() => (mobileCopied = false), 2000);
			},
			() => {}
		);
	}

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

	<!-- Language preference -->
	<Card>
		<CardHeader>
			<CardTitle class="flex items-center gap-2">
				<Globe class="size-4" />
				{$t('page.settings.language')}
			</CardTitle>
			<CardDescription>{$t('page.settings.language.subtitle')}</CardDescription>
		</CardHeader>
		<CardContent>
			<!-- ENGLISH-ONLY MODE: language toggle hidden (user decision).
			     Dictionaries + switcher remain dormant in the codebase. -->
			<!-- <LanguageSwitcher /> -->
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

	<!-- Mobile app -->
	<Card>
		<CardHeader>
			<CardTitle class="flex items-center gap-2">
				<Smartphone class="size-4" />
				Mobile app
			</CardTitle>
			<CardDescription>
				Generate a sign-in token for the ValphaSignet mobile app (valid 90 days).
			</CardDescription>
		</CardHeader>
		<CardContent class="space-y-3">
			{#if mobileToken}
				<div class="space-y-2">
					<code class="block max-w-full overflow-x-auto rounded-lg border bg-muted px-3 py-2 text-xs whitespace-nowrap">
						{mobileToken}
					</code>
					<div class="flex gap-2">
						<Button size="sm" variant="outline" onclick={copyMobileToken}>
							{mobileCopied ? 'Copied!' : 'Copy'}
						</Button>
						<Button size="sm" variant="outline" onclick={generateMobileToken} disabled={mobileLoading}>
							{mobileLoading ? 'Generating…' : 'Regenerate'}
						</Button>
					</div>
					<p class="text-xs text-muted-foreground">
						Paste this token in the mobile app under Settings → Connect. Anyone with it can
						read your portfolio data — keep it private.
					</p>
				</div>
			{:else}
				<Button size="sm" onclick={generateMobileToken} disabled={mobileLoading}>
					{#if mobileLoading}
						<Loader2 class="size-4 animate-spin" />
					{/if}
					{mobileLoading ? 'Generating…' : 'Generate token'}
				</Button>
			{/if}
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

	<Separator />
</div>
