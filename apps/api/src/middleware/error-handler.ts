import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError } from '../lib/errors.js';

function errorContext(req: Parameters<ErrorRequestHandler>[1]) {
  return {
    requestId: req.requestId,
    method: req.method,
    path: req.originalUrl,
    userId: req.user?.id,
  };
}

// What express.json() rejects before any route runs. Other statuses it can
// raise are server faults and stay a 500.
const BODY_ERRORS: Partial<Record<number, { code: string; message: string }>> = {
  400: { code: 'MALFORMED_BODY', message: 'Request body could not be parsed' },
  413: { code: 'BODY_TOO_LARGE', message: 'Request body is too large' },
  415: { code: 'UNSUPPORTED_BODY', message: 'Request body encoding is not supported' },
};

function bodyError(err: unknown) {
  // `expose` is how body-parser marks an error as the client's fault. Its
  // `type` is no use for that: corrupt compressed bodies arrive without one.
  if (!(err instanceof Error) || !('expose' in err) || !('status' in err)) return undefined;
  if (err.expose !== true || typeof err.status !== 'number') return undefined;
  const response = BODY_ERRORS[err.status];
  return response && { ...response, status: err.status };
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof ZodError) {
    logger.warn({ ...errorContext(req), issues: err.issues }, 'Request validation failed');
    res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: err.issues,
        requestId: req.requestId,
      },
    });
    return;
  }

  if (err instanceof AppError) {
    // Operational errors (404, 409, 403...) are expected traffic, not
    // incidents — logged at warn with full context so they're still
    // searchable/graphable, but they don't page anyone the way an
    // unhandled 500 below does.
    logger.warn({ ...errorContext(req), code: err.code, statusCode: err.statusCode }, err.message);
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        requestId: req.requestId,
      },
    });
    return;
  }

  const unreadable = bodyError(err);
  if (unreadable) {
    // Neither the log nor the reply may use err itself: its message and `body`
    // quote the request, which on /auth/login can include a password.
    const { status, code, message } = unreadable;
    logger.warn({ ...errorContext(req), code, statusCode: status }, message);
    res.status(status).json({ error: { code, message, requestId: req.requestId } });
    return;
  }

  logger.error({ ...errorContext(req), err }, 'Unhandled error');

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      requestId: req.requestId,
    },
  });
};
