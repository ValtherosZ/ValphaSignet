import { createClient } from "@supabase/supabase-js";
//#region src/lib/db/supabase-client.ts
var supabaseUrl = "https://kzimxqajqjmwrvcohldl.supabase.co";
var supabaseKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imt6aW14cWFqcWptd3J2Y29obGRsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc1Mjk1MjgsImV4cCI6MjA5MzEwNTUyOH0.Q20fz9-VjDhiNBQVwUkkhFecmACUpWDO2pWtWgBGH6c";
var DEFAULT_USER_ID = "00000000-0000-0000-0000-000000000000";
var supabase = createClient(supabaseUrl, supabaseKey);
function getUserId() {
	return DEFAULT_USER_ID;
}
//#endregion
export { supabase as n, getUserId as t };
