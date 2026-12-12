import { ApiError } from '../api/types'

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Something went wrong'
}

export function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

function formatValue(value: unknown): string {
  if (Array.isArray(value)) return value.map(formatValue).join(', ')
  if (typeof value === 'boolean') return value ? 'active' : 'inactive'
  if (typeof value === 'object' && value !== null) return JSON.stringify(value)
  return String(value)
}

export function summarizeMetadata(metadata: Record<string, unknown> | null): string {
  if (metadata === null) return '—'
  if ('from' in metadata && 'to' in metadata) {
    return `${formatValue(metadata.from)} → ${formatValue(metadata.to)}`
  }
  const entries = Object.entries(metadata)
  if (entries.length === 0) return '—'
  return entries.map(([key, value]) => `${key}: ${formatValue(value)}`).join('; ')
}
