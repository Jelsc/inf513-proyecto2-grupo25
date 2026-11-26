export type CreationStep = { title: string; fields: string[]; help: string }

export function fieldStage(steps: CreationStep[], name: string) {
  return steps.findIndex((step) => step.fields.includes(name.split('.')[0]))
}

export function nextStage(current: number, last: number, valid: boolean) {
  return valid ? Math.min(current + 1, last) : current
}

export function displayValue(value: string | string[], password = false) {
  return password ? (value ? 'Contraseña ingresada (no se muestra).' : 'Sin cambios.') : Array.isArray(value) ? value.join(' · ') || 'Sin seleccionar' : value || 'Sin completar'
}
