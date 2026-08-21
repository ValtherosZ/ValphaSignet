<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { t } from '$lib/i18n';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import { getQueryClient } from '$lib/queries/query-client';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	let resetSubmitting = $state(false);
	let resetError = $state<string | null>(null);
	let resetConfirmText = $state('');
	let resetResult = $state<{ trades: number; entries: number; positions: number } | null>(null);

	const canExecuteReset = $derived(
		resetConfirmText.trim().toUpperCase() === 'RESET' && !resetSubmitting
	);

	function clearState(): void {
		resetError = null;
		resetConfirmText = '';
		resetResult = null;
		resetSubmitting = false;
	}

	async function submitReset(): Promise<void> {
		resetSubmitting = true;
		resetError = null;
		try {
			const res = await fetch('/api/assets', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'reset' })
			});
			if (!res.ok) {
				const j = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(j.error || `Failed (${res.status})`);
			}
			const data = (await res.json()) as {
				deleted?: { trades: number; entries: number; positions: number };
			};
			resetResult = data.deleted ?? { trades: 0, entries: 0, positions: 0 };
			const qc = getQueryClient();
			await qc.invalidateQueries({ queryKey: ['auth'] });
			await qc.invalidateQueries({ queryKey: ['quotes'] });
		} catch (err) {
			resetError = err instanceof Error ? err.message : 'Failed to reset data.';
		} finally {
			resetSubmitting = false;
		}
	}
</script>

<Dialog.Root
	bind:open
	onOpenChange={(v) => {
		if (!v) clearState();
	}}
>
	<Dialog.Content class="sm:max-w-md gap-0 overflow-hidden p-0">
		{#if resetResult}
			<!-- ===== Success state ===== -->
			<div class="flex flex-col items-center gap-4 p-8 text-center">
				<div class="flex size-14 items-center justify-center rounded-full bg-emerald-500/15">
					<CircleCheck class="size-7 text-emerald-500" />
				</div>
				<div>
					<h2 class="text-lg font-semibold">{$t('reset.success.title')}</h2>
					<p class="mt-1 text-sm text-muted-foreground">
						Deleted {resetResult.trades} trade{resetResult.trades === 1 ? '' : 's'},
						{resetResult.positions} position{resetResult.positions === 1 ? '' : 's'},
						{resetResult.entries} entr{resetResult.entries === 1 ? 'y' : 'ies'}.
					</p>
					<p class="mt-0.5 text-xs text-emerald-500">{$t('reset.success.cashKept')}</p>
				</div>
				<Button class="mt-2 w-full" onclick={() => (open = false)}>
					Done
				</Button>
			</div>
		{:else}
			<!-- ===== Warning header (gradient) ===== -->
			<div class="flex flex-col items-center gap-3 bg-gradient-to-b from-red-500/15 to-transparent px-8 pb-5 pt-8 text-center">
				<div class="flex size-14 animate-pulse items-center justify-center rounded-full bg-red-500/20 ring-4 ring-red-500/10">
					<TriangleAlert class="size-7 text-red-500" />
				</div>
				<div>
					<h2 class="text-lg font-semibold text-red-500">{$t('reset.title')}</h2>
					<p class="text-sm text-muted-foreground">{$t('reset.subtitle')}</p>
				</div>
			</div>

			<!-- ===== Impact list ===== -->
			<div class="space-y-4 px-8 py-5">
				<div class="space-y-2">
					<p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">{$t('reset.warning')}</p>
					<div class="space-y-1.5">
						<div class="flex items-center gap-2.5 rounded-lg bg-red-500/5 px-3 py-2 text-sm">
							<span class="size-1.5 rounded-full bg-red-500"></span>
							<span class="flex-1">{$t('reset.allTrades')}</span>
						</div>
						<div class="flex items-center gap-2.5 rounded-lg bg-red-500/5 px-3 py-2 text-sm">
							<span class="size-1.5 rounded-full bg-red-500"></span>
							<span class="flex-1">{$t('reset.allPositions')}</span>
						</div>
						<div class="flex items-center gap-2.5 rounded-lg bg-red-500/5 px-3 py-2 text-sm">
							<span class="size-1.5 rounded-full bg-red-500"></span>
							<span class="flex-1">{$t('reset.allEntries')}</span>
						</div>
					</div>
					<div class="flex items-center gap-2.5 rounded-lg bg-emerald-500/10 px-3 py-2 text-sm">
						<span class="size-1.5 rounded-full bg-emerald-500"></span>
						<span class="flex-1 font-medium text-emerald-600">{$t('reset.cashKept')}</span>
					</div>
				</div>

				<!-- ===== Type to confirm ===== -->
				<div class="space-y-2">
					<label for="reset-confirm" class="text-xs font-medium text-muted-foreground">
						Type <span class="font-bold text-foreground">RESET</span> to confirm
					</label>
					<Input
						id="reset-confirm"
						bind:value={resetConfirmText}
						placeholder="RESET"
						autocomplete="off"
						class="text-center font-bold tracking-widest uppercase transition-colors
							{resetConfirmText.trim().toUpperCase() === 'RESET'
							? 'border-emerald-500/50 bg-emerald-500/5 text-emerald-600'
							: ''}"
					/>
				</div>

				{#if resetError}
					<p class="text-xs text-destructive">{resetError}</p>
				{/if}

				<!-- ===== Buttons ===== -->
				<div class="flex gap-3 pt-1">
					<Button type="button" variant="outline" class="flex-1" onclick={() => (open = false)} disabled={resetSubmitting}>
						Cancel
					</Button>
					<Button
						type="button"
						variant="destructive"
						class="flex-1"
						onclick={submitReset}
						disabled={!canExecuteReset}
					>
						{resetSubmitting ? $t('action.deleting') : $t('action.deleteEverything')}
					</Button>
				</div>
			</div>
		{/if}
	</Dialog.Content>
</Dialog.Root>
