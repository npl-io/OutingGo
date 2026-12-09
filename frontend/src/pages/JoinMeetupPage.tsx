import { useState } from 'react'
import type { FormEvent, ReactElement } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { joinMeetup } from '../api/meetups'
import { ApiError } from '../api/types'

export default function JoinMeetupPage(): ReactElement {
  const navigate = useNavigate()
  const [inviteCode, setInviteCode] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const mutation = useMutation({
    mutationFn: joinMeetup,
    onSuccess: (meetup) => {
      navigate(`/meetups/${meetup.id}`)
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not join meetup')
    },
  })

  function handleSubmit(e: FormEvent): void {
    e.preventDefault()
    setErrorMsg('')
    if (!inviteCode.trim()) {
      setErrorMsg('Invite code is required.')
      return
    }
    mutation.mutate(inviteCode.trim().toUpperCase())
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-bold text-gray-900">Join a Meetup</h1>
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {errorMsg ? (
          <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{errorMsg}</div>
        ) : null}

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700">Invite Code</label>
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            maxLength={20}
            required
            placeholder="CAFE2026"
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm uppercase"
          />
        </div>

        <button
          type="submit"
          disabled={mutation.isPending}
          className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {mutation.isPending ? 'Joining...' : 'Join Meetup'}
        </button>
      </form>
    </div>
  )
}
