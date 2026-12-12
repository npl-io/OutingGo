import type { ReactElement } from 'react'
import { CONTROL_CLASS, LABEL_CLASS } from '../../lib/adminStyles'
import { PAGE_SIZES } from '../../lib/venueQuery'

interface PageSizeSelectProps {
  id: string
  value: number
  onChange: (value: number) => void
}

export default function PageSizeSelect({ id, value, onChange }: PageSizeSelectProps): ReactElement {
  return (
    <div>
      <label htmlFor={id} className={LABEL_CLASS}>
        Per page
      </label>
      <select
        id={id}
        value={String(value)}
        onChange={(event) => onChange(Number(event.target.value))}
        className={CONTROL_CLASS}
      >
        {PAGE_SIZES.map((size) => (
          <option key={size} value={String(size)}>
            {size}
          </option>
        ))}
      </select>
    </div>
  )
}
