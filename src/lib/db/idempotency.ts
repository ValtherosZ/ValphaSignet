/**
 * Idempotency-key claim — the money-mutation guard (CRUD audit CR-A/CR-B).
 *
 * Double-clicks, Enter auto-repeat, a client timeout + user retry while the
 * server actually succeeded, or two tabs submitting the same form used to
 * execute the mutation TWICE: double positions (the merge RPC is
 * deliberately non-idempotent), double cash credits, duplicate ledger rows.
 * Clients now send a per-submit `Idempotency-Key` header; this claims it in
 * `idempotency_keys` (migration 026). First claim wins; duplicates are
 * rejected by the primary key.
 *
 * GRACEFUL DEGRADATION: before migration 026 is applied (or on any
 * non-conflict error) the claim returns TRUE — legacy behavior, exactly the
 * pre-guard semantics. The UI disabled-while-pending flag remains the first
 * line of defense either way.
 */

const MAX_KEY_LEN = 100;

/**
 * Returns true when the caller may proceed (key claimed, absent, or the
 * table is unavailable — degraded mode). Returns false on a DUPLICATE key:
 * the caller must treat the mutation as already-executed (return success,
 * not an error — the first execution's outcome is the truth).
 */
export async function claimIdempotencyKey(
	key: string | null | undefined,
	userId: string
): Promise<boolean> {
	if (!key) return true;
	const normalized = key.trim().slice(0, MAX_KEY_LEN);
	if (!normalized) return true;

	const { supabaseAdmin } = await import('./supabase-client');
	const { data, error } = await (supabaseAdmin as never as {
		from: (t: string) => {
			insert: (v: unknown) => { select: (c: string) => { maybeSingle: () => Promise<{ data: unknown; error: { code?: string; message?: string } | null }> } };
		};
	})
		.from('idempotency_keys')
		.insert({ user_id: userId, key: normalized })
		.select('key')
		.maybeSingle();

	if (error) {
		if (error.code === '23505') return false; // unique_violation → duplicate
		// Table missing (026 not applied) or transient failure → degraded proceed.
		console.warn('[idempotency] claim skipped:', error.message);
		return true;
	}
	return data != null;
}
