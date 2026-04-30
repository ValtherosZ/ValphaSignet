import { n as supabase, t as getUserId } from "./supabase-client-D8gBh0xl.js";
//#region src/lib/db/alert-rules.ts
async function getAllAlertRules() {
	const { data, error } = await supabase.from("alert_rules").select("*").eq("user_id", getUserId()).order("created_at", { ascending: false });
	if (error) throw error;
	return data || [];
}
async function createAlertRule(rule) {
	const { data, error } = await supabase.from("alert_rules").insert({
		user_id: getUserId(),
		symbol: rule.symbol.toUpperCase(),
		metric: rule.metric,
		operator: rule.operator,
		threshold: rule.threshold,
		channels: rule.channels || ["in_app"],
		cooldown_minutes: rule.cooldown_minutes || 60,
		is_active: true,
		trigger_count: 0
	}).select().single();
	if (error) throw error;
	return data;
}
async function updateAlertRule(id, updates) {
	const { data, error } = await supabase.from("alert_rules").update(updates).eq("id", id).select().single();
	if (error) throw error;
	return data;
}
async function deleteAlertRule(id) {
	const { error } = await supabase.from("alert_rules").delete().eq("id", id);
	if (error) throw error;
}
async function getUnreadNotifications(limit = 20) {
	const { data, error } = await supabase.from("notifications").select("*").eq("user_id", getUserId()).eq("is_read", false).order("created_at", { ascending: false }).limit(limit);
	if (error) throw error;
	return data || [];
}
async function getAllNotifications(limit = 50) {
	const { data, error } = await supabase.from("notifications").select("*").eq("user_id", getUserId()).order("created_at", { ascending: false }).limit(limit);
	if (error) throw error;
	return data || [];
}
async function markNotificationRead(id) {
	const { error } = await supabase.from("notifications").update({ is_read: true }).eq("id", id);
	if (error) throw error;
}
async function markAllNotificationsRead() {
	const { error } = await supabase.from("notifications").update({ is_read: true }).eq("user_id", getUserId()).eq("is_read", false);
	if (error) throw error;
}
//#endregion
export { createAlertRule, deleteAlertRule, getAllAlertRules, getAllNotifications, getUnreadNotifications, markAllNotificationsRead, markNotificationRead, updateAlertRule };
