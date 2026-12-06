import { AppError } from './errorHandler.js';
import { verifyAccessToken } from '../modules/auth/utils/tokens.js';
import { User } from '../modules/auth/models/user.model.js';

export async function authenticate(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new AppError('Authentication required', 401));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new AppError('Authentication required', 401));
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      return next(new AppError('Invalid or expired access token', 401));
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      return next(new AppError('Account no longer exists', 401));
    }

    if (!user.isActive) {
      return next(new AppError('Account is deactivated', 403));
    }

    req.user = user.toSafeProfile();
    return next();
  } catch (error) {
    return next(error);
  }
}
