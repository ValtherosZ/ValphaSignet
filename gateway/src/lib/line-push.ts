/**
 * Worker-compatible LINE Messaging API push (no `node:crypto`).
 *
 * Sends Flex Bubble messages for triggered alerts. The existing
 * `src/lib/server/line.ts` (SvelteKit) uses `node:crypto` for webhook
 * signature verification — not needed here since the Worker only pushes
 * outbound (no webhook verification). Plain `fetch()` is fully Worker-safe.
 */
import type { Env } from '../env';
import type { EconomicEvent } from '../providers/forex-factory';
import { isCryptoSymbol } from '../market-hours';

const LINE_PUSH_URL = 'https://api.line.me/v2/bot/message/push';

/** Data needed to build a single alert Flex Bubble. */
export interface LineAlertData {
	symbol: string;
	/** Display price (e.g. `$210.96`). */
	priceLabel: string;
	/** Signed change percent (e.g. `+4.03` or `-2.15`). */
	changePercent: number;
	/** Signed dollar change (e.g. `+8.17` or `-4.52`). */
	dollarChange: number;
	/** Day low price. */
	dayLow: number;
	/** Day high price. */
	dayHigh: number;
	/** Day open price. */
	openPrice: number;
	/** Previous session close. */
	previousClose: number;
	/** AI insight or template message explaining the move. */
	insight: string;
	/** Comma-separated news sources (e.g. `Reuters, Bloomberg`). */
	sources?: string;
	/** Number of related news articles used for the insight. */
	newsCount?: number;
	/** Metric that triggered (e.g. `price crossed above $200`). */
	condition: string;
}

