type Theme = "dark" | "light"

let currentTheme: Theme = (typeof window !== "undefined" && localStorage.getItem("theme") as Theme) || "dark"

const listeners = new Set<() => void>()

function applyTheme(t: Theme) {
  currentTheme = t
  localStorage.setItem("theme", t)
  if (t === "dark") {
    document.documentElement.classList.add("dark")
  } else {
    document.documentElement.classList.remove("dark")
  }
  listeners.forEach((l) => l())
}

export function getTheme() {
  return currentTheme
}

export function toggleTheme() {
  applyTheme(currentTheme === "dark" ? "light" : "dark")
}

export function subscribeTheme(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
