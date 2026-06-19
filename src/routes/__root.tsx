import {
  Outlet,
  HeadContent,
  Scripts,
  createRootRoute,
} from '@tanstack/react-router'
import { ClerkProvider } from '@clerk/tanstack-start'
import { QueryClientProvider } from '@tanstack/react-query'
import { getQueryClient } from '@/lib/queries/client'
import { useEffect, type ReactNode } from 'react'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@/lib/auth-fetch'
import { startClerkTokenRefresh, stopClerkTokenRefresh, getCachedClerkToken } from '@/lib/clerk-token'
import appCss from './globals.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'ValphaSignet - Pro Trading Dashboard' },
      { name: 'description', content: 'Real-time trading dashboard' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', href: '/logo.png' },
    ],
  }),
  component: RootComponent,
})

function RootComponent() {
  const queryClient = getQueryClient()
  if (typeof window !== "undefined") {
    (window as any).__queryClient = queryClient
  }
  // Load HTMX (client-only) so hx-* attributes anywhere in the app work, and
  // inject the Clerk session JWT onto cross-origin requests to the Go gateway
  // (HTMX uses XHR, not fetch, so the auth-fetch shim doesn't cover it).
  useEffect(() => {
    void import("htmx.org").then(() => {
      const htmx = (window as unknown as { htmx?: { process?: (el: HTMLElement | Document) => void } }).htmx
      htmx?.process?.(document.body)
    })
    startClerkTokenRefresh()
    const onConfig = (e: Event) => {
      const goBase = import.meta.env.VITE_GO_API_URL as string | undefined
      if (!goBase) return
      const detail = (e as CustomEvent).detail as { path: string; headers: Record<string, string> }
      if (!detail?.path?.startsWith(goBase)) return
      const token = getCachedClerkToken()
      if (token) detail.headers["Authorization"] = `Bearer ${token}`
    }
    document.body.addEventListener("htmx:configRequest", onConfig)
    return () => {
      document.body.removeEventListener("htmx:configRequest", onConfig)
      stopClerkTokenRefresh()
    }
  }, [])
  return (
    <RootDocument queryClient={queryClient}>
      <Outlet />
    </RootDocument>
  )
}

function RootDocument({ children, queryClient }: Readonly<{ children: ReactNode; queryClient: ReturnType<typeof getQueryClient> }>) {
  return (
    <ClerkProvider publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}>
      <QueryClientProvider client={queryClient}>
        <html lang="en" className="dark" suppressHydrationWarning>
          <head>
            <HeadContent />
            <script
              dangerouslySetInnerHTML={{
                __html: `(function(){try{var t=localStorage.getItem('theme');if(t==='light')document.documentElement.classList.remove('dark');else document.documentElement.classList.add('dark')}catch(e){}})()`,
              }}
            />
          </head>
          <body className="font-sans">
            {children}
            <Scripts />
          </body>
        </html>
      </QueryClientProvider>
    </ClerkProvider>
  )
}
