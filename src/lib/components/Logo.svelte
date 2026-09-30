<script lang="ts">
	import { t } from '$lib/i18n';
	import { logoEntrance, shouldPlayLogoIntro, markLogoIntroPlayed } from '$lib/actions/logo-entrance';

	let {
		size = 'md',
		linked = true,
		showTagline = false,
		tagline,
		wordmarkClass = '',
		animate = false
	}: {
		size?: 'sm' | 'md' | 'lg' | 'xl';
		linked?: boolean;
		showTagline?: boolean;
		/** Overrides the i18n tagline (e.g. the header's current-plan badge). */
		tagline?: string;
		wordmarkClass?: string;
		/** Play the first-start entrance (once per tab session). */
		animate?: boolean;
	} = $props();

	// xl: boot-screen / splash size — the gate renders centered on a full
	// screen, where the shared 36px mark read as tiny (all other sizes keep
	// the compact header mark; only text scales).
	const sizes = {
		sm: { img: 'h-9 w-9', text: 'text-sm', tagline: 'text-xs', gap: 'gap-2' },
		md: { img: 'h-9 w-9', text: 'text-lg', tagline: 'text-xs', gap: 'gap-3' },
		lg: { img: 'h-9 w-9', text: 'text-xl', tagline: 'text-xs', gap: 'gap-3' },
		xl: { img: 'h-14 w-14', text: 'text-2xl', tagline: 'text-sm', gap: 'gap-4' }
	} as const;

	const s = $derived(sizes[size]);

	// Session gate resolved once per instance (closure read — the prop is
	// static per usage) so mark + wordmark animate together; the flag is then
	// set on mount so remounts (nav, back-nav) render statically.
	const playIntro = $derived.by(() => animate && shouldPlayLogoIntro());
	$effect(() => {
		if (playIntro) markLogoIntroPlayed();
	});
</script>

{#snippet content()}
	<div class="group flex items-center {s.gap}">
		<img
			src="/logo-square.png"
			alt=""
			class="{s.img} object-contain transition-transform duration-300 hover:scale-110"
			use:logoEntrance={{ enabled: playIntro, variant: 'mark' }}
		/>
		<div
			class="flex flex-col leading-tight {wordmarkClass}"
			use:logoEntrance={{ enabled: playIntro, variant: 'wordmark', delay: 80 }}
		>
			<span class="font-display {s.text} font-bold tracking-tight text-[var(--ls-text)]">
				Valpha<span class="text-gradient-blue">Signet</span>
			</span>
		{#if showTagline}
			<span class="{s.tagline} text-muted-foreground">{tagline ?? $t('brand.tagline')}</span>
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
