import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import { getQueryClient } from '@/lib/queries/client'

const queryClient = getQueryClient()

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    context: { queryClient },
  })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
