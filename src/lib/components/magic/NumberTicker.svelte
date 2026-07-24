<script lang="ts">
	let {
		value,
		duration = 1500,
		className = ''
	}: {
		value: number;
		duration?: number;
		className?: string;
	} = $props();

	let display = $state(0);

	$effect(() => {
		const target = value;
		const start = performance.now();
		let raf = 0;

		function tick(now: number) {
			const elapsed = now - start;
			const progress = Math.min(elapsed / duration, 1);
			// ease-out cubic
			const eased = 1 - Math.pow(1 - progress, 3);
			display = target * eased;
			if (progress < 1) raf = requestAnimationFrame(tick);
			else display = target;
		}

		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	});

	const formatted = $derived(
		value >= 1000
			? (display / 1000).toFixed(display >= 10000 ? 0 : 1) + 'K'
			: Math.round(display).toString()
	);
</script>

<span class="tabular-nums {className}">{formatted}</span>
