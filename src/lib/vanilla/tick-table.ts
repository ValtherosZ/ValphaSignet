import { debounce, SEARCH_DEBOUNCE_MS } from './pacer.ts';
import { get } from 'svelte/store';

/**
 * Locale for `fmtDate`. Defaults to the browser locale; the SvelteKit host
 * calls `setTickLocale()` to mirror the app's selected UI language. Kept out
 * of `$lib/i18n` so the vanilla custom element stays importable under Node's
 * plain test runner (which can't resolve SvelteKit's `$lib` alias).
 */
let tickLocale = typeof navigator !== 'undefined' ? navigator.language || 'en-US' : 'en-US';

/** Set the date-formatter locale (e.g. `locale($lang)` from `$lib/i18n`). */
export function setTickLocale(locale: string): void {
	if (locale) tickLocale = locale;
}

/** Row shape accepted by <vsl-tick-table> (the OHLCV candle object from /api/yf/history). */
export interface TickRow {
	date: string;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
}

/** Internal row with the derived change-% column. */
export interface TickRowInternal extends TickRow {
	chg: number;
}

export type SortDir = 'asc' | 'desc';
type SortType = 'date' | 'number';

/**
 * Events emitted by <vsl-tick-table>. Names mirror the upstream vanilla-tables
 * bus so consumers can code against the same contract.
 */
export type TickTableEvent =
	| 'init'
	| 'change'
	| 'state:change'
	| 'destroy'
	| 'error'
	| 'search:change'
	| 'filter:change'
	| 'sort:change'
	| 'data:set';

/** Event listener callback. Payload shape varies per event (see emit sites). */
export type TickTableListener = (detail: unknown) => void;

interface ColumnDef {
	id: keyof TickRowInternal;
	label: string;
	sortType: SortType;
	render: (row: TickRowInternal) => string;
}

const COLUMNS: readonly ColumnDef[] = [
	{ id: 'date', label: 'Date', sortType: 'date', render: (r) => fmtDate(r.date) },
	{ id: 'open', label: 'Open', sortType: 'number', render: (r) => fmtNum(r.open) },
	{ id: 'high', label: 'High', sortType: 'number', render: (r) => fmtNum(r.high) },
	{ id: 'low', label: 'Low', sortType: 'number', render: (r) => fmtNum(r.low) },
	{ id: 'close', label: 'Close', sortType: 'number', render: (r) => fmtNum(r.close) },
	{ id: 'chg', label: 'Chg %', sortType: 'number', render: (r) => fmtPct(r.chg) },
	{ id: 'volume', label: 'Volume', sortType: 'number', render: (r) => fmtVol(r.volume) }
];

// --- formatters ---------------------------------------------------------

function compactVol(n: number): string {
	if (!Number.isFinite(n)) return '\u2014';
	const abs = Math.abs(n);
	if (abs >= 1e9) return (n / 1e9).toFixed(2) + 'B';
	if (abs >= 1e6) return (n / 1e6).toFixed(2) + 'M';
	if (abs >= 1e3) return (n / 1e3).toFixed(2) + 'K';
	return String(Math.round(n));
}

function fmtDate(s: string): string {
	const d = new Date(s + 'T00:00:00');
	return Number.isNaN(d.getTime())
		? s
		: d.toLocaleDateString(tickLocale, { month: 'short', day: '2-digit', year: 'numeric' });
}

function fmtNum(n: number): string {
	return `<span class="vsl-num">${Number.isFinite(n) ? n.toFixed(2) : '\u2014'}</span>`;
}

function fmtVol(n: number): string {
	return `<span class="vsl-num">${compactVol(n)}</span>`;
}

function fmtPct(n: number): string {
	const cls = n >= 0 ? 'vsl-pos' : 'vsl-neg';
	const sign = n >= 0 ? '+' : '';
	return `<span class="vsl-num ${cls}">${sign}${n.toFixed(2)}%</span>`;
}

// --- pure pipeline (exported for unit testing) --------------------------

/** Derive the change-% column for each row vs the previous row's close. Pure. */
export function deriveChg(rows: readonly TickRow[]): TickRowInternal[] {
	return rows.map((r, i) => {
		const prev = rows[i - 1]?.close;
		const chg = prev ? ((r.close - prev) / prev) * 100 : 0;
		return { ...r, chg };
	});
}

