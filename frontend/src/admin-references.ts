export function formatAccountReference(id: number | null | undefined, currentName?: string | null) {
  if (!id || !Number.isSafeInteger(id) || id < 1) return 'Sin cuenta identificada'
  return `Cuenta n.º ${id}${currentName?.trim() ? ` · Nombre actual: ${currentName.trim()}` : ''}`
}
