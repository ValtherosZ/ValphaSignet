import { browser } from '$app/environment';

let _cachedUserId: string | null = null;

export function setCachedUserId(id: string | null) {
	_cachedUserId = id;
}

export function getCachedUserId(): string | null {
	return _cachedUserId;
}

if (browser) {
	const originalFetch = window.fetch;
	window.fetch = function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
		if (typeof input === 'string' && !input.startsWith('http')) {
			const headers = new Headers(init?.headers);
			if (_cachedUserId) {
				headers.set('x-clerk-user-id', _cachedUserId);
			}
			return originalFetch(input, { ...init, headers });
		}
		return originalFetch(input, init);
	};
}
