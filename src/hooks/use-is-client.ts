import { useEffect, useState } from "react"

/**
 * Returns true only after the component has mounted on the client.
 * Use to guard client-only rendering (e.g. VChart canvas) and avoid
 * SSR hydration mismatches in TanStack Start.
 */
export function useIsClient(): boolean {
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  return mounted
}
