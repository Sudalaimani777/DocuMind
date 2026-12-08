import { Router } from 'express';
import { signinSchema, signupSchema, updateProfileSchema } from '@documind/shared';
import { asyncErrorWrapper } from '../../core/middleware/asyncErrorWrapper.js';
import { authLimiter, uploadLimiter } from '../../core/middleware/rateLimiter.js';
import {
  uploadProfileMediaMiddleware,
  validateImageMagicBytes,
} from '../../core/middleware/profileMedia.middleware.js';
import { requireAuth } from '../../core/middleware/requireAuth.js';
import { validate } from '../../core/middleware/validate.js';
import type { AuthController } from './auth.controller.js';

/**
 * Mounts /api/v1/auth endpoints onto an Express Router.
 */
export function createAuthRouter(authController: AuthController): Router {
  const router = Router();

  router.post(
    '/signup',
    authLimiter,
    validate({ body: signupSchema }),
    asyncErrorWrapper((req, res, next) => authController.signup(req, res, next))
  );

  router.post(
    '/signin',
    authLimiter,
    validate({ body: signinSchema }),
    asyncErrorWrapper((req, res, next) => authController.signin(req, res, next))
  );

  router.post(
    '/signout',
    asyncErrorWrapper((req, res, next) => authController.signout(req, res, next))
  );

  router.get(
    '/me',
    requireAuth,
    asyncErrorWrapper((req, res, next) => authController.me(req, res, next))
  );

  router.patch(
    '/me',
    requireAuth,
    validate({ body: updateProfileSchema }),
    asyncErrorWrapper((req, res, next) => authController.updateMe(req, res, next))
  );

  router.delete(
    '/me',
    requireAuth,
    asyncErrorWrapper((req, res, next) => authController.deleteMe(req, res, next))
  );

  router.post(
    '/me/media',
    requireAuth,
    uploadLimiter,
    uploadProfileMediaMiddleware,
    validateImageMagicBytes,
    asyncErrorWrapper((req, res, next) => authController.uploadMedia(req, res, next))
  );

  router.post(
    '/refresh',
    asyncErrorWrapper((req, res, next) => authController.refresh(req, res, next))
  );

  return router;
}
