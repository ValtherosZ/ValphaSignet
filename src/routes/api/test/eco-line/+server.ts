import type { RequestHandler } from '@sveltejs/kit';
import { workerUrl } from '@/lib/server/worker';

const FF_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

export const GET: RequestHandler = async () => {
	// Pick event: try FF first, fallback to hardcoded test event
	let event: Record<string, string>;

	try {
		const ffRes = await fetch(FF_URL, { signal: AbortSignal.timeout(8_000) });
		if (ffRes.ok) {
			const raw = (await ffRes.json()) as Array<Record<string, string>>;
			const pool = raw.filter((e) => e.impact === 'High' || e.impact === 'Medium');
			const picked = pool[Math.floor(Math.random() * pool.length)] ?? raw[0];
			event = {
				title: picked?.title ?? 'Test Event',
				currency: picked?.country ?? 'USD',
				date: picked?.date ?? new Date().toISOString(),
				impact: picked?.impact ?? 'High',
				forecast: picked?.forecast ?? '',
				previous: picked?.previous ?? '',
				actual: picked?.actual ?? ''
			};
		} else {
			throw new Error('FF not ok');
		}
	} catch {
		// Fallback hardcoded event
		event = {
			title: 'Core CPI m/m',
			currency: 'USD',
			date: new Date().toISOString(),
			impact: 'High',
			forecast: '0.2%',
			previous: '0.2%',
			actual: ''
		};
	}

	// POST to Worker for AI + LINE push
	const worker = workerUrl();
	const INTERNAL_SECRET = process.env.INTERNAL_API_SECRET || '';
	if (!worker) return Response.json({ event, error: 'Worker not configured' });

	try {
		const res = await fetch(`${worker}/test/eco-line`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${INTERNAL_SECRET}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(event),
			signal: AbortSignal.timeout(20_000)
		});
		const data = await res.json();
		return Response.json(data, { status: res.status });
	} catch (e) {
		return Response.json({ event, error: String(e) }, { status: 500 });
	}
};
