process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_auth_test';
process.env.AUTH_RATE_LIMIT_MAX = '200';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';

const { env } = await import('../src/config/env.js');
const { createApp } = await import('../src/app.js');
const { User, USER_ROLES } = await import('../src/modules/auth/models/user.model.js');
const { RefreshSession } = await import('../src/modules/auth/models/refreshSession.model.js');
const { REFRESH_COOKIE_NAME } = await import('../src/modules/auth/utils/tokens.js');

const app = createApp();
const STRONG_PASSWORD = 'PulseWatch!2026';
const SECOND_PASSWORD = 'NewSecurePass#2026';

function extractRefreshCookie(res) {
  const cookies = res.headers['set-cookie'] || [];
  const match = cookies.find((c) => c.startsWith(`${REFRESH_COOKIE_NAME}=`));
  assert.ok(match, 'Expected Set-Cookie header for refresh token');
  return match;
}

describe('PulseWatch Phase 2 - Authentication & Authorization', () => {
  before(async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  });

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), RefreshSession.deleteMany({})]);
  });

  after(async () => {
    await Promise.all([User.deleteMany({}), RefreshSession.deleteMany({})]);
    await mongoose.disconnect();
  });

  describe('Registration', () => {
    it('registers a valid user, hashes password & refresh token, and sets HttpOnly cookie', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          name: 'Alex Morgan',
          email: '  Alex.Morgan@Example.COM ',
          password: STRONG_PASSWORD,
        })
        .expect(201);

      assert.equal(res.body.success, true);
      assert.equal(res.body.data.user.email, 'alex.morgan@example.com');
      assert.equal(res.body.data.user.role, USER_ROLES.USER);
      assert.equal(res.body.data.user.passwordHash, undefined);
      assert.ok(res.body.data.accessToken);

      const cookie = extractRefreshCookie(res);
      assert.match(cookie, /HttpOnly/i);
      assert.match(cookie, /Path=\/api\/v1\/auth/i);

      const dbUser = await User.findOne({ email: 'alex.morgan@example.com' }).select('+passwordHash');
      assert.ok(dbUser);
      assert.notEqual(dbUser.passwordHash, STRONG_PASSWORD);
      assert.ok(dbUser.passwordHash.startsWith('$2'));

      const sessions = await RefreshSession.find({ userId: dbUser._id });
      assert.equal(sessions.length, 1);
      const rawCookieToken = cookie.split(';')[0].split('=')[1];
      assert.notEqual(sessions[0].tokenHash, rawCookieToken);
    });

    it('prevents duplicate email registration (case-insensitive)', async () => {
      await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'User One', email: 'dup@example.com', password: STRONG_PASSWORD })
        .expect(201);

      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'User Two', email: 'DUP@EXAMPLE.COM', password: STRONG_PASSWORD })
        .expect(409);

      assert.equal(res.body.success, false);
    });

    it('rejects invalid email, weak password, and missing fields', async () => {
      await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'Bad Email', email: 'not-an-email', password: STRONG_PASSWORD })
        .expect(400);

      await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'Weak Pass', email: 'weak@example.com', password: 'password' })
        .expect(400);

      await request(app)
        .post('/api/v1/auth/register')
        .send({ email: 'missing@example.com' })
        .expect(400);
    });

    it('ignores submitted admin role during public registration', async () => {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .send({
          name: 'Escalation Attempt',
          email: 'escalate@example.com',
          password: STRONG_PASSWORD,
          role: 'admin',
        })
        .expect(201);

      assert.equal(res.body.data.user.role, USER_ROLES.USER);
    });
  });

  describe('Login', () => {
    it('logs in valid user and rejects wrong password, unknown email, and inactive account', async () => {
      await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'Jane Doe', email: 'jane@example.com', password: STRONG_PASSWORD })
        .expect(201);

      const loginOk = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'JANE@example.com', password: STRONG_PASSWORD })
        .expect(200);

      assert.equal(loginOk.body.success, true);
      assert.ok(loginOk.body.data.accessToken);
      extractRefreshCookie(loginOk);

      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'jane@example.com', password: 'WrongPassword!1' })
        .expect(401);

      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'unknown@example.com', password: STRONG_PASSWORD })
        .expect(401);

      await User.updateOne({ email: 'jane@example.com' }, { $set: { isActive: false } });

      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'jane@example.com', password: STRONG_PASSWORD })
        .expect(403);
    });
  });

  describe('Authorization & RBAC', () => {
    it('enforces authentication, expiration, and role-based access control', async () => {
      await request(app).get('/api/v1/auth/me').expect(401);

      const reg = await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'Normal User', email: 'user@example.com', password: STRONG_PASSWORD })
        .expect(201);

      const accessToken = reg.body.data.accessToken;
      const userId = reg.body.data.user.id;

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      assert.equal(meRes.body.data.user.email, 'user@example.com');
      assert.equal(meRes.body.data.user.passwordHash, undefined);

      // Expired access token must be rejected
      const expiredToken = jwt.sign(
        { sub: userId, role: USER_ROLES.USER, type: 'access' },
        env.JWT_ACCESS_SECRET,
        { expiresIn: -10 }
      );

      await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`)
        .expect(401);

      // Normal user attempting admin-only endpoint -> 403
      await request(app)
        .get('/api/v1/auth/admin-check')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);

      // Promote user to admin directly in DB and verify access
      await User.updateOne({ _id: userId }, { $set: { role: USER_ROLES.ADMIN } });

      const adminLogin = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'user@example.com', password: STRONG_PASSWORD })
        .expect(200);

      await request(app)
        .get('/api/v1/auth/admin-check')
        .set('Authorization', `Bearer ${adminLogin.body.data.accessToken}`)
        .expect(200);
    });
  });

  describe('Refresh Rotation, Reuse Detection, Logout & Password Update', () => {
    it('rotates refresh tokens, blocks cross-origin CSRF, and revokes family on token reuse', async () => {
      const reg = await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'Rotation User', email: 'rotate@example.com', password: STRONG_PASSWORD })
        .expect(201);

      const firstCookie = extractRefreshCookie(reg).split(';')[0];

      // Cross-origin CSRF attempt must be rejected
      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'https://evil.example.com')
        .set('Cookie', firstCookie)
        .expect(403);

      // Legitimate rotation succeeds
      const rotated = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', env.FRONTEND_URL)
        .set('Cookie', firstCookie)
        .expect(200);

      assert.ok(rotated.body.data.accessToken);
      const secondCookie = extractRefreshCookie(rotated).split(';')[0];
      assert.notEqual(secondCookie, firstCookie);

      // Reusing the already-rotated first refresh token triggers reuse detection -> 401
      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', env.FRONTEND_URL)
        .set('Cookie', firstCookie)
        .expect(401);

      // Because reuse revoked the entire family, even the second token is now invalid -> 401
      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', env.FRONTEND_URL)
        .set('Cookie', secondCookie)
        .expect(401);
    });

    it('revokes session on logout and revokes all sessions on logout-all', async () => {
      const reg = await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'Logout User', email: 'logout@example.com', password: STRONG_PASSWORD })
        .expect(201);

      const session1Cookie = extractRefreshCookie(reg).split(';')[0];

      // Single session logout
      await request(app)
        .post('/api/v1/auth/logout')
        .set('Origin', env.FRONTEND_URL)
        .set('Cookie', session1Cookie)
        .expect(200);

      // Logged-out refresh token cannot be reused
      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', env.FRONTEND_URL)
        .set('Cookie', session1Cookie)
        .expect(401);

      // Create two new sessions and revoke all
      const loginA = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'logout@example.com', password: STRONG_PASSWORD })
        .expect(200);
      const loginB = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'logout@example.com', password: STRONG_PASSWORD })
        .expect(200);

      const cookieA = extractRefreshCookie(loginA).split(';')[0];
      const cookieB = extractRefreshCookie(loginB).split(';')[0];

      const logoutAllRes = await request(app)
        .post('/api/v1/auth/logout-all')
        .set('Authorization', `Bearer ${loginA.body.data.accessToken}`)
        .expect(200);

      assert.equal(logoutAllRes.body.data.revokedCount, 2);

      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', env.FRONTEND_URL)
        .set('Cookie', cookieA)
        .expect(401);

      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', env.FRONTEND_URL)
        .set('Cookie', cookieB)
        .expect(401);
    });

    it('verifies current password, updates hash, and revokes all sessions on password change', async () => {
      const reg = await request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'Pass Change', email: 'pass@example.com', password: STRONG_PASSWORD })
        .expect(201);

      const cookie = extractRefreshCookie(reg).split(';')[0];
      const token = reg.body.data.accessToken;

      // Wrong current password -> 401
      await request(app)
        .patch('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: 'WrongPassword!1', newPassword: SECOND_PASSWORD })
        .expect(401);

      // Valid password change -> 200 & revokes sessions
      await request(app)
        .patch('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${token}`)
        .send({ currentPassword: STRONG_PASSWORD, newPassword: SECOND_PASSWORD })
        .expect(200);

      // Existing refresh session is now revoked
      await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', env.FRONTEND_URL)
        .set('Cookie', cookie)
        .expect(401);

      // Old password no longer works
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'pass@example.com', password: STRONG_PASSWORD })
        .expect(401);

      // New password works
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'pass@example.com', password: SECOND_PASSWORD })
        .expect(200);
    });
  });
});
