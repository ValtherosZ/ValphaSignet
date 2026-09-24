/**
 * Typed BFF + gateway client SDK.
 *
 * One transport layer for every browser→server call, replacing scattered raw
 * fetch() sites (36 at last count) that each re-implemented timeouts, res.ok
 * checks, and error parsing — the classes of bug fixed in #55 (SyntaxError on
 * plain-text error bodies) and #69 (inconsistent error shapes) become
 * structurally impossible: parse errors and non-2xx always raise ApiError
 * with the server's `{error}` message when present.
 *
 * Server-safe: no window/document references — the same SDK serves client
 * queries and +page.server.ts prefetchers.
 */

/** Uniform API failure: HTTP status + the server's error message when sent. */
export class ApiError extends Error {
	readonly status: number;
	readonly body?: unknown;
	constructor(status: number, message: string, body?: unknown) {
		super(message);
		this.name = 'ApiError';
		this.status = status;
		this.body = body;
	}
}

export interface CallOptions {
	method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	body?: unknown;
	/** AbortSignal.timeout(ms) budget. Defaults to 10s (matches today's calls). */
	timeoutMs?: number;
	/** Extra headers (e.g. Authorization on worker calls). */
	headers?: Record<string, string>;
}

interface ErrorBody {
	error?: string;
}

/** Parse a failed response into ApiError — body may be JSON or plain text. */
async function toApiError(res: Response): Promise<ApiError> {
	const text = await res.text().catch(() => '');
	let message = `Request failed (${res.status})`;
	let body: unknown;
	if (text) {
		try {
			body = JSON.parse(text);
			const parsed = body as ErrorBody;
			if (typeof parsed.error === 'string' && parsed.error) message = parsed.error;
		} catch {
			if (text.length < 200) message = text; // plain-text body (e.g. "Forbidden")
		}
	}
	return new ApiError(res.status, message, body);
}

/**
 * Session-expiry recovery. Before this, a dead Clerk session left every
 * dashboard poll 403ing forever with a frozen UI (the "market open but
 * quotes stuck" case): BFF routes returned 403 with no client handling.
 * Now the routes return 401 for a missing session (403 stays reserved for
 * real permission denials like bad cron keys), and any 401 seen by the
 * browser sends the user to /login — throttled so a burst of parallel
 * polls triggers one navigation, not five.
 */
let authRedirectAt = 0;
function recoverExpiredSession(status: number): void {
	if (status !== 401 || typeof window === 'undefined') return;
	if (Date.now() - authRedirectAt < 5_000) return;
	authRedirectAt = Date.now();
	window.location.assign('/login');
}

/** Call a same-origin BFF route (`/api/...`). Cookie-authed by the browser. */
export async function bff<T>(path: string, opts: CallOptions = {}): Promise<T> {
	const res = await fetch(path, {
		method: opts.method ?? 'GET',
		headers: {
			...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
			...opts.headers
		},
		body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
		signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000)
	});
	if (!res.ok) {
		if (res.status === 401) recoverExpiredSession(401);
		throw await toApiError(res);
	}
	return (await res.json()) as T;
}

function gatewayBase(): string {
	const url = (typeof window !== 'undefined' && import.meta.env.VITE_WORKER_URL) || '';
	return url.replace(/\/+$/, '');
}

/** Whether the edge gateway is configured (client-side check). */
export function workerConfigured(): boolean {
	return gatewayBase() !== '';
}

/** Call the Cloudflare gateway directly with a bearer token. */
export async function worker<T>(
	path: string,
	token: string | null,
	opts: CallOptions = {}
): Promise<T> {
	const base = gatewayBase();
	if (!base) throw new ApiError(0, 'VITE_WORKER_URL not configured');
	const res = await fetch(`${base}${path}`, {
		method: opts.method ?? 'GET',
		headers: {
			...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
			...(token ? { Authorization: `Bearer ${token}` } : {}),
			...opts.headers
		},
		body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
		signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000)
	});
	if (!res.ok) {
		if (res.status === 401) recoverExpiredSession(401);
		throw await toApiError(res);
	}
	return (await res.json()) as T;
}

/**
 * Worker-first with BFF fallback — codifies the subscription/portfolio
 * pattern: try the always-warm gateway (only when configured AND we hold a
 * token), fall back to the cookie-authed BFF route on any failure.
 */
export async function withFallback<T>(
	workerPath: string,
	token: string | null,
	bffPath: string,
	opts: CallOptions = {}
): Promise<T> {
	if (workerConfigured() && token) {
		try {
			return await worker<T>(workerPath, token, opts);
		} catch {
			/* fall through to BFF */
		}
	}
	return bff<T>(bffPath, opts);
}
