import { useState } from 'react'
import { DEFAULT_PAGE_SIZE } from '../lib/venueQuery'
import { useDebouncedValue } from './useDebouncedValue'

/** Search, page and page size of one admin list. A new search or size returns to page 1. */
export function useListControls() {
  const [search, setSearch] = useState('')
  const q = useDebouncedValue(search.trim(), 300)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState<number>(DEFAULT_PAGE_SIZE)
  const [previousQ, setPreviousQ] = useState(q)

  if (q !== previousQ) {
    setPreviousQ(q)
    setPage(1)
  }

  const changeLimit = (next: number): void => {
    setLimit(next)
    setPage(1)
  }

  return { search, setSearch, q, page, setPage, limit, changeLimit }
}
