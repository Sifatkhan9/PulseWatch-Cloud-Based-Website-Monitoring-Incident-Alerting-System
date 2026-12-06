import { AppError } from '../../middleware/errorHandler.js';
import { User, USER_ROLES } from './models/user.model.js';
import { RefreshSession } from './models/refreshSession.model.js';
import { hashPassword, verifyPassword } from './utils/password.js';
import {
  generateFamilyId,
  getRefreshTokenExpiresAt,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from './utils/tokens.js';

async function issueSessionTokens(user, metadata, existingFamilyId = null) {
  const familyId = existingFamilyId || generateFamilyId();
  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user, familyId);
  const tokenHash = hashToken(refreshToken);

  const session = await RefreshSession.create({
    userId: user._id,
    tokenHash,
    familyId,
    expiresAt: getRefreshTokenExpiresAt(),
    userAgent: metadata.userAgent || '',
    ipAddress: metadata.ipAddress || '',
  });

  return {
    session,
    accessToken,
    refreshToken,
  };
}

export async function registerUser({ name, email, password }, metadata) {
  const normalizedEmail = email.trim().toLowerCase();

  const existingUser = await User.findOne({ email: normalizedEmail }).lean();
  if (existingUser) {
    throw new AppError('An account with this email already exists', 409);
  }

  const passwordHash = await hashPassword(password);

  let user;
  try {
    // Public registration always assigns the standard "user" role.
    user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: USER_ROLES.USER,
      isActive: true,
      emailVerified: false,
    });
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError('An account with this email already exists', 409);
    }
    throw error;
  }

  const { accessToken, refreshToken } = await issueSessionTokens(user, metadata);

  return {
    user: user.toSafeProfile(),
    accessToken,
    refreshToken,
  };
}

export async function loginUser({ email, password }, metadata) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  const isValidPassword = await verifyPassword(password, user.passwordHash);
  if (!isValidPassword) {
    throw new AppError('Invalid email or password', 401);
  }

  if (!user.isActive) {
    throw new AppError('Your account has been deactivated', 403);
  }

  const { accessToken, refreshToken } = await issueSessionTokens(user, metadata);

  return {
    user: user.toSafeProfile(),
    accessToken,
    refreshToken,
  };
}

export async function refreshUserSession(rawRefreshToken, metadata) {
  if (!rawRefreshToken) {
    throw new AppError('Refresh token is missing', 401);
  }

  let payload;
  try {
    payload = verifyRefreshToken(rawRefreshToken);
  } catch {
    throw new AppError('Invalid or expired refresh token', 401);
  }

  const tokenHash = hashToken(rawRefreshToken);
  const existingSession = await RefreshSession.findOne({ tokenHash });

  if (!existingSession) {
    // Valid signature but unknown session record: revoke the entire family as a precaution.
    await RefreshSession.updateMany(
      { familyId: payload.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError('Session not found or already revoked', 401);
  }

  if (existingSession.revokedAt) {
    // Refresh token reuse detected: revoke every active session in this token family.
    await RefreshSession.updateMany(
      { familyId: existingSession.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError('Refresh token reuse detected. Session has been revoked.', 401);
  }

  if (existingSession.expiresAt <= new Date()) {
    existingSession.revokedAt = new Date();
    await existingSession.save();
    throw new AppError('Refresh token has expired', 401);
  }

  const user = await User.findById(existingSession.userId);
  if (!user) {
    existingSession.revokedAt = new Date();
    await existingSession.save();
    throw new AppError('Account no longer exists', 401);
  }

  if (!user.isActive) {
    await RefreshSession.updateMany(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
    throw new AppError('Your account has been deactivated', 403);
  }

  const { session: nextSession, accessToken, refreshToken } = await issueSessionTokens(
    user,
    metadata,
    existingSession.familyId
  );

  existingSession.revokedAt = new Date();
  existingSession.replacedBySessionId = nextSession._id;
  await existingSession.save();

  return {
    user: user.toSafeProfile(),
    accessToken,
    refreshToken,
  };
}

export async function logoutSession(rawRefreshToken) {
  if (!rawRefreshToken) return;

  const tokenHash = hashToken(rawRefreshToken);
  await RefreshSession.updateOne(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

export async function logoutAllSessions(userId) {
  const result = await RefreshSession.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  return { revokedCount: result.modifiedCount || 0 };
}

export async function changeUserPassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError('Account no longer exists', 401);
  }

  const isCurrentValid = await verifyPassword(currentPassword, user.passwordHash);
  if (!isCurrentValid) {
    throw new AppError('Current password is incorrect', 401);
  }

  user.passwordHash = await hashPassword(newPassword);
  await user.save();

  // Revoke all active refresh sessions so every device must authenticate with the new password.
  await RefreshSession.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}
