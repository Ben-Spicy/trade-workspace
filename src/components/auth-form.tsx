'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import type { AuthFlash } from '@/server/auth'

const RESEND_WAIT_SECONDS = 60

/**
 * Shows an auth result in the shared toast. It stays until the person closes it.
 * @param flash - Message returned by an auth route
 */
function showNotice(flash: Pick<AuthFlash, 'tone' | 'message'>) {
  const options = { id: 'auth-notice', closeButton: true, duration: Number.POSITIVE_INFINITY }
  if (flash.tone === 'sent') toast.success(flash.message, options)
  else toast.error(flash.message, options)
}

/**
 * Login asks for email and password. Registration also asks for a name, the password again, and the emailed code.
 * @param props.mode - Which account action this form performs
 * @param props.notice - Result of a no-JS submit, when the page was reloaded
 * @returns The form
 */
export function AuthForm({ mode, notice: initial }: { mode: 'login' | 'register'; notice: AuthFlash | null }) {
  const register = mode === 'register'
  const [pending, setPending] = useState(false)
  const [visible, setVisible] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const announced = useRef(false)

  useEffect(() => {
    if (announced.current || !initial) return
    announced.current = true
    showNotice(initial)
    if (initial.tone === 'sent') setCooldown(RESEND_WAIT_SECONDS)
  }, [initial])

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((current) => current - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  /**
   * Sending a code checks only the email. Registration still checks the whole form.
   * @param event - The form submit event
   */
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget
    const password = form.elements.namedItem('password')
    const confirm = form.elements.namedItem('confirm')
    if (confirm instanceof HTMLInputElement && password instanceof HTMLInputElement) {
      confirm.setCustomValidity(password.value === confirm.value ? '' : '两次密码不一致。')
    }
    if (!form.reportValidity()) {
      event.preventDefault()
      return
    }
    event.preventDefault()
    const url = form.action
    post(url, new FormData(form))
  }

  /**
   * Sends a code after the email field itself is a valid address.
   * Other fields are left alone.
   * @param form - The registration form
   */
  function sendCode(form: HTMLFormElement) {
    const email = form.elements.namedItem('email')
    if (cooldown > 0) return
    if (!(email instanceof HTMLInputElement) || !email.checkValidity()) {
      if (email instanceof HTMLInputElement) email.reportValidity()
      return
    }
    post('/api/auth/send', new FormData(form))
  }

  /**
   * Posts the form and shows the reply without navigating away.
   * @param url - Auth route
   * @param body - Current form values
   */
  function post(url: string, body: FormData) {
    setPending(true)
    void fetch(url, { method: 'POST', body, headers: { Accept: 'application/json' } })
      .then(async (response) => {
        const payload: unknown = await response.json()
        if (payload && typeof payload === 'object' && 'ok' in payload && payload.ok === true) {
          window.location.assign('/')
          return
        }
        if (payload && typeof payload === 'object' && 'message' in payload && typeof payload.message === 'string') {
          const body = payload as Partial<AuthFlash>
          const tone = body.tone === 'sent' ? 'sent' : 'error'
          showNotice({ tone, message: payload.message })
          if (url === '/api/auth/send' && tone === 'sent') setCooldown(RESEND_WAIT_SECONDS)
        } else {
          showNotice({ tone: 'error', message: '没有完成。再试一次。' })
        }
      })
      .catch(() => showNotice({ tone: 'error', message: '没有完成。再试一次。' }))
      .finally(() => setPending(false))
  }

  const passwordField = (
    <Field>
      <FieldLabel htmlFor="password">密码</FieldLabel>
      <InputGroup>
        <InputGroupInput
          id="password"
          name="password"
          type={visible ? 'text' : 'password'}
          required
          minLength={8}
          autoComplete={register ? 'new-password' : 'current-password'}
          enterKeyHint={register ? 'next' : 'done'}
          placeholder={register ? '至少 8 位' : '输入密码'}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton size="icon-xs" aria-pressed={visible} aria-label={visible ? '隐藏密码' : '显示密码'} onClick={() => setVisible((current) => !current)}>
            {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  )

  const codeField = (
    <Field>
      <FieldLabel htmlFor="code">验证码</FieldLabel>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id="code"
          name="code"
          type="text"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          minLength={6}
          maxLength={6}
          enterKeyHint="done"
          placeholder="6 位数字"
          className="min-w-0 flex-1 tabular-nums"
          onInput={(event) => {
            const input = event.currentTarget
            const digits = input.value.replace(/\D/g, '').slice(0, 6)
            if (input.value !== digits) input.value = digits
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="min-w-[5.75rem] tabular-nums"
          disabled={pending || cooldown > 0}
          onClick={(event) => { const form = event.currentTarget.form; if (form) sendCode(form) }}
        >
          {cooldown > 0 ? `${cooldown}s` : '发送验证码'}
        </Button>
      </div>
    </Field>
  )

  return (
    <main className="mx-auto flex min-h-svh w-full max-w-sm flex-col justify-center px-6 py-16">
      <Card>
        <CardHeader>
          <h1 className="text-2xl font-semibold tracking-tight text-balance">{register ? '注册' : '登录'}</h1>
          {register ? null : <p className="text-pretty text-sm text-muted-foreground">用注册时的邮箱和密码登录。</p>}
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <form className="flex flex-col gap-6" method="post" action={register ? '/api/auth/verify' : '/api/auth/login'} onSubmit={onSubmit}>
            <input type="hidden" name="mode" value={mode} />
            <FieldSet>
              <FieldLegend className="sr-only">{register ? '注册信息' : '登录信息'}</FieldLegend>
              <FieldGroup>
                {register ? (
                  <Field>
                    <FieldLabel htmlFor="name">姓名</FieldLabel>
                    <Input id="name" name="name" type="text" required autoComplete="name" enterKeyHint="next" maxLength={80} placeholder="你的名字" defaultValue={initial?.name ?? ''} />
                  </Field>
                ) : null}
                <Field>
                  <FieldLabel htmlFor="email">邮箱</FieldLabel>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    placeholder="name@example.com"
                    defaultValue={initial?.email ?? ''}
                  />
                </Field>
                {register ? codeField : null}
                {passwordField}
                {register ? (
                  <Field>
                    <FieldLabel htmlFor="confirm">再次输入密码</FieldLabel>
                    <Input
                      id="confirm"
                      name="confirm"
                      type="password"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      enterKeyHint="next"
                      placeholder="再输入一次"
                      onInput={(event) => {
                        const input = event.currentTarget
                        if (!input.validity.customError) return
                        const first = input.form?.elements.namedItem('password')
                        if (first instanceof HTMLInputElement && first.value === input.value) input.setCustomValidity('')
                      }}
                    />
                  </Field>
                ) : null}
              </FieldGroup>
            </FieldSet>
            <Button type="submit" size="lg" disabled={pending}>{register ? '注册' : '登录'}</Button>
          </form>
          <p className="text-sm text-muted-foreground">
            {register ? (
              <>已经有账号？<Link href="/login" className="text-foreground underline underline-offset-4">去登录</Link></>
            ) : (
              <>还没有账号？<Link href="/register" className="text-foreground underline underline-offset-4">去注册</Link></>
            )}
          </p>
        </CardContent>
      </Card>
    </main>
  )
}
