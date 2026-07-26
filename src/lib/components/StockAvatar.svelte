<script lang="ts" module>
	const PALETTE = [
		'var(--chart-1)',
		'var(--chart-2)',
		'var(--chart-5)',
		'var(--muted-foreground)',
	];

	function hashSymbol(sym: string): number {
		let h = 0;
		for (let i = 0; i < sym.length; i++) {
			h = ((h << 5) - h + sym.charCodeAt(i)) | 0;
		}
		return Math.abs(h);
	}

	function initials(sym: string): string {
		const clean = sym.replace(/[^A-Z]/gi, '');
		return clean.length <= 2 ? clean : clean.slice(0, 2);
	}

	export function avatarColor(sym: string): string {
		return PALETTE[hashSymbol(sym.toUpperCase()) % PALETTE.length];
	}

	export function avatarInitials(sym: string): string {
		return initials(sym.toUpperCase());
	}
</script>

<script lang="ts">
	let {
		symbol,
		size = 'md',
		class: className = ''
	}: {
		symbol: string;
		size?: 'xs' | 'sm' | 'md' | 'lg';
		class?: string;
	} = $props();

	const dimensions = {
		xs: { box: 'size-5 text-[9px]', radius: 'rounded-full' },
		sm: { box: 'size-6 text-[10px]', radius: 'rounded-full' },
		md: { box: 'size-8 text-xs', radius: 'rounded-full' },
		lg: { box: 'size-10 text-sm', radius: 'rounded-full' }
	};

	const d = $derived(dimensions[size]);
	const color = $derived(avatarColor(symbol));
	const text = $derived(avatarInitials(symbol));
</script>

<span
	class="inline-flex shrink-0 items-center justify-center font-bold text-white {d.box} {d.radius} {className}"
	style="background-color: {color}"
	aria-label={symbol}
>
	{text}
</span>
