import type { ReactNode } from 'react'
import { Toaster } from '@/components/ui/sonner'

/**
 * Login and register sit outside the desk, so they mount the shared toast container here.
 * @param props.children - The auth page
 * @returns The page and its toasts
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Toaster />
    </>
  )
}
