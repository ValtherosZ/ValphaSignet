/**
 * Pure Telegram Bot API core — no `$env`/SvelteKit imports so it stays
 * unit-testable (mirrors line-core.ts). The env-bound wrapper lives in
 * ./telegram.ts and the webhook logic in ./telegram-webhook.ts.
 *
 * Telegram is free-form (no template approval, no 24h window, no per-message
 * billing) — plain sendMessage calls only. Messages are sent WITHOUT
 * parse_mode so AI insight text can never break markup or inject entities.
 *
 * Env:
 *   TELEGRAM_BOT_TOKEN      — from @BotFather (send/reply)
 *   TELEGRAM_WEBHOOK_SECRET — the secret_token set on setWebhook; Telegram
 *                             echoes it as X-Telegram-Bot-Api-Secret-Token
 */

const API_BASE = 'https://api.telegram.org/bot';

/** Structured result — callers log failures without throwing (LineResult parity). */
export interface TelegramResult {
	ok: boolean;
	status: number;
	error?: string;
}

export interface TelegramAlertData {
	symbol: string;
	/** Human trigger description, e.g. `crossed above $200`. */
	condition: string;
	/** Display price, e.g. `$210.96`. */
	priceLabel: string;
	/** Signed change percent, e.g. `+4.03%`. */
	changePercent: number;
	/** AI insight or template sentence. */
	insight: string;
	/** Day low/high for the range line. */
	dayLow?: number;
	dayHigh?: number;
}

/** Mask a chat id for logs (`12••••789`) — ids are PII-adjacent, never raw. */
export function maskChatId(chatId: string): string {
	const digits = chatId.replace(/\D/g, '');
	if (digits.length < 6) return '•••';
	return `${digits.slice(0, 2)}••••${digits.slice(-3)}`;
}

/** Build the plain-text alert message (single sendMessage body param). */
export function buildAlertText(data: TelegramAlertData): string {
	const pct = `${data.changePercent >= 0 ? '+' : ''}${data.changePercent.toFixed(2)}%`;
	const dir = data.changePercent >= 0 ? '▲' : '▼';
	const range =
		typeof data.dayLow === 'number' && typeof data.dayHigh === 'number'
			? `\nDay range: $${data.dayLow.toFixed(2)} – $${data.dayHigh.toFixed(2)}`
			: '';
	return [
		`📊 VALPHASIGNET · MARKET ALERT`,
		``,
		`${data.symbol} ${dir} ${data.condition}`,
		`Price: ${data.priceLabel} (${pct} today)${range}`,
		``,
		data.insight,
		``,
		`→ https://www.valphasignet.xyz`
	].join('\n');
}

/** sendMessage payload (chat_id + plain text). */
export function buildSendMessagePayload(chatId: string, text: string) {
	return {
		chat_id: chatId,
		text,
		link_preview_options: { is_disabled: true }
	};
}

/** Shared POST to the Bot API with structured results. */
export async function postTelegram(
	token: string,
	method: string,
	payload: unknown,
	failureLabel: string,
	idForLog: string
): Promise<TelegramResult> {
	if (!token) {
		console.error(`[telegram] ${failureLabel} failed: TELEGRAM_BOT_TOKEN not configured`);
		return { ok: false, status: 0, error: 'not_configured' };
	}
	try {
		const res = await fetch(`${API_BASE}${token}/${method}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) {
			console.error(`[telegram] ${failureLabel} failed → ${res.status} (to ${idForLog})`);
			return { ok: false, status: res.status, error: await res.text().catch(() => '') };
		}
		return { ok: true, status: res.status };
	} catch (e) {
		console.error(`[telegram] ${failureLabel} threw (to ${idForLog}):`, e instanceof Error ? e.message : e);
		return { ok: false, status: 0, error: 'network' };
	}
}

// ─── Webhook update shapes (only what we handle) ─────────────────────

export interface TelegramWebhookUpdate {
	message?: {
		text?: string;
		chat?: { id?: number | string };
	};
	/** Fires when the user blocks/unblocks the bot (status: kicked/left/member). */
	my_chat_member?: {
		new_chat_member?: { status?: string };
		from?: { id?: number | string };
	};
}

/** Extract the link code from a /start deep link (`/start 483920`) or a bare 6-digit text. */
export function extractLinkCode(text: string | undefined): string | null {
	const trimmed = (text ?? '').trim();
	if (/^\d{6}$/.test(trimmed)) return trimmed;
	const m = trimmed.match(/^\/start\s+(\d{6})$/);
	return m ? m[1] : null;
}

/** True when the update is the user blocking the bot (my_chat_member → kicked). */
export function isBotBlocked(update: TelegramWebhookUpdate): boolean {
	return update.my_chat_member?.new_chat_member?.status === 'kicked';
}

/** Resolve the chat id an update refers to (message chat, else the member event actor). */
export function chatIdFrom(update: TelegramWebhookUpdate): string | null {
	const id = update.message?.chat?.id ?? update.my_chat_member?.from?.id;
	return id !== undefined && id !== null ? String(id) : null;
}
