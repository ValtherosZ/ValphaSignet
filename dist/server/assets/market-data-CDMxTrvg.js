import { n as supabase } from "./supabase-client-D8gBh0xl.js";
//#region src/lib/db/market-data.ts
async function getLatestFundamentals(symbols) {
	const map = /* @__PURE__ */ new Map();
	if (symbols.length === 0) return map;
	const { data, error } = await supabase.from("fundamental_data").select("*").in("symbol", symbols).order("recorded_at", { ascending: false });
	if (error) return map;
	for (const row of data || []) if (!map.has(row.symbol)) map.set(row.symbol, row);
	return map;
}
async function getSparkline(symbol, hours = 24) {
	const since = (/* @__PURE__ */ new Date(Date.now() - hours * 60 * 60 * 1e3)).toISOString();
	const { data, error } = await supabase.from("price_history").select("*").eq("symbol", symbol).gte("recorded_at", since).order("recorded_at", { ascending: true });
	if (error) throw error;
	return data || [];
}
async function getMultiSparklines(symbols, hours = 24) {
	const map = /* @__PURE__ */ new Map();
	const since = (/* @__PURE__ */ new Date(Date.now() - hours * 60 * 60 * 1e3)).toISOString();
	const { data, error } = await supabase.from("price_history").select("*").in("symbol", symbols).gte("recorded_at", since).order("recorded_at", { ascending: true });
	if (error) return map;
	for (const row of data || []) {
		if (!map.has(row.symbol)) map.set(row.symbol, []);
		map.get(row.symbol).push(row);
	}
	return map;
}
//#endregion
export { getLatestFundamentals, getMultiSparklines, getSparkline };
