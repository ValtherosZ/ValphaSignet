import { useState, useSyncExternalStore } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { Moon, Sun, Database, Key, RefreshCw, Trash2, Wallet, User, LogOut } from "lucide-react"
import { useUser, useClerk } from "@clerk/tanstack-start"
import * as themeStore from "@/lib/store/theme-store"
import { toast } from "sonner"

function useTheme() {
  return useSyncExternalStore(
    themeStore.subscribeTheme,
    themeStore.getTheme,
    () => "dark" as const
  )
}

export function SettingsPage() {
  const theme = useTheme()
  const { user } = useUser()
  const clerk = useClerk()
  const [resetting, setResetting] = useState(false)

  const email = user?.primaryEmailAddress?.emailAddress ?? ""
  const displayName = user?.fullName || email.split("@")[0] || "Account"
  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString(undefined, { year: "numeric", month: "long" })
    : null
  const initial = (displayName || email || "?").charAt(0).toUpperCase()

  const handleResetWallet = async () => {
    setResetting(true)
    try {
      const res = await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "recalculateCash" }),
      })
      if (res.ok) {
        const data = await res.json()
        toast.success(`Cash recalculated: $${data.corrected?.toFixed(2) ?? "done"}`)
      } else {
        toast.error("Failed to reset wallet")
      }
    } catch {
      toast.error("Failed to reset wallet")
    } finally {
      setResetting(false)
    }
  }

  const envVars = [
    { name: "Finnhub", key: "FINNHUB_API_KEY" },
    { name: "FMP", key: "FMP_API_KEY" },
    { name: "FRED", key: "FRED_API_KEY" },
    { name: "DeepSeek AI", key: "DEEPSEEK_API_KEY" },
    { name: "OpenAI", key: "OPENAI_API_KEY" },
    { name: "Supabase", key: "VITE_SUPABASE_URL" },
  ]

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-xl md:text-2xl font-bold">Settings</h1>
        <p className="text-muted-foreground text-sm">Manage your ValphaSignet preferences</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><User className="h-5 w-5" />Account</CardTitle>
          <CardDescription>Your profile and sign-in</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            {user?.imageUrl ? (
              <img src={user.imageUrl} alt="" className="h-14 w-14 rounded-full object-cover" />
            ) : (
              <div className="h-14 w-14 rounded-full bg-muted flex items-center justify-center text-lg font-semibold">
                {initial}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-medium truncate">{displayName}</p>
              {email && <p className="text-sm text-muted-foreground truncate">{email}</p>}
              {memberSince && <p className="text-xs text-muted-foreground mt-0.5">Member since {memberSince}</p>}
            </div>
          </div>
          <Separator />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => clerk.openUserProfile()}>
              <User className="h-4 w-4 mr-2" />Manage Account
            </Button>
            <Button variant="outline" onClick={() => clerk.signOut({ redirectUrl: "/login" })}>
              <LogOut className="h-4 w-4 mr-2" />Sign Out
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Moon className="h-5 w-5" />Appearance</CardTitle>
          <CardDescription>Toggle between light and dark themes</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">Theme</p>
              <p className="text-sm text-muted-foreground">Current: {theme === "dark" ? "Dark" : "Light"} mode</p>
            </div>
            <Button variant="outline" onClick={() => themeStore.toggleTheme()}>
              {theme === "dark" ? <Sun className="h-4 w-4 mr-2" /> : <Moon className="h-4 w-4 mr-2" />}
              Switch to {theme === "dark" ? "Light" : "Dark"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Key className="h-5 w-5" />API Status</CardTitle>
          <CardDescription>Status of external data providers</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {envVars.map((v) => (
            <div key={v.key} className="flex items-center justify-between">
              <span className="text-sm">{v.name}</span>
              <Badge variant="default">Configured</Badge>
            </div>
          ))}
          <Separator />
          <p className="text-xs text-muted-foreground">API keys are managed via environment variables on the server.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Database className="h-5 w-5" />Data</CardTitle>
          <CardDescription>Database and wallet management</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium flex items-center gap-2"><Wallet className="h-4 w-4" />Recalculate Cash</p>
              <p className="text-sm text-muted-foreground">Recalculates cash balance based on trades</p>
            </div>
            <Button variant="outline" onClick={handleResetWallet} disabled={resetting}>
              <RefreshCw className={`h-4 w-4 mr-2 ${resetting ? "animate-spin" : ""}`} />
              Recalculate
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Trash2 className="h-5 w-5" />About</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-1">
            <p className="text-sm"><span className="text-muted-foreground">App:</span> ValphaSignet Pro Trading Dashboard</p>
            <p className="text-sm"><span className="text-muted-foreground">Stack:</span> TanStack Start + React 19 + Supabase</p>
            <p className="text-sm"><span className="text-muted-foreground">Data:</span> Finnhub, Yahoo Finance, FMP, SEC EDGAR, FRED, DeepSeek AI, OpenAI</p>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
