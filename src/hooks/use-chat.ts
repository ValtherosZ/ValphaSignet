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
  const streamBufferRef = useRef("")
  const streamTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const messagesRef = useRef<Message[]>([])

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setInput(e.target.value)
  }, [])

  const handleSubmit = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault()
      const userMessage = input.trim()
      if (!userMessage || isLoading) return

      const newMessages: Message[] = [...messages, { role: "user", content: userMessage }]
      messagesRef.current = newMessages
      setMessages(newMessages)
      setInput("")
      setIsLoading(true)
      setError(null)
      streamBufferRef.current = ""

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
        const baseMessages = [...newMessages, { role: "assistant" as const, content: "" }]
        messagesRef.current = baseMessages
        setMessages(baseMessages)

        streamTimerRef.current = setInterval(() => {
          if (streamBufferRef.current) {
            const updated = [...newMessages, { role: "assistant" as const, content: streamBufferRef.current }]
            messagesRef.current = updated
            setMessages(updated)
          }
        }, 50)

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          const chunk = decoder.decode(value, { stream: true })
          const lines = chunk.split("\n")
          for (const line of lines) {
            if (line.startsWith("0:")) {
              try {
                const text = JSON.parse(line.slice(2))
                streamBufferRef.current += text
              } catch {}
            }
          }
        }

        if (streamTimerRef.current) {
          clearInterval(streamTimerRef.current)
          streamTimerRef.current = null
        }

        if (!streamBufferRef.current) {
          const text = await res.text()
          streamBufferRef.current = text
        }
        const finalMessages = [...newMessages, { role: "assistant" as const, content: streamBufferRef.current }]
        messagesRef.current = finalMessages
        setMessages(finalMessages)
      } catch (err: any) {
        if (streamTimerRef.current) {
          clearInterval(streamTimerRef.current)
          streamTimerRef.current = null
        }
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
