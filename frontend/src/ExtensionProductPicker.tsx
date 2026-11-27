import { useState } from 'react'
import { Pagination } from './Pagination'
import { useApiData } from './useApiData'

type ProductOption = { id: number; code: string; title: string }
type Options = ProductOption[]

export function ExtensionProductPicker({ recordId, initial, name, active }: {
  recordId?: number; initial: Options; name: string; active: boolean
}) {
  const [selected, setSelected] = useState(initial)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState({ search: '', page: 1 })
  const base = recordId ? `/api/extension/records/${recordId}/product-options` : '/api/extension/product-options'
  const query = new URLSearchParams({ search: filter.search, page: String(filter.page) })
  const options = useApiData<{ items: Options; last_page: number }>(active ? `${base}?${query}` : null, 'No se pudieron cargar los productos.')

  function applySearch() {
    setFilter({ search: search.trim(), page: 1 })
  }

  return <div className="extension-product-picker">
    <label hidden>Productos vinculados
      <select hidden multiple name={name} value={selected.map(({ id }) => String(id))} onChange={() => {}}>
        {selected.map((product) => <option key={product.id} value={product.id}>{product.code} · {product.title}</option>)}
      </select>
    </label>
    <label>Buscar productos del catálogo
      <input type="search" value={search} maxLength={150} onChange={(event) => setSearch(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applySearch() } }} />
    </label>
    <button type="button" className="secondary-button" onClick={applySearch}>Buscar productos</button>
    {options.state.status === 'loading' && <p role="status">Cargando productos…</p>}
    {options.state.status === 'error' && <p className="alert" role="alert">{options.state.message} <button type="button" className="text-button" onClick={options.reload}>Reintentar</button></p>}
    {options.state.status === 'ready' && <>
      {options.state.data.items.filter(({ id }) => !selected.some((product) => product.id === id)).map((product) => (
        <button key={product.id} type="button" className="text-button" disabled={selected.length >= 50}
          onClick={() => setSelected((current) => [...current, product])}>Vincular {product.code} · {product.title}</button>
      ))}
      {options.state.data.items.length === 0 && <p>No se encontraron productos para vincular.</p>}
      {options.state.data.last_page > 1 && <Pagination className="module-pagination" label="Páginas de productos disponibles" page={filter.page} lastPage={options.state.data.last_page}
        onPageChange={(page) => setFilter((current) => ({ ...current, page }))} />}
    </>}
    <p className="module-hint" role="status">{selected.length} de 50 productos vinculados. Vincular no difunde la actividad.</p>
    {selected.length > 0 && <ul>{selected.map((product) => <li key={product.id}>
      <span>{product.code} · {product.title}</span>
      <button type="button" className="text-button" aria-label={`Quitar ${product.code}`} onClick={() => setSelected((current) => current.filter(({ id }) => id !== product.id))}>Quitar</button>
    </li>)}</ul>}
  </div>
}
