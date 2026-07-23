<script lang="ts">
	import { t } from '$lib/i18n';

	let {
		size = 'md',
		linked = true,
		showTagline = false,
		wordmarkClass = ''
	}: {
		size?: 'sm' | 'md' | 'lg';
		linked?: boolean;
		showTagline?: boolean;
		wordmarkClass?: string;
	} = $props();

	const sizes = {
		sm: { img: 'h-9 w-9', text: 'text-sm', tagline: 'text-xs', gap: 'gap-2' },
		md: { img: 'h-9 w-9', text: 'text-lg', tagline: 'text-xs', gap: 'gap-3' },
		lg: { img: 'h-9 w-9', text: 'text-xl', tagline: 'text-xs', gap: 'gap-3' }
	} as const;

	const s = $derived(sizes[size]);
</script>

{#snippet content()}
	<div class="group flex items-center {s.gap}">
		<img
			src="/logo-square.png"
			alt=""
			class="{s.img} object-contain transition-transform duration-300 hover:scale-110"
		/>
		<div class="flex flex-col leading-tight {wordmarkClass}">
			<span class="font-display {s.text} font-bold tracking-tight text-[var(--ls-text)]">
				Valpha<span class="text-gradient-blue">Signet</span>
			</span>
			{#if showTagline}
				<span class="{s.tagline} text-muted-foreground">{$t('brand.tagline')}</span>
			{/if}
		</div>
	</div>
{/snippet}

{#if linked}
	<a href="/" aria-label="ValphaSignet home">
		{@render content()}
	</a>
{:else}
	{@render content()}
{/if}
