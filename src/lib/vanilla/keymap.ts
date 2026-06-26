/**
 * Zero-dependency keyboard-shortcut engine driven by a declarative
 * combo -> handler lookup table.
 *
 * Design:
 *  - `parseCombo()` is pure & fully testable (no DOM).
 *  - `matchCombo()` is pure given a platform flag (no DOM).
 *  - `Keymap` owns a single `keydown` listener (SSR-guarded) and walks an
 *    ordered binding table; the first enabled match wins.
 *  - `Mod` resolves cross-platform (Cmd on mac, Ctrl elsewhere).
 */

export interface BindingOptions {
	/** Dynamic gate evaluated before dispatch. */
	enabled?: () => boolean;
	/** Fire even when the user is focused in an input/textarea/contenteditable. Default false. */
	allowInInput?: boolean;
	/** Call `event.preventDefault()` on match. Default true. */
	preventDefault?: boolean;
	/** Human label for cheatsheet UIs. */
	description?: string;
}

export interface ComboSpec {
	key: string;
	ctrl: boolean;
	meta: boolean;
	shift: boolean;
	alt: boolean;
	/** `Mod` token present -> resolve to platform modifier at match time. */
	mod: boolean;
}

/** Token -> normalized token. Modifier & special-key aliases. */
const ALIASES: Record<string, string> = {
	mod: 'mod',
	cmd: 'meta',
	command: 'meta',
	super: 'meta',
	win: 'meta',
	meta: 'meta',
	ctrl: 'control',
	control: 'control',
	alt: 'alt',
	opt: 'alt',
	option: 'alt',
	shift: 'shift',
	esc: 'escape',
	escape: 'escape',
	space: ' ',
	enter: 'enter',
	return: 'enter',
	tab: 'tab',
	up: 'arrowup',
	down: 'arrowdown',
	left: 'arrowleft',
	right: 'arrowright',
	del: 'delete',
	delete: 'delete',
	backspace: 'backspace',
	plus: '+'
};

const MODIFIERS = new Set(['mod', 'control', 'meta', 'shift', 'alt']);

/** Parse a combo string like "Mod+Shift+S" into a comparable spec. Pure. */
export function parseCombo(combo: string): ComboSpec {
	const spec: ComboSpec = { key: '', ctrl: false, meta: false, shift: false, alt: false, mod: false };
	let keySet = false;
	for (const raw of combo.split('+')) {
		const tok = raw.trim().toLowerCase();
		if (!tok) continue;
		const mapped = ALIASES[tok] ?? tok;
		if (mapped === 'mod') {
			spec.mod = true;
		} else if (mapped === 'control') {
			spec.ctrl = true;
		} else if (mapped === 'meta') {
			spec.meta = true;
		} else if (mapped === 'shift') {
			spec.shift = true;
		} else if (mapped === 'alt') {
			spec.alt = true;
		} else if (!keySet && !MODIFIERS.has(mapped)) {
			spec.key = mapped;
			keySet = true;
		} else {
			// Second non-modifier token -> invalid combo; clear key so it never matches.
			spec.key = '';
		}
	}
	return spec;
}

/** Normalize a DOM `KeyboardEvent.key` to the same space `parseCombo` emits. Pure. */
function normalizeEventKey(key: string): string {
	const k = key.toLowerCase();
	return ALIASES[k] ?? k;
}

export interface KeyEventLike {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	altKey: boolean;
}

/** Whether a parsed spec matches a keyboard event on the given platform. Pure. */
export function matchCombo(spec: ComboSpec, e: KeyEventLike, isMac: boolean): boolean {
	if (!spec.key) return false;
	if (normalizeEventKey(e.key) !== spec.key) return false;
	if (spec.shift !== e.shiftKey) return false;
	if (spec.alt !== e.altKey) return false;

	if (spec.mod) {
		const want = isMac ? e.metaKey : e.ctrlKey;
		const other = isMac ? e.ctrlKey : e.metaKey;
		if (!want) return false;
		if (other) return false; // Mod+S must not also hold the non-platform modifier
		return true;
	}
	// Exact modifier match for non-Mod bindings.
	if (spec.ctrl !== e.ctrlKey) return false;
	if (spec.meta !== e.metaKey) return false;
	return true;
}

/** True when the event target is a text-entry element. */
export function isTypingTarget(e: Event): boolean {
	const t = e.target as HTMLElement | null;
	if (!t) return false;
	const tag = t.tagName;
	if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
	return t.isContentEditable === true;
}

export function platformIsMac(): boolean {
	if (typeof navigator === 'undefined') return false;
	return /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
}

export type Handler = (e: KeyboardEvent) => void;

export type BindingTable = Record<string, Handler | (BindingOptions & { handler: Handler })>;

interface InternalBinding extends BindingOptions {
	spec: ComboSpec;
	combo: string;
	handler: Handler;
}

export class Keymap {
	private bindings: InternalBinding[] = [];
	private listener: ((e: KeyboardEvent) => void) | null = null;
	private enabled = true;

	/** Bulk-register a declarative combo -> handler table. Returns an unsubscribe all. */
	add(table: BindingTable): () => void {
		const offs = Object.entries(table).map(([combo, val]) => {
			if (typeof val === 'function') return this.register(combo, val);
			const { handler, ...opts } = val;
			return this.register(combo, handler, opts);
		});
		return () => offs.forEach((off) => off());
	}

	/** Register one binding. Returns an unsubscribe. */
	register(combo: string, handler: Handler, opts: BindingOptions = {}): () => void {
		const entry: InternalBinding = { combo, handler, spec: parseCombo(combo), ...opts };
		this.bindings.push(entry);
		this.ensureListener();
		return () => {
			this.bindings = this.bindings.filter((b) => b !== entry);
		};
	}

	enable(): void {
		this.enabled = true;
	}

	disable(): void {
		this.enabled = false;
	}

	/** Snapshot of registered bindings (for cheatsheet UIs). */
	list(): ReadonlyArray<Readonly<InternalBinding>> {
		return this.bindings;
	}

	private onKey = (e: KeyboardEvent): void => {
		if (!this.enabled) return;
		const isMac = platformIsMac();
		for (const b of this.bindings) {
			if (b.enabled && !b.enabled()) continue;
			if (!matchCombo(b.spec, e, isMac)) continue;
			if (!b.allowInInput && isTypingTarget(e)) continue;
			if (b.preventDefault !== false) e.preventDefault();
			b.handler(e);
			return; // first match wins
		}
	};

	private ensureListener(): void {
		if (this.listener || typeof window === 'undefined') return;
		this.listener = this.onKey;
		window.addEventListener('keydown', this.listener);
	}

	destroy(): void {
		if (this.listener && typeof window !== 'undefined') {
			window.removeEventListener('keydown', this.listener);
		}
		this.listener = null;
		this.bindings = [];
	}
}

/** Process-wide singleton (listener attaches lazily on first register, client-only). */
export const keymap = new Keymap();
