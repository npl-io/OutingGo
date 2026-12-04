import { EngineError } from '../engine/errors';
import { AppError } from './AppError';

const GENERIC_MESSAGE = 'Internal server error';

/**
 * Converts an engine error to the AppError the API returns. Messages of
 * server-side failures are logged here and replaced by generic text, because
 * they can contain file paths.
 */
export function mapEngineError(error: EngineError): AppError {
  switch (error.code) {
    case 'INVALID_INPUT': {
      const field = (error.details as { field?: unknown } | undefined)?.field;
      return new AppError('VALIDATION_ERROR', 422, 'Invalid input', [
        { field: typeof field === 'string' ? field : 'unknown', message: error.message },
      ]);
    }
    case 'MEMBER_OUT_OF_COVERAGE':
      return new AppError('OUT_OF_COVERAGE', 422, error.message, error.details);
    case 'NOT_ENOUGH_MEMBERS':
      return new AppError('NOT_ENOUGH_MEMBERS', 409, error.message, error.details);
    case 'GRAPH_NOT_LOADED':
      console.error('Engine error:', error.message);
      return new AppError('GRAPH_NOT_LOADED', 503, 'Routing service is not available');
    case 'INVALID_GRAPH_FILE':
    default:
      console.error('Engine error:', error.message);
      return new AppError('INTERNAL_ERROR', 500, GENERIC_MESSAGE);
  }
}
