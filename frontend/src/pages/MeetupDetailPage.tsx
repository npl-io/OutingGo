import { useState } from 'react'
import type { ReactElement } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/useAuth'
import {
  cancelMeetup,
  completeMeetup,
  confirmMeetup,
  fetchCandidates,
  fetchMeetup,
  fetchResults,
  runRecommendation,
  setMyLocation,
  voteCandidate,
} from '../api/meetups'
import LeafletMap from '../components/LeafletMap'
import type { MapMarker } from '../components/LeafletMap'

export default function MeetupDetailPage(): ReactElement {
  const { id } = useParams()
  const meetupId = Number(id)
  const { user } = useAuth()
  const queryClient = useQueryClient()

  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null)
  const [feedback, setFeedback] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  const meetupQuery = useQuery({
    queryKey: ['meetup', meetupId],
    queryFn: () => fetchMeetup(meetupId),
    enabled: Number.isFinite(meetupId),
  })

  const candidatesQuery = useQuery({
    queryKey: ['meetup-candidates', meetupId],
    queryFn: () => fetchCandidates(meetupId),
    enabled: Number.isFinite(meetupId),
  })

  const resultsQuery = useQuery({
    queryKey: ['meetup-results', meetupId],
    queryFn: () => fetchResults(meetupId),
    enabled: Number.isFinite(meetupId),
  })

  function refreshAll(): void {
    void queryClient.invalidateQueries({ queryKey: ['meetup', meetupId] })
    void queryClient.invalidateQueries({ queryKey: ['meetup-candidates', meetupId] })
    void queryClient.invalidateQueries({ queryKey: ['meetup-results', meetupId] })
  }

  const pinMutation = useMutation({
    mutationFn: () => setMyLocation(meetupId, pin!.lat, pin!.lng),
    onSuccess: () => {
      setErrorMsg('')
      setFeedback('Location pinned successfully.')
      refreshAll()
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to pin location'),
  })

  const recommendMutation = useMutation({
    mutationFn: () => runRecommendation(meetupId, 5),
    onSuccess: () => {
      setErrorMsg('')
      setFeedback('Recommendations generated.')
      refreshAll()
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Recommendation failed'),
  })

  const voteMutation = useMutation({
    mutationFn: (candidateId: number) => voteCandidate(meetupId, candidateId),
    onSuccess: () => {
      setErrorMsg('')
      setFeedback('Vote recorded.')
      refreshAll()
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Vote failed'),
  })

  const confirmMutation = useMutation({
    mutationFn: (candidateId: number) => confirmMeetup(meetupId, candidateId),
    onSuccess: () => {
      setErrorMsg('')
      setFeedback('Meetup venue confirmed.')
      refreshAll()
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Confirm failed'),
  })

  const cancelMutation = useMutation({
    mutationFn: () => cancelMeetup(meetupId),
    onSuccess: refreshAll,
  })

  const completeMutation = useMutation({
    mutationFn: () => completeMeetup(meetupId),
    onSuccess: refreshAll,
  })

  if (meetupQuery.isLoading) {
    return <p className="text-sm text-gray-600">Loading meetup...</p>
  }

  if (meetupQuery.isError || !meetupQuery.data) {
    return <p className="text-sm text-red-600">Failed to load meetup.</p>
  }

  const meetup = meetupQuery.data
  const isLeader = meetup.participants.some((p) => p.userId === user?.id && p.role === 'LEADER')
  const candidates = candidatesQuery.data?.candidates ?? []
  const candidateMeta = candidatesQuery.data?.meta
  const results = resultsQuery.data?.candidates ?? []
  const resultsMeta = resultsQuery.data?.meta

  const mapMarkers: MapMarker[] = candidates.map((c) => ({
    lat: c.venue.lat,
    lng: c.venue.lng,
    label: `#${c.rank} ${c.venue.name}`,
    color: meetup.confirmedVenue?.id === c.venue.id ? 'red' : 'green',
  }))

  if (meetup.confirmedVenue && mapMarkers.length === 0) {
    mapMarkers.push({
      lat: meetup.confirmedVenue.lat,
      lng: meetup.confirmedVenue.lng,
      label: `Confirmed: ${meetup.confirmedVenue.name}`,
      color: 'red',
    })
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{meetup.title}</h1>
            <p className="mt-1 text-sm text-gray-600">
              {new Date(meetup.meetingTime).toLocaleString()} · Category:{' '}
              {meetup.category?.name ?? 'Any'} · Objective: {meetup.objective}
            </p>
            <p className="mt-1 text-sm font-medium text-gray-800">
              Invite Code: <span className="rounded bg-gray-100 px-2 py-0.5">{meetup.inviteCode}</span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-800">
              {meetup.status}
            </span>
            {isLeader && meetup.status === 'OPEN' ? (
              <button
                type="button"
                onClick={() => cancelMutation.mutate()}
                className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                Cancel Meetup
              </button>
            ) : null}
            {isLeader && meetup.status === 'CONFIRMED' ? (
              <button
                type="button"
                onClick={() => completeMutation.mutate()}
                className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700"
              >
                Mark Completed
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-4">
          <h2 className="text-sm font-semibold text-gray-700">
            Participants ({meetup.participants.length})
          </h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {meetup.participants.map((p) => (
              <span
                key={p.userId}
                className="rounded-full border border-gray-200 bg-gray-50 px-3 py-1 text-xs text-gray-700"
              >
                {p.name} ({p.role})
              </span>
            ))}
          </div>
        </div>
      </div>

      {feedback ? (
        <div className="rounded-md bg-green-50 p-3 text-sm text-green-800">{feedback}</div>
      ) : null}
      {errorMsg ? (
        <div className="rounded-md bg-red-50 p-3 text-sm text-red-700">{errorMsg}</div>
      ) : null}

      <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Pin Your Location on Map</h2>
            <p className="text-xs text-gray-500">
              Click anywhere on the map to select your starting point. Pinned:{' '}
              {candidateMeta ? `${candidateMeta.pinnedCount}/${candidateMeta.participantCount}` : '...'}
            </p>
          </div>
          <div className="flex gap-2">
            {meetup.status === 'OPEN' && pin ? (
              <button
                type="button"
                onClick={() => pinMutation.mutate()}
                disabled={pinMutation.isPending}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
              >
                {pinMutation.isPending ? 'Saving...' : 'Save Pin'}
              </button>
            ) : null}
            {isLeader && meetup.status === 'OPEN' ? (
              <button
                type="button"
                onClick={() => recommendMutation.mutate()}
                disabled={recommendMutation.isPending}
                className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
              >
                {recommendMutation.isPending ? 'Calculating...' : 'Run Recommendation'}
              </button>
            ) : null}
          </div>
        </div>

        <LeafletMap
          markers={mapMarkers}
          selectedPin={pin}
          onSelectPin={meetup.status === 'OPEN' ? (lat, lng) => setPin({ lat, lng }) : undefined}
        />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">Voting & Results</h2>
          {resultsMeta ? (
            <span className="text-xs text-gray-600">
              Votes cast: {resultsMeta.votedCount} / {resultsMeta.participantCount}
            </span>
          ) : null}
        </div>

        {results.length === 0 ? (
          <p className="text-sm text-gray-600">
            No candidates yet. At least 2 members must pin their location, then the leader runs recommendation.
          </p>
        ) : (
          <div className="space-y-3">
            {results.map((r) => {
              const candDetail = candidates.find((c) => c.rank === r.rank)
              const isMyVote = resultsMeta?.myVoteCandidateId === r.candidateId
              const isConfirmed = meetup.confirmedVenue?.id === r.venue.id

              return (
                <div
                  key={r.candidateId}
                  className={`rounded-lg border p-4 ${
                    isConfirmed ? 'border-green-500 bg-green-50' : 'border-gray-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-gray-900">
                        #{r.rank} {r.venue.name}{' '}
                        {isConfirmed ? (
                          <span className="ml-2 rounded bg-green-600 px-2 py-0.5 text-xs text-white">
                            CONFIRMED
                          </span>
                        ) : null}
                      </h3>
                      <p className="text-xs text-gray-600">
                        {r.venue.address} {r.venue.district ? `(${r.venue.district})` : ''}
                      </p>
                      {candDetail ? (
                        <p className="mt-1 text-xs text-gray-500">
                          Total: {Math.round(candDetail.totalSec / 60)} min · Spread:{' '}
                          {Math.round(candDetail.spreadSec / 60)} min
                        </p>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-800">
                        {r.voteCount} votes
                      </span>
                      {meetup.status === 'OPEN' ? (
                        <button
                          type="button"
                          onClick={() => voteMutation.mutate(r.candidateId)}
                          disabled={voteMutation.isPending}
                          className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                            isMyVote
                              ? 'bg-blue-600 text-white'
                              : 'border border-blue-600 text-blue-600 hover:bg-blue-50'
                          }`}
                        >
                          {isMyVote ? 'Voted' : 'Vote'}
                        </button>
                      ) : null}
                      {isLeader && meetup.status === 'OPEN' ? (
                        <button
                          type="button"
                          onClick={() => confirmMutation.mutate(r.candidateId)}
                          disabled={confirmMutation.isPending}
                          className="rounded-md bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700"
                        >
                          Confirm
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
