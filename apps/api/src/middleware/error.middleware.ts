import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';
import { error } from '../utils/response';
import { logger } from '../utils/logger';

export const errorHandler = (
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error('Application error', {
        statusCode: err.statusCode,
        message: err.message,
        method: req.method,
        path: req.path,
      });
    }
    return res.status(err.statusCode).json(error(err.message));
  }

  if (err instanceof ZodError) {
    return res.status(400).json(error(err.errors[0]?.message ?? 'Invalid request payload'));
  }

  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as SyntaxError & { status?: number }).status === 400
  ) {
    return res.status(400).json(error('Invalid JSON payload'));
  }

  logger.error('Unhandled server error', {
    message: err instanceof Error ? err.message : String(err),
    method: req.method,
    path: req.path,
  });

  return res.status(500).json(error('Internal Server Error'));
};
