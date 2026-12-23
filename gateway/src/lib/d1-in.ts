/**
 * `IN (…)` lookups against D1 that stay at ONE bound parameter per list,
 * however long the list. D1 caps a query at 100 bound parameters; the old
 * shape bound one `?` per value, and past the cap the statement failed with
 * "too many SQL variables" — which every caller swallowed into an empty
 * result: a silent alert blackout (alert-check) and a lost dedupe that
 * re-sent every economic alert (economic-check).
 *
 * The values travel as one JSON array and are unpacked with json_each(). On
 * D1 this plan is index-driven exactly like a literal list (verified with
 * EXPLAIN QUERY PLAN: SEARCH … USING INDEX (symbol=?), 9 rows read for 3
 * symbols). The EXISTS spelling scans the whole table — do not switch to it.
 *
 * No runtime imports, so the SQL runs under node:sqlite in d1-in.test.ts.
 */

/** The slice of D1 these helpers use. */
export interface D1Reader {
	prepare(sql: string): {
		bind(...values: unknown[]): { all<T>(): Promise<{ results: T[] }> };
	};
}

const asJson = (values: readonly unknown[]): string => JSON.stringify(values);

/** Cached-quote columns alert evaluation reads. */
const QUOTE_COLUMNS =
	'symbol, price, change, change_percent, high, low, open, previous_close, updated_at';

/**
 * Cached quotes for `symbols` updated after `newerThanIso`.
 *
 * Rows without a usable price are dropped: a glitched row with price 0 used
 * to resolve as a real value and fire every "below" rule with "$0.00".
 */
export async function readFreshQuotes<T extends { symbol: string; price: number }>(
	db: D1Reader,
	symbols: readonly string[],
	newerThanIso: string
): Promise<T[]> {
	if (symbols.length === 0) return [];
	const { results } = await db
		.prepare(
			`SELECT ${QUOTE_COLUMNS}
			 FROM cached_quotes
			 WHERE symbol IN (SELECT value FROM json_each(?)) AND updated_at > ?`
		)
		.bind(asJson(symbols), newerThanIso)
		.all<T>();
	return results.filter((row) => Number.isFinite(row.price) && row.price > 0);
}

/** The (event_key, user_id) pairs that were already alerted, for these events × users. */
export async function readSentPairs(
	db: D1Reader,
	eventKeys: readonly string[],
	userIds: readonly string[]
): Promise<Array<{ event_key: string; user_id: string }>> {
	if (eventKeys.length === 0 || userIds.length === 0) return [];
	const { results } = await db
		.prepare(
			`SELECT event_key, user_id FROM economic_alerts_sent
			 WHERE event_key IN (SELECT value FROM json_each(?))
			   AND user_id IN (SELECT value FROM json_each(?))`
		)
		.bind(asJson(eventKeys), asJson(userIds))
		.all<{ event_key: string; user_id: string }>();
	return results;
}

/** Per-user number of economic alerts sent since `sinceIso` (users with none are absent). */
export async function countSentSince(
	db: D1Reader,
	sinceIso: string,
	userIds: readonly string[]
): Promise<Array<{ user_id: string; cnt: number }>> {
	if (userIds.length === 0) return [];
	const { results } = await db
		.prepare(
			`SELECT user_id, COUNT(*) as cnt FROM economic_alerts_sent
			 WHERE sent_at >= ? AND user_id IN (SELECT value FROM json_each(?))
			 GROUP BY user_id`
		)
		.bind(sinceIso, asJson(userIds))
		.all<{ user_id: string; cnt: number }>();
	return results;
}
