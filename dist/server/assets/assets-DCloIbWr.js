import { n as supabase, t as getUserId } from "./supabase-client-D8gBh0xl.js";
//#region src/lib/db/assets.ts
async function getActiveAssets() {
	const { data, error } = await supabase.from("assets").select("*").eq("user_id", getUserId()).eq("is_active", true).order("created_at", { ascending: false });
	if (error) throw error;
	return data;
}
async function addAsset(asset) {
	const { data, error } = await supabase.from("assets").insert({
		user_id: getUserId(),
		symbol: asset.symbol.toUpperCase(),
		name: asset.name || asset.symbol.toUpperCase(),
		quantity: asset.quantity,
		average_cost: asset.average_cost,
		asset_type: asset.asset_type || "stock",
		strategy_id: asset.strategy_id || null,
		stop_loss: asset.stop_loss ?? null,
		take_profit: asset.take_profit ?? null,
		is_active: true
	}).select().single();
	if (error) throw error;
	return data;
}
async function updateAsset(id, updates) {
	const { data, error } = await supabase.from("assets").update(updates).eq("id", id).select().single();
	if (error) throw error;
	return data;
}
async function closeAsset(id, exitPrice) {
	const { data: asset } = await supabase.from("assets").select("*").eq("id", id).single();
	if (!asset) throw new Error("Asset not found");
	const pnl = (exitPrice - asset.average_cost) * asset.quantity;
	const pnlPercent = (exitPrice - asset.average_cost) / asset.average_cost * 100;
	const { data: trade, error: tradeError } = await supabase.from("closed_trades").insert({
		user_id: getUserId(),
		asset_id: asset.id,
		symbol: asset.symbol,
		strategy_id: asset.strategy_id,
		entry_price: asset.average_cost,
		exit_price: exitPrice,
		quantity: asset.quantity,
		pnl,
		pnl_percent: pnlPercent
	}).select().single();
	if (tradeError) throw tradeError;
	await supabase.from("assets").update({ is_active: false }).eq("id", id);
	await updateCashBalance(pnl + exitPrice * asset.quantity);
	return trade;
}
async function getClosedTrades(limit = 50) {
	const { data, error } = await supabase.from("closed_trades").select("*").eq("user_id", getUserId()).order("closed_at", { ascending: false }).limit(limit);
	if (error) throw error;
	return data;
}
async function getStrategies() {
	const { data, error } = await supabase.from("strategies").select("*").eq("user_id", getUserId());
	if (error) throw error;
	return data;
}
async function addStrategy(s) {
	const { data, error } = await supabase.from("strategies").insert({
		user_id: getUserId(),
		name: s.name,
		description: s.description || null,
		color: s.color || "bg-blue-500"
	}).select().single();
	if (error) throw error;
	return data;
}
async function getWalletSettings() {
	const { data, error } = await supabase.from("wallet_settings").select("*").eq("user_id", getUserId()).single();
	if (error && error.code === "PGRST116") return null;
	if (error) throw error;
	return data;
}
async function updateCashBalance(delta) {
	const current = await getWalletSettings();
	if (!current) return;
	const { error } = await supabase.from("wallet_settings").update({ cash_balance: current.cash_balance + delta }).eq("id", current.id);
	if (error) throw error;
}
//#endregion
export { addAsset, addStrategy, closeAsset, getActiveAssets, getClosedTrades, getStrategies, getWalletSettings, updateAsset, updateCashBalance };
