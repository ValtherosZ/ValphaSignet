import type { RequestHandler } from './$types';

const BODY = `User-agent: *
Allow: /
Disallow: /api/
Disallow: /clerk-api/
Disallow: /dashboard
Disallow: /watchlist
Disallow: /analytics
Disallow: /alerts
Disallow: /notifications
Disallow: /settings
Disallow: /wallet
Disallow: /trade-history
Disallow: /account-balance
Disallow: /calculator
Disallow: /calendar
Disallow: /charts-lab
Disallow: /monitor
Disallow: /news
Disallow: /stock

Sitemap: https://www.valphasignet.xyz/sitemap.xml
`;

export const GET: RequestHandler = () =>
	new Response(BODY, {
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			'Cache-Control': 'public, max-age=3600'
		}
	});
