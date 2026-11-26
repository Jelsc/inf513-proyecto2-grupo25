import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { CreationReview } from './GuidedForm'
import { reviewEntries } from './creation-review'

/** Small administration edits stay small: grouped fields and an optional review, not a wizard. */
export function CompactReviewForm({ className, onSubmit, children, title, help }: {
  className: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void
  children: ReactNode; title: string; help: string
}) {
  const [entries, setEntries] = useState<{ label: string; value: string }[]>([])
  return <form className={className} onSubmit={onSubmit} onChange={(event) => setEntries(reviewEntries(event.currentTarget))}>
    <fieldset className="compact-field-group"><legend>{title}</legend><p className="creation-help">{help}</p>{children}</fieldset>
    <details className="compact-review" onToggle={(event) => { if (event.currentTarget.open) setEntries(reviewEntries(event.currentTarget.closest('form')!)) }}><summary>Revisar datos antes de guardar</summary><CreationReview entries={entries} /></details>
  </form>
}
