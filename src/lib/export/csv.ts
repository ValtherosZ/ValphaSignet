export type CsvColumn<T> = {
	header: string;
	value: (row: T) => string | number | null | undefined;
};

function escapeCell(value: unknown): string {
	if (value === null || value === undefined) return '';
	const str = String(value);
	if (str.includes(',') || str.includes('"') || str.includes('\n')) {
		return `"${str.replace(/"/g, '""')}"`;
	}
	return str;
}

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
	const header = columns.map((c) => escapeCell(c.header)).join(',');
	const body = rows
		.map((row) => columns.map((c) => escapeCell(c.value(row))).join(','))
		.join('\n');
	return `${header}\n${body}`;
}

export function downloadCsv(filename: string, csv: string): void {
	const bom = '\uFEFF';
	const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	a.click();
	URL.revokeObjectURL(url);
}
