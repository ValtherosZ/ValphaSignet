<!--
	In-app "Report a problem" popup — opened from the sidebar nav button in
	the (app) layout. Message-only by design: the sender's email is resolved
	server-side from the signed-in Clerk user (POST /api/support), so the
	form can't be spoofed and replies always reach the real account.
-->
<script lang="ts">
	import {
		Dialog,
		DialogContent,
		Description,
		Footer,
		Header,
		Title
	} from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Textarea } from '$lib/components/ui/textarea';
	import { bff } from '$lib/api-client/index';
	import { toast } from 'svelte-sonner';
	import CircleHelp from '@lucide/svelte/icons/circle-help';
	import { t } from '$lib/i18n';

	let { open = $bindable(false) } = $props();

	let name = $state('');
	let message = $state('');
	let sending = $state(false);
	let error = $state<string | null>(null);

	const valid = $derived(message.trim().length >= 10 && message.trim().length <= 4000);

	function reset(): void {
		name = '';
		message = '';
		sending = false;
		error = null;
	}

	async function submit(): Promise<void> {
		if (!valid || sending) return;
		sending = true;
		error = null;
		try {
			// bff() throws ApiError (server's {error} message) on any non-2xx.
			await bff<{ ok: boolean }>('/api/support', {
				method: 'POST',
				body: { message: message.trim(), name: name.trim() || undefined }
			});
			toast.success($t('report.success'));
			open = false;
			reset();
		} catch (e) {
			error = e instanceof Error ? e.message : $t('report.error');
		} finally {
			sending = false;
		}
	}
</script>

<Dialog
	bind:open
	onOpenChange={(value) => {
		if (!value) reset();
	}}
>
	<DialogContent class="max-w-md">
		<Header>
			<Title class="flex items-center gap-2">
				<CircleHelp class="size-4 shrink-0" />
				{$t('report.title')}
			</Title>
			<Description>{$t('report.description')}</Description>
		</Header>

		<form
			class="space-y-4"
			onsubmit={(e) => {
				e.preventDefault();
				void submit();
			}}
		>
			{#if error}
				<p class="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
					{error}
				</p>
			{/if}

			<div class="space-y-1.5">
				<Label for="report-name">{$t('report.nameLabel')}</Label>
				<Input
					id="report-name"
					bind:value={name}
					placeholder={$t('report.namePlaceholder')}
					maxlength={80}
				/>
			</div>

			<div class="space-y-1.5">
				<Label for="report-message">{$t('report.messageLabel')}</Label>
				<Textarea
					id="report-message"
					bind:value={message}
					placeholder={$t('report.placeholder')}
					maxlength={4000}
					rows={5}
					required
				/>
				<p class="text-xs text-muted-foreground">
					{#if message.trim().length > 0 && message.trim().length < 10}
						{$t('report.tooShort')}
					{/if}
				</p>
			</div>

			<Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={sending}>
					{$t('report.cancel')}
				</Button>
				<Button type="submit" disabled={!valid || sending}>
					{sending ? $t('report.sending') : $t('report.submit')}
				</Button>
			</Footer>
		</form>
	</DialogContent>
</Dialog>
