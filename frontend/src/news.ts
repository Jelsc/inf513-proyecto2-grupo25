export type NewsPhoto = { id: string; alt_text: string | null }
export type NewsBlock = { type: 'text'; text: string } | { type: 'photo'; photo_id: string; caption: string | null }

export type NewsItem = {
  id: number
  title: string
  slug: string
  summary: string
  body: string
  status: 'draft' | 'published'
  published_at: string | null
  updated_at: string
  photos?: NewsPhoto[]
  composition?: { version: 1; blocks: NewsBlock[] } | null
  cover_photo_id?: string | null
  edit_token?: string | null
}

export function newsBlocks(news: NewsItem): NewsBlock[] {
  if (news.composition?.version === 1) return news.composition.blocks
  return [
    { type: 'text', text: news.body },
    ...(news.photos ?? []).map(({ id }): NewsBlock => ({ type: 'photo', photo_id: id, caption: null })),
  ]
}

export function publicNewsPhotoUrl(slug: string, id: string) {
  return `/api/portal/news/${encodeURIComponent(slug)}/photos/${encodeURIComponent(id)}`
}

export function adminNewsPhotoUrl(newsId: number, photoId: string) {
  return `/api/admin/news/${newsId}/photos/${encodeURIComponent(photoId)}`
}
