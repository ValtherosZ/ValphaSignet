import type { RequestHandler } from './$types';

const SITE = 'https://www.valphasignet.xyz';

/** Public routes only — gated (app) routes 307 to /login and are excluded. */
const ROUTES: Array<{ path: string; changefreq: string; priority: string }> = [
	{ path: '', changefreq: 'weekly', priority: '1.0' },
	{ path: '/login', changefreq: 'monthly', priority: '0.5' },
	{ path: '/signup', changefreq: 'monthly', priority: '0.5' },
	{ path: '/support', changefreq: 'monthly', priority: '0.7' },
	{ path: '/privacy', changefreq: 'yearly', priority: '0.3' },
	{ path: '/terms', changefreq: 'yearly', priority: '0.3' }
];

export const GET: RequestHandler = () => {
	const urls = ROUTES.map(
		(r) =>
			`\t<url>\n\t\t<loc>${SITE}${r.path}</loc>\n\t\t<changefreq>${r.changefreq}</changefreq>\n\t\t<priority>${r.priority}</priority>\n\t</url>`
	).join('\n');

	const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;

	return new Response(xml, {
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
			'Cache-Control': 'public, max-age=3600'
		}
	});
};
