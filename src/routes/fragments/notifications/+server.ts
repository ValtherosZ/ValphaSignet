import type { RequestHandler } from './$types';
import { render } from 'svelte/server';
import { getAuthUserId } from '$lib/server/auth';
import { getUnreadNotifications } from '$lib/db/alert-rules';
import NotificationList from '$lib/fragments/NotificationList.svelte';

export const GET: RequestHandler = async (event) => {
	const userId = getAuthUserId(event);
	if (!userId) return new Response('unauthorized', { status: 401 });
	const items = await getUnreadNotifications(20, userId);
	const { body } = render(NotificationList, { props: { items } });
	return new Response(body, { headers: { 'content-type': 'text/html' } });
};
