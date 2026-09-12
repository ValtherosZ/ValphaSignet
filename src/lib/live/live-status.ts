// Shared, NON-reactive live-stream status box.
//
// `useLiveQuotes` writes the WS stream state here on every transition; the
// quotes query's `refetchInterval` (portfolio.svelte.ts) reads it synchronously
// on each poll tick to decide the cadence: streaming ('open') → normal poll,
// degraded (down/connecting/idle) → tightened fallback poll. Plain module
// state on purpose — writing to it must NOT trigger Svelte reactivity (the
// reader is TanStack's interval callback, not a reactive context).
export type LiveStatus = 'idle' | 'connecting' | 'open' | 'closed';

export const liveStatusRef: { status: LiveStatus } = { status: 'idle' };
