import { useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { fetchCategories } from '../api/venues'
import { createMeetup } from '../api/meetups'
import type { MeetupObjective } from '../api/meetups'
import { ApiError } from '../api/types'

export default function CreateMeetupPage(): ReactElement {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [meetingTime, setMeetingTime] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [objective, setObjective] = useState<MeetupObjective>('MIN_TOTAL')
  const [errorMsg, setErrorMsg] = useState('')

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: fetchCategories,
  })

  const mutation = useMutation({
    mutationFn: createMeetup,
    onSuccess: (meetup) => {
      navigate(`/meetups/${meetup.id}`)
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not create meetup')
    },
  })

  function handleSubmit(e: FormEvent): void {
    e.preventDefault()
    setErrorMsg('')

    if (!title.trim() || !meetingTime || !categoryId) {
      setErrorMsg('Please fill in all required fields.')
      return
    }

    mutation.mutate({
      title: title.trim(),
      meetingTime: new Date(meetingTime).toISOString(),
      categoryId: Number(categoryId),
      objective,
    })
  }

  return (
    <div className="mx-auto w-full max-w-lg rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-gray-900">Create a Meetup</h1>
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {errorMsg ? (
          <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{errorMsg}</div>
        ) : null}

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            required
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
            placeholder="Friday Coffee"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Meeting Time</label>
          <input
            type="datetime-local"
            value={meetingTime}
            onChange={(e) => setMeetingTime(e.target.value)}
            required
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Category</label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            required
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          >
            <option value="">Select a category</option>
            {categoriesQuery.data?.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Routing Objective</label>
          <select
            value={objective}
            onChange={(e) => setObjective(e.target.value as MeetupObjective)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          >
            <option value="MIN_TOTAL">Minimize total travel time (MIN_TOTAL)</option>
            <option value="MIN_SPREAD">Fairness / minimize spread (MIN_SPREAD)</option>
          </select>
        </div>

        <button
          type="submit"
          disabled={mutation.isPending}
          className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {mutation.isPending ? 'Creating...' : 'Create Meetup'}
        </button>
      </form>
    </div>
  )
}
