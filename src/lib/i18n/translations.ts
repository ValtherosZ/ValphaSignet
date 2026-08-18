/**
 * Bilingual (English / Thai) UI string dictionaries for ValphaSignet.
 *
 * Coverage philosophy: high-traffic strings only — navigation, page titles,
 * primary buttons, key empty states. Dynamic content (news headlines, stock
 * names, API error messages, alert rule symbols) stays in English by design
 * since Finnhub/TradingView return English-language data.
 *
 * Keys are namespaced by surface for grep-ability:
 *   nav.*            — sidebar navigation items
 *   section.*        — sidebar group labels
 *   page.<x>.*       — page-level title + description per route
 *   action.*         — common verbs (Cancel, Save, Delete, …)
 *   state.*          — empty/loading/error states
 *   kpi.*            — analytics KPI labels
 *   settings.*       — settings page labels
 *
 * Strings live in per-language JSON files (`en.json` / `th.json`) so they can
 * be edited without touching TS. This module types them and builds the
 * `messages` map the store consumes.
 */
import en from './en.json';
import th from './th.json';

export type Lang = 'en' | 'th';

export const LANGS: Lang[] = ['en', 'th'];

export const messages: Record<Lang, Record<string, string>> = {
	en,
	th
};
