import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import './helpers/setupTestEnv';
import {
  callApi,
  setupMatrixContext,
  teardownMatrixContext,
  type HttpMethod,
  type MatrixContext,
} from './helpers/permissionFixtures';

const API = '/api/v1';

describe('permission matrix integration', () => {
  let ctx: MatrixContext;

  beforeAll(async () => {
    ctx = await setupMatrixContext();
  });

  afterAll(async () => {
    await teardownMatrixContext();
  });

  describe('unauthenticated access (no token) -> 401 on every protected route', () => {
    const protectedRoutes: [HttpMethod, string][] = [
      ['get', `${API}/auth/me`],
      ['get', `${API}/categories`],
      ['get', `${API}/venues/districts`],
      ['get', `${API}/venues`],
      ['get', `${API}/venues/1`],
      ['post', `${API}/meetups`],
      ['get', `${API}/meetups`],
      ['post', `${API}/meetups/join`],
      ['get', `${API}/meetups/1`],
      ['patch', `${API}/meetups/1`],
      ['delete', `${API}/meetups/1/members/me`],
      ['delete', `${API}/meetups/1/members/2`],
      ['put', `${API}/meetups/1/me/location`],
      ['post', `${API}/meetups/1/recommend`],
      ['get', `${API}/meetups/1/candidates`],
      ['put', `${API}/meetups/1/vote`],
      ['get', `${API}/meetups/1/results`],
      ['post', `${API}/meetups/1/confirm`],
      ['post', `${API}/meetups/1/cancel`],
      ['post', `${API}/meetups/1/complete`],
      ['post', `${API}/meetups/1/reviews`],
    ];

    it.each(protectedRoutes)('%s %s rejects anonymous with 401', async (method, path) => {
      const res = await callApi(method, path, ctx.tokens.anonymous);
      expect(res.status).toBe(401);
      expect((res.body as { error: { code: string } }).error.code).toBe('UNAUTHENTICATED');
    });
  });
});