import { useEffect, useRef, useState } from 'react'
import { CreationProgress, CreationReview } from './GuidedForm'
import { ProductEditorialPanel } from './ProductEditorial'
import type { CatalogIdentity, CatalogProduct } from './catalog-types'

export function ProductCreationStages({ product, identity, entries, onChanged, onBack, onClose }: {
  product: CatalogProduct; identity: CatalogIdentity; entries: { label: string; value: string }[]
  onChanged: () => void; onBack: () => void; onClose: () => void
}) {
  const [stage, setStage] = useState(2)
  const [documentBusy, setDocumentBusy] = useState(false)
  const [reviewBusy, setReviewBusy] = useState(false)
  const busy = documentBusy || reviewBusy
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [stage])
  return <section className="persisted-product-flow" aria-label="Continuar registro del producto">
    <CreationProgress titles={['Metadatos', 'Autores', 'Documentos', 'Revisar y enviar']} current={stage} />
    <h2 ref={heading} tabIndex={-1} className="creation-stage-heading">{stage === 2 ? 'Documentos del producto' : 'Revisar y enviar'}</h2>
    <p className="success-message" role="status">Borrador guardado: <strong>{product.code}</strong> · ID {product.id}. Volver al listado no elimina este registro ni sus documentos.</p>
    <p className="creation-help">{stage === 2 ? 'Adjunte documentos privados mediante la carga real. Cada carga se guarda por separado; continuar no sube archivos seleccionados.' : 'Revise los datos y los archivos guardados. La autorización corresponde a metadatos y documento concretos. Enviar a revisión no publica el producto.'}</p>
    {stage === 3 && <CreationReview entries={entries} />}
    <div hidden={stage !== 2}><ProductEditorialPanel product={product} identity={identity} onChanged={onChanged} mode="documents" onBusyChange={setDocumentBusy} /></div>
    {stage === 3 && <ProductEditorialPanel product={product} identity={identity} onChanged={onChanged} mode="review" onBusyChange={setReviewBusy} />}
    <div className="creation-actions">
      <button type="button" className="text-button" disabled={busy} onClick={onClose}>Volver al listado</button>
      <button type="button" className="secondary-button" disabled={busy || (stage === 2 && !['draft', 'observed'].includes(product.status))} onClick={() => stage === 3 ? setStage(2) : onBack()}>Anterior</button>
      {stage === 2 && <button type="button" className="primary-button" disabled={busy} onClick={() => setStage(3)}>Continuar a revisión</button>}
    </div>
  </section>
}
