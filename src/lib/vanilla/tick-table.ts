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
interface TickRowInternal extends TickRow {
	chg: number;
}

type SortDir = 'asc' | 'desc';
type SortType = 'date' | 'number';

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
		: d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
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

const STYLE_CSS = `
.vsl-tt-host { display: block; width: 100%; overflow-x: auto; font-size: 0.875rem; color: var(--foreground); }
.vsl-tt { width: 100%; border-collapse: collapse; }
.vsl-tt-th {
	text-align: left;
	padding: 0.6rem 0.75rem;
	font-weight: 600;
	font-size: 0.75rem;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--muted-foreground);
	border-bottom: 1px solid var(--border);
	white-space: nowrap;
	user-select: none;
	cursor: pointer;
}
.vsl-tt-th.num { text-align: right; }
.vsl-tt-th:hover { color: var(--foreground); }
.vsl-tt-th.active { color: var(--foreground); }
.vsl-tt-glyph { margin-left: 0.25rem; font-size: 0.65rem; opacity: 0.7; }
.vsl-tt-td {
	padding: 0.5rem 0.75rem;
	border-bottom: 1px solid var(--border);
	white-space: nowrap;
}
.vsl-tt-td.num { text-align: right; }
.vsl-tt-tr:last-child .vsl-tt-td { border-bottom: none; }
.vsl-tt-tr { transition: background-color 0.15s ease; }
.vsl-tt-tr:hover { background: var(--accent); }
.vsl-tt .vsl-num {
	font-family: var(--font-mono), ui-monospace, SFMono-Regular, monospace;
	font-variant-numeric: tabular-nums;
	font-feature-settings: 'tnum';
}
.vsl-tt .vsl-pos { color: var(--chart-1, oklch(0.646 0.222 41.116)); }
.vsl-tt .vsl-neg { color: var(--chart-5, oklch(0.769 0.188 70.08)); }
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

/**
 * <vsl-tick-table> — a zero-dependency vanilla-JS custom element that renders
 * OHLCV candle rows (the same data lightweight-charts consumes) as a native
 * HTML5 table. Client-sortable, themed via the app's CSS custom properties.
 *
 * Usage:
 *   <vsl-tick-table .data={candleQuery.data}></vsl-tick-table>
 */
export class TickTableElement extends HTMLElement {
	private _data: TickRow[] = [];
	private _sortKey: keyof TickRowInternal = 'date';
	private _sortDir: SortDir = 'asc';
	private _mounted = false;

	get data(): TickRow[] {
		return this._data;
	}

	set data(value: TickRow[] | null | undefined) {
		this._data = Array.isArray(value) ? value : [];
		if (this._mounted) this._render();
	}

	private _rows(): TickRowInternal[] {
		const withChg: TickRowInternal[] = this._data.map((r, i) => {
			const prev = this._data[i - 1]?.close;
			const chg = prev ? ((r.close - prev) / prev) * 100 : 0;
			return { ...r, chg };
		});
		return this._sorted(withChg);
	}

	private _sorted(rows: TickRowInternal[]): TickRowInternal[] {
		const key = this._sortKey;
		const col = COLUMNS.find((c) => c.id === key) ?? COLUMNS[0];
		const dir = this._sortDir === 'asc' ? 1 : -1;
		return [...rows].sort((a, b) => {
			if (col.sortType === 'date') {
				const av = String(a[key]);
				const bv = String(b[key]);
				return av < bv ? -dir : av > bv ? dir : 0;
			}
			return ((a[key] as number) - (b[key] as number)) * dir;
		});
	}

	private _onSort(id: keyof TickRowInternal): void {
		if (this._sortKey === id) {
			this._sortDir = this._sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			this._sortKey = id;
			this._sortDir = id === 'date' ? 'asc' : 'desc';
		}
		this._render();
	}

	/**
	 * Cycle the sort to the next column (public, for keyboard shortcuts).
	 * Returns the newly active column id, or null if not mounted.
	 */
	cycleSort(): keyof TickRowInternal | null {
		if (!this._mounted) return null;
		const ids = COLUMNS.map((c) => c.id);
		const idx = ids.indexOf(this._sortKey);
		const next = ids[(idx + 1) % ids.length];
		this._sortKey = next;
		this._sortDir = next === 'date' ? 'asc' : 'desc';
		this._render();
		return next;
	}

	private _render(): void {
		const frag = document.createDocumentFragment();

		const table = document.createElement('table');
		table.className = 'vsl-tt';
		table.setAttribute('role', 'table');

		const thead = document.createElement('thead');
		const htr = document.createElement('tr');
		for (const col of COLUMNS) {
			const th = document.createElement('th');
			th.className = 'vsl-tt-th';
			th.scope = 'col';
			if (col.sortType === 'number') th.classList.add('num');
			if (col.id === this._sortKey) {
				th.classList.add('active', this._sortDir);
			}
			th.textContent = col.label;
			const glyph = document.createElement('span');
			glyph.className = 'vsl-tt-glyph';
			glyph.textContent =
				col.id === this._sortKey ? (this._sortDir === 'asc' ? '\u25B2' : '\u25BC') : '\u21C5';
			th.appendChild(glyph);
			th.addEventListener('click', () => this._onSort(col.id));
			htr.appendChild(th);
		}
		thead.appendChild(htr);

		const tbody = document.createElement('tbody');
		const rows = this._rows();
		if (rows.length === 0) {
			const tr = document.createElement('tr');
			const td = document.createElement('td');
			td.className = 'vsl-tt-empty';
			td.colSpan = COLUMNS.length;
			td.textContent = 'No data available';
			tr.appendChild(td);
			tbody.appendChild(tr);
		} else {
			for (const row of rows) {
				const tr = document.createElement('tr');
				tr.className = 'vsl-tt-tr';
				for (const col of COLUMNS) {
					const td = document.createElement('td');
					td.className = 'vsl-tt-td';
					if (col.sortType === 'number') td.classList.add('num');
					td.innerHTML = col.render(row);
					tr.appendChild(td);
				}
				tbody.appendChild(tr);
			}
		}

		table.appendChild(thead);
		table.appendChild(tbody);
		frag.appendChild(table);

		this.replaceChildren(frag);
	}

	connectedCallback(): void {
		injectStyle();
		if (!this.classList.contains('vsl-tt-host')) {
			this.classList.add('vsl-tt-host');
		}
		this._mounted = true;
		this._render();
	}

	disconnectedCallback(): void {
		this._mounted = false;
		this.replaceChildren();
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
