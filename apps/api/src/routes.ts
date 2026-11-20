import { Router } from 'express';
import { issueCsrfToken } from './middleware/csrf.js';

// Feature module routers are mounted here under /api/v1 as they are built.
export function apiRoutes({ isProduction }: { isProduction: boolean }): Router {
  const router = Router();
  router.get('/auth/csrf', issueCsrfToken(isProduction));
  return router;
}
