import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'

/** A missing address, still inside the workbench. */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg items-center p-6">
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="text-2xl">这一页不在账本里</CardTitle>
          <CardDescription>地址可能写错了。回到总览继续记账。</CardDescription>
        </CardHeader>
        <CardFooter>
          <Button asChild>
            <Link href="/">回到交易总览</Link>
          </Button>
        </CardFooter>
      </Card>
    </main>
  )
}
