import { useEffect, useRef, useState } from "react"

export function useTradingViewWidget(config: {
  scriptSrc: string
  widgetConfig: Record<string, unknown>
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => { setMounted(true) }, [])

  useEffect(() => {
    if (!mounted || !containerRef.current) return
    containerRef.current.innerHTML = ""
    const script = document.createElement("script")
    script.src = config.scriptSrc
    script.type = "text/javascript"
    script.async = true
    script.innerHTML = JSON.stringify(config.widgetConfig)
    containerRef.current.appendChild(script)

    const currentRef = containerRef.current
    return () => {
      if (currentRef) {
        currentRef.innerHTML = ""
      }
    }
  }, [mounted, config.scriptSrc, config.widgetConfig])

  return { containerRef, mounted }
}
