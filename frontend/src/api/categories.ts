import { apiFetch } from './client'

export interface AdminCategory {
  id: number
  name: string
  slug: string
  description: string | null
  isActive: boolean
  createdAt: string
}

export function fetchAdminCategories(): Promise<AdminCategory[]> {
  return apiFetch<AdminCategory[]>('/admin/categories')
}

export async function createAdminCategory(payload: {
  name: string
  slug: string
  description?: string
}): Promise<AdminCategory> {
  const res = await apiFetch<{ category: AdminCategory }>('/admin/categories', {
    method: 'POST',
    body: payload,
  })
  return res.category
}

export async function updateAdminCategory(
  id: number,
  payload: { name?: string; slug?: string; description?: string | null; isActive?: boolean },
): Promise<AdminCategory> {
  const res = await apiFetch<{ category: AdminCategory }>(`/admin/categories/${id}`, {
    method: 'PATCH',
    body: payload,
  })
  return res.category
}

export async function deleteAdminCategory(id: number): Promise<AdminCategory> {
  const res = await apiFetch<{ category: AdminCategory }>(`/admin/categories/${id}`, {
    method: 'DELETE',
  })
  return res.category
}
