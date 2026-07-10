import type { CellInput, Color } from 'jspdf-autotable';

export type PdfColumn<T> = {
	header: string;
	value: (row: T) => string | number;
	width?: number;
	align?: 'left' | 'right' | 'center';
	textColor?: (row: T) => Color | undefined;
};

type RGB = [number, number, number];

const TEAL: RGB = [20, 184, 166];
const RED: RGB = [239, 68, 68];
const DARK: RGB = [26, 26, 26];
const MUTED: RGB = [107, 114, 128];

function todayStr(): string {
	return new Date().toLocaleDateString('en-US', {
		year: 'numeric',
		month: 'short',
		day: 'numeric'
	});
}

export async function exportPdfTable<T>(opts: {
	title: string;
	subtitle?: string;
	columns: PdfColumn<T>[];
	rows: T[];
	summary?: { label: string; value: string; isPositive?: boolean }[];
	filename: string;
}): Promise<void> {
	const [{ jsPDF }, { default: autoTable }] = await Promise.all([
		import('jspdf'),
		import('jspdf-autotable')
	]);

	const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
	const pageWidth = doc.internal.pageSize.getWidth();

	// --- Header ---
	doc.setFontSize(18);
	doc.setFont('helvetica', 'bold');
	doc.setTextColor(TEAL[0], TEAL[1], TEAL[2]);
	doc.text('ValphaSignet', 40, 35);

	doc.setFontSize(14);
	doc.setTextColor(DARK[0], DARK[1], DARK[2]);
	doc.text(opts.title, 40, 55);

	doc.setFontSize(9);
	doc.setFont('helvetica', 'normal');
	doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
	doc.text(opts.subtitle ?? '', 40, 70);
	doc.text(`Generated ${todayStr()}`, pageWidth - 40, 35, { align: 'right' });

	// --- Summary stats (optional) ---
	let startY = 85;
	if (opts.summary && opts.summary.length > 0) {
		const summaryCols = opts.summary.length;
		const colWidth = (pageWidth - 80) / summaryCols;
		opts.summary.forEach((s, i) => {
			const x = 40 + i * colWidth;
			doc.setFontSize(8);
			doc.setFont('helvetica', 'normal');
			doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
			doc.text(s.label.toUpperCase(), x, startY);
			doc.setFontSize(13);
			doc.setFont('helvetica', 'bold');
			const c: RGB = s.isPositive === undefined ? DARK : s.isPositive ? TEAL : RED;
			doc.setTextColor(c[0], c[1], c[2]);
			doc.text(s.value, x, startY + 16);
		});
		startY += 32;
	}

	// --- Table ---
	autoTable(doc, {
		head: [opts.columns.map((c) => c.header)],
		body: opts.rows.map((row) => opts.columns.map((c) => c.value(row) as CellInput)),
		startY,
		margin: { left: 40, right: 40 },
		styles: { fontSize: 9, cellPadding: 5, lineColor: [229, 231, 235], lineWidth: 0.5 },
		headStyles: { fillColor: TEAL, textColor: 255, fontStyle: 'bold', fontSize: 9 },
		alternateRowStyles: { fillColor: [249, 250, 251] },
		columnStyles: Object.fromEntries(
			opts.columns.map((c, i) => [
				i,
				{
					halign: (c.align ?? 'left') as 'left' | 'right' | 'center',
					...(c.width ? { cellWidth: c.width } : {})
				}
			])
		),
		didParseCell: (data) => {
			if (data.section === 'body') {
				const row = opts.rows[data.row.index];
				const col = opts.columns[data.column.index];
				if (col.textColor) {
					const color = col.textColor(row);
					if (color) {
						data.cell.styles.textColor = color;
						data.cell.styles.fontStyle = 'bold';
					}
				}
			}
		}
	});

	// --- Footer: page numbers ---
	const pageCount = doc.getNumberOfPages();
	for (let i = 1; i <= pageCount; i++) {
		doc.setPage(i);
		doc.setFontSize(8);
		doc.setFont('helvetica', 'normal');
		doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
		doc.text(
			`Page ${i} of ${pageCount}`,
			pageWidth - 40,
			doc.internal.pageSize.getHeight() - 20,
			{ align: 'right' }
		);
		doc.text('ValphaSignet', 40, doc.internal.pageSize.getHeight() - 20);
	}

	doc.save(opts.filename);
}
