import { Children, isValidElement, useEffect, useId, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { checkAdditionalConstraints } from './form-validation'
import { fieldStage, nextStage } from './guided-form-model'
import type { CreationStep } from './guided-form-model'
import { reviewEntries } from './creation-review'
import type { ReviewEntry } from './creation-review'
import './guided-creation.css'

type ChildProps = { name?: string; id?: string; htmlFor?: string; type?: string; className?: string; children?: ReactNode }

function findName(node: ReactNode): string | undefined {
  if (!isValidElement<ChildProps>(node)) return
  return node.props.name || Children.toArray(node.props.children).map(findName).find(Boolean)
}

function hasSubmit(node: ReactNode): boolean {
  if (!isValidElement<ChildProps>(node)) return false
  return node.type === 'button' && node.props.type !== 'button' || Children.toArray(node.props.children).some(hasSubmit)
}

export function CreationProgress({ titles, current }: { titles: string[]; current: number }) {
  return <ol className="creation-progress" aria-label="Etapas del registro">{titles.map((title, index) => <li key={title} aria-current={current === index ? 'step' : undefined}><span aria-hidden="true">{index + 1}</span><span>{title}</span>{index < current && <small>Completada</small>}</li>)}</ol>
}

export function CreationReview({ entries }: { entries: ReviewEntry[] }) {
  return <dl className="creation-review">{entries.map((entry, index) => <div key={`${entry.label}-${index}`}><dt>{entry.label}</dt><dd>{entry.value}</dd></div>)}</dl>
}

export function GuidedForm({ children, steps, onSubmit, onCancel, className = '', active = true, review = true, busy = false, progressTitles, onReview }: {
  children: ReactNode; steps: CreationStep[]; onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onCancel?: () => void; className?: string; active?: boolean; review?: boolean; busy?: boolean; progressTitles?: string[]
  onReview?: (entries: ReviewEntry[]) => void
}) {
  const formRef = useRef<HTMLFormElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const pendingError = useRef<string | null>(null)
  const [stage, setStage] = useState(0)
  const [errorVersion, setErrorVersion] = useState(0)
  const [entries, setEntries] = useState<ReviewEntry[]>([])
  const id = useId()
  const last = review ? steps.length : steps.length - 1
  const nodes = Children.toArray(children)
  const groups: ReactNode[][] = steps.map(() => [])
  const intro: ReactNode[] = [], actions: ReactNode[] = []
  let previous = -1
  for (const child of nodes) {
    if (hasSubmit(child)) { actions.push(child); continue }
    let name = findName(child)
    if (!name && isValidElement<ChildProps>(child) && child.props.htmlFor) {
      name = nodes.filter(isValidElement<ChildProps>).find((candidate) => candidate.props.id === child.props.htmlFor)?.props.name
    }
    const selected = name ? fieldStage(steps, name) : previous
    if (selected >= 0) { groups[selected].push(child); previous = selected }
    else intro.push(child)
  }
  useEffect(() => {
    const form = formRef.current
    if (!form) return
    const reveal = (event: Event) => {
      const errors = (event as CustomEvent<Record<string, string[]>>).detail
      const name = Object.keys(errors)[0]
      const selected = fieldStage(steps, name ?? '')
      if (selected >= 0) setStage(selected)
      pendingError.current = name?.split('.')[0] ?? null
      setErrorVersion((value) => value + 1)
    }
    form.addEventListener('api-validation-errors', reveal)
    return () => form.removeEventListener('api-validation-errors', reveal)
  }, [steps])
  useEffect(() => {
    if (!active) return
    const name = pendingError.current
    const field = name ? [...(formRef.current?.elements ?? [])].find((element) => element instanceof HTMLElement && element.getAttribute('name') === name) as HTMLElement | undefined : undefined
    ;(field ?? headingRef.current)?.focus()
    pendingError.current = null
  }, [stage, active, errorVersion])

  function validate(index: number) {
    const form = formRef.current!
    const root = form.querySelector<HTMLElement>(`[data-creation-stage="${index}"]`)!
    const invalid = [...root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input,select,textarea')].find((field) => field.willValidate && !field.checkValidity())
    const custom = invalid ? null : checkAdditionalConstraints(form, root)
    if (invalid || custom) {
      setStage(index)
      pendingError.current = (invalid ?? custom)?.getAttribute('name') ?? null
      setErrorVersion((value) => value + 1)
      return false
    }
    return true
  }
  function advance() {
    if (!validate(stage)) return
    const snapshot = reviewEntries(formRef.current!)
    setEntries(snapshot); onReview?.(snapshot)
    setStage(nextStage(stage, last, true))
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (stage < last) { advance(); return }
    for (let index = 0; index < steps.length; index++) if (!validate(index)) return
    onReview?.(reviewEntries(formRef.current!))
    onSubmit(event)
  }
  return <form ref={formRef} className={`${className} guided-form`} data-guided-form noValidate hidden={!active} onSubmit={submit}>
    {intro}
    <CreationProgress titles={progressTitles ?? [...steps.map((step) => step.title), ...(review ? ['Revisar y guardar'] : [])]} current={stage} />
    <h3 ref={headingRef} tabIndex={-1} id={`${id}-heading`}>{review && stage === steps.length ? 'Revisar antes de guardar' : steps[stage].title}</h3>
    <p className="creation-help">{review && stage === steps.length ? 'Verifique los datos. Guardar no publica el registro.' : steps[stage].help}</p>
    {groups.map((group, index) => <fieldset key={index} data-creation-stage={index} hidden={stage !== index} aria-labelledby={`${id}-heading`}>{group}</fieldset>)}
    {review && stage === steps.length && <CreationReview entries={entries} />}
    <div className="creation-actions">
      {onCancel && <button type="button" className="text-button" disabled={busy} onClick={onCancel}>Volver al listado</button>}
      {stage > 0 && <button type="button" className="secondary-button" disabled={busy} onClick={() => setStage((value) => value - 1)}>Anterior</button>}
      {stage < last ? <button type="button" className="primary-button" disabled={busy} onClick={advance}>Continuar</button> : actions}
    </div>
    <p className="field-hint">Los datos sin guardar se conservan al volver al listado en esta pantalla; no sobreviven a una recarga o al salir del módulo.</p>
  </form>
}
