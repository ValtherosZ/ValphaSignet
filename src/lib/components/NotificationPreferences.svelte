<script lang="ts">
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import {
		useNotificationPreferences,
		useNotificationPreferencesMutations
	} from '$lib/queries/notification-preferences.svelte';
	import { createForm } from '@tanstack/svelte-form';
	import Bell from '@lucide/svelte/icons/bell';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Crown from '@lucide/svelte/icons/crown';
	import Download from '@lucide/svelte/icons/download';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Send from '@lucide/svelte/icons/send';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import Mail from '@lucide/svelte/icons/mail';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import Unlink from '@lucide/svelte/icons/unlink';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import QrCode from '@lucide/svelte/icons/qr-code';
	import QRCode from 'qrcode';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import {
		isPushSupported,
		isStandaloneDisplay,
		permissionState,
		isSubscribedLocally,
		enableDevicePush,
		disableDevicePush
	} from '$lib/push/web-push';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';

	const LINE_OA_URL = import.meta.env.VITE_LINE_OA_URL || '';

	/** APK download — self-hosted on the site (repo is private, so GitHub
	 * Releases would 404 for anyone not signed in). */
	const APK_URL = import.meta.env.VITE_APK_URL || 'https://www.valphasignet.xyz/valphasignet.apk';

	const prefs = useNotificationPreferences();
	const mutations = useNotificationPreferencesMutations();

	let qrDataUrl = $state<string>('');
	let qrError = $state(false);
	let countdown = $state(0);
	let countdownTimer: ReturnType<typeof setInterval> | null = null;

	const isLinked = $derived(!!prefs.data?.line_user_id);
	const isEnabled = $derived(prefs.data?.line_enabled ?? false);
	const isEmailEnabled = $derived(prefs.data?.email_enabled ?? false);
	const isDigestEnabled = $derived(prefs.data?.email_digest_enabled ?? false);
	const linkCode = $derived(mutations.genLinkCode.data);

	onMount(() => {
		if (LINE_OA_URL) {
			QRCode.toDataURL(LINE_OA_URL, { width: 200, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } })
				.then((url) => (qrDataUrl = url))
				.catch((err) => {
					console.error('[QR] generation failed:', err);
					qrError = true;
				});
		}
		return () => {
			if (countdownTimer) clearInterval(countdownTimer);
		};
	});

	function startCountdown(expiresAt: string) {
		if (countdownTimer) clearInterval(countdownTimer);
		const update = () => {
			const remaining = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000));
			countdown = remaining;
			if (remaining <= 0 && countdownTimer) {
				clearInterval(countdownTimer);
				countdownTimer = null;
			}
		};
		update();
		countdownTimer = setInterval(update, 1000);
	}

	const lineForm = createForm(() => ({
		defaultValues: {
			lineEnabled: isEnabled,
		},
		onSubmit: async ({ value }) => {
			await mutations.toggleLine.mutateAsync(value.lineEnabled);
		}
	}));

	async function handleToggle(enabled: boolean) {
		await mutations.toggleLine.mutateAsync(enabled);
	}

	async function handleEmailToggle(field: 'email_enabled' | 'email_digest_enabled', enabled: boolean) {
		await mutations.toggleEmail.mutateAsync({ [field]: enabled });
	}

	async function handleGenerateCode() {
		await mutations.genLinkCode.mutateAsync();
		if (mutations.genLinkCode.data) {
			startCountdown(mutations.genLinkCode.data.expires_at);
		}
	}

	async function handleUnlink() {
		await mutations.unlink.mutateAsync();
	}

	// ─── Telegram (1-tap deep link: t.me/<bot>?start=<code>) ───────────
	const isTgLinked = $derived(!!prefs.data?.telegram_chat_id);
	const isTgEnabled = $derived(prefs.data?.telegram_enabled ?? false);
	const tgLink = $derived(mutations.startTgLink.data);

	let tgUnlinkOpen = $state(false);

	async function handleStartTgLink() {
		await mutations.startTgLink.mutateAsync();
		if (mutations.startTgLink.data) {
			startCountdown(mutations.startTgLink.data.expires_at);
		}
	}

	async function handleTgToggle(enabled: boolean) {
		await mutations.toggleTelegram.mutateAsync(enabled);
	}

	async function confirmTgUnlink(): Promise<void> {
		await mutations.unlinkTelegram.mutateAsync();
		mutations.startTgLink.reset();
		tgUnlinkOpen = false;
	}

	// ─── Device Push (Web Push / VAPID — rides on the in-app channel) ──
	// Premium+ perk: free members see an upgrade prompt instead of the switch.
	const subQ = useSubscription();
	const isFreeTier = $derived(subQ.data?.status === 'free');

	let pushEnabled = $state(false);
	let pushBusy = $state(false);
	let pushSupported = $state(true);
	let pushDenied = $state(false);
	let iosNeedsInstall = $state(false);

	$effect(() => {
		pushSupported = isPushSupported();
		pushDenied = permissionState() === 'denied';
		// Local check only (the server may know more devices, but the card
		// reflects THIS browser — the device where you enable/disable).
		isSubscribedLocally().then((s) => (pushEnabled = s));
	});

	async function handleEnablePush() {
		pushBusy = true;
		iosNeedsInstall = false;
		const result = await enableDevicePush();
		pushBusy = false;
		pushEnabled = result === 'granted';
		pushDenied = result === 'denied';
		// iOS Safari only pushes for installed PWAs — surface the hint.
		iosNeedsInstall = result === 'denied' && isStandaloneDisplay() === false && /iphone|ipad|ipod/i.test(navigator.userAgent);
	}

	async function handleDisablePush() {
		pushBusy = true;
		await disableDevicePush();
		pushEnabled = false;
		pushBusy = false;
	}

	// Unlinking stops LINE alert delivery — destructive, so confirm first.
	let unlinkOpen = $state(false);

	async function confirmUnlink(): Promise<void> {
		await handleUnlink();
		unlinkOpen = false;
	}

	const formattedCountdown = $derived(
		countdown > 0 ? `${Math.floor(countdown / 60)}:${String(countdown % 60).padStart(2, '0')}` : ''
	);
