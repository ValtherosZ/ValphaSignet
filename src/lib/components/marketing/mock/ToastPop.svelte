<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import MessageSquare from '@lucide/svelte/icons/message-square';

	let {
		kind = 'alert',
		title,
		description,
		time,
		class: className = ''
	}: {
		/** alert = bell (target hit) · insight = sparkles (AI Likely:) · line = LINE delivery */
		kind?: 'alert' | 'insight' | 'line';
		title: string;
		description: string;
		time?: string;
		class?: string;
	} = $props();

	const ICONS = {
		alert: Bell,
		insight: Sparkles,
		line: MessageSquare
	} as const;

	const Icon = $derived(ICONS[kind]);
	const accent = $derived(
		kind === 'alert'
			? 'var(--ls-emphasis)'
			: kind === 'insight'
				? 'var(--ls-action-primary)'
				: 'var(--ls-content-muted)'
	);
</script>

<!-- In-app notification toast look (svelte-sonner style) rendered with the
     landing's own tokens. Decorative only. -->
<div
	aria-hidden="true"
	class="mock pointer-events-none w-64 rounded-xl border border-hairline bg-surface-card p-3 shadow-[0_18px_44px_rgb(0_0_0/0.18)] backdrop-blur-md {className}"
>
	<div class="flex items-start gap-2.5">
		<span
			class="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg"
			style="background: color-mix(in srgb, {accent} 14%, transparent); color: {accent}"
		>
			<Icon class="size-3.5" />
		</span>
		<div class="min-w-0 flex-1">
			<p class="truncate text-[0.8125rem] leading-tight font-semibold text-ink">{title}</p>
			<p class="mt-0.5 line-clamp-2 text-[0.6875rem] leading-relaxed text-ink-2">{description}</p>
			{#if time}
				<p class="num mt-1 text-[0.5625rem] tracking-widest text-ink-3 uppercase">{time}</p>
			{/if}
		</div>
	</div>
</div>
