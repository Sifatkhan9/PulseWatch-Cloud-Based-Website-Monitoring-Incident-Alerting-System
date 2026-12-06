import { Router } from 'express';
import {
  adminCheck,
  changePassword,
  getMe,
  login,
  logout,
  logoutAll,
  refresh,
  register,
} from './auth.controller.js';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
} from './auth.validation.js';
import { validateBody } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { authRateLimiter } from '../../middleware/rateLimiter.js';
import { verifyRequestOrigin } from '../../middleware/originCheck.js';
import { USER_ROLES } from './models/user.model.js';

const router = Router();

router.post('/register', authRateLimiter, validateBody(registerSchema), register);
router.post('/login', authRateLimiter, validateBody(loginSchema), login);
router.post('/refresh', verifyRequestOrigin, refresh);
router.post('/logout', verifyRequestOrigin, logout);
router.post('/logout-all', authenticate, logoutAll);
router.get('/me', authenticate, getMe);
router.patch('/change-password', authenticate, validateBody(changePasswordSchema), changePassword);
router.get('/admin-check', authenticate, authorize(USER_ROLES.ADMIN), adminCheck);

export default router;
