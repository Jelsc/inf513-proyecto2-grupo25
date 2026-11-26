export type DemoCover = { src: string; alt: string }

const newsCovers: Record<string, DemoCover> = {
  'demo-p2-gestion-estrategica': { src: '/demo-covers/strategy.svg', alt: 'Diagrama geométrico de planificación estratégica con objetivos conectados' },
  'demo-p2-marketing-consumidor': { src: '/demo-covers/consumer.svg', alt: 'Diagrama de investigación de consumidores con grupos y conexiones' },
  'demo-p2-finanzas-valor': { src: '/demo-covers/finance.svg', alt: 'Diagrama editorial de finanzas y operaciones con flujos organizados' },
}

const productCovers: Record<string, DemoCover> = {
  'DEMO-P2-001': { src: '/demo-covers/strategy.svg', alt: 'Diagrama de planificación estratégica con objetivos y relaciones' },
  'DEMO-P2-002': { src: '/demo-covers/consumer.svg', alt: 'Diagrama de investigación de consumidores con grupos y conexiones' },
  'DEMO-P2-003': { src: '/demo-covers/finance.svg', alt: 'Diagrama editorial de finanzas y operaciones con flujos organizados' },
}

export function getDemoNewsCover(slug: string): DemoCover | undefined {
  return newsCovers[slug]
}

export function getDemoProductCover(code: string): DemoCover | undefined {
  return productCovers[code]
}
