/**
 * Token store for Worker API calls — pure logic with injected dependencies,
 * so the account-switch races are unit-testable (app-token-store.test.ts).
 * `clerk.svelte.ts` wires it to Clerk and the Worker's `/auth/token`.
 *
 * Three layers, cheapest first:
 *   1. a cached app token (15 min),
 *   2. the cached Clerk JWT, exchanged for an app token (valid for ~60 s),
 *   3. a fresh Clerk JWT, then exchanged.
 *
 * Concurrent callers share one in-flight refresh or exchange.
 *
 * Invariant: a token is only ever returned to a caller whose `userId` matches
 * the token's subject, and only such a token is cached. The cache belongs to
 * the most recent caller. When that user changes, the previous user's tokens
 * and in-flight work are dropped: a refresh started for user A that settles
 * after the switch to B resolves to null and caches nothing.
 */

const TOKEN_REFRESH_BUFFER_MS = 10_000;
const APP_TOKEN_TTL_BUFFER_MS = 60_000; // refresh the app token 1 min before expiry

export interface AppTokenExchange {
	token: string;
	/** Epoch milliseconds. */
	expiresAt: number;
}

export interface TokenStoreDeps {
	/**
	 * Exchange a Clerk JWT for a long-lived app token. Resolve null when the
	 * exchange is unavailable — the Clerk JWT is then used as-is.
	 */
	exchange(jwt: string): Promise<AppTokenExchange | null>;
	/** Clerk's own refresh rejected. The store already degrades to null. */
	onRefreshError?(err: unknown): void;
	now?(): number;
}

export interface TokenStoreInput {
	/** The caller's Clerk session (null while signed out). */
	session: { getToken(): Promise<string | null> } | null;
	/** The caller's user id (null while signed out). */
	userId: string | null;
}

function decodeJwtPayload(jwt: string): Record<string, unknown> | null {
	try {
		const parts = jwt.split('.');
		if (parts.length !== 3) return null;
		let s = parts[1].replace(/-/g, '+').replace(/_/g, '/');
		while (s.length % 4) s += '=';
		const bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
		const payload: unknown = JSON.parse(new TextDecoder().decode(bytes));
		return typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>) : null;
	} catch {
		return null;
	}
}

/** The user a JWT was issued to (`sub` — the same id the gateway authenticates), or null when unreadable. */
export function jwtSub(jwt: string): string | null {
	const sub = decodeJwtPayload(jwt)?.sub;
	return typeof sub === 'string' ? sub : null;
}

function decodeExp(jwt: string): number {
	const exp = decodeJwtPayload(jwt)?.exp;
	return typeof exp === 'number' ? exp * 1000 : 0;
}

export function createTokenStore(deps: TokenStoreDeps) {
	let appToken: string | null = null;
	let appTokenExp = 0;
	let clerkJwt: string | null = null;
	let clerkJwtExp = 0;
	/** The user the cached tokens and in-flight work belong to. */
	let ownerSub: string | null = null;
	let refreshPromise: Promise<string | null> | null = null;
	let exchangePromise: Promise<string | null> | null = null;

	const now = (): number => (deps.now ?? Date.now)();

	function dropTokens(): void {
		appToken = null;
		appTokenExp = 0;
		clerkJwt = null;
		clerkJwtExp = 0;
	}

	/** True while `jwt` was issued to the user the store currently belongs to. */
	function belongsToOwner(jwt: string): boolean {
		const sub = jwtSub(jwt);
		return sub !== null && sub === ownerSub;
	}

	/**
	 * Exchange a Clerk JWT for an app token and cache it (deduped). Falls back
	 * to the JWT itself when the exchange is unavailable. Resolves null when the
	 * user changed while the exchange was in flight.
	 */
	function exchangeFor(jwt: string): Promise<string | null> {
		if (exchangePromise) return exchangePromise;
		const p: Promise<string | null> = Promise.resolve()
			.then(() => deps.exchange(jwt))
			.then(
				(ex) => {
					if (!belongsToOwner(jwt)) return null;
					if (ex) {
						appToken = ex.token;
						appTokenExp = ex.expiresAt;
						return ex.token;
					}
					return jwt;
				},
				() => (belongsToOwner(jwt) ? jwt : null)
			)
			.finally(() => {
				if (exchangePromise === p) exchangePromise = null;
			});
		exchangePromise = p;
		return p;
	}

	return {
		/** NEVER rejects: every call site degrades on null. */
		async getToken({ session, userId }: TokenStoreInput): Promise<string | null> {
			if (!session || !userId) {
				dropTokens();
				ownerSub = null;
				refreshPromise = null;
				exchangePromise = null;
				return null;
			}

			// The signed-in user changed since the last call (account switch in
			// the same tab). Drop the previous user's tokens AND detach from
			// their in-flight refresh/exchange — those captured their session.
			if (ownerSub !== userId) {
				dropTokens();
				ownerSub = userId;
				refreshPromise = null;
				exchangePromise = null;
			}

			// 1. Cached app token, still inside its window.
			if (appToken && appTokenExp > now() + APP_TOKEN_TTL_BUFFER_MS) {
				return appToken;
			}

			// 2. Cached Clerk JWT, still valid — exchange it (deduped).
			if (clerkJwt && clerkJwtExp > now() + TOKEN_REFRESH_BUFFER_MS) {
				return exchangeFor(clerkJwt);
			}

			// 3. Need a fresh Clerk JWT — dedup concurrent callers.
			if (refreshPromise) return refreshPromise;

			const p: Promise<string | null> = session
				.getToken()
				.then(
					(token) => {
						if (!token) {
							clerkJwt = null;
							clerkJwtExp = 0;
							return null;
						}
						// Clerk may have refreshed for whoever was active when
						// this started. A token for any other user is dropped.
						if (!belongsToOwner(token)) return null;
						clerkJwt = token;
						clerkJwtExp = decodeExp(token);
						return exchangeFor(token);
					},
					(err) => {
						deps.onRefreshError?.(err);
						dropTokens();
						return null;
					}
				)
				.finally(() => {
					if (refreshPromise === p) refreshPromise = null;
				});
			refreshPromise = p;
			return p;
		}
	};
}
