import type { RequestHandler } from './$types';
import { render } from 'svelte/server';
import { getAuthUserId } from '$lib/server/auth';
import { addAsset, getActiveAssets } from '$lib/db/assets';
import PositionsTable from '$lib/fragments/PositionsTable.svelte';

async function renderPositions(userId: string) {
	const items = await getActiveAssets(userId);
	const { body } = render(PositionsTable, { props: { items } });
	return body;
}

export const GET: RequestHandler = async (event) => {
	const userId = getAuthUserId(event);
	if (!userId) return new Response('unauthorized', { status: 401 });
	const body = await renderPositions(userId);
	return new Response(body, { headers: { 'content-type': 'text/html' } });
};

export const POST: RequestHandler = async (event) => {
	const userId = getAuthUserId(event);
	if (!userId) return new Response('unauthorized', { status: 401 });
	const form = await event.request.formData();
	const symbol = String(form.get('symbol') ?? '').trim().toUpperCase();
	const quantity = Number(form.get('quantity'));
	const average_cost = Number(form.get('average_cost'));
	if (
		!symbol ||
		!Number.isFinite(quantity) ||
		quantity <= 0 ||
		!Number.isFinite(average_cost) ||
		average_cost <= 0
	) {
		return new Response('invalid input', { status: 400 });
	}
	await addAsset({ symbol, quantity, average_cost }, userId);
	const body = await renderPositions(userId);
	return new Response(body, { headers: { 'content-type': 'text/html' } });
};
