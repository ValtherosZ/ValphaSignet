import { LitElement, html, css, type PropertyValues } from 'lit';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import {
	createTable,
	getCoreRowModel,
	getSortedRowModel,
	type ColumnDef,
	type SortingState,
	type Table
} from '@tanstack/table-core';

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

interface ColumnMeta {
	label: string;
	render?: (row: any) => string;
	align: 'left' | 'right' | 'center';
}

/**
 * <vsl-data-table> — a LitElement wrapper around @tanstack/table-core.
 *
 * The Svelte 5 app can't use @tanstack/svelte-table (its peerDep is
 * Svelte 3/4). table-core is framework-agnostic; this element drives it and
 * renders the grid with Lit, exposing a single custom element to Svelte.
 *
 * Self-contained styling: uses inherited CSS custom properties (which pierce
 * the shadow boundary) to match the app theme (--border, --foreground,
 * --muted-foreground, --accent, --font-mono) without leaking Tailwind in.
 *
 * Rendering note: flexRender lives in the framework adapters, not table-core,
 * so we render cells directly from the columnDef `meta` we stash at build time.
 */
export class DataTableElement extends LitElement {
	static properties = {
		data: { attribute: false },
		columns: { attribute: false },
		gridColumns: { attribute: false },
		sortable: { type: Boolean }
	};

	declare data: any[];
	declare columns: DataTableColumn[];
	declare gridColumns: string | null;
	declare sortable: boolean;

	constructor() {
		super();
		this.data = [];
		this.columns = [];
		this.gridColumns = null;
		this.sortable = true;
	}

	private _sorting: SortingState = [];
	private _table: Table<any> | null = null;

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
		.vsl-dt-th.sortable:hover {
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
	`;

	protected willUpdate(changed: PropertyValues): void {
		if (changed.has('gridColumns')) {
			this.style.setProperty('--vsl-dt-columns', this.gridColumns ?? '1fr');
		}
		if (changed.has('data') || changed.has('columns') || changed.has('sortable')) {
			this._rebuild();
		}
	}

	private _rebuild(): void {
		const colDefs: ColumnDef<any>[] = this.columns.map((c) => {
			const meta: ColumnMeta = {
				label: c.header,
				render: c.render as ((row: any) => string) | undefined,
				align: c.align ?? 'left'
			};
			const def: ColumnDef<any> = {
				id: c.key as string,
				accessorKey: c.key as string,
				header: c.header,
				enableSorting: c.sortable ?? this.sortable,
				meta
			};
			return def;
		});

		this._table = createTable({
			data: this.data,
			columns: colDefs,
			state: { sorting: this._sorting },
			// We rebuild the table on every change, so the global state setter is
			// a no-op; sorting is handled by `onSortingChange` below.
			onStateChange: () => {},
			onSortingChange: (updater) => {
				this._sorting =
					typeof updater === 'function'
						? (updater as (s: SortingState) => SortingState)(this._sorting)
						: updater;
				this._rebuild();
				this.requestUpdate();
			},
			getCoreRowModel: getCoreRowModel(),
			getSortedRowModel: getSortedRowModel(),
			renderFallbackValue: null
		});
	}

	private _alignOf(meta: unknown): string {
		const align = (meta as ColumnMeta | undefined)?.align;
		return align === 'right' ? 'right' : align === 'center' ? 'center' : 'left';
	}

	private _sortIcon(state: false | 'asc' | 'desc'): string {
		if (state === 'asc') return '▲';
		if (state === 'desc') return '▼';
		return '⇅';
	}

	protected render() {
		const table = this._table;
		if (!table) return html``;
		const headerGroups = table.getHeaderGroups();
		const rows = table.getRowModel().rows;

		return html`
			<div class="vsl-dt" role="table">
				<div class="vsl-dt-head" role="rowgroup">
					${headerGroups.map(
						(hg) => html`
							<div class="vsl-dt-row vsl-dt-headrow" role="row">
								${hg.headers.map((h) => {
									const canSort = h.column.getCanSort();
									const sorted = h.column.getIsSorted();
									const meta = h.column.columnDef.meta as ColumnMeta | undefined;
									const label = h.isPlaceholder ? '' : (meta?.label ?? h.column.id);
									const onSort = canSort ? h.column.getToggleSortingHandler() : null;
									return html`
										<div
											class="vsl-dt-th ${this._alignOf(meta)} ${canSort
												? 'sortable'
												: ''}"
											role="columnheader"
											@click=${onSort}
										>
											${label}${canSort
												? html`<span class="vsl-sort"
														>${this._sortIcon(sorted)}</span
													>`
												: null}
										</div>
									`;
								})}
							</div>
						`
					)}
				</div>
				<div class="vsl-dt-body" role="rowgroup">
					${rows.map(
						(r) => html`
							<div class="vsl-dt-row vsl-dt-datarow" role="row">
								${r.getVisibleCells().map((c) => {
									const meta = c.column.columnDef.meta as ColumnMeta | undefined;
									const original = r.original as Record<string, unknown>;
									const rendered = meta?.render
										? meta.render(original)
										: String(original[c.column.id] ?? '');
									return html`
										<div
											class="vsl-dt-td ${this._alignOf(meta)}"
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
