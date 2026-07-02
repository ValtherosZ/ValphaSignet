import type { LiveStatus } from './use-live-trades.svelte';

export type WsAlertIcon = 'info' | 'success' | 'error';

export interface WsAlertState {
	variant: 'default' | 'destructive';
	icon: WsAlertIcon;
	title: string;
	description: string;
}

/**
 * Maps a live WS status to an Alert state.
 *
 * - 'connecting' → info Alert ("Connecting…") — stays visible
 * - 'open'       → success Alert ("Connected") — auto-dismiss after 4s
 * - 'closed'     → error Alert ("Connection lost") — persists until reconnected
 * - 'idle'       → clear
 *
 * Unlike the previous inline effect, 'connecting' no longer clears a
 * previous error — it shows its own info Alert so the user always has
 * feedback about what the stream is doing.
 */
export function useWsAlert(getStatus: () => LiveStatus) {
	let alert = $state<WsAlertState | null>(null);
	let dismissTimer: ReturnType<typeof setTimeout> | null = null;

	$effect(() => {
		const s = getStatus();

		if (dismissTimer) {
			clearTimeout(dismissTimer);
			dismissTimer = null;
		}

		switch (s) {
			case 'open':
				alert = {
					variant: 'default',
					icon: 'success',
					title: 'Connected',
					description: 'Live price stream is active.'
				};
				dismissTimer = setTimeout(() => (alert = null), 4000);
				break;

			case 'closed':
				alert = {
					variant: 'destructive',
					icon: 'error',
					title: 'Connection lost',
					description: 'Reconnecting to live stream…'
				};
				break;

			case 'connecting':
				alert = {
					variant: 'default',
					icon: 'info',
					title: 'Connecting',
					description: 'Establishing live stream…'
				};
				break;

			case 'idle':
				alert = null;
				break;
		}
	});

	return {
		get alert() {
			return alert;
		},
		dismiss() {
			if (dismissTimer) clearTimeout(dismissTimer);
			alert = null;
		}
	};
}
