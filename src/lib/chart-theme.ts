import { useEffect, useState } from "react"

/**
 * VChart renders to a canvas, which cannot resolve CSS variables like
 * `var(--primary)`. These helpers read the current computed values from the
 * document so chart colors stay in sync with the shadcn theme (incl. dark mode).
 */

function readVars(names: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  if (typeof window === "undefined") return out
  const style = getComputedStyle(document.documentElement)
  for (const name of names) {
    out[name] = style.getPropertyValue(name).trim()
  }
  return out
}

/**
 * Reactively resolves a set of CSS custom properties. Re-reads when the
 * `<html>` element's class/style change (i.e. next-themes toggling `.dark`).
 */
export function useThemeVars(names: string[]): Record<string, string> {
  const key = names.join(",")
  const [vars, setVars] = useState<Record<string, string>>(() => readVars(names))

  useEffect(() => {
    setVars(readVars(names))
    if (typeof window === "undefined") return
    const observer = new MutationObserver(() => setVars(readVars(names)))
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style"],
    })
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return vars
}

/** If `token` is `var(--x)`, return the resolved value (or fall back to the raw token). */
export function resolveColorToken(token: string, vars: Record<string, string>): string {
  const match = token.match(/var\(\s*(--[\w-]+)\s*\)/)
  if (match) return vars[match[1]] || token
  return token
}

/** Extracts every `var(--x)` reference from a string (e.g. a color value). */
export function extractVarNames(input: string): string[] {
  const matches = input.match(/var\(\s*(--[\w-]+)\s*\)/g)
  if (!matches) return []
  return matches.map((m) => (m.match(/--[\w-]+/) || [])[0]).filter(Boolean) as string[]
}