/** Filter rows whose formatted date contains `query` (case-insensitive). Pure. */
export function filterRows(rows: readonly TickRowInternal[], query: string): TickRowInternal[] {
	const q = query.trim().toLowerCase();
	if (!q) return [...rows];
	return rows.filter((r) => fmtDate(r.date).toLowerCase().includes(q));
}

/** Sort rows by a column id + direction. Returns a new array. Pure. */
export function sortRows(
	rows: readonly TickRowInternal[],
	key: keyof TickRowInternal,
	dir: SortDir
): TickRowInternal[] {
	const col = COLUMNS.find((c) => c.id === key) ?? COLUMNS[0];
	const factor = dir === 'asc' ? 1 : -1;
	return [...rows].sort((a, b) => {
		if (col.sortType === 'date') {
			const av = String(a[key]);
			const bv = String(b[key]);
			return av < bv ? -factor : av > bv ? factor : 0;
		}
		return ((a[key] as number) - (b[key] as number)) * factor;
	});
}

// --- styles -------------------------------------------------------------

const ROW_HEIGHT = 34;
const OVERSCAN = 6;

const STYLE_CSS = `
.vsl-tt-host { display: flex; flex-direction: column; width: 100%; font-size: 0.875rem; color: var(--foreground); }

.vsl-tt-toolbar {
	display: flex; align-items: center; gap: 0.4rem;
	padding: 0.45rem 0.6rem;
	border-bottom: 1px solid var(--border);
	background: var(--card, var(--background));
}
.vsl-tt-searchicon { width: 0.9rem; height: 0.9rem; color: var(--muted-foreground); flex: none; }
.vsl-tt-search {
	flex: 1 1 auto; min-width: 0;
	background: transparent; border: none; outline: none;
	color: var(--foreground); font-size: 0.8125rem;
}
.vsl-tt-search::placeholder { color: var(--muted-foreground); }
.vsl-tt-search::-webkit-search-cancel-button { -webkit-appearance: none; appearance: none; }
.vsl-tt-clear {
	border: none; background: transparent; cursor: pointer;
	padding: 0 0.4rem; border-radius: 0.3rem;
	color: var(--muted-foreground); font-size: 1rem; line-height: 1;
	display: none; align-items: center;
}
.vsl-tt-clear.show { display: inline-flex; }
.vsl-tt-clear:hover { background: var(--accent); color: var(--foreground); }

.vsl-tt-scroll { max-height: clamp(320px, 50vh, 560px); overflow: auto; overflow-anchor: none; }
.vsl-tt { width: 100%; border-collapse: separate; border-spacing: 0; }
.vsl-tt-thead { position: sticky; top: 0; z-index: 1; background: var(--card, var(--background)); box-shadow: inset 0 -1px 0 var(--border); }
.vsl-tt-th {
	text-align: left;
	padding: 0 0.75rem;
	height: 36px;
	box-sizing: border-box;
	font-weight: 600;
	font-size: 0.75rem;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--muted-foreground);
	white-space: nowrap;
	user-select: none;
	cursor: pointer;
}
.vsl-tt-th.num { text-align: right; }
.vsl-tt-th:hover { color: var(--foreground); }
.vsl-tt-th.active { color: var(--foreground); }
.vsl-tt-glyph { margin-left: 0.25rem; font-size: 0.65rem; opacity: 0.7; }
.vsl-tt-td {
	padding: 0 0.75rem;
	height: 34px;
	box-sizing: border-box;
	border-bottom: 1px solid var(--border);
	white-space: nowrap;
}
.vsl-tt-td.num { text-align: right; }
.vsl-tt-tr { transition: background-color 0.15s ease; }
.vsl-tt-tr:hover { background: var(--accent); }
.vsl-tt-tr.vsl-up { background: color-mix(in oklch, var(--chart-1, oklch(0.646 0.222 41.116)) 5%, transparent); }
.vsl-tt-tr.vsl-down { background: color-mix(in oklch, var(--chart-5, oklch(0.769 0.188 70.08)) 5%, transparent); }
.vsl-tt-tr.vsl-up:hover, .vsl-tt-tr.vsl-down:hover { background: var(--accent); }
.vsl-tt-tr.vsl-tt-today { box-shadow: inset 3px 0 0 var(--chart-1, oklch(0.646 0.222 41.116)); }
.vsl-tt-tr.vsl-tt-today .vsl-tt-td:first-child { font-weight: 600; }
.vsl-tt-today-tag {
	margin-left: 0.4rem;
	padding: 0.05rem 0.3rem;
	border-radius: 0.25rem;
	font-size: 0.625rem;
	font-weight: 700;
	letter-spacing: 0.03em;
	text-transform: uppercase;
	color: var(--background);
	background: var(--chart-1, oklch(0.646 0.222 41.116));
}
.vsl-tt-tr.vsl-tt-flash { animation: vsl-flash 5s ease-out; }
@keyframes vsl-flash {
	0%   { background: color-mix(in oklch, var(--chart-1, oklch(0.646 0.222 41.116)) 40%, transparent); }
	100% { background: transparent; }
}
.vsl-tt .vsl-num {
	font-family: var(--font-mono), ui-monospace, SFMono-Regular, monospace;
	font-variant-numeric: tabular-nums;
	font-feature-settings: 'tnum';
}
.vsl-tt .vsl-pos { color: var(--chart-1, oklch(0.646 0.222 41.116)); }
.vsl-tt .vsl-neg { color: var(--chart-5, oklch(0.769 0.188 70.08)); }
.vsl-tt-spacer { padding: 0 !important; border: none !important; height: 0; line-height: 0; font-size: 0; }
.vsl-tt-empty { padding: 1rem 0.75rem; color: var(--muted-foreground); font-size: 0.875rem; }
`;

