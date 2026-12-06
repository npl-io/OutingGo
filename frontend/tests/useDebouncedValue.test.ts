import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useDebouncedValue } from '../src/hooks/useDebouncedValue'

describe('useDebouncedValue', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('returns the initial value immediately', () => {
    const { result } = renderHook(() => useDebouncedValue('initial', 300))
    expect(result.current).toBe('initial')
  })

  it('updates only after the delay has elapsed', () => {
    const { result, rerender } = renderHook(
      ({ value, delayMs }) => useDebouncedValue(value, delayMs),
      { initialProps: { value: 'a', delayMs: 300 } },
    )

    rerender({ value: 'ab', delayMs: 300 })

    act(() => {
      vi.advanceTimersByTime(299)
    })
    expect(result.current).toBe('a')

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(result.current).toBe('ab')
  })

  it('resets the timer on rapid changes and emits only the latest value', () => {
    const { result, rerender } = renderHook(
      ({ value }) => useDebouncedValue(value, 300),
      { initialProps: { value: 'p' } },
    )

    rerender({ value: 'ph' })
    act(() => {
      vi.advanceTimersByTime(200)
    })

    rerender({ value: 'pho' })
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(result.current).toBe('p')

    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(result.current).toBe('pho')
  })

  it('respects delayMs changes and clears the pending timer on unmount', () => {
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout')
    const { result, rerender, unmount } = renderHook(
      ({ value, delayMs }) => useDebouncedValue(value, delayMs),
      { initialProps: { value: 'start', delayMs: 500 } },
    )

    rerender({ value: 'fast', delayMs: 100 })
    act(() => {
      vi.advanceTimersByTime(100)
    })
    expect(result.current).toBe('fast')

    rerender({ value: 'pending', delayMs: 500 })
    unmount()
    expect(clearSpy).toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(result.current).toBe('fast')
    clearSpy.mockRestore()
  })
})