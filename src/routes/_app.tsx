import React from 'react'
import { Outlet, createFileRoute } from '@tanstack/react-router'
import { AppContextProvider } from '@/components/AppContext'
import { LayoutShell } from '@/components/LayoutShell'

export const Route = createFileRoute('/_app')({
  component: AppLayoutRoute,
})

function AppLayoutRoute() {
  return (
    <AppContextProvider>
      <LayoutShell>
        <Outlet />
      </LayoutShell>
    </AppContextProvider>
  )
}
