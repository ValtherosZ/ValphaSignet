export interface UnifiedNewsItem {
	id: string;
	title: string;
	source: string;
	url: string;
	image: string | null;
	publishedAt: number | null;
	summary: string | null;
	relatedSymbols: string[];
	kind: 'news' | 'filing';
	formType?: string;
}

type FinnhubItem = {
	headline: string;
	source: string;
	url: string;
	image: string;
	datetime: number;
	summary: string;
	related: string;
};

type YahooNewsItem = {
	uuid?: string;
	title?: string;
	publisher?: string;
	link?: string;
	providerPublishTime?: number;
	thumbnail?: { resolutions?: { url: string; width: number; height: number }[] };
	relatedTickers?: string[];
	summary?: string;
};

type FMPNewsItem = {
	symbol?: string;
	publishedDate?: string;
	title?: string;
	image?: string;
	site?: string;
	text?: string;
	url?: string;
};

type SECFiledLike = {
	form: string;
	filingDate: string;
	primaryDocument: string;
	primaryDocDescription: string;
	accessionNumber: string;
	/** EDGAR's company id. Absent on some rows, which used to break the link. */
	cik?: string;
};

function pickBestThumbnail(resolutions: { url: string; width: number }[] | undefined): string | null {
	if (!resolutions || resolutions.length === 0) return null;
	const sorted = [...resolutions].sort((a, b) => b.width - a.width);
	const mid = sorted[Math.floor(sorted.length / 2)];
	return mid?.url ?? sorted[0]?.url ?? null;
}

/**
 * A link that opens. The filing itself when the CIK is known; otherwise the
 * company's filing list by ticker (EDGAR accepts a ticker in its CIK field).
 * The old fallback put the accession number in `CIK=`, which opens a 404,
 * and a blank CIK became "NaN" in the archive path.
 */
export function secFilingLink(item: SECFiledLike & { symbol?: string }): string {
	const { cik, accessionNumber, primaryDocument, symbol, form } = item;
	if (cik && /^\d+$/.test(cik) && accessionNumber) {
		return `https://www.sec.gov/Archives/edgar/data/${parseInt(cik, 10)}/${accessionNumber.replace(/-/g, '')}/${primaryDocument || 'index.htm'}`;
	}
	if (symbol) {
		const formQuery = form ? `&type=${encodeURIComponent(form)}` : '';
		return `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${encodeURIComponent(symbol)}${formQuery}&dateb=&owner=include&count=40`;
	}
	return 'https://www.sec.gov/edgar/search/';
}

/** Publisher-logo images (NOT article photos) — treated as "no image" so the
 *  list shows the neutral icon instead of a repeated publisher logo where an
 *  article photo is expected.
 *  - Finnhub's Reuters feed ships the source logo as `image`
 *  - Yahoo-syndicated items on Finnhub's company-news wire ship the Yahoo
 *    Finance logo (`s.yimg.com/rz/.../yahoo_finance_logo...`) as `image` */
const FINNHUB_LOGO_RE = /^https?:\/\/static\d*\.finnhub\.io\/file\/finnhub\/logo\//;
const YAHOO_LOGO_RE = /^https?:\/\/s\.yimg\.com\/rz\//;

function isPublisherLogo(url: string): boolean {
	return FINNHUB_LOGO_RE.test(url) || YAHOO_LOGO_RE.test(url);
}

export function normalizeFinnhub(item: FinnhubItem): UnifiedNewsItem {
	return {
		id: item.url || `${item.headline}-${item.datetime}`,
		title: item.headline,
		source: item.source,
		url: item.url,
		image: item.image && !isPublisherLogo(item.image) ? item.image : null,
		publishedAt: item.datetime * 1000,
		summary: item.summary || null,
		relatedSymbols: item.related ? item.related.split(',').map((s) => s.trim()).filter(Boolean) : [],
		kind: 'news',
	};
}

export function normalizeYahoo(item: YahooNewsItem): UnifiedNewsItem {
	return {
		id: item.uuid || item.link || `yf-${(item.title || '').slice(0, 40)}-${item.providerPublishTime ?? 0}`,
		title: item.title || '',
		source: item.publisher || 'Yahoo Finance',
		url: item.link || '',
		image: pickBestThumbnail(item.thumbnail?.resolutions),
		publishedAt: item.providerPublishTime ? item.providerPublishTime * 1000 : null,
		summary: item.summary || null,
		relatedSymbols: item.relatedTickers || [],
		kind: 'news',
	};
}

export function normalizeFMP(item: FMPNewsItem): UnifiedNewsItem {
	return {
		id: item.url || `fmp-${(item.title || '').slice(0, 40)}-${item.publishedDate || ''}`,
		title: item.title || '',
		source: item.site || 'FMP',
		url: item.url || '',
		image: item.image || null,
		publishedAt: item.publishedDate ? new Date(item.publishedDate).getTime() : null,
		summary: item.text ? item.text.slice(0, 300) : null,
		relatedSymbols: item.symbol ? [item.symbol] : [],
		kind: 'news',
	};
}

export function normalizeSEC(item: SECFiledLike & { symbol?: string }): UnifiedNewsItem {
	return {
		id: item.accessionNumber,
		title: item.primaryDocDescription || item.primaryDocument || `${item.form} Filing`,
		source: 'SEC EDGAR',
		url: secFilingLink(item),
		image: null,
		publishedAt: item.filingDate ? new Date(item.filingDate).getTime() : null,
		summary: null,
		relatedSymbols: [],
		kind: 'filing',
		formType: item.form,
	};
}

function titleKey(title: string): string {
	return title.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function dedupeNews(items: UnifiedNewsItem[]): UnifiedNewsItem[] {
	const seenId = new Set<string>();
	const seenUrl = new Set<string>();
	const seenTitle = new Set<string>();
	const result: UnifiedNewsItem[] = [];
	for (const item of items) {
		if (item.id && seenId.has(item.id)) continue;
		if (item.url && seenUrl.has(item.url)) continue;
		const tkey = titleKey(item.title);
		if (tkey && seenTitle.has(tkey)) continue;
		if (item.id) seenId.add(item.id);
		if (item.url) seenUrl.add(item.url);
		if (tkey) seenTitle.add(tkey);
		result.push(item);
	}
	return result.sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
}
