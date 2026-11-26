export type ProductStatus = 'draft' | 'in_review' | 'observed' | 'rejected' | 'approved' | 'published' | 'withdrawn'

export type CatalogProduct = {
  id: number
  code: string
  owner_id: number
  product_type: { id: number; name: string }
  research_line: { id: number; name: string }
  subject_area: { id: number; name: string }
  title: string
  authors: { id: number; name: string; position: number }[]
  career_unit: string
  production_year: number
  summary: string
  keywords: string[]
  status: ProductStatus
  submitted_at: string | null
  approved_at: string | null
  published_at: string | null
  active_files_count: number
  created_at: string
  updated_at: string
}

export type CatalogIdentity = { id: number; name: string; role: 'administrator' | 'teacher' | 'student' }
export type StaffIdentity = { id: number; name: string; role: 'administrative_staff' }

export type ProductFile = {
  id: number
  original_name: string
  mime_type: string
  extension: string
  size_bytes: number
  version: number
  is_primary: boolean
  is_active: boolean
  uploaded_by: { id: number; name: string } | null
  archived_by: { id: number; name: string } | null
  archived_at: string | null
  created_at: string
}

export type ProductHistoryEvent = {
  id: number
  actor: { id: number; name: string; role: string } | null
  from_status: string | null
  to_status: string
  note: string | null
  created_at: string
}
