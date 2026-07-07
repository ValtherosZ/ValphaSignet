<script lang="ts">
	import { lang, setLang, t } from '$lib/i18n/index.svelte';
	import { LANGS, type Lang } from '$lib/i18n/translations';
	import Languages from '@lucide/svelte/icons/languages';

	const current = $derived(lang());

	function pick(l: Lang): void {
		if (l === current) return;
		setLang(l);
	}

	const short: Record<Lang, string> = {
		en: 'EN',
		th: 'TH'
	};
</script>

<div
	class="flex items-center justify-between rounded-md border border-input bg-background px-2 py-1 text-xs"
	role="group"
	aria-label={t('page.settings.language')}
>
	<span class="flex items-center gap-1.5 text-muted-foreground">
		<Languages class="size-3.5" />
		<span class="hidden sm:inline">{t('page.settings.language')}</span>
	</span>
	<div class="flex items-center gap-0.5">
		{#each LANGS as l (l)}
			<button
				type="button"
				onclick={() => pick(l)}
				aria-pressed={current === l}
				class="min-w-[28px] rounded px-1.5 py-0.5 font-semibold transition-colors
					{current === l
					? 'bg-foreground text-background'
					: 'text-muted-foreground hover:bg-accent hover:text-foreground'}"
			>
				{short[l]}
			</button>
		{/each}
	</div>
</div>
