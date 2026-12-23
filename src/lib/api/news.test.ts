import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSEC, secFilingLink } from './news.ts';

const filing = {
	form: '10-K',
	filingDate: '2026-02-12',
	primaryDocument: 'aapl-20260930.htm',
	primaryDocDescription: 'Annual report',
	accessionNumber: '0000320193-26-000001',
	cik: '320193'
};

test('a filing with a CIK links to the filing itself', () => {
	assert.equal(
		secFilingLink(filing),
		'https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/aapl-20260930.htm'
	);
	assert.equal(normalizeSEC({ ...filing, symbol: 'AAPL' }).url, secFilingLink(filing));
	assert.equal(normalizeSEC(filing).kind, 'filing');
	assert.equal(normalizeSEC(filing).formType, '10-K');
});

test('a filing without a CIK links to the company list by ticker, not to a 404', () => {
	// The old fallback was
	// browse-edgar?action=getcompany&CIK=0000320193-26-000001 — a 404.
	const url = secFilingLink({ ...filing, cik: undefined, symbol: 'AAPL' });
	assert.equal(
		url,
		'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AAPL&type=10-K&dateb=&owner=include&count=40'
	);
	assert.ok(!url.includes('0000320193'));
});

test('a blank or malformed CIK never reaches the archive path', () => {
	// parseInt('') used to put "NaN" in the URL.
	for (const cik of ['', 'abc', undefined]) {
		const url = normalizeSEC({ ...filing, cik, symbol: 'MSFT' }).url;
		assert.ok(url.includes('CIK=MSFT'), `${cik}: ${url}`);
		assert.ok(!url.includes('NaN'), url);
	}
});

test('with neither a CIK nor a ticker the link is the EDGAR search page', () => {
	assert.equal(secFilingLink({ ...filing, cik: undefined }), 'https://www.sec.gov/edgar/search/');
	assert.equal(
		secFilingLink({ ...filing, form: '', cik: undefined, symbol: 'AAPL' }),
		'https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=AAPL&dateb=&owner=include&count=40'
	);
});
