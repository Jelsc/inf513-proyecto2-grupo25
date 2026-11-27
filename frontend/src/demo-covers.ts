export type DemoCover = { src: string; alt: string }

const productCovers: Record<string, DemoCover> = {
  'DEMO-P2-001': { src: '/demo-covers/strategy.svg', alt: 'Diagrama de planificación estratégica con objetivos y relaciones' },
  'DEMO-P2-002': { src: '/demo-covers/consumer.svg', alt: 'Diagrama de investigación de consumidores con grupos y conexiones' },
  'DEMO-P2-003': { src: '/demo-covers/finance.svg', alt: 'Diagrama editorial de finanzas y operaciones con flujos organizados' },
}

export function getDemoProductCover(code: string): DemoCover | undefined {
  return productCovers[code]
}
