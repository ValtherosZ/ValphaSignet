<script lang="ts">
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { Input } from '$lib/components/ui/input';
	import {
		useNotificationPreferences,
		useNotificationPreferencesMutations
	} from '$lib/queries/notification-preferences.svelte';
	import { createForm } from '@tanstack/svelte-form';
	import Bell from '@lucide/svelte/icons/bell';
	import MessageCircle from '@lucide/svelte/icons/message-circle';
	import Smartphone from '@lucide/svelte/icons/smartphone';
	import Mail from '@lucide/svelte/icons/mail';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import Unlink from '@lucide/svelte/icons/unlink';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import QrCode from '@lucide/svelte/icons/qr-code';
	import QRCode from 'qrcode';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import { onMount } from 'svelte';

	const LINE_OA_URL = import.meta.env.VITE_LINE_OA_URL || '';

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

	// ─── WhatsApp (flow B: phone + code verified in-app) ──────────────
	const isWaLinked = $derived(!!prefs.data?.whatsapp_linked_at);
	const isWaEnabled = $derived(prefs.data?.whatsapp_enabled ?? false);
	const waCodeSent = $derived(!!mutations.sendWaCode.data);

	let waPhoneInput = $state('');
	let waCodeInput = $state('');
	let waError = $state<string | null>(null);
	let waUnlinkOpen = $state(false);

	async function handleSendWaCode() {
		waError = null;
		try {
			await mutations.sendWaCode.mutateAsync(waPhoneInput);
		} catch (e: any) {
			waError =
				e?.error === 'phone_in_use'
					? 'This number is already linked to another account.'
					: e?.error === 'whatsapp_not_configured'
						? 'WhatsApp alerts are not configured yet. Try again later.'
						: e?.error === 'send_failed'
							? 'Could not send the code. Check the number and try again.'
							: e?.error === 'phone_invalid'
								? 'Enter a valid phone number (e.g. +66812345678).'
								: 'Something went wrong. Please try again.';
		}
	}

	async function handleVerifyWaCode() {
		waError = null;
		try {
			const r = await mutations.verifyWaCode.mutateAsync(waCodeInput);
			if (!r.ok) waError = 'Invalid code. Please try again.';
		} catch (e: any) {
			waError =
				e?.error === 'code_invalid'
					? 'Invalid or expired code. Request a new one.'
					: e?.error === 'phone_in_use'
						? 'This number is already linked to another account.'
						: 'Verification failed. Please try again.';
		}
	}

	async function handleWaToggle(enabled: boolean) {
		await mutations.toggleWhatsapp.mutateAsync(enabled);
	}

	async function confirmWaUnlink(): Promise<void> {
		await mutations.unlinkWhatsapp.mutateAsync();
		waPhoneInput = '';
		waCodeInput = '';
		waUnlinkOpen = false;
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

		<!-- WhatsApp Section (flow B: phone + code verified in-app) -->
		<div class="rounded-lg border p-4 space-y-4">
			<div class="flex items-start justify-between gap-3">
				<div class="flex items-start gap-3">
					<div class="mt-0.5 flex size-9 items-center justify-center rounded-lg bg-emerald-500/10">
						<Smartphone class="size-5 text-emerald-600" />
					</div>
					<div>
						<div class="flex items-center gap-2">
							<span class="font-medium text-sm">WhatsApp Alerts</span>
							{#if isWaLinked}
								<Badge variant="secondary" class="text-[10px] gap-0.5 bg-emerald-500/15 text-emerald-600">
									<CheckCircle2 class="size-3"></CheckCircle2>
									Linked
								</Badge>
							{/if}
						</div>
						<p class="text-xs text-muted-foreground mt-0.5">
							Receive alerts on your WhatsApp via the official Meta Business API.
						</p>
					</div>
				</div>

				<!-- Toggle (only meaningful once linked) -->
				<button
					type="button"
					role="switch"
					aria-checked={isWaEnabled}
					aria-label="Toggle WhatsApp notifications"
					disabled={!isWaLinked || mutations.toggleWhatsapp.isPending}
					onclick={() => handleWaToggle(!isWaEnabled)}
					class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors
						{isWaEnabled ? 'bg-primary' : 'bg-input'} disabled:cursor-not-allowed disabled:opacity-50"
				>
					<span
						class="pointer-events-none inline-block size-5 transform rounded-full bg-background shadow-lg ring-0 transition-transform
							{isWaEnabled ? 'translate-x-5' : 'translate-x-0'}"
					></span>
				</button>
			</div>

			<!-- Linking flow -->
			{#if !isWaLinked}
				<div class="border-t pt-4 space-y-3">
					{#if !waCodeSent}
						<!-- Step 1: enter phone -->
						<div class="space-y-2">
							<span class="text-xs font-medium text-muted-foreground uppercase tracking-wide">Your WhatsApp number</span>
							<div class="flex gap-2">
								<Input
									type="tel"
									placeholder="+66 81 234 5678"
									bind:value={waPhoneInput}
									class="h-9"
								/>
								<Button
									size="sm"
									onclick={handleSendWaCode}
									disabled={waPhoneInput.trim().length < 8 || mutations.sendWaCode.isPending}
								>
									{#if mutations.sendWaCode.isPending}Sending…{:else}Send Code{/if}
								</Button>
							</div>
							<p class="text-xs text-muted-foreground">We'll text a 6-digit code to this number (valid 10 minutes).</p>
						</div>
					{:else}
						<!-- Step 2: enter the received code -->
						<div class="space-y-2">
							<span class="text-xs font-medium text-muted-foreground uppercase tracking-wide">Verification code</span>
							<div class="flex gap-2">
								<Input
									type="text"
									inputmode="numeric"
									maxlength="6"
									placeholder="123456"
									bind:value={waCodeInput}
									class="h-9 font-mono tracking-[0.3em]"
								/>
								<Button
									size="sm"
									onclick={handleVerifyWaCode}
									disabled={!/^\d{6}$/.test(waCodeInput) || mutations.verifyWaCode.isPending}
								>
									{#if mutations.verifyWaCode.isPending}Verifying…{:else}Verify{/if}
								</Button>
							</div>
							<p class="text-xs text-muted-foreground">
								Sent to {waPhoneInput}. <button
									type="button"
									class="text-primary underline"
									onclick={() => {
										mutations.sendWaCode.reset();
										waCodeInput = '';
										waError = null;
									}}>Use a different number</button
								>
							</p>
						</div>
					{/if}
					{#if waError}
						<p class="text-xs text-destructive">{waError}</p>
					{/if}
				</div>
			{:else}
				<!-- Linked state -->
				<div class="border-t pt-4 flex items-center justify-between gap-3">
					<div class="flex items-center gap-2 text-sm text-muted-foreground">
						<CheckCircle2 class="size-4 text-emerald-600" />
						<span>Connected{prefs.data?.whatsapp_phone ? ` · ${prefs.data.whatsapp_phone.slice(0, 3)}•••••${prefs.data.whatsapp_phone.slice(-4)}` : ''}</span>
					</div>
					<Button variant="outline" size="sm" onclick={() => (waUnlinkOpen = true)} disabled={mutations.unlinkWhatsapp.isPending}>
						<Unlink class="size-3" />
						Unlink
					</Button>
				</div>
			{/if}

			{#if mutations.toggleWhatsapp.isError}
				<p class="text-xs text-destructive">Failed to update. Please try again.</p>
			{/if}
		</div>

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
	bind:open={waUnlinkOpen}
	title="Unlink WhatsApp?"
	description="You'll stop receiving WhatsApp alerts immediately. You can re-link anytime with a new code."
	confirmLabel="Unlink"
	pending={mutations.unlinkWhatsapp.isPending}
	onconfirm={confirmWaUnlink}
/>
