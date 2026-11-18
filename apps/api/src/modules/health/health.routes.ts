import { Router } from 'express';
import { createHealthController, type HealthChecks } from './health.controller.js';

export function healthRoutes(checks: HealthChecks): Router {
  const controller = createHealthController(checks);
  return Router().get('/health', controller.live).get('/ready', controller.ready);
}
