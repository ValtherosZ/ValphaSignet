import { fail } from '@sveltejs/kit';
import type { Actions } from './$types';
import { sendSupportEmail } from '$lib/email';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(input: Record<string, string>): string | null {
	if (!input.name?.trim() || input.name.trim().length > 80) return 'Please enter your name.';
	if (!input.email?.trim() || !EMAIL_RE.test(input.email.trim())) return 'Please enter a valid email address.';
	if (!input.message?.trim() || input.message.trim().length < 10 || input.message.trim().length > 4000) {
		return 'Message must be between 10 and 4000 characters.';
	}
	return null;
}

export const actions: Actions = {
	general: async ({ request }) => {
		const fd = await request.formData();
		const raw = {
			name: String(fd.get('name') ?? ''),
			email: String(fd.get('email') ?? ''),
			topic: String(fd.get('topic') ?? ''),
			message: String(fd.get('message') ?? ''),
			website: String(fd.get('website') ?? ''),
		};
		if (raw.website) return { success: true, action: 'general' as const };
		const error = validate(raw);
		if (error) return fail(400, { error, action: 'general', values: raw });
		const TOPICS = ['Billing', 'Bug report', 'Feature request', 'Question'];
		if (!TOPICS.includes(raw.topic)) return fail(400, { error: 'Please choose a topic.', action: 'general', values: raw });
		const result = await sendSupportEmail({
			name: raw.name.trim(),
			email: raw.email.trim(),
			topic: raw.topic,
			message: raw.message.trim(),
		});
		if (result.error) {
			console.error('[support] general send failed:', result.error);
			return fail(500, { error: 'Something went wrong sending your message. Please try again or email us directly.', action: 'general', values: raw });
		}
		return { success: true, action: 'general' };
	},
};