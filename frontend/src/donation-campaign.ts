export const campaignEndpoint = '/api/portal/donation-campaign'
export const administrationEndpoint = '/api/admin/donation-campaign'

export type Campaign = {
  status: 'draft' | 'published' | 'closed'
  purpose: string | null
  goal_minor: number | null
  currency: 'usd'
  confirmed_minor: number
  checkout_available: boolean
  min_minor: number
  max_minor: number
}

const usd = new Intl.NumberFormat('es-BO', { style: 'currency', currency: 'USD', currencyDisplay: 'code' })

export function formatCampaignAmount(minor: number) {
  return usd.format(minor / 100)
}

export function parseCampaignAmount(value: string) {
  const parts = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim())
  return parts ? Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0')) : null
}
