/* Mirrors backend/config/academic.php defaults; server validation is authoritative. */
export const documentMaxBytes = 20 * 1024 * 1024
export const documentAccept = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export function documentFileError(file: File, maxBytes: number): string | null {
  if (!/\.(pdf|doc|docx)$/i.test(file.name)) return 'El archivo debe ser PDF, DOC o DOCX.'
  if (maxBytes > 0 && file.size > maxBytes) return `El archivo no debe superar ${Math.floor(maxBytes / 1024 / 1024)} MB.`
  return null
}
