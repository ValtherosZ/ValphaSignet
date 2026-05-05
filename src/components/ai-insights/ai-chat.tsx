import { useState, useRef, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Brain, Send, Loader2, Trash2 } from "lucide-react"
import { useChat } from "@/hooks/use-chat"

interface Props {
  portfolioSummary: string
}

export function AIChat({ portfolioSummary }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)

  const { messages, input, handleInputChange, handleSubmit, isLoading, error, setMessages } = useChat({
    api: "/api/ai-chat",
    body: { portfolio: portfolioSummary },
  })

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages])

  const askQuestion = (q: string) => {
    const syntheticEvent = { preventDefault: () => {} } as React.FormEvent
    const newMessages = [...messages, { role: "user" as const, content: q }]
    setMessages(newMessages)
    setInput("")
    handleSubmit(syntheticEvent)
  }

  const onFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handleSubmit(e)
  }

  return (
    <div className="flex flex-col h-[calc(100vh-280px)] min-h-[400px]">
      <Card className="flex-1 flex flex-col min-h-0">
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full gap-4 text-muted-foreground">
              <Brain className="h-12 w-12" />
              <div className="text-center">
                <p className="font-medium">AI Trading Assistant</p>
                <p className="text-sm mt-1">Ask anything about your portfolio</p>
              </div>
              <div className="flex flex-wrap gap-2 justify-center max-w-md">
                {[
                  "How is my portfolio doing?",
                  "Should I take profit on any position?",
                  "What's my biggest risk right now?",
                  "Analyze my trading patterns",
                ].map((q) => (
                  <Button key={q} variant="outline" size="sm" className="text-xs" onClick={() => askQuestion(q)}>
                    {q}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[80%] rounded-lg px-4 py-2 text-sm whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted"
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-muted rounded-lg px-4 py-2">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
            </div>
          )}

          {error && (
            <div className="flex justify-center">
              <p className="text-sm text-destructive">{error.message || "AI request failed. Check your API key."}</p>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        <form onSubmit={onFormSubmit} className="border-t p-3 flex gap-2">
          <Input
            value={input}
            onChange={handleInputChange}
            placeholder="Ask about your portfolio..."
            disabled={isLoading}
            className="flex-1"
          />
          {messages.length > 0 && (
            <Button type="button" variant="ghost" onClick={() => setMessages([])}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          <Button type="submit" disabled={isLoading || !input.trim()}>
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </Card>
    </div>
  )
}
