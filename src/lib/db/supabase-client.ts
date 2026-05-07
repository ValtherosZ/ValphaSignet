import { createClient } from "@supabase/supabase-js"
import type { Database } from "./types"

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  || (typeof process !== "undefined" && process.env?.SUPABASE_URL) || ""
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  || (typeof process !== "undefined" && process.env?.SUPABASE_ANON_KEY) || ""

if (!supabaseUrl || !supabaseKey) {
  console.warn("[ValphaSignet] Supabase credentials missing — database features disabled")
}

const DEFAULT_USER_ID = "00000000-0000-0000-0000-000000000000"

export const supabase = createClient<Database>(supabaseUrl, supabaseKey)

export function getUserId(userId?: string): string {
  return userId || DEFAULT_USER_ID
}
