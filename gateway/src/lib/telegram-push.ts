/**
 * Worker-compatible Telegram Bot API push — mirrors line-push.ts, minus all
 * the template ceremony: Telegram sends are free-form (no approval queue,
 * no 24h window, no per-message billing — the free replacement for the
 * reverted WhatsApp channel, see #220/#221).
 *
 * Messages are plain text (NO parse_mode) so AI insight text can never
 * break markup or inject entities. No `node:crypto` — plain fetch is
 * Worker-safe.
 */
import type { Env } from '../env';

const API_BASE = 'https://api.telegram.org/bot';

/** Data needed to build a single alert message. */
export interface TelegramAlertData {
	symbol: string;
	/** Human trigger description, e.g. `crossed above $200`. */
	condition: string;
	/** Display price, e.g. `$210.96`. */
	priceLabel: string;
	/** Signed change percent (e.g. `4.03` or `-2.15`). */
	changePercent: number;
	/** Day low price. */
	dayLow?: number;
	/** Day high price. */
	dayHigh?: number;
	/** AI insight or template message explaining the move. */
	insight: string;
}

/** Mask a chat id for logs (`12••••789`) — never log raw ids. */
export function maskChatId(chatId: string): string {
	const digits = chatId.replace(/\D/g, '');
	if (digits.length < 6) return '•••';
	return `${digits.slice(0, 2)}••••${digits.slice(-3)}`;
}

function buildAlertText(data: TelegramAlertData): string {
	const pct = `${data.changePercent >= 0 ? '+' : ''}${data.changePercent.toFixed(2)}%`;
	const arrow = data.changePercent >= 0 ? '▲' : '▼';
	const range =
		typeof data.dayLow === 'number' && typeof data.dayHigh === 'number'
			? `\nDay range: $${data.dayLow.toFixed(2)} – $${data.dayHigh.toFixed(2)}`
			: '';
	return [
		'📊 VALPHASIGNET · MARKET ALERT',
		'',
		`${data.symbol} ${arrow} ${data.condition}`,
		`Price: ${data.priceLabel} (${pct} today)${range}`,
		'',
		data.insight,
		'',
		'→ https://www.valphasignet.xyz'
	].join('\n');
}

/** Send an alert message to one linked chat. Returns true on success. */
export async function sendTelegramAlert(env: Env, chatId: string, data: TelegramAlertData): Promise<boolean> {
	if (!env.TELEGRAM_BOT_TOKEN) {
		console.warn('[telegram] TELEGRAM_BOT_TOKEN not set');
		return false;
	}
	try {
		const res = await fetch(`${API_BASE}${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				chat_id: chatId,
				text: buildAlertText(data),
				link_preview_options: { is_disabled: true }
			}),
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) {
			console.error(`[telegram] push failed → ${res.status} (to ${maskChatId(chatId)})`);
			return false;
		}
		return true;
	} catch (e) {
		console.error(`[telegram] push threw (to ${maskChatId(chatId)}):`, e);
		return false;
	}
}

// ─── Telegram push ledger (migration 030) ─────────────────────────
// Sends are free; the ledger caps per-rule daily delivery for spam control
// and parity with the other channels (free 1 / premium 5 / investor 10).
// Fail-closed like the LINE twins — a broken ledger must never oversend.

export async function telegramCountToday(env: Env, userId: string, ruleId: string | null): Promise<number> {
	const todayStart = new Date().toISOString().split('T')[0];
	const query = ruleId
		? `?select=id&user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=eq.${encodeURIComponent(ruleId)}&sent_at=gte.${todayStart}`
		: `?select=id&user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=is.null&sent_at=gte.${todayStart}`;
	try {
		const res = await fetch(`${env.SUPABASE_URL}/rest/v1/telegram_logs${query}`, {
			headers: {
				apikey: env.SUPABASE_SERVICE_KEY,
				Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`
			},
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) {
			console.error(`[telegram-ledger] daily-count check failed → ${res.status} (fail-closed)`);
			return Number.POSITIVE_INFINITY;
		}
		const rows = (await res.json()) as unknown[];
		return Array.isArray(rows) ? rows.length : Number.POSITIVE_INFINITY;
	} catch (e) {
		console.error('[telegram-ledger] daily-count check threw (fail-closed):', e instanceof Error ? e.message : e);
		return Number.POSITIVE_INFINITY;
	}
}

export async function logTelegramSent(env: Env, userId: string, ruleId: string, symbol: string): Promise<void> {
	try {
		await fetch(`${env.SUPABASE_URL}/rest/v1/telegram_logs`, {
			method: 'POST',
			headers: {
				apikey: env.SUPABASE_SERVICE_KEY,
				Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
				'Content-Type': 'application/json',
				Prefer: 'return=minimal'
			},
			body: JSON.stringify({ user_id: userId, alert_rule_id: ruleId, symbol }),
			signal: AbortSignal.timeout(8_000)
		});
	} catch (e) {
		console.error('[telegram-ledger] logTelegramSent failed:', e);
	}
}