/** Send a Flex Bubble push to a single LINE user. Returns true on success. */
export async function sendLineAlert(env: Env, lineUserId: string, data: LineAlertData): Promise<boolean> {
	if (!env.LINE_CHANNEL_ACCESS_TOKEN) {
		console.warn('[line] LINE_CHANNEL_ACCESS_TOKEN not set');
		return false;
	}

	const isUp = data.changePercent >= 0;
	const arrow = isUp ? '▲' : '▼';
	const changeColor = isUp ? '#16a34a' : '#ea580c';
	const changeBg = isUp ? '#dcfce7' : '#ffedd5';
	const accentColor = isUp ? '#22c55e' : '#f97316';
	const absPctStr = `${Math.abs(data.changePercent).toFixed(2)}%`;
	const isCrypto = isCryptoSymbol(data.symbol);
	const moveWord = isUp ? 'up' : 'down';
	const windowWord = isCrypto ? 'in the last 24 hours' : 'today';
	const trendLabel = isCrypto ? 'Price Trend · 24H' : 'Price Trend · Today';
	const trendText = data.changePercent > 0 ? 'Bullish' : data.changePercent < 0 ? 'Bearish' : 'Neutral';
	const detectedAt = `${new Date().toLocaleTimeString('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
		timeZone: 'Asia/Bangkok'
	})} ICT`;

	// Day range position (0-100% where current price sits between low and high).
	const rangeWidth = data.dayHigh - data.dayLow;
	const rangePos = rangeWidth > 0 ? Math.min(100, Math.max(0, ((parseFloat(data.priceLabel.replace(/[^0-9.]/g, '')) - data.dayLow) / rangeWidth) * 100)) : 50;

	// Build sparkline chart URL (QuickChart.io — free, no signup).
	// 5-point day shape: prevClose → open → (low/high swapped by direction) → current.
	const currentPrice = parseFloat(data.priceLabel.replace(/[^0-9.]/g, ''));
	const sparkData = isUp
		? [data.previousClose, data.openPrice, data.dayLow, data.dayHigh, currentPrice]
		: [data.previousClose, data.openPrice, data.dayHigh, data.dayLow, currentPrice];
	const fillColor = isUp ? 'rgba(34,197,94,0.12)' : 'rgba(249,115,22,0.12)';
	const chartConfig = {
		type: 'line',
		data: {
			labels: ['', '', '', '', ''],
			datasets: [{
				data: sparkData,
				borderColor: accentColor,
				borderWidth: 2,
				fill: true,
				backgroundColor: fillColor,
				pointRadius: 0,
				tension: 0.4
			}]
		},
		options: {
			legend: { display: false },
			scales: {
				xAxes: [{ display: false }],
				yAxes: [{ display: false }]
			},
			layout: { padding: 5 }
		}
	};
	const chartUrl = `https://quickchart.io/chart?c=${encodeURIComponent(JSON.stringify(chartConfig))}&w=320&h=100&bkg=white`;

	const bubble = {
		type: 'bubble',
		size: 'kilo',
		header: {
			type: 'box',
			layout: 'vertical',
			backgroundColor: '#0d9488',
			paddingAll: '14px',
			contents: [
				{
					type: 'text',
					text: 'VALPHASIGNET · MARKET ALERT',
					size: 'xs',
					weight: 'bold',
					color: '#99f6e4',
					margin: 'none'
				},
				{
					type: 'box',
					layout: 'horizontal',
					margin: 'sm',
					contents: [
						{
							type: 'text',
							text: data.symbol,
							size: 'xl',
							weight: 'bold',
							color: '#ffffff',
							flex: 3
						},
						{
							type: 'box',
							layout: 'horizontal',
							backgroundColor: changeBg,
							cornerRadius: 'md',
							paddingStart: '10px',
							paddingEnd: '10px',
							paddingTop: '4px',
							paddingBottom: '4px',
							flex: 2,
							contents: [
								{
									type: 'text',
									text: `${arrow} ${absPctStr}`,
									size: 'sm',
									weight: 'bold',
									color: changeColor,
									align: 'end'
								}
							]
						}
					]
				}
			]
		},
		hero: {
			type: 'image',
			url: chartUrl,
			size: 'full',
			aspectRatio: '320:100',
			aspectMode: 'cover',
			backgroundColor: '#ffffff'
		},
		body: {
			type: 'box',
			layout: 'vertical',
			paddingAll: '14px',
			spacing: 'sm',
			contents: [
				// Price + Thai change subtitle
				{
					type: 'text',
					text: data.priceLabel,
					size: 'lg',
					weight: 'bold',
					color: '#0f172a',
					margin: 'none'
				},
				{
					type: 'text',
					text: `${moveWord} ${absPctStr} ${windowWord}`,
					size: 'sm',
					color: '#64748b',
					margin: 'none'
				},
				{
					type: 'separator',
					margin: 'md'
				},
				// PRICE ALERT section
				{
					type: 'text',
					text: 'PRICE ALERT',
					size: 'xs',
					weight: 'bold',
					color: '#0d9488',
					margin: 'md'
				},
				{
					type: 'text',
					text: "Price approaching the level you're watching",
					size: 'sm',
					color: '#334155',
					wrap: true,
					margin: 'none'
				},
				{
					type: 'text',
					text: `Target: ${data.condition} · Detected ${detectedAt}`,
					size: 'xs',
					color: '#94a3b8',
					wrap: true,
					margin: 'none'
				},
				{
					type: 'separator',
					margin: 'md'
				},
				// Trend badge
				{
					type: 'box',
					layout: 'horizontal',
					margin: 'md',
					contents: [
						{
							type: 'text',
							text: trendLabel,
							size: 'xs',
							color: '#94a3b8',
							flex: 3,
							margin: 'none'
						},
						{
							type: 'text',
							text: trendText,
							size: 'sm',
							weight: 'bold',
							color: changeColor,
							align: 'end',
							flex: 2,
							margin: 'none'
						}
					]
				}
			]
		},
		footer: {
			type: 'box',
			layout: 'vertical',
			paddingStart: '12px',
			paddingEnd: '12px',
			paddingTop: '8px',
			paddingBottom: '12px',
			contents: [
				{
					type: 'button',
					style: 'primary',
					color: '#0d9488',
					height: 'md',
				action: {
					type: 'uri',
					label: `Open ${data.symbol} Chart →`,
					uri: `https://valphasignet.xyz/stock/${encodeURIComponent(data.symbol)}`
				}
				}
			]
		}
	};

	try {
		const res = await fetch(LINE_PUSH_URL, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`
			},
			body: JSON.stringify({
				to: lineUserId,
				messages: [{ type: 'flex', altText: `VALPHASIGNET · ${data.symbol} ${arrow} ${absPctStr} — Price Alert`, contents: bubble }]
			}),
			signal: AbortSignal.timeout(5_000)
		});
		if (!res.ok) {
			// Mask the LINE id in logs (PDPA log hygiene).
			console.error(`[line] push to ${String(lineUserId).slice(0, 8)}… → ${res.status}: ${await res.text()}`);
			return false;
		}
		return true;
	} catch (e) {
		console.error('[line] threw:', e);
		return false;
	}
}

/** Send an economic event Flex Bubble to a LINE user. */
export async function sendEconomicLineAlert(
	env: Env,
	lineUserId: string,
	event: EconomicEvent,
	aiInsight: string | null
): Promise<boolean> {
	if (!env.LINE_CHANNEL_ACCESS_TOKEN) return false;

	const impactColors: Record<string, { bg: string; accent: string }> = {
		High: { bg: '#dc2626', accent: '#ef4444' },
		Medium: { bg: '#ea580c', accent: '#f97316' },
		Low: { bg: '#64748b', accent: '#94a3b8' },
		Holiday: { bg: '#2563eb', accent: '#3b82f6' }
	};
	const colors = impactColors[event.impact] ?? impactColors.Low;

	const time = new Date(event.date).toLocaleTimeString('en-US', {
		hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York'
	});

	const bubble = {
		type: 'bubble',
		size: 'kilo',
		header: {
			type: 'box',
			layout: 'vertical',
			backgroundColor: colors.bg,
			paddingAll: '14px',
			contents: [
				{
					type: 'box',
					layout: 'horizontal',
					contents: [
						{
							type: 'text',
							text: `${event.impact} Impact`,
							size: 'sm',
							weight: 'bold',
							color: '#ffffff',
							flex: 3
						},
						{
							type: 'text',
							text: `${event.currency}`,
							size: 'sm',
							weight: 'bold',
							color: '#ffffff',
							align: 'end',
							flex: 2
						}
					]
				},
				{
					type: 'text',
					text: event.title,
					size: 'md',
					weight: 'bold',
					color: '#ffffff',
					wrap: true,
					margin: 'sm'
				}
			]
		},
		body: {
			type: 'box',
			layout: 'vertical',
			paddingAll: '14px',
			spacing: 'sm',
			contents: [
				{
					type: 'box',
					layout: 'horizontal',
					contents: [
						{ type: 'text', text: `🕐 ${time} ET`, size: 'sm', color: '#475569', flex: 1 },
						{ type: 'text', text: `📅 ${event.date.split('T')[0]}`, size: 'sm', color: '#475569', align: 'end', flex: 1 }
					]
				},
				{ type: 'separator', margin: 'sm' },
				{
					type: 'box',
					layout: 'horizontal',
					margin: 'sm',
					contents: [
						{
							type: 'box',
							layout: 'vertical',
							flex: 1,
							contents: [
								{ type: 'text', text: 'Forecast', size: 'xs', color: '#94a3b8' },
								{ type: 'text', text: event.forecast || '—', size: 'md', weight: 'bold', color: '#1e293b' }
							]
						},
						{
							type: 'box',
							layout: 'vertical',
							flex: 1,
							contents: [
								{ type: 'text', text: 'Previous', size: 'xs', color: '#94a3b8' },
								{ type: 'text', text: event.previous || '—', size: 'md', weight: 'bold', color: '#64748b' }
							]
						}
					]
				},
				...(aiInsight ? [
					{ type: 'separator', margin: 'md' } as const,
					{
						type: 'text',
						text: `🤖 ${aiInsight}`,
						size: 'sm',
						color: '#475569',
						wrap: true,
						margin: 'md'
					} as const
				] : [])
			]
		},
		footer: {
			type: 'box',
			layout: 'vertical',
			paddingStart: '12px',
			paddingEnd: '12px',
			paddingBottom: '12px',
			contents: [
				{
					type: 'button',
					style: 'primary',
					color: '#0d9488',
					action: {
						type: 'uri',
						label: '📅 View Calendar',
						uri: 'https://valphasignet.xyz/calendar'
					}
				}
			]
		}
	};

	try {
		const res = await fetch(LINE_PUSH_URL, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`
			},
			body: JSON.stringify({
				to: lineUserId,
				messages: [{
					type: 'flex',
					altText: `${event.impact} Impact: ${event.currency} ${event.title}`,
					contents: bubble
				}]
			}),
			signal: AbortSignal.timeout(5_000)
		});
		if (!res.ok) {
			console.error(`[line] economic push → ${res.status}`);
			return false;
		}
		return true;
	} catch (e) {
		console.error('[line] economic threw:', e);
		return false;
	}
}

/**
 * Plain-text push for OWNER ops alerts (quota thresholds, Vercel health).
 * No Flex markup — these are operational notices, not product alerts.
 * Returns true on success.
 */
export async function sendOwnerLineText(env: Env, lineUserId: string, text: string): Promise<boolean> {
	if (!env.LINE_CHANNEL_ACCESS_TOKEN || !lineUserId) return false;
	try {
		const res = await fetch(LINE_PUSH_URL, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				to: lineUserId,
				messages: [{ type: 'text', text }]
			}),
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) {
			console.error(`[line] owner text push failed → ${res.status}`);
			return false;
		}
		return true;
	} catch (e) {
		console.error('[line] owner text push threw:', e);
		return false;
	}
}
