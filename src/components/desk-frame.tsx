'use client'

import type { ReactNode } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Shell } from '@/components/shell'
import { DeskProvider } from '@/state/desk'

/**
 * Client frame for the desk: ledger state, navigation, and toasts.
 * @param props.children - The current page
 * @param props.userName - Signed-in name, or the email when no name was stored
 */
export function DeskFrame({ children, userName }: { children: ReactNode; userName: string }) {
  return (
    <TooltipProvider>
      <DeskProvider>
        <Shell userName={userName}>{children}</Shell>
        <Toaster />
      </DeskProvider>
    </TooltipProvider>
  )
}