let styleInjected = false;
function injectStyle() {
	if (styleInjected || typeof document === 'undefined') return;
	if (document.getElementById('vsl-tick-table-style')) {
		styleInjected = true;
		return;
	}
	const style = document.createElement('style');
	style.id = 'vsl-tick-table-style';
	style.textContent = STYLE_CSS;
	document.head.appendChild(style);
	styleInjected = true;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// SSR-safe base: HTMLElement is undefined in Node's test runner, so fall back to
// a plain class there. Lets the pure pipeline functions be imported & unit-tested
// without a DOM (and without throwing at class-definition time).
const HTMLElementBase: typeof HTMLElement =
	typeof HTMLElement !== 'undefined'
		? HTMLElement
		: (class {} as unknown as typeof HTMLElement);

/**
 * <vsl-tick-table> — a zero-dependency vanilla-JS custom element that renders
 * OHLCV candle rows (the same data lightweight-charts consumes) as a native
 * HTML5 table. Client-sortable, with a TradingView-style date filter bar and
 * virtualized scrolling so thousands of daily bars stay smooth.
 *
 * Usage:
 *   <vsl-tick-table .data={candleQuery.data}></vsl-tick-table>
 */
export class TickTableElement extends HTMLElementBase {
	private _data: TickRow[] = [];
	private _query = '';
	private _sortKey: keyof TickRowInternal = 'date';
	private _sortDir: SortDir = 'desc';
	private _mounted = false;
	private _rowH = 0;
	private _raf = 0;
	private _listeners: Map<TickTableEvent, Set<TickTableListener>> = new Map();

	private _scrollEl: HTMLDivElement | null = null;
	private _inputEl: HTMLInputElement | null = null;
	private _clearEl: HTMLButtonElement | null = null;
	private _tbody: HTMLTableSectionElement | null = null;
	private _thEls: { th: HTMLTableCellElement; glyph: HTMLSpanElement; col: ColumnDef }[] = [];

	/** Debounced search (created on connect, cancelled on clear/destroy). */
	private _debouncedFilter: { call: (v: string) => void; cancel: () => void } | null = null;

	/** "Today" = the latest row's date in the dataset (handles closed markets). */
	private _latestDate = '';
	/** Timestamp through which the latest row should keep its flash styling. */
	private _flashUntil = 0;
	/** Timer that ends a flash window and re-renders to strip the flash class. */
	private _flashTimer: ReturnType<typeof setTimeout> | null = null;

	get data(): TickRow[] {
		return this._data;
	}

	set data(value: TickRow[] | null | undefined) {
		this.setData(value);
	}

	/**
	 * Replace the source rows (mirrors vanilla-tables `setData`). Emits
	 * `data:set` plus the generic `change` / `state:change` events.
	 */
	setData(value: TickRow[] | null | undefined): void {
		this._data = Array.isArray(value) ? value : [];
		// "Today" = the latest row's date in the dataset (string compare on YYYY-MM-DD).
		this._latestDate = this._data.reduce((max, r) => (r.date > max ? r.date : max), '');
		// Flash the latest ("today") row for 5s whenever fresh data lands.
		this._armFlash();
		if (this._mounted) {
			if (this._scrollEl) this._scrollEl.scrollTop = 0;
			this._renderBody();
		}
		this.emit('data:set', { data: this._data });
		this.emit('change', this.getState());
		this.emit('state:change', this.getState());
	}

	/**
	 * Arm (or refresh) the 5s flash window for the latest row, and schedule a
	 * re-render to strip the flash class once it elapses. No-op unless mounted
	 * (keeps the SSR/Node test base timer-free).
	 */
	private _armFlash(): void {
		if (!this._mounted) return;
		if (this._flashTimer) clearTimeout(this._flashTimer);
		this._flashUntil = Date.now() + 5000;
		this._flashTimer = setTimeout(() => {
			this._flashTimer = null;
			this._flashUntil = 0;
			if (this._mounted) this._renderBody();
		}, 5000);
	}

	private _computeRows(): TickRowInternal[] {
		return sortRows(filterRows(deriveChg(this._data), this._query), this._sortKey, this._sortDir);
	}

	private _onSort(id: keyof TickRowInternal): void {
		if (this._sortKey === id) {
			this._sortDir = this._sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			this._sortKey = id;
			this._sortDir = 'desc';
		}
		this._afterChange();
		this.emit('sort:change', { key: this._sortKey, dir: this._sortDir });
	}

	/**
	 * Cycle the sort to the next column (public, for keyboard shortcuts).
	 * Returns the newly active column id, or null if not mounted.
	 */
	cycleSort(): keyof TickRowInternal | null {
		if (!this._mounted) return null;
		const ids = COLUMNS.map((c) => c.id);
		const next = ids[(ids.indexOf(this._sortKey) + 1) % ids.length];
		this._sortKey = next;
		this._sortDir = 'desc';
		this._afterChange();
		this.emit('sort:change', { key: this._sortKey, dir: this._sortDir });
		return next;
	}

	/**
	 * Programmatic search (mirrors vanilla-tables `search`). Writes the term
	 * back into the toolbar input, re-renders, and emits `search:change` +
	 * `filter:change`.
	 */
	search(term: string): void {
		this._applySearch(term ?? '', true);
	}

	/**
	 * Sort by a column (mirrors vanilla-tables `sortBy`). Single-sort table, so
	 * `additive` is accepted for signature parity but ignored. When `direction`
	 * is omitted, toggles if the key is already active, else defaults to 'desc'.
	 */
	sortBy(
		key: keyof TickRowInternal,
		direction?: SortDir,
		additive?: boolean
	): void {
		void additive; // single-sort — ignored
		if (!COLUMNS.some((c) => c.id === key)) {
			this.emit('error', new Error(`sortBy: unknown column "${String(key)}"`));
			return;
		}
		if (direction) {
			this._sortDir = direction;
		} else if (this._sortKey === key) {
			this._sortDir = this._sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			this._sortDir = 'desc';
		}
		this._sortKey = key;
		this._afterChange();
		this.emit('sort:change', { key: this._sortKey, dir: this._sortDir });
	}

	/** Reset sort to defaults (date / desc). Emits `sort:change`. */
	clearSort(): void {
		this._sortKey = 'date';
		this._sortDir = 'desc';
		this._afterChange();
		this.emit('sort:change', { key: this._sortKey, dir: this._sortDir });
	}

	/** Clear the date filter (mirrors vanilla-tables `clearFilters`). */
	clearFilters(): void {
		this._applySearch('', true);
	}

	/**
	 * Snapshot of the table state (mirrors vanilla-tables `getState`). Round-
	 * trips with `setState`.
	 */
	getState(): { query: string; sortKey: keyof TickRowInternal; sortDir: SortDir } {
		return { query: this._query, sortKey: this._sortKey, sortDir: this._sortDir };
	}

	/**
	 * Apply a state slice (mirrors vanilla-tables `setState`). Unknown keys are
	 * ignored. Emits the generic `change` / `state:change` events via
	 * `_afterChange`.
	 */
	setState(
		payload: Partial<{ query: string; sortKey: keyof TickRowInternal; sortDir: SortDir }>
	): void {
		if (payload.query !== undefined) {
			this._query = payload.query;
			if (this._inputEl) this._inputEl.value = payload.query;
			if (this._clearEl) this._clearEl.classList.toggle('show', payload.query.length > 0);
		}
		if (payload.sortKey !== undefined) this._sortKey = payload.sortKey;
		if (payload.sortDir !== undefined) this._sortDir = payload.sortDir;
		this._afterChange();
	}

	/** Currently visible rows after derive → filter → sort (mirrors `getView`). */
	getView(): TickRowInternal[] {
		return this._computeRows();
	}

	/** Source rows as last provided to `setData` / `el.data` (mirrors `getRows`). */
	getRows(): TickRow[] {
		return this._data;
	}

	/**
	 * Subscribe to an event (mirrors vanilla-tables `on`). Returns an unsubscribe
	 * function. Safe to call before the element is mounted or in the SSR base
	 * (no DOM required).
	 */
	on(event: TickTableEvent, cb: TickTableListener): () => void {
		let set = this._listeners.get(event);
		if (!set) {
			set = new Set();
			this._listeners.set(event, set);
		}
		set.add(cb);
		return () => this.off(event, cb);
	}

	/** Unsubscribe a previously-registered callback. No-op if not registered. */
	off(event: TickTableEvent, cb: TickTableListener): void {
		this._listeners.get(event)?.delete(cb);
	}

	/**
	 * Emit an event to all subscribers. Dispatches over a snapshot of the set so
	 * handlers that (un)subscribe during dispatch don't corrupt the loop. A
	 * throwing handler is routed to the `error` event without breaking dispatch.
	 */
	private emit(event: TickTableEvent, detail: unknown = undefined): void {
		const set = this._listeners.get(event);
		if (!set || set.size === 0) return;
		for (const cb of [...set]) {
			try {
				cb(detail);
			} catch (err) {
				const errSet = this._listeners.get('error');
				if (errSet && errSet.size > 0) {
					for (const e of [...errSet]) {
						try {
							e(err);
						} catch {
							/* swallow re-thrown errors in the error channel */
						}
					}
				}
			}
		}
	}

	private _afterChange(): void {
		if (this._scrollEl) this._scrollEl.scrollTop = 0;
		this._renderHead();
		this._renderBody();
		this.emit('change', this.getState());
		this.emit('state:change', this.getState());
	}

	/**
	 * Apply a search term: update state + toolbar, re-render, and emit
	 * `search:change` + `filter:change` (in addition to the generic events from
	 * `_afterChange`). `syncInput` writes the value back into the toolbar input
	 * (programmatic calls); the input's own handler passes `false`.
	 */
	private _applySearch(value: string, syncInput: boolean): void {
		const q = typeof value === 'string' ? value : '';
		this._query = q;
		if (syncInput && this._inputEl) this._inputEl.value = q;
		if (this._clearEl) this._clearEl.classList.toggle('show', q.length > 0);
		this._afterChange();
		this.emit('search:change', { query: q });
		this.emit('filter:change', { query: q });
	}

	private _measureRowH(): number {
		if (this._rowH > 0) return this._rowH;
		if (this._tbody) {
			const tr = this._tbody.querySelector<HTMLElement>('.vsl-tt-tr');
			if (tr) {
				const h = tr.getBoundingClientRect().height;
				if (h > 0) {
					this._rowH = h;
					return h;
				}
			}
		}
		return ROW_HEIGHT;
	}

	private _spacer(px: number): HTMLTableRowElement {
		const tr = document.createElement('tr');
		const td = document.createElement('td');
		td.className = 'vsl-tt-spacer';
		td.colSpan = COLUMNS.length;
		td.style.height = px + 'px';
		tr.appendChild(td);
		return tr;
	}

	private _buildRow(row: TickRowInternal): HTMLTableRowElement {
		const tr = document.createElement('tr');
		const isToday = this._latestDate !== '' && row.date === this._latestDate;
		let cls = 'vsl-tt-tr ' + (row.close >= row.open ? 'vsl-up' : 'vsl-down');
		if (isToday) {
			cls += ' vsl-tt-today';
			if (Date.now() < this._flashUntil) cls += ' vsl-tt-flash';
		}
		tr.className = cls;
		for (const col of COLUMNS) {
			const td = document.createElement('td');
			td.className = 'vsl-tt-td';
			if (col.sortType === 'number') td.classList.add('num');
			td.innerHTML = col.render(row);
			if (isToday && col.id === 'date') {
				const tag = document.createElement('span');
				tag.className = 'vsl-tt-today-tag';
				tag.textContent = 'Today';
				td.appendChild(tag);
			}
			tr.appendChild(td);
		}
		return tr;
	}

	private _buildStructure(): void {
		const toolbar = document.createElement('div');
		toolbar.className = 'vsl-tt-toolbar';

		const icon = document.createElementNS(SVG_NS, 'svg');
		icon.setAttribute('viewBox', '0 0 24 24');
		icon.setAttribute('fill', 'none');
		icon.setAttribute('stroke', 'currentColor');
		icon.setAttribute('stroke-width', '2');
		icon.setAttribute('stroke-linecap', 'round');
		icon.setAttribute('stroke-linejoin', 'round');
		icon.setAttribute('aria-hidden', 'true');
		icon.classList.add('vsl-tt-searchicon');
		const c = document.createElementNS(SVG_NS, 'circle');
		c.setAttribute('cx', '11');
		c.setAttribute('cy', '11');
		c.setAttribute('r', '7');
		const ln = document.createElementNS(SVG_NS, 'line');
		ln.setAttribute('x1', '16.6');
		ln.setAttribute('y1', '16.6');
		ln.setAttribute('x2', '21');
		ln.setAttribute('y2', '21');
		icon.append(c, ln);

		const input = document.createElement('input');
		input.type = 'search';
		input.className = 'vsl-tt-search';
		input.placeholder = 'Filter by date\u2026';
		input.setAttribute('aria-label', 'Filter rows by date');
		input.spellcheck = false;

		const clear = document.createElement('button');
		clear.type = 'button';
		clear.className = 'vsl-tt-clear';
		clear.textContent = '\u00D7';
		clear.setAttribute('aria-label', 'Clear filter');

		toolbar.append(icon, input, clear);

		const scroll = document.createElement('div');
		scroll.className = 'vsl-tt-scroll';

		const table = document.createElement('table');
		table.className = 'vsl-tt';
		table.setAttribute('role', 'table');

		const thead = document.createElement('thead');
		thead.className = 'vsl-tt-thead';
		const htr = document.createElement('tr');
		this._thEls = COLUMNS.map((col) => {
			const th = document.createElement('th');
			th.className = 'vsl-tt-th';
			th.scope = 'col';
			if (col.sortType === 'number') th.classList.add('num');
			th.textContent = col.label;
			const glyph = document.createElement('span');
			glyph.className = 'vsl-tt-glyph';
			th.appendChild(glyph);
			th.addEventListener('click', () => this._onSort(col.id));
			htr.appendChild(th);
			return { th, glyph, col };
		});
		thead.appendChild(htr);

		const tbody = document.createElement('tbody');

		table.append(thead, tbody);
		scroll.appendChild(table);

		this.replaceChildren(toolbar, scroll);

		input.addEventListener('input', () => {
			this._debouncedFilter?.call(input.value);
		});
		clear.addEventListener('click', () => {
			this._debouncedFilter?.cancel();
			this._applySearch('', true);
			input.focus();
		});
		scroll.addEventListener('scroll', () => {
			if (this._raf) cancelAnimationFrame(this._raf);
			this._raf = requestAnimationFrame(() => this._renderBody());
		});

		this._inputEl = input;
		this._clearEl = clear;
		this._scrollEl = scroll;
		this._tbody = tbody;
	}

	private _renderHead(): void {
		for (const { th, glyph, col } of this._thEls) {
			const active = col.id === this._sortKey;
			th.classList.toggle('active', active);
			th.classList.toggle('asc', active && this._sortDir === 'asc');
			th.classList.toggle('desc', active && this._sortDir === 'desc');
			th.setAttribute('aria-sort', active ? (this._sortDir === 'asc' ? 'ascending' : 'descending') : 'none');
			glyph.textContent = active
				? this._sortDir === 'asc'
					? '\u25B2'
					: '\u25BC'
				: '\u21C5';
		}
	}

	private _renderBody(): void {
		const tbody = this._tbody;
		const scroll = this._scrollEl;
		if (!tbody || !scroll) return;

		const rows = this._computeRows();

		if (rows.length === 0) {
			tbody.replaceChildren();
			const tr = document.createElement('tr');
			const td = document.createElement('td');
			td.className = 'vsl-tt-empty';
			td.colSpan = COLUMNS.length;
			td.textContent = this._query.trim()
				? `No rows match \u201C${this._query.trim()}\u201D`
				: 'No data available';
			tr.appendChild(td);
			tbody.appendChild(tr);
			return;
		}

		// READ ALL GEOMETRY BEFORE CLEARING THE DOM. Reading clientHeight /
		// scrollTop after `replaceChildren()` forces a reflow against an EMPTY
		// tbody — the browser clamps scrollTop to 0 and the table snaps back
		// to the top on every scroll event (the "table won't scroll" bug).
		const rowH = this._measureRowH();
		const viewH = scroll.clientHeight || 400;
		const scrollTop = scroll.scrollTop;
		const total = rows.length;
		const start = Math.max(0, Math.floor(scrollTop / rowH) - OVERSCAN);
		const end = Math.min(total, start + Math.ceil(viewH / rowH) + OVERSCAN * 2);

		tbody.replaceChildren();
		if (start > 0) tbody.appendChild(this._spacer(start * rowH));
		const frag = document.createDocumentFragment();
		for (let i = start; i < end; i++) frag.appendChild(this._buildRow(rows[i]));
		tbody.appendChild(frag);
		if (end < total) tbody.appendChild(this._spacer((total - end) * rowH));

		// Self-correct the row-height assumption once, after the first real paint.
		if (this._rowH === 0) {
			requestAnimationFrame(() => {
				if (!this._tbody) return;
				const tr = this._tbody.querySelector<HTMLElement>('.vsl-tt-tr');
				if (!tr) return;
				const measured = tr.getBoundingClientRect().height;
				if (measured > 0 && Math.abs(measured - rowH) > 0.5) {
					this._rowH = measured;
					this._renderBody();
				} else {
					this._rowH = measured || ROW_HEIGHT;
				}
			});
		}
	}

	connectedCallback(): void {
		injectStyle();
		if (!this.classList.contains('vsl-tt-host')) {
			this.classList.add('vsl-tt-host');
		}
		this._buildStructure();
		// Debounce the filter input: re-render once ~250ms after typing settles
		// (avoids a full derive→filter→sort→virtualized rebuild per keystroke).
		this._debouncedFilter = debounce(
			(v: string) => this._applySearch(v, false),
			SEARCH_DEBOUNCE_MS
		);
		this._renderHead();
		this._mounted = true;
		this._renderBody();
		this.emit('init', this.getState());
	}

	/**
	 * Explicit teardown (mirrors vanilla-tables `destroy`). Idempotent. Also
	 * invoked from `disconnectedCallback` so both paths emit `destroy`.
	 */
	destroy(): void {
		this._mounted = false;
		this._debouncedFilter?.cancel();
		this._debouncedFilter = null;
		if (this._flashTimer) {
			clearTimeout(this._flashTimer);
			this._flashTimer = null;
		}
		this._flashUntil = 0;
		if (this._raf) cancelAnimationFrame(this._raf);
		if (typeof this.replaceChildren === 'function') {
			try {
				this.replaceChildren();
			} catch {
				/* no-op when running on the SSR base (no DOM) */
			}
		}
		this.emit('destroy');
	}

	disconnectedCallback(): void {
		this.destroy();
	}
}

if (typeof customElements !== 'undefined' && !customElements.get('vsl-tick-table')) {
	customElements.define('vsl-tick-table', TickTableElement);
}

declare global {
	interface HTMLElementTagNameMap {
		'vsl-tick-table': TickTableElement;
	}
}
