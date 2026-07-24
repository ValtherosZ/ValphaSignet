<script lang="ts">
	import { inView, animate, stagger } from 'motion';

	let {
		text,
		class: className = ''
	}: {
		text: string;
		class?: string;
	} = $props();

	let container: HTMLElement;

	const words = $derived(text.split(' '));

	const reduce =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	$effect(() => {
		if (!container || reduce) return;

		const spans = container.querySelectorAll<HTMLElement>('[data-word]');
		spans.forEach((s) => {
			s.style.opacity = '0';
			s.style.display = 'inline-block';
		});

		const stop = inView(container, () => {
			animate(
				spans,
				// @ts-expect-error — motion accepts NodeListOf with keyframe props at runtime
				{ opacity: [0, 1], y: [16, 0] },
				{ duration: 0.4, delay: stagger(0.05), easing: [0.22, 1, 0.36, 1] }
			);
		});

		return () => stop?.();
	});
</script>

<div bind:this={container} class={className}>
	{#each words as word, i}
		<span data-word class="inline-block" style={reduce ? '' : 'opacity:0'}>{word}</span>
		{#if i < words.length - 1}
			{' '}
		{/if}
	{/each}
</div>
