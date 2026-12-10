import { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createMeetup } from '../api/meetups';
import { ApiError } from '../api/types';
import type { MeetupObjective } from '../api/types';
import { fetchCategories } from '../api/venues';
import TextField from '../components/TextField';
import { OBJECTIVE_LABELS } from '../lib/meetupFormat';
import { toVietnamIso, validateMeetupForm } from '../lib/meetupForm';
import type { MeetupFormErrors } from '../lib/meetupForm';

const OBJECTIVES: MeetupObjective[] = ['MIN_TOTAL', 'MIN_SPREAD'];

export default function CreateMeetupPage(): ReactElement {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [meetingTime, setMeetingTime] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [objective, setObjective] = useState<MeetupObjective>('MIN_TOTAL');
  const [fieldErrors, setFieldErrors] = useState<MeetupFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const categories = useQuery({ queryKey: ['categories'], queryFn: fetchCategories });

  const mutation = useMutation({
    mutationFn: createMeetup,
    onSuccess: async (meetup) => {
      await queryClient.invalidateQueries({ queryKey: ['meetups'] });
      navigate(`/meetups/${meetup.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiError && error.details && error.details.length > 0) {
        const next: MeetupFormErrors = {};
        for (const detail of error.details) {
          const field = detail.field.replace(/^body\./, '');
          if (field === 'title' || field === 'meetingTime' || field === 'categoryId') {
            next[field] = detail.message;
          }
        }
        setFieldErrors(next);
      } else if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError('Something went wrong. Please try again.');
      }
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (mutation.isPending) return;

    const errors = validateMeetupForm({ title, meetingTime, categoryId, objective });
    setFormError(null);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    mutation.mutate({
      title: title.trim(),
      meetingTime: toVietnamIso(meetingTime),
      categoryId: Number(categoryId),
      objective,
    });
  }

  const submitting = mutation.isPending;

  return (
    <div className="mx-auto w-full max-w-md">
      <h1 className="mb-6 text-2xl font-bold text-gray-900">Create a meetup</h1>
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-6"
      >
        {formError ? (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {formError}
          </div>
        ) : null}
        <TextField
          id="title"
          label="Title"
          type="text"
          value={title}
          onChange={setTitle}
          error={fieldErrors.title}
          disabled={submitting}
        />
        <TextField
          id="meetingTime"
          label="Meeting date and time (Vietnam time)"
          type="datetime-local"
          value={meetingTime}
          onChange={setMeetingTime}
          error={fieldErrors.meetingTime}
          disabled={submitting}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="categoryId" className="text-sm font-medium text-gray-700">
            Category
          </label>
          <select
            id="categoryId"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            disabled={submitting || categories.isPending}
            aria-invalid={fieldErrors.categoryId ? true : undefined}
            className="rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100"
          >
            <option value="">{categories.isPending ? 'Loading…' : 'Choose a category'}</option>
            {(categories.data ?? []).map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          {categories.isError ? (
            <p role="alert" className="text-sm text-red-600">
              Could not load categories.{' '}
              <button type="button" onClick={() => categories.refetch()} className="underline">
                Retry
              </button>
            </p>
          ) : null}
          {fieldErrors.categoryId ? (
            <p role="alert" className="text-sm text-red-600">
              {fieldErrors.categoryId}
            </p>
          ) : null}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-gray-700">What matters most?</legend>
          {OBJECTIVES.map((value) => (
            <label key={value} className="flex items-center gap-2 text-sm text-gray-800">
              <input
                type="radio"
                name="objective"
                value={value}
                checked={objective === value}
                onChange={() => setObjective(value)}
                disabled={submitting}
              />
              {OBJECTIVE_LABELS[value]}
            </label>
          ))}
        </fieldset>
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
        >
          {submitting ? 'Creating…' : 'Create meetup'}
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
