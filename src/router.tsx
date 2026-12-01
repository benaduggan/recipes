import { createRouter } from '@tanstack/react-router'
import { QueryClient } from '@tanstack/react-query'
import { routeTree } from './routeTree.gen'
import { RouteErrorFallback } from './components/RouteErrorFallback'
import { installAuthRecovery, setPendingNavigationHref } from './lib/auth-recovery'

export function getRouter() {
  if (typeof window !== 'undefined') {
    installAuthRecovery()
  }

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
      },
    },
  })

  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultErrorComponent: RouteErrorFallback,
    scrollRestoration: true,
  })

  if (typeof window !== 'undefined') {
    router.subscribe('onBeforeNavigate', ({ toLocation }) => {
      setPendingNavigationHref(toLocation.href)
    })
    router.subscribe('onResolved', () => {
      setPendingNavigationHref(null)
    })
  }

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