</script>

<Card>
	<CardHeader>
		<CardTitle class="flex items-center gap-2">
			<Bell class="size-4" />
			Notifications
		</CardTitle>
		<CardDescription>Manage how you receive stock alerts.</CardDescription>
	</CardHeader>
	<CardContent class="space-y-6">
		<!-- LINE OA Section -->
		<div class="rounded-lg border p-4 space-y-4">
			<div class="flex items-start justify-between gap-3">
				<div class="flex items-start gap-3">
					<div class="mt-0.5 flex size-9 items-center justify-center rounded-lg bg-green-500/10">
						<MessageCircle class="size-5 text-green-600" />
					</div>
					<div>
						<div class="flex items-center gap-2">
							<span class="font-medium text-sm">LINE OA</span>
							{#if isLinked}
								<Badge variant="secondary" class="text-[10px] gap-0.5 bg-green-500/15 text-green-600">
									<CheckCircle2 class="size-3"></CheckCircle2>
									Linked
								</Badge>
							{:else if isEnabled}
								<Badge variant="secondary" class="text-[10px]">Pending</Badge>
							{/if}
						</div>
						<p class="text-xs text-muted-foreground mt-0.5">
							Receive alerts via LINE Messaging API.
						</p>
					</div>
				</div>

				<!-- Toggle button -->
				<button
					type="button"
					role="switch"
					aria-checked={isEnabled}
					aria-label="Toggle LINE notifications"
					disabled={mutations.toggleLine.isPending}
					onclick={() => handleToggle(!isEnabled)}
					class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors
						{isEnabled ? 'bg-primary' : 'bg-input'} disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span
						class="pointer-events-none inline-block size-5 transform rounded-full bg-background shadow-lg ring-0 transition-transform
							{isEnabled ? 'translate-x-5' : 'translate-x-0'}"
					></span>
				</button>
			</div>

			<!-- Linking flow: shown when enabled but not yet linked -->
			{#if isEnabled && !isLinked}
				<div class="border-t pt-4 space-y-4">
					<!-- Step 1: Generate code -->
					{#if !linkCode}
						<div class="flex flex-col items-center gap-3 py-2">
							<p class="text-sm text-muted-foreground text-center">
								Generate a verification code, then add our LINE OA and send the code.
							</p>
							<Button onclick={handleGenerateCode} disabled={mutations.genLinkCode.isPending}>
								<QrCode class="size-4" />
								Generate Verification Code
							</Button>
						</div>
					{:else}
						<!-- Step 2: Show QR + code -->
						<div class="grid sm:grid-cols-[auto_1fr] gap-4 items-start">
							<!-- QR Code -->
							{#if qrDataUrl}
								<div class="flex flex-col items-center gap-1">
									<img src={qrDataUrl} alt="LINE OA QR Code" class="rounded-lg border" width="160" height="160" />
									<span class="text-[10px] text-muted-foreground">Scan to add OA</span>
								</div>
							{:else if LINE_OA_URL && !qrError}
								<div class="flex flex-col items-center gap-1">
									<div class="flex size-40 items-center justify-center rounded-lg border bg-muted/40">
										<span class="text-xs text-muted-foreground">Loading QR…</span>
									</div>
								</div>
							{:else}
								<div class="flex flex-col items-center gap-2">
									<div class="flex size-40 items-center justify-center rounded-lg border bg-muted/40 p-3 text-center">
										<a href={LINE_OA_URL || 'https://line.me/R/ti/p/@355wfaqz'} target="_blank" rel="noopener" class="text-xs text-primary underline">
											Add LINE OA
										</a>
									</div>
									<span class="text-[10px] text-muted-foreground">or add @355wfaqz</span>
								</div>
							{/if}

							<div class="space-y-3">
								<div>
									<span class="text-xs font-medium text-muted-foreground uppercase tracking-wide">
										Verification Code
									</span>
									<div class="mt-1 font-mono text-3xl font-bold tracking-[0.3em] tabular-nums">
										{linkCode.code}
									</div>
									{#if formattedCountdown}
										<span class="text-xs text-muted-foreground">
											Expires in {formattedCountdown}
										</span>
									{/if}
								</div>

								{#if !LINE_OA_URL && !qrDataUrl}
									<p class="text-xs text-amber-600 dark:text-amber-400">
										Add our LINE OA as a friend, then send the code above as a message.
									</p>
								{:else}
									<p class="text-xs text-muted-foreground">
										Scan the QR code to add the OA as a friend, then send the code above as a message.
									</p>
								{/if}

								<Button variant="outline" size="sm" onclick={handleGenerateCode} disabled={mutations.genLinkCode.isPending}>
									<RefreshCw class="size-3" />
									Regenerate Code
								</Button>
							</div>
						</div>
					{/if}
				</div>
			{/if}

			<!-- Linked state -->
			{#if isLinked}
				<div class="border-t pt-4 flex items-center justify-between gap-3">
					<div class="flex items-center gap-2 text-sm text-muted-foreground">
						<CheckCircle2 class="size-4 text-green-600" />
						<span>Connected to LINE</span>
					</div>
					<Button variant="outline" size="sm" onclick={() => (unlinkOpen = true)} disabled={mutations.unlink.isPending}>
						<Unlink class="size-3" />
						Unlink
					</Button>
				</div>
			{/if}

			{#if mutations.toggleLine.isError}
				<p class="text-xs text-destructive">Failed to update. Please try again.</p>
			{/if}
		</div>

		<!-- Telegram Section (1-tap deep link) -->
		<div class="rounded-lg border p-4 space-y-4">
			<div class="flex items-start justify-between gap-3">
				<div class="flex items-start gap-3">
					<div class="mt-0.5 flex size-9 items-center justify-center rounded-lg bg-sky-500/10">
						<Send class="size-5 text-sky-500" />
					</div>
					<div>
						<div class="flex items-center gap-2">
							<span class="font-medium text-sm">Telegram Alerts</span>
							{#if isTgLinked}
								<Badge variant="secondary" class="text-[10px] gap-0.5 bg-sky-500/15 text-sky-600">
									<CheckCircle2 class="size-3"></CheckCircle2>
									Linked
								</Badge>
							{/if}
						</div>
						<p class="text-xs text-muted-foreground mt-0.5">
							Receive alerts via Telegram — free and instant.
						</p>
					</div>
				</div>

				<!-- Toggle (only meaningful once linked) -->
				<button
					type="button"
					role="switch"
					aria-checked={isTgEnabled}
					aria-label="Toggle Telegram notifications"
					disabled={!isTgLinked || mutations.toggleTelegram.isPending}
					onclick={() => handleTgToggle(!isTgEnabled)}
					class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors
						{isTgEnabled ? 'bg-primary' : 'bg-input'} disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span
						class="pointer-events-none inline-block size-5 transform rounded-full bg-background shadow-lg ring-0 transition-transform
							{isTgEnabled ? 'translate-x-5' : 'translate-x-0'}"
					></span>
				</button>
			</div>

			<!-- Linking flow -->
			{#if !isTgLinked}
				<div class="border-t pt-4 space-y-3">
					{#if !tgLink}
						<div class="flex flex-col items-center gap-3 py-2">
							<p class="text-sm text-muted-foreground text-center">
								Open our Telegram bot — your code is applied automatically.
							</p>
							<Button onclick={handleStartTgLink} disabled={mutations.startTgLink.isPending}>
								<Send class="size-4" />
								{#if mutations.startTgLink.isPending}Preparing…{:else}Link Telegram{/if}
							</Button>
						</div>
					{:else}
						<div class="space-y-3">
							<div>
								<span class="text-xs font-medium text-muted-foreground uppercase tracking-wide">
									Verification Code
								</span>
								<div class="mt-1 font-mono text-3xl font-bold tracking-[0.3em] tabular-nums">
									{tgLink.code}
								</div>
								{#if tgLink.expires_at}
									<span class="text-xs text-muted-foreground">
										Expires in {formattedCountdown}
									</span>
								{/if}
							</div>
							<div class="flex gap-2">
								<Button onclick={() => window.open(tgLink.url, '_blank', 'noopener')}>
									<Send class="size-4" />
									Open Telegram
								</Button>
								<Button
									variant="outline"
									size="sm"
									onclick={handleStartTgLink}
									disabled={mutations.startTgLink.isPending}
								>
									<RefreshCw class="size-3" />
									New Code
								</Button>
							</div>
							<p class="text-xs text-muted-foreground">
								The bot links your account automatically when it opens. Done? <button
									type="button"
									class="text-primary underline"
									onclick={() => prefs.refetch()}>Check again</button
								>
							</p>
						</div>
					{/if}
				</div>
			{:else}
				<!-- Linked state -->
				<div class="border-t pt-4 flex items-center justify-between gap-3">
					<div class="flex items-center gap-2 text-sm text-muted-foreground">
						<CheckCircle2 class="size-4 text-sky-500" />
						<span>Connected to Telegram</span>
					</div>
					<Button variant="outline" size="sm" onclick={() => (tgUnlinkOpen = true)} disabled={mutations.unlinkTelegram.isPending}>
						<Unlink class="size-3" />
						Unlink
					</Button>
				</div>
			{/if}

			{#if mutations.toggleTelegram.isError}
				<p class="text-xs text-destructive">Failed to update. Please try again.</p>
			{/if}
		</div>

		<!-- Device Push Section (Web Push / VAPID) — Premium+ perk -->
		<div class="rounded-lg border p-4 space-y-4">
			<div class="flex items-start justify-between gap-3">
				<div class="flex items-start gap-3">
					<div class="mt-0.5 flex size-9 items-center justify-center rounded-lg bg-violet-500/10">
						<BellRing class="size-5 text-violet-600" />
					</div>
					<div>
						<div class="flex items-center gap-2">
							<span class="font-medium text-sm">Device Notifications</span>
							{#if pushEnabled}
								<Badge variant="secondary" class="text-[10px] gap-0.5 bg-violet-500/15 text-violet-600">
									<CheckCircle2 class="size-3"></CheckCircle2>
									On
								</Badge>
							{/if}
						</div>
						<p class="text-xs text-muted-foreground mt-0.5">
							Push alerts to this device even when the app is closed. Rides on the In-app channel.
						</p>
					</div>
				</div>

				{#if isFreeTier}
					<Badge variant="secondary" class="shrink-0 gap-1 bg-amber-500/15 text-amber-600">
						<Crown class="size-3" />
						Premium
					</Badge>
				{:else}
					<button
						type="button"
						role="switch"
						aria-checked={pushEnabled}
						aria-label="Toggle device notifications"
						disabled={!pushSupported || pushDenied || pushBusy}
						onclick={() => (pushEnabled ? handleDisablePush() : handleEnablePush())}
						class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors
							{pushEnabled ? 'bg-primary' : 'bg-input'} disabled:cursor-not-allowed disabled:opacity-50"
					>
						<span
							class="pointer-events-none inline-block size-5 transform rounded-full bg-background shadow-lg ring-0 transition-transform
								{pushEnabled ? 'translate-x-5' : 'translate-x-0'}"
						></span>
					</button>
				{/if}
			</div>

			{#if isFreeTier}
				<p class="text-xs text-muted-foreground">
					Device notifications are part of the Premium plan.
					<button type="button" class="text-primary underline" onclick={() => goto('/pricing')}>Upgrade to unlock</button>
					— alerts still reach you via Telegram, LINE and email.
				</p>
			{:else if !pushSupported}
				<p class="text-xs text-muted-foreground">This browser doesn't support web push notifications.</p>
			{:else if pushDenied}
				<p class="text-xs text-amber-600 dark:text-amber-400">
					Notifications are blocked for this site — allow them in your browser settings, then reload.
					{#if iosNeedsInstall}
						On iPhone/iPad, first add the app to your Home Screen (Share → Add to Home Screen), then enable notifications inside it.
					{/if}
				</p>
			{/if}
		</div>

		<!-- Android App Section — Premium+ perk -->
		{#if !isFreeTier}
			<div class="rounded-lg border p-4 space-y-3">
				<div class="flex items-start gap-3">
					<div class="mt-0.5 flex size-9 items-center justify-center rounded-lg bg-emerald-500/10">
						<Smartphone class="size-5 text-emerald-600" />
					</div>
					<div class="flex-1 space-y-2">
						<div>
							<span class="font-medium text-sm">ValphaSignet for Android</span>
							<p class="text-xs text-muted-foreground mt-0.5">
								The native Android app with push notifications — install the APK on your phone.
							</p>
						</div>
						<div class="flex flex-wrap gap-2">
							<Button
								size="sm"
								onclick={() => window.open(APK_URL, '_blank', 'noopener')}
							>
								<Download class="size-4" />
								Download APK
							</Button>
						</div>
						<p class="text-[11px] text-muted-foreground">
							Open the downloaded file → allow "install from unknown sources" → sign in. Updates arrive automatically — the app always loads the live site.
							On iPhone/iPad: open this site in Safari → Share → <strong>Add to Home Screen</strong> for the same experience.
						</p>
					</div>
				</div>
			</div>
		{/if}

		<!-- Email Section -->
		<div class="rounded-lg border p-4 space-y-4">
			<!-- Alert emails -->
			<div class="flex items-start justify-between gap-3">
				<div class="flex items-start gap-3">
					<div class="mt-0.5 flex size-9 items-center justify-center rounded-lg bg-blue-500/10">
						<Mail class="size-5 text-blue-600" />
					</div>
					<div>
						<span class="font-medium text-sm">Email Alerts</span>
						<p class="text-xs text-muted-foreground mt-0.5">
							Receive triggered alert notifications via email.
						</p>
					</div>
				</div>
				<button
					type="button"
					role="switch"
					aria-checked={isEmailEnabled}
					aria-label="Toggle email alerts"
					disabled={mutations.toggleEmail.isPending}
					onclick={() => handleEmailToggle('email_enabled', !isEmailEnabled)}
					class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors
						{isEmailEnabled ? 'bg-primary' : 'bg-input'} disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span
						class="pointer-events-none inline-block size-5 transform rounded-full bg-background shadow-lg ring-0 transition-transform
							{isEmailEnabled ? 'translate-x-5' : 'translate-x-0'}"
					></span>
				</button>
			</div>

			<!-- Daily digest email -->
			<div class="flex items-start justify-between gap-3 border-t pt-4">
				<div class="flex items-start gap-3">
					<div class="mt-0.5 flex size-9 items-center justify-center rounded-lg bg-amber-500/10">
						<Bell class="size-5 text-amber-600" />
					</div>
					<div>
						<span class="font-medium text-sm">Daily Digest Email</span>
						<p class="text-xs text-muted-foreground mt-0.5">
							Get a daily summary of your portfolio movers at market close.
						</p>
					</div>
				</div>
				<button
					type="button"
					role="switch"
					aria-checked={isDigestEnabled}
					aria-label="Toggle daily digest email"
					disabled={mutations.toggleEmail.isPending}
					onclick={() => handleEmailToggle('email_digest_enabled', !isDigestEnabled)}
					class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors
						{isDigestEnabled ? 'bg-primary' : 'bg-input'} disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span
						class="pointer-events-none inline-block size-5 transform rounded-full bg-background shadow-lg ring-0 transition-transform
							{isDigestEnabled ? 'translate-x-5' : 'translate-x-0'}"
					></span>
				</button>
			</div>

			{#if mutations.toggleEmail.isError}
				<p class="text-xs text-destructive">Failed to update. Please try again.</p>
			{/if}
		</div>
	</CardContent>
</Card>

<ConfirmDialog
	bind:open={unlinkOpen}
	title="Unlink LINE?"
	description="You'll stop receiving LINE alerts immediately. You can re-link anytime with a new code."
	confirmLabel="Unlink"
	pending={mutations.unlink.isPending}
	onconfirm={confirmUnlink}
/>

<ConfirmDialog
	bind:open={tgUnlinkOpen}
	title="Unlink Telegram?"
	description="You'll stop receiving Telegram alerts immediately. You can re-link anytime with a new code."
	confirmLabel="Unlink"
	pending={mutations.unlinkTelegram.isPending}
	onconfirm={confirmTgUnlink}
/>
