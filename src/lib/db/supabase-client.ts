import { createClient } from "@supabase/supabase-js"
import type { Database } from "./types"

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || ""
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || ""

const DEFAULT_USER_ID = "00000000-0000-0000-0000-000000000000"

export const supabase = createClient<Database>(supabaseUrl, supabaseKey)

export function getUserId(): string {
  return DEFAULT_USER_ID
}
