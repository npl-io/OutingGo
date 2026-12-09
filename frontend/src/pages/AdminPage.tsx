import { useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createAdminCategory,
  deleteAdminCategory,
  fetchAdminCategories,
  updateAdminCategory,
} from '../api/categories'
import type { AdminCategory } from '../api/categories'
import { ApiError } from '../api/types'

export default function AdminPage(): ReactElement {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const categoriesQuery = useQuery({
    queryKey: ['admin-categories'],
    queryFn: fetchAdminCategories,
  })

  function invalidate(): void {
    void queryClient.invalidateQueries({ queryKey: ['admin-categories'] })
    void queryClient.invalidateQueries({ queryKey: ['categories'] })
  }

  const createMutation = useMutation({
    mutationFn: createAdminCategory,
    onSuccess: () => {
      setName('')
      setSlug('')
      setDescription('')
      setErrorMsg('')
      invalidate()
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Create failed'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: { name?: string; isActive?: boolean } }) =>
      updateAdminCategory(id, payload),
    onSuccess: () => {
      setEditingId(null)
      setErrorMsg('')
      invalidate()
    },
    onError: (err) => setErrorMsg(err instanceof ApiError ? err.message : 'Update failed'),
  })

  const deleteMutation = useMutation({
    mutationFn: deleteAdminCategory,
    onSuccess: invalidate,
  })

  function handleCreate(e: FormEvent): void {
    e.preventDefault()
    setErrorMsg('')
    createMutation.mutate({
      name: name.trim(),
      slug: slug.trim().toLowerCase(),
      description: description.trim() || undefined,
    })
  }

  function startEdit(cat: AdminCategory): void {
    setEditingId(cat.id)
    setEditName(cat.name)
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Admin — Categories Management</h1>

      <form
        onSubmit={handleCreate}
        className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-4"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Category name"
          required
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <input
          type="text"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          placeholder="slug-name"
          required
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description (optional)"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Add Category
        </button>
      </form>

      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{errorMsg}</div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-600">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Slug</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {categoriesQuery.data?.map((cat) => (
              <tr key={cat.id}>
                <td className="px-4 py-3 font-medium text-gray-900">
                  {editingId === cat.id ? (
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="rounded border border-gray-300 px-2 py-1 text-sm"
                    />
                  ) : (
                    cat.name
                  )}
                </td>
                <td className="px-4 py-3 text-gray-600">{cat.slug}</td>
                <td className="px-4 py-3">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                      cat.isActive ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {cat.isActive ? 'Active' : 'Inactive'}
                  </span>
                </td>
                <td className="space-x-2 px-4 py-3 text-right">
                  {editingId === cat.id ? (
                    <button
                      type="button"
                      onClick={() =>
                        updateMutation.mutate({ id: cat.id, payload: { name: editName } })
                      }
                      className="text-blue-600 hover:underline"
                    >
                      Save
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startEdit(cat)}
                      className="text-blue-600 hover:underline"
                    >
                      Edit
                    </button>
                  )}
                  {cat.isActive ? (
                    <button
                      type="button"
                      onClick={() => deleteMutation.mutate(cat.id)}
                      className="text-red-600 hover:underline"
                    >
                      Deactivate
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        updateMutation.mutate({ id: cat.id, payload: { isActive: true } })
                      }
                      className="text-green-600 hover:underline"
                    >
                      Activate
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
