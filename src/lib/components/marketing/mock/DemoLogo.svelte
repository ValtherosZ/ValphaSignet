<script lang="ts">
	import { onImgError } from '$lib/actions/onImgError';
	/**
	 * Static logo for the marketing mock data — mirrors `StockLogo`'s props
	 * but NEVER hits the network. The landing page is the highest-traffic
	 * public page; rendering the live component there fired 11
	 * `/api/logoid` BFF + Worker round-trips per visitor for illustrative
	 * symbols. The demo symbol set is hardcoded (`$lib/data/portfolio`), so
	 * the URLs are pinned here — same images the app renders (slugs mirrored
	 * from the gateway's `symbol_logoids` D1 table).
	 *
	 * Unknown symbols fall back to the initials avatar (never a fetch).
	 */
	import StockAvatar from '$lib/components/StockAvatar.svelte';

	const TV_LOGO_BASE = 'https://s3-symbol-logo.tradingview.com';

	const DEMO_LOGOS: Record<string, string> = {
		NVDA: `${TV_LOGO_BASE}/nvidia.svg`,
		AAPL: `${TV_LOGO_BASE}/apple.svg`,
		MSFT: `${TV_LOGO_BASE}/microsoft.svg`,
		GOOGL: `${TV_LOGO_BASE}/alphabet.svg`,
		AMZN: `${TV_LOGO_BASE}/amazon.svg`,
		META: `${TV_LOGO_BASE}/meta.svg`,
		TSLA: `${TV_LOGO_BASE}/tesla.svg`,
		TSM: `${TV_LOGO_BASE}/taiwan-semiconductor.svg`,
		ASML: `${TV_LOGO_BASE}/asml.svg`,
		VOO: `${TV_LOGO_BASE}/vanguard.svg`,
		SPY: `${TV_LOGO_BASE}/spdr-sandp500-etf-tr.svg`,
		'BTC-USD': '/crypto-logos/btc.svg',
		'ETH-USD': '/crypto-logos/eth.svg',
		'SOL-USD': '/crypto-logos/sol.svg'
	};

	let {
		symbol,
		size = 'md',
		class: className = ''
	}: {
		symbol: string;
		size?: 'xs' | 'sm' | 'md' | 'lg';
		class?: string;
	} = $props();

	const logoUrl = $derived(DEMO_LOGOS[symbol.toUpperCase()] ?? null);
	const showImg = $derived(!!logoUrl);

	let imgError = $state(false);
</script>

{#if showImg && logoUrl && !imgError}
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
