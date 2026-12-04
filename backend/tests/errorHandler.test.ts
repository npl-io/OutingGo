import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { EngineError, type EngineErrorCode } from '../src/engine/errors';
import { AppError } from '../src/errors/AppError';
import { errorHandler } from '../src/middlewares/errorHandler';

interface MockResponseState {
  statusCode: number;
  body: unknown;
}

function createMockResponse(): { res: Response; state: MockResponseState } {
  const state: MockResponseState = { statusCode: 200, body: undefined };
  const res = {
    headersSent: false,
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      state.body = payload;
      return this;
    },
  };
  return { res: res as unknown as Response, state };
}

const mockReq = {} as unknown as Request;
const noop = (): void => { };

describe('errorHandler', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders an AppError as the error envelope', () => {
    const { res, state } = createMockResponse();

    errorHandler(new AppError('VALIDATION_ERROR', 422, 'bad input', [{ field: 'x' }]), mockReq, res, noop);

    expect(state.statusCode).toBe(422);
    expect(state.body).toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: 'bad input', details: [{ field: 'x' }] },
    });
  });

  it('turns an unknown error into a 500 INTERNAL_ERROR', () => {
    const { res, state } = createMockResponse();
    vi.spyOn(console, 'error').mockImplementation(() => { });

    errorHandler(new Error('boom'), mockReq, res, noop);

    expect(state.statusCode).toBe(500);
    expect(state.body).toMatchObject({
      error: { code: 'INTERNAL_ERROR', message: 'boom' },
    });
  });

  it('hides stack traces and internal messages in production', () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const { res, state } = createMockResponse();
      vi.spyOn(console, 'error').mockImplementation(() => { });

      errorHandler(new Error('boom'), mockReq, res, noop);

      expect(state.statusCode).toBe(500);
      expect(state.body).toEqual({
        error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      });
    } finally {
      if (previous === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = previous;
      }
    }
  });

  describe('EngineError mapping', () => {
    const cases: [EngineErrorCode, number, string][] = [
      ['INVALID_INPUT', 422, 'VALIDATION_ERROR'],
      ['MEMBER_OUT_OF_COVERAGE', 422, 'OUT_OF_COVERAGE'],
      ['NOT_ENOUGH_MEMBERS', 409, 'NOT_ENOUGH_MEMBERS'],
      ['GRAPH_NOT_LOADED', 503, 'GRAPH_NOT_LOADED'],
      ['INVALID_GRAPH_FILE', 500, 'INTERNAL_ERROR'],
    ];

    it.each(cases)('maps %s to %i %s', (engineCode, status, code) => {
      const { res, state } = createMockResponse();
      vi.spyOn(console, 'error').mockImplementation(() => { });

      errorHandler(new EngineError(engineCode, 'engine message'), mockReq, res, noop);

      expect(state.statusCode).toBe(status);
      expect(state.body).toMatchObject({ error: { code } });
    });

    it('keeps the member id for MEMBER_OUT_OF_COVERAGE', () => {
      const { res, state } = createMockResponse();

      errorHandler(
        new EngineError('MEMBER_OUT_OF_COVERAGE', 'too far', { memberId: 7 }),
        mockReq,
        res,
        noop,
      );

      expect(state.body).toMatchObject({ error: { details: { memberId: 7 } } });
    });

    it('reports the failing field for INVALID_INPUT', () => {
      const { res, state } = createMockResponse();

      errorHandler(new EngineError('INVALID_INPUT', 'bad topN', { field: 'topN' }), mockReq, res, noop);

      expect(state.body).toMatchObject({
        error: { details: [{ field: 'topN', message: 'bad topN' }] },
      });
    });

    it('does not leak the graph path or the real message of server-side errors', () => {
      const secret = 'C:\\srv\\data\\graph.bin';
      for (const engineCode of ['GRAPH_NOT_LOADED', 'INVALID_GRAPH_FILE'] as const) {
        const { res, state } = createMockResponse();
        const log = vi.spyOn(console, 'error').mockImplementation(() => { });

        errorHandler(new EngineError(engineCode, `Graph file not found at ${secret}`), mockReq, res, noop);

        expect(JSON.stringify(state.body)).not.toContain('graph.bin');
        expect(log).toHaveBeenCalled();
      }
    });
  });
});
