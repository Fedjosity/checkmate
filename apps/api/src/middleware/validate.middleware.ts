import { Request, Response, NextFunction } from 'express';
import { ZodTypeAny, ZodError } from 'zod';
import { error } from '../utils/response';

export const validateRequest = (schema: ZodTypeAny) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      req.body = await schema.parseAsync(req.body);
      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        return res.status(400).json(error(err.errors[0]?.message ?? 'Invalid request payload'));
      }
      return next(err);
    }
  };
};

/**
 * Validates req.query and stores the typed result on req.validatedQuery
 * (Express 5 exposes req.query as a read-only getter).
 */
export const validateQuery = (schema: ZodTypeAny) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      req.validatedQuery = await schema.parseAsync(req.query);
      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        return res.status(400).json(error(err.errors[0]?.message ?? 'Invalid query parameters'));
      }
      return next(err);
    }
  };
};

export const validateParams = (schema: ZodTypeAny) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      req.params = await schema.parseAsync(req.params);
      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        return res.status(400).json(error(err.errors[0]?.message ?? 'Invalid route parameters'));
      }
      return next(err);
    }
  };
};
