/** Keeps aria-invalid aligned with :user-invalid, which the browser does not expose to assistive tech on its own. */
export function syncUserInvalid(form: HTMLFormElement): void {
  const fields = form.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')
  fields.forEach((field) => {
    const invalid = field.matches(':user-invalid')
    field.setAttribute('aria-invalid', invalid ? 'true' : 'false')
    const errorId = field.dataset.error
    if (!errorId) return
    const current = (field.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((id) => id && id !== errorId)
    if (invalid) current.push(errorId)
    if (current.length) field.setAttribute('aria-describedby', current.join(' '))
    else field.removeAttribute('aria-describedby')
  })
}
