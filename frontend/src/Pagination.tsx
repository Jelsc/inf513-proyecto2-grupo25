export function Pagination({ className, label, page, lastPage, busy = false, onPageChange }: {
  className: string; label: string; page: number; lastPage: number; busy?: boolean; onPageChange: (page: number) => void
}) {
  return <nav className={className} aria-label={label} aria-busy={busy}>
    <span aria-live="polite">Página {page} de {lastPage}</span>
    <div>
      <button className="secondary-button" type="button" disabled={busy || page <= 1} aria-busy={busy && page > 1} onClick={() => onPageChange(page - 1)}>Anterior</button>
      <button className="secondary-button" type="button" disabled={busy || page >= lastPage} aria-busy={busy && page < lastPage} onClick={() => onPageChange(page + 1)}>Siguiente</button>
    </div>
  </nav>
}
