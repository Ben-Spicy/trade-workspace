'use client'

import { useRef, type ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { LayoutDashboard, Lightbulb, Plus, ScrollText, SquarePen } from 'lucide-react'
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { Spinner } from '@/components/ui/spinner'
import { useDesk } from '@/state/desk'

const LINKS = [
  { to: '/', label: '交易总览', icon: LayoutDashboard, end: true },
  { to: '/strategies', label: '策略研究', icon: SquarePen, end: false },
  { to: '/trades', label: '交易记录', icon: ScrollText, end: false },
  { to: '/insights', label: '思想感悟', icon: Lightbulb, end: false },
]

/**
 * Sidebar from shadcn, with the same links in the mobile sheet.
 * @param props.children - The current page
 * @param props.userName - Signed-in name shown above the sign-out control
 */
export function Shell({ children, userName }: { children: ReactNode; userName: string }) {
  const { notice, dismissNotice } = useDesk()

  return (
    <SidebarProvider>
      <a className="skip" href="#content">跳到账本</a>
      <Sidebar>
        <SidebarHeader>
          <p className="px-2 text-sm font-semibold">Workspace</p>
        </SidebarHeader>
        <SidebarContent>
          <WorkspaceNav />
        </SidebarContent>
        <SidebarFooter>
          <Separator />
          <p className="truncate px-2 text-sm">{userName}</p>
          <form action="/api/auth/sign-out" method="post">
            <Button type="submit" variant="outline" size="sm" className="w-full">退出</Button>
          </form>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger />
          <span className="text-sm font-semibold">Workspace</span>
        </header>
        <main id="content" className="flex flex-1 flex-col gap-4 p-6 md:p-10">
          {notice ? (
            <Alert>
              <AlertDescription>{notice}</AlertDescription>
              <AlertAction>
                <Button size="sm" variant="ghost" onClick={dismissNotice}>知道了</Button>
              </AlertAction>
            </Alert>
          ) : null}
          {children}
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}

function WorkspaceNav() {
  const pathname = usePathname()
  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          {LINKS.map((link) => {
            const Icon = link.icon
            const current = link.end ? pathname === link.to : pathname === link.to || pathname.startsWith(`${link.to}/`)
            return (
              <SidebarMenuItem key={link.to}>
                <SidebarMenuButton asChild isActive={current}>
                  <Link href={link.to} aria-current={current ? 'page' : undefined}>
                    <Icon />
                    <span>{link.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  )
}

/**
 * Page title and lede.
 * @param props.title - Screen name
 * @param props.lede - Optional line under the title
 * @param props.actions - Optional controls beside the title
 * @returns The page header
 */
export function PageHead({ title, lede, actions }: { title: string; lede?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex max-w-3xl flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
        {lede ? <p className="text-pretty text-muted-foreground">{lede}</p> : null}
      </div>
      {actions ? <div className="no-print flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  )
}

/**
 * Shown while the ledger is still loading.
 * @returns A spinner and a short status line
 */
export function DeskLoading() {
  return (
    <div className="flex items-center gap-3 text-muted-foreground">
      <Spinner />
      <p>正在打开账本…</p>
    </div>
  )
}

/**
 * Empty state on a card.
 * @param props.title - What is missing
 * @param props.body - What to do next
 * @param props.actions - Optional links or buttons
 * @returns A card with no data
 */
export function EmptyCard({ title, body, actions }: { title: string; body: string; actions?: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{body}</CardDescription>
      </CardHeader>
      {actions ? <CardFooter className="flex flex-wrap gap-2">{actions}</CardFooter> : null}
    </Card>
  )
}

/**
 * One figure on a card. Positive values are green; negative values use the destructive color.
 * @param props.label - What the figure measures
 * @param props.value - Already formatted figure
 * @param props.hint - Optional second line
 * @param props.tone - Positive, negative, or zero
 * @returns A statistic card
 */
export function StatCard({ label, value, hint, tone = 0 }: { label: string; value: string; hint?: string; tone?: number }) {
  const toneClass = tone > 0 ? 'text-emerald-600 dark:text-emerald-400' : tone < 0 ? 'text-destructive' : undefined
  return (
    <Card>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className={toneClass}>{value}</CardTitle>
      </CardHeader>
      {hint ? <CardContent><p className="text-sm text-muted-foreground">{hint}</p></CardContent> : null}
    </Card>
  )
}

/** Link to the trade form, styled as the primary button. */
export function RecordLink() {
  return (
    <Button asChild>
      <Link href="/trades/new">
        <Plus />
        记录交易
      </Link>
    </Button>
  )
}

/**
 * Confirmation that must be answered before a destructive ledger change.
 * @param open - When set, the dialog stays mounted so the close animation can finish
 * @param title - Heading shown in the dialog
 * @param body - Consequence of confirming
 * @param confirmLabel - Label on the destructive action
 * @param onResult - Called with the trader's choice after the dialog starts closing
 */
export function ConfirmDialog({
  open = true,
  title,
  body,
  confirmLabel,
  onResult,
}: {
  open?: boolean
  title: string
  body: string
  confirmLabel: string
  onResult: (confirmed: boolean) => void
}) {
  const confirmed = useRef(false)
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (next) return
        const choice = confirmed.current
        confirmed.current = false
        onResult(choice)
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel autoFocus>取消</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => { confirmed.current = true }}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
