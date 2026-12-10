import { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { joinMeetup } from '../api/meetups';
import { ApiError } from '../api/types';
import TextField from '../components/TextField';

const JOIN_MESSAGES: Record<string, string> = {
  INVITE_NOT_FOUND: 'We could not find a meetup with that code. Check the code and try again.',
  MEETUP_NOT_OPEN: 'This meetup is no longer open for new members.',
  ALREADY_MEMBER: 'You are already a member of this meetup.',
  MEETUP_FULL: 'This meetup is full.',
};
const FALLBACK_MESSAGE = 'Could not join the meetup. Please try again.';

export default function JoinMeetupPage(): ReactElement {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const [code, setCode] = useState((searchParams.get('code') ?? '').trim().toUpperCase());
  const [fieldError, setFieldError] = useState<string | undefined>();

  const mutation = useMutation({
    mutationFn: joinMeetup,
    onSuccess: async (meetup) => {
      await queryClient.invalidateQueries({ queryKey: ['meetups'] });
      navigate(`/meetups/${meetup.id}`);
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (mutation.isPending) return;

    const normalized = code.trim().toUpperCase();
    if (normalized.length === 0) {
      setFieldError('Invite code is required');
      return;
    }
    setFieldError(undefined);
    setCode(normalized);
    mutation.mutate(normalized);
  }

  const error = mutation.error;
  const errorCode = error instanceof ApiError ? error.code : null;
  const message = errorCode
    ? (JOIN_MESSAGES[errorCode] ?? FALLBACK_MESSAGE)
    : error
      ? FALLBACK_MESSAGE
      : null;

  return (
    <div className="mx-auto w-full max-w-md">
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Join a meetup</h1>
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-6"
      >
        {message ? (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {message}
          </div>
        ) : null}
        <TextField
          id="inviteCode"
          label="Invite code"
          type="text"
          value={code}
          onChange={(value) => setCode(value.toUpperCase())}
          error={fieldError}
          autoComplete="off"
          disabled={mutation.isPending}
        />
        <button
          type="submit"
          disabled={mutation.isPending}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
        >
          {mutation.isPending ? 'Joining…' : 'Join'}
        </button>
        <p className="text-sm text-gray-600">
          <Link to="/meetups" className="font-medium text-blue-600 hover:text-blue-700">
            Back to meetups
          </Link>
        </p>
      </form>
    </div>
  );
}
