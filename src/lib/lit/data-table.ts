import { LitElement, html, css, type PropertyValues } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';

/** Consumer-facing column descriptor (plain, framework-agnostic). */
export interface DataTableColumn<T = any> {
	/** Row field to read the value from (also used as the column id). */
	key: keyof T & string;
	/** Header label. */
	header: string;
	/** Optional HTML-string renderer. Defaults to the raw value. */
	render?: (row: T) => string;
	/** Per-column sort override. Defaults to the table's `sortable`. */
	sortable?: boolean;
	/** Cell alignment. Defaults to 'left'. */
	align?: 'left' | 'right' | 'center';
}

type SortDir = 'asc' | 'desc';

/**
 * <vsl-data-table> — a LitElement data grid.
 *
 * Zero-dependency: sorting + global text filtering are implemented in plain TS
 * (no @tanstack/table-core). Self-contained styling uses inherited CSS custom
 * properties (which pierce the shadow boundary) to match the app theme
 * (--border, --foreground, --muted-foreground, --accent, --font-mono).
 *
 * Cells are rendered from the column `render` function (an HTML string), so
 * consumers keep full control of cell content (e.g. `.num`/`.pos`/`.neg`).
 */
export class DataTableElement extends LitElement {
	static properties = {
		data: { attribute: false },
		columns: { attribute: false },
		gridColumns: { attribute: false },
		sortable: { type: Boolean },
		searchable: { type: Boolean },
		searchPlaceholder: { attribute: 'search-placeholder', type: String }
	};

	declare data: any[];
	declare columns: DataTableColumn[];
	declare gridColumns: string | null;
	declare sortable: boolean;
	declare searchable: boolean;
	declare searchPlaceholder: string;

	constructor() {
		super();
		this.data = [];
		this.columns = [];
		this.gridColumns = null;
		this.sortable = true;
		this.searchable = true;
		this.searchPlaceholder = 'Filter\u2026';
	}

	private _sortKey: string | null = null;
	private _sortDir: SortDir = 'asc';
	private _query = '';

	static styles = css`
		:host {
			display: block;
			contain: content;
			--vsl-dt-columns: 1fr;
			font-size: 0.875rem;
			color: var(--foreground);
		}
		.vsl-dt {
			width: 100%;
		}
		.vsl-dt-toolbar {
			display: flex;
			align-items: center;
			gap: 0.4rem;
			padding: 0.45rem 0.6rem;
			border-bottom: 1px solid var(--border);
		}
		.vsl-dt-searchicon {
			width: 0.9rem;
			height: 0.9rem;
			color: var(--muted-foreground);
			flex: none;
		}
		.vsl-dt-search {
			flex: 1 1 auto;
			min-width: 0;
			background: transparent;
			border: none;
			outline: none;
			color: var(--foreground);
			font-size: 0.8125rem;
			font-family: inherit;
		}
		.vsl-dt-search::placeholder {
			color: var(--muted-foreground);
		}
		.vsl-dt-search::-webkit-search-cancel-button {
			-webkit-appearance: none;
			appearance: none;
		}
		.vsl-dt-clear {
			border: none;
			background: transparent;
			cursor: pointer;
			padding: 0 0.4rem;
			border-radius: 0.3rem;
			color: var(--muted-foreground);
			font-size: 1rem;
			line-height: 1;
			display: none;
		}
		.vsl-dt-clear.show {
			display: inline-flex;
		}
		.vsl-dt-clear:hover {
			background: var(--accent);
			color: var(--foreground);
		}
		.vsl-dt-row {
			display: grid;
			grid-template-columns: var(--vsl-dt-columns);
			align-items: center;
		}
		.vsl-dt-headrow {
			border-bottom: 1px solid var(--border);
		}
		.vsl-dt-th,
		.vsl-dt-td {
			padding: 0.5rem 0.75rem;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.vsl-dt-th {
			font-weight: 600;
			font-size: 0.75rem;
			text-transform: uppercase;
			letter-spacing: 0.04em;
			color: var(--muted-foreground);
			user-select: none;
		}
		.vsl-dt-th.sortable {
			cursor: pointer;
		}
		.vsl-dt-th.sortable:hover,
		.vsl-dt-th.active {
			color: var(--foreground);
		}
		.vsl-dt-datarow {
			border-bottom: 1px solid var(--border);
			transition: background-color 0.15s ease;
		}
		.vsl-dt-datarow:hover {
			background: var(--accent);
		}
		.vsl-dt-td.right,
		.vsl-dt-th.right {
			text-align: right;
		}
		.vsl-dt-td.center,
		.vsl-dt-th.center {
			text-align: center;
		}
		.num {
			font-family: var(--font-mono), ui-monospace, SFMono-Regular, monospace;
			font-variant-numeric: tabular-nums;
			font-feature-settings: 'tnum';
		}
		.pos {
			color: var(--chart-1, oklch(0.696 0.17 162.48));
		}
		.neg {
			color: var(--chart-5, oklch(0.637 0.237 25.031));
		}
		.vsl-sort {
			margin-left: 0.25rem;
			font-size: 0.65rem;
			opacity: 0.7;
		}
		.vsl-dt-empty {
			padding: 1rem 0.75rem;
			color: var(--muted-foreground);
			font-size: 0.875rem;
		}
	`;

