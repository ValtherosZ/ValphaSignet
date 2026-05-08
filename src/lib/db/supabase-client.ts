import { createClient } from "@supabase/supabase-js"
import type { Database } from "./types"

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  || (typeof process !== "undefined" && process.env?.SUPABASE_URL) || ""
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  || (typeof process !== "undefined" && process.env?.SUPABASE_ANON_KEY) || ""

if (!supabaseUrl || !supabaseKey) {
  console.warn("[ValphaSignet] Supabase credentials missing — database features disabled")
}

export const supabase = createClient<Database>(supabaseUrl, supabaseKey)

export function requireUserId(userId: string | undefined): string {
  if (!userId) throw new Error("Unauthorized: userId is required")
  return userId
}
