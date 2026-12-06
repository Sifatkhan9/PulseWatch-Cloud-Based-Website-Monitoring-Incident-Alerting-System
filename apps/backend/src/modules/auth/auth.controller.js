import { sendResponse } from '../../utils/apiResponse.js';
import {
  changeUserPassword,
  loginUser,
  logoutAllSessions,
  logoutSession,
  refreshUserSession,
  registerUser,
} from './auth.service.js';
import {
  getClearRefreshCookieOptions,
  getRefreshCookieOptions,
  REFRESH_COOKIE_NAME,
} from './utils/tokens.js';

function getSessionMetadata(req) {
  return {
    userAgent: String(req.headers['user-agent'] || '').slice(0, 512),
    ipAddress: String(req.ip || req.socket?.remoteAddress || '').slice(0, 128),
  };
}

export async function register(req, res, next) {
  try {
    const result = await registerUser(req.body, getSessionMetadata(req));

    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());

    return sendResponse(res, {
      statusCode: 201,
      success: true,
      message: 'Account created successfully',
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function login(req, res, next) {
  try {
    const result = await loginUser(req.body, getSessionMetadata(req));

    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Logged in successfully',
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  } catch (error) {
    return next(error);
  }
}

export async function refresh(req, res, next) {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    const result = await refreshUserSession(rawRefreshToken, getSessionMetadata(req));

    res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, getRefreshCookieOptions());

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Session refreshed successfully',
      data: {
        user: result.user,
        accessToken: result.accessToken,
      },
    });
  } catch (error) {
    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());
    return next(error);
  }
}

export async function logout(req, res, next) {
  try {
    const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
    await logoutSession(rawRefreshToken);

    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Logged out successfully',
      data: {},
    });
  } catch (error) {
    return next(error);
  }
}

export async function logoutAll(req, res, next) {
  try {
    const result = await logoutAllSessions(req.user.id);

    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'All sessions revoked successfully',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

export async function getMe(req, res) {
  return sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Authenticated user profile retrieved',
    data: {
      user: req.user,
    },
  });
}

export async function changePassword(req, res, next) {
  try {
    await changeUserPassword(req.user.id, req.body);

    res.clearCookie(REFRESH_COOKIE_NAME, getClearRefreshCookieOptions());

    return sendResponse(res, {
      statusCode: 200,
      success: true,
      message: 'Password updated successfully. Please log in again.',
      data: {},
    });
  } catch (error) {
    return next(error);
  }
}

export async function adminCheck(req, res) {
  return sendResponse(res, {
    statusCode: 200,
    success: true,
    message: 'Admin access verified',
    data: {
      user: req.user,
    },
  });
}
