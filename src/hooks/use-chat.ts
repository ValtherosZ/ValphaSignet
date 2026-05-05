import { useState, useRef, useCallback } from "react"

interface Message {
  role: "user" | "assistant"
  content: string
}

export function useChat({ api, body }: { api: string; body: Record<string, unknown> }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const bodyRef = useRef(body)
  bodyRef.current = body

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setInput(e.target.value)
  }, [])

  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault()
      const userMessage = input.trim()
      if (!userMessage || isLoading) return

      const newMessages: Message[] = [...messages, { role: "user", content: userMessage }]
      setMessages(newMessages)
      setInput("")
      setIsLoading(true)
      setError(null)

      try {
        abortRef.current = new AbortController()
        const res = await fetch(api, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: newMessages, ...bodyRef.current }),
          signal: abortRef.current.signal,
        })

        if (!res.ok) {
          const err = await res.json().catch(() => ({ error: "Request failed" }))
          throw new Error(err.error || `HTTP ${res.status}`)
        }

        const reader = res.body?.getReader()
        if (!reader) throw new Error("No response body")

        const decoder = new TextDecoder()
        let assistantContent = ""
        setMessages([...newMessages, { role: "assistant", content: "" }])

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          const chunk = decoder.decode(value, { stream: true })
          const lines = chunk.split("\n")
          for (const line of lines) {
            if (line.startsWith("0:")) {
              try {
                const text = JSON.parse(line.slice(2))
                assistantContent += text
                setMessages([...newMessages, { role: "assistant", content: assistantContent }])
              } catch {}
            }
          }
        }

        if (!assistantContent) {
          const text = await res.text()
          assistantContent = text
          setMessages([...newMessages, { role: "assistant", content: assistantContent }])
        }
      } catch (err: any) {
        if (err.name !== "AbortError") {
          setError(err)
        }
      } finally {
        setIsLoading(false)
      }
    },
    [input, messages, isLoading, api],
  )

  const setMessagesFn = useCallback((msgs: Message[] | ((prev: Message[]) => Message[])) => {
    setMessages(msgs)
  }, [])

  return { messages, input, handleInputChange, handleSubmit, isLoading, error, setMessages: setMessagesFn }
}
