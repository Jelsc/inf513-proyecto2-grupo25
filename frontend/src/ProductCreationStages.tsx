import { useEffect, useRef, useState } from 'react'
import { CreationProgress, CreationReview } from './GuidedForm'
import { ProductEditorialPanel } from './ProductEditorial'
import { ProductReviewActions } from './ProductReviewActions'
import type { CatalogIdentity, CatalogProduct } from './catalog-types'

export function ProductCreationStages({ product, identity, entries, onChanged, onBack, onClose }: {
  product: CatalogProduct; identity: CatalogIdentity; entries: { label: string; value: string }[]
  onChanged: (updated?: CatalogProduct) => void; onBack: () => void; onClose: () => void
}) {
  const [stage, setStage] = useState(2)
  const [documentBusy, setDocumentBusy] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [stage])
  return <section className="persisted-product-flow" aria-label="Continuar registro del producto">
    <CreationProgress titles={['Metadatos', 'Autores', 'Documentos', 'Revisar y enviar']} current={stage} />
    <h2 ref={heading} tabIndex={-1} className="creation-stage-heading">{stage === 2 ? 'Documentos del producto' : 'Revisar y enviar'}</h2>
    <p className="success-message" role="status">Registro guardado: <strong>{product.code}</strong> · ID {product.id}. Volver al listado conserva el registro y sus documentos.</p>
    <p className="creation-help">{stage === 2 ? 'Adjunte documentos privados mediante la carga real. Cada carga se guarda por separado; continuar no sube archivos seleccionados.' : 'Verifique los datos guardados antes del envío. Enviar a revisión no publica el producto.'}</p>
    {stage === 3 && <CreationReview entries={entries} />}
    <div hidden={stage !== 2}><ProductEditorialPanel product={product} identity={identity} onChanged={onChanged} mode="documents" onBusyChange={setDocumentBusy} /></div>
    <div className="creation-actions">
      <button type="button" className="text-button" disabled={documentBusy} onClick={onClose}>Volver al listado</button>
      <button type="button" className="secondary-button" disabled={documentBusy || (stage === 2 && !['draft', 'observed'].includes(product.status))} onClick={() => stage === 3 ? setStage(2) : onBack()}>Anterior</button>
      {stage === 2 && <button type="button" className="primary-button" disabled={documentBusy} onClick={() => setStage(3)}>Continuar a revisión</button>}
      {stage === 3 && <ProductReviewActions product={product} identity={identity} onChanged={onChanged} />}
    </div>
  </section>
}
