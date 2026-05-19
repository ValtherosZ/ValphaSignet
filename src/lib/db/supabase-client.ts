import { createClient } from "@supabase/supabase-js"
import type { Database } from "./types"

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  || (typeof process !== "undefined" && process.env?.SUPABASE_URL) || ""
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  || (typeof process !== "undefined" && process.env?.SUPABASE_ANON_KEY) || ""
const serviceRoleKey = typeof process !== "undefined" && process.env?.SUPABASE_SERVICE_ROLE_KEY || ""

if (!supabaseUrl || !supabaseKey) {
  console.warn("[ValphaSignet] Supabase credentials missing — database features disabled")
}

export const supabase = createClient<Database>(supabaseUrl, supabaseKey)

export const supabaseAdmin = serviceRoleKey
  ? createClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : supabase

export function requireUserId(userId: string | undefined): string {
  if (!userId) throw new Error("Unauthorized: userId is required")
  return userId
}
