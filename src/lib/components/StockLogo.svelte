<script lang="ts">
	import { onImgError } from '$lib/actions/onImgError';
	import { createQuery } from '@tanstack/svelte-query';
	import StockAvatar from './StockAvatar.svelte';
	import { bff } from '$lib/api-client/index';

	let {
		symbol,
		size = 'md',
		class: className = ''
	}: {
		symbol: string;
		size?: 'xs' | 'sm' | 'md' | 'lg';
		class?: string;
	} = $props();

	const query = createQuery(() => ({
		queryKey: ['logoid', symbol.toUpperCase()],
		queryFn: async () => {
			// SDK transport; graceful null on any failure (cache-safe).
			try {
				return await bff<{ url: string | null }>(`/api/logoid?symbol=${encodeURIComponent(symbol)}`);
			} catch {
				return { url: null };
			}
		},
		staleTime: 24 * 60 * 60_000,
		gcTime: 7 * 24 * 60 * 60_000,
		retry: 0
	}));

	let imgError = $state(false);

	const logoUrl = $derived(query.data?.url ?? null);
	const showImg = $derived(!!logoUrl && !imgError);
</script>

{#if showImg && logoUrl}
	<img
		src={logoUrl}
		alt={symbol}
		class="shrink-0 object-contain rounded-full {className}"
		style={
			size === 'xs'
				? 'width:20px;height:20px'
				: size === 'sm'
					? 'width:24px;height:24px'
					: size === 'lg'
						? 'width:40px;height:40px'
						: 'width:32px;height:32px'
		}
		loading="lazy"
		use:onImgError={() => (imgError = true)}
	/>
{:else}
	<StockAvatar {symbol} {size} class={className} />
{/if}
