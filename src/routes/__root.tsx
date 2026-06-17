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
  // Load HTMX (client-only) so hx-* attributes anywhere in the app work.
  useEffect(() => {
    void import("htmx.org").then(() => {
      const htmx = (window as unknown as { htmx?: { process?: (el: HTMLElement | Document) => void } }).htmx
      htmx?.process?.(document.body)
    })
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