	protected willUpdate(changed: PropertyValues): void {
		if (changed.has('gridColumns')) {
			this.style.setProperty('--vsl-dt-columns', this.gridColumns ?? '1fr');
		}
	}

	private _alignClass(align?: 'left' | 'right' | 'center'): string {
		return align === 'right' ? 'right' : align === 'center' ? 'center' : 'left';
	}

	private _cmp(a: unknown, b: unknown): number {
		if (typeof a === 'number' && typeof b === 'number') return a - b;
		const as = String(a ?? '');
		const bs = String(b ?? '');
		return as < bs ? -1 : as > bs ? 1 : 0;
	}

	private _canSort(c: DataTableColumn): boolean {
		return c.sortable ?? this.sortable;
	}

	private _filtered(rows: any[]): any[] {
		const q = this._query.trim().toLowerCase();
		if (!q) return rows;
		return rows.filter((r) =>
			Object.values(r as Record<string, unknown>)
				.map((v) =>
					v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
				)
				.join(' ')
				.toLowerCase()
				.includes(q)
		);
	}

	private _sorted(rows: any[]): any[] {
		const key = this._sortKey;
		if (!key) return rows;
		const factor = this._sortDir === 'asc' ? 1 : -1;
		return [...rows].sort((a, b) => this._cmp(a[key], b[key]) * factor);
	}

	private _processed(): any[] {
		return this._sorted(this._filtered(Array.isArray(this.data) ? this.data : []));
	}

	private _onSort(c: DataTableColumn): void {
		if (!this._canSort(c)) return;
		const id = c.key as string;
		if (this._sortKey === id) {
			this._sortDir = this._sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			this._sortKey = id;
			this._sortDir = 'asc';
		}
		this.requestUpdate();
	}

	private _sortIcon(active: boolean): string {
		return active ? (this._sortDir === 'asc' ? '\u25B2' : '\u25BC') : '\u21C5';
	}

	private _onInput(e: Event): void {
		this._query = (e.target as HTMLInputElement).value;
		this.requestUpdate();
	}

	private _clear(): void {
		this._query = '';
		this.requestUpdate();
	}

	protected render() {
		const rows = this._processed();
		const q = this._query.trim();

		return html`
			${this.searchable
				? html`
						<div class="vsl-dt-toolbar" role="search">
							<svg
								class="vsl-dt-searchicon"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
								aria-hidden="true"
							>
								<circle cx="11" cy="11" r="7"></circle>
								<line x1="16.6" y1="16.6" x2="21" y2="21"></line>
							</svg>
							<input
								class="vsl-dt-search"
								type="search"
								placeholder=${this.searchPlaceholder}
								aria-label=${this.searchPlaceholder}
								.value=${this._query}
								@input=${this._onInput}
							/>
							<button
								class="vsl-dt-clear ${this._query ? 'show' : ''}"
								type="button"
								aria-label="Clear filter"
								@click=${this._clear}
							>
								\u00D7
							</button>
						</div>
					`
				: null}
			<div class="vsl-dt" role="table">
				<div class="vsl-dt-head" role="rowgroup">
					<div class="vsl-dt-row vsl-dt-headrow" role="row">
						${this.columns.map((c) => {
							const canSort = this._canSort(c);
							const active = this._sortKey === (c.key as string);
							return html`
								<div
									class="vsl-dt-th ${this._alignClass(c.align)} ${canSort
										? 'sortable'
										: ''} ${active ? 'active' : ''}"
									role="columnheader"
									aria-sort=${active
										? this._sortDir === 'asc'
											? 'ascending'
											: 'descending'
										: 'none'}
									@click=${() => this._onSort(c)}
								>
									${c.header}${canSort
										? html`<span class="vsl-sort">${this._sortIcon(active)}</span>`
										: null}
								</div>
							`;
						})}
					</div>
				</div>
				<div class="vsl-dt-body" role="rowgroup">
					${rows.length === 0
						? html`<div class="vsl-dt-empty">
								${q ? `No rows match \u201C${q}\u201D` : 'No data'}
							</div>`
						: rows.map(
								(r) => html`
									<div class="vsl-dt-row vsl-dt-datarow" role="row">
										${this.columns.map((c) => {
											const rendered = c.render
												? c.render(r)
												: String(r[c.key] ?? '');
											return html`
												<div
													class="vsl-dt-td ${this._alignClass(c.align)}"
													role="cell"
												>
													${unsafeHTML(rendered)}
												</div>
											`;
										})}
									</div>
								`
							)}
				</div>
			</div>
		`;
	}
}

if (typeof customElements !== 'undefined' && !customElements.get('vsl-data-table')) {
	customElements.define('vsl-data-table', DataTableElement);
}

declare global {
	interface HTMLElementTagNameMap {
		'vsl-data-table': DataTableElement;
	}
}
