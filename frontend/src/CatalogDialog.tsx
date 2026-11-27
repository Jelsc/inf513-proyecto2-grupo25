import { useId, useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import './catalog-dialog.css'

export function CatalogDialog({ title, description, busy, onClose, children, dismissLabel }: {
  title: string; description: string; busy: boolean; onClose: () => void; children: ReactNode; dismissLabel?: string
}) {
  const id = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useLayoutEffect(() => {
    const dialog = dialogRef.current!
    const overflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    headingRef.current?.focus()
    return () => {
      dialog.close()
      document.body.style.overflow = overflow
    }
  }, [])

  return <dialog className="catalog-dialog" ref={dialogRef} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`} onCancel={(event) => {
    event.preventDefault()
    if (!busy) onClose()
  }} onKeyDown={(event) => {
    if (event.key !== 'Tab') return
    const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary')]
      .filter((control) => !control.matches(':disabled, [tabindex="-1"]') && control.getClientRects().length > 0)
    const active = document.activeElement
    const edge = event.shiftKey ? controls.at(-1) : controls[0]
    if (controls.length === 0 || !controls.includes(active as HTMLElement) || active === (event.shiftKey ? controls[0] : controls.at(-1))) {
      event.preventDefault()
      ;(edge ?? headingRef.current)?.focus()
    }
  }}>
    <header className="catalog-dialog-heading">
      <h2 id={`${id}-title`} ref={headingRef} tabIndex={-1}>{title}</h2>
      {dismissLabel && <button type="button" className="text-button" disabled={busy} onClick={onClose}>{dismissLabel}</button>}
      <p id={`${id}-description`}>{description}</p>
    </header>
    {children}
  </dialog>
}
