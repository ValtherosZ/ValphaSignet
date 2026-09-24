/**
 * Image error handler as a Svelte action.
 *
 * Why not `onerror={() => ...}` attribute syntax? Svelte 5 SSR renders those
 * as inline `onerror="this.__e=event"` event-capture attributes, which the
 * CSP nonce-soak (Report-Only) flags on every page load. Using an action
 * attaches the listener via addEventListener — no inline handler in the
 * served HTML, keeping the [csp] report stream clean for INFRA-10.
 *
 * Also recovers pre-hydration failures: if the image already broke before
 * this action ran (complete + zero natural width), the handler fires now.
 */
export function onImgError(node: HTMLImageElement, handler: () => void) {
	const fn = () => handler();
	node.addEventListener('error', fn);
	if (node.complete && node.naturalWidth === 0) fn();
	return {
		destroy() {
			node.removeEventListener('error', fn);
		}
	};
}
