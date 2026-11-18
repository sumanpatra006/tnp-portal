import type { RequestHandler } from 'express';
import { AppError } from '../utils/AppError.js';

export const notFound: RequestHandler = (req) => {
  throw new AppError('NOT_FOUND', 404, `Route ${req.method} ${req.path} not found`);
};
