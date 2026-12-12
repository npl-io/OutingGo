import { createElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createVenue } from '../src/api/admin'
import type { AdminVenue } from '../src/api/admin'
import VenueFormModal from '../src/components/admin/VenueFormModal'
import {
  toFormValues,
  toVenueChanges,
  toVenueInput,
  validateVenueForm,
} from '../src/lib/adminVenueForm'
import type { VenueFormValues } from '../src/lib/adminVenueForm'

vi.mock('../src/api/admin', () => ({ createVenue: vi.fn(), updateVenue: vi.fn() }))
vi.mock('../src/api/venues', () => ({ fetchCategories: vi.fn().mockResolvedValue([]) }))

const valid: VenueFormValues = {
  name: 'Cafe',
  address: '',
  district: '',
  categoryId: '1',
  priceLevel: '2',
  openingTime: '18:00',
  closingTime: '02:00',
  lat: '10.77',
  lng: '106.7',
  phone: '',
  description: '',
}

const venue: AdminVenue = {
  id: 5,
  name: 'Cafe',
  address: null,
  district: 'Quận 1',
  lat: 10.77,
  lng: 106.7,
  category: { id: 1, name: 'Cafe', slug: 'cafe' },
  priceLevel: 2,
  openingTime: '07:00',
  closingTime: '22:00',
  phone: null,
  description: null,
  isActive: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('venue form', () => {
  afterEach(cleanup)

  it('accepts overnight hours and blank optional fields', () => {
    expect(validateVenueForm(valid)).toEqual({})
    expect(toVenueInput(valid)).toMatchObject({ address: null, lat: 10.77, categoryId: 1 })
  })

  it('rejects missing required fields', () => {
    expect(Object.keys(validateVenueForm(toFormValues(null))).sort()).toEqual([
      'categoryId',
      'closingTime',
      'lat',
      'lng',
      'name',
      'openingTime',
    ])
  })

  it('rejects out-of-range and over-length values', () => {
    const errors = validateVenueForm({
      ...valid,
      name: 'a'.repeat(201),
      address: 'a'.repeat(501),
      district: 'a'.repeat(101),
      phone: '1'.repeat(31),
      description: 'a'.repeat(2001),
      priceLevel: '5',
      openingTime: '24:00',
      lat: '90.1',
      lng: 'abc',
    })
    expect(Object.keys(errors).sort()).toEqual([
      'address',
      'description',
      'district',
      'lat',
      'lng',
      'name',
      'openingTime',
      'phone',
      'priceLevel',
    ])
  })

  it('sends only edited fields, with null for cleared text', () => {
    expect(toVenueChanges(venue, toFormValues(venue))).toEqual({})
    expect(toVenueChanges(venue, { ...toFormValues(venue), name: 'New', district: ' ' })).toEqual({
      name: 'New',
      district: null,
    })
  })

  it('shows errors and does not submit an empty form', () => {
    render(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(VenueFormModal, { venue: null, onClose: vi.fn(), onSaved: vi.fn() }),
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Save venue' }))

    expect(screen.getByText('Name is required')).toBeTruthy()
    expect(screen.getByText('Latitude is required')).toBeTruthy()
    expect(createVenue).not.toHaveBeenCalled()
  })
})
