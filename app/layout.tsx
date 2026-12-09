import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import '@/index.css'
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";

const geist = Geist({ subsets: ['latin'], variable: '--font-geist' })

export const metadata: Metadata = {
  title: {
    default: '交易工位',
    template: '%s · 交易工位',
  },
  description: '先还原事实，再审视决策。',
  icons: { icon: '/favicon.svg' },
  other: { 'text-scale': 'scale' },
}

/** Root document. The desk itself lives in the route group layout. */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning className={cn("font-sans", geist.variable)}>
      <body suppressHydrationWarning>{children}</body>
    </html>
  )
}
