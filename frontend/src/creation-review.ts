import { displayValue } from './guided-form-model'

export type ReviewEntry = { label: string; value: string }
export function reviewEntries(form: HTMLFormElement): ReviewEntry[] {
  return [...form.elements].flatMap((element) => {
    if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement) || !element.name || ['file', 'checkbox', 'radio', 'hidden'].includes(element.type)) return []
    const labelNode = element.labels?.[0]?.cloneNode(true) as HTMLElement | undefined
    labelNode?.querySelectorAll('input,select,textarea,.field-error').forEach((child) => child.remove())
    const label = labelNode?.textContent?.trim() || element.name
    const value = element instanceof HTMLSelectElement ? [...element.selectedOptions].map((option) => option.textContent ?? '') : element.value
    return [{ label, value: displayValue(value, element.type === 'password') }]
  })
}
