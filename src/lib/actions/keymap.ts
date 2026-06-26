import { Keymap, type BindingTable } from '$lib/vanilla/keymap';

/**
 * `use:hotkeys={table}` — Svelte action bridge over the vanilla `Keymap`.
 *
 * Registers a combo -> handler table on mount, re-registers when the table
 * changes (`update`), and tears everything down on `destroy`. Keeps the core
 * Svelte-free while giving components an ergonomic action API.
 *
 *   <div use:hotkeys={{ 'Mod+K': () => (open = !open), Escape: () => (open = false) }}>
 */
export function hotkeys(_node: HTMLElement, table: BindingTable) {
	const keymap = new Keymap();
	let off = keymap.add(table);

	return {
		update(next: BindingTable) {
			off();
			off = keymap.add(next);
		},
		destroy() {
			off();
			keymap.destroy();
		}
	};
}
