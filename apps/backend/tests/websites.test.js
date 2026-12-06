process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_websites_test';
process.env.AUTH_RATE_LIMIT_MAX = '500';

import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

const { env } = await import('../src/config/env.js');
const { createApp } = await import('../src/app.js');
const { User } = await import('../src/modules/auth/models/user.model.js');
const { RefreshSession } = await import('../src/modules/auth/models/refreshSession.model.js');
const { Website } = await import('../src/modules/websites/website.model.js');

const app = createApp();
const STRONG_PASSWORD = 'PulseWatch!2026';

async function registerAndGetToken(name, email) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name, email, password: STRONG_PASSWORD })
    .expect(201);
  return {
    token: res.body.data.accessToken,
    user: res.body.data.user,
  };
}

describe('PulseWatch Phase 3 - Website Management & SSRF Protection', () => {
  let userA;
  let userB;

  before(async () => {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
    ]);

    userA = await registerAndGetToken('Alice Owner', 'alice@example.com');
    userB = await registerAndGetToken('Bob Other', 'bob@example.com');
  });

  after(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  describe('Website Creation, Validation & SSRF Defense', () => {
    it('creates a valid website with defaults and prevents duplicate normalized URL for same user', async () => {
      const created = await request(app)
        .post('/api/v1/websites')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({
          name: 'My Online Store',
          url: 'https://Example.COM/',
          monitoringInterval: 60,
          timeout: 10000,
          checkType: 'HTTP',
        })
        .expect(201);

      assert.equal(created.body.success, true);
      const site = created.body.data.website;
      assert.equal(site.name, 'My Online Store');
      assert.equal(site.url, 'https://example.com');
      assert.equal(site.monitoringInterval, 60);
      assert.equal(site.timeout, 10000);
      assert.equal(site.isActive, true);
      assert.equal(site.currentStatus, 'UNKNOWN');
      assert.equal(site.checkType, 'HTTP');
      assert.deepEqual(site.expectedStatusCodes, [200]);

      // Duplicate normalized URL for same user -> 409
      await request(app)
        .post('/api/v1/websites')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({
          name: 'Duplicate Store',
          url: 'https://example.com',
        })
        .expect(409);

      // Different user monitoring the same public website -> 201 allowed
      await request(app)
        .post('/api/v1/websites')
        .set('Authorization', `Bearer ${userB.token}`)
        .send({
          name: 'Bob Monitoring Example',
          url: 'https://example.com',
        })
        .expect(201);
    });

    it('rejects missing name, malformed URLs, unsupported protocols, invalid intervals/timeouts, and SSRF targets', async () => {
      const invalidPayloads = [
        { url: 'https://example.com' },
        { name: 'Bad URL', url: 'not-a-valid-url' },
        { name: 'FTP Protocol', url: 'ftp://example.com/file' },
        { name: 'File Protocol', url: 'file:///etc/passwd' },
        { name: 'Invalid Interval', url: 'https://example.com', monitoringInterval: 45 },
        { name: 'Timeout Too Small', url: 'https://example.com', timeout: 500 },
        { name: 'Timeout Too Large', url: 'https://example.com', timeout: 90000 },
        { name: 'Embedded Creds', url: 'https://user:pass@example.com' },
        // SSRF targets
        { name: 'Localhost', url: 'http://localhost:5000' },
        { name: 'Loopback IPv4', url: 'http://127.0.0.1:6379' },
        { name: 'Private 10.x', url: 'http://10.0.0.1/admin' },
        { name: 'Private 172.16.x', url: 'http://172.16.0.5/' },
        { name: 'Private 192.168.x', url: 'http://192.168.1.1/' },
        { name: 'AWS Metadata', url: 'http://169.254.169.254/latest/meta-data/' },
        { name: 'GCP Metadata', url: 'http://metadata.google.internal/computeMetadata/v1/' },
        { name: 'IPv6 Loopback', url: 'http://[::1]:5000/' },
        { name: 'IPv6 Unique Local', url: 'http://[fd00::1]/' },
        { name: 'IPv4-Mapped IPv6', url: 'http://[::ffff:127.0.0.1]/' },
        { name: 'Internal Hostname', url: 'http://redis:6379' },
      ];

      for (const payload of invalidPayloads) {
        const res = await request(app)
          .post('/api/v1/websites')
          .set('Authorization', `Bearer ${userA.token}`)
          .send(payload)
          .expect(400);

        assert.equal(res.body.success, false);
      }
    });
  });

  describe('Listing, Search, Filtering, Pagination & Statistics', () => {
    it('returns only owned websites with search, filters, pagination, and accurate stats', async () => {
      const site1 = await request(app)
        .post('/api/v1/websites')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ name: 'Alpha Marketing', url: 'https://alpha.example.com' })
        .expect(201);

      await request(app)
        .post('/api/v1/websites')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ name: 'Beta API', url: 'https://api.beta.example.org', checkType: 'API' })
        .expect(201);

      await request(app)
        .post('/api/v1/websites')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ name: 'Gamma Docs', url: 'https://docs.gamma.example.net' })
        .expect(201);

      // User B website should never appear in User A's list or stats
      await request(app)
        .post('/api/v1/websites')
        .set('Authorization', `Bearer ${userB.token}`)
        .send({ name: 'Bob Private Site', url: 'https://bob-only.example.com' })
        .expect(201);

      // Pause site1
      await request(app)
        .patch(`/api/v1/websites/${site1.body.data.website.id}/pause`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      // Pagination: limit 2
      const page1 = await request(app)
        .get('/api/v1/websites?page=1&limit=2')
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      assert.equal(page1.body.data.items.length, 2);
      assert.equal(page1.body.data.pagination.total, 3);
      assert.equal(page1.body.data.pagination.totalPages, 2);
      assert.equal(page1.body.data.pagination.hasNextPage, true);

      // Search by name & URL
      const searchRes = await request(app)
        .get('/api/v1/websites?search=beta.example.org')
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      assert.equal(searchRes.body.data.items.length, 1);
      assert.equal(searchRes.body.data.items[0].name, 'Beta API');

      // Filter paused
      const pausedRes = await request(app)
        .get('/api/v1/websites?active=paused')
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      assert.equal(pausedRes.body.data.items.length, 1);
      assert.equal(pausedRes.body.data.items[0].isActive, false);

      // Filter by status UNKNOWN
      const unknownRes = await request(app)
        .get('/api/v1/websites?status=UNKNOWN')
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      assert.equal(unknownRes.body.data.items.length, 3);

      // Stats
      const statsRes = await request(app)
        .get('/api/v1/websites/stats')
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      assert.deepEqual(statsRes.body.data.stats, {
        total: 3,
        active: 2,
        paused: 1,
        up: 0,
        down: 0,
        unknown: 3,
      });
    });
  });

  describe('Ownership Enforcement & Full CRUD Lifecycle', () => {
    it('blocks unauthenticated and cross-user access, and supports edit, pause, resume, delete', async () => {
      // Unauthenticated -> 401
      await request(app).get('/api/v1/websites').expect(401);
      await request(app).get('/api/v1/websites/stats').expect(401);
      await request(app)
        .post('/api/v1/websites')
        .send({ name: 'No Auth', url: 'https://example.com' })
        .expect(401);

      const created = await request(app)
        .post('/api/v1/websites')
        .set('Authorization', `Bearer ${userA.token}`)
        .send({ name: 'Primary App', url: 'https://app.example.com' })
        .expect(201);

      const siteId = created.body.data.website.id;

      // Cross-user access attempts by User B -> 404
      await request(app)
        .get(`/api/v1/websites/${siteId}`)
        .set('Authorization', `Bearer ${userB.token}`)
        .expect(404);

      await request(app)
        .patch(`/api/v1/websites/${siteId}`)
        .set('Authorization', `Bearer ${userB.token}`)
        .send({ name: 'Hijacked' })
        .expect(404);

      await request(app)
        .patch(`/api/v1/websites/${siteId}/pause`)
        .set('Authorization', `Bearer ${userB.token}`)
        .expect(404);

      await request(app)
        .delete(`/api/v1/websites/${siteId}`)
        .set('Authorization', `Bearer ${userB.token}`)
        .expect(404);

      // Owner GET single
      const fetched = await request(app)
        .get(`/api/v1/websites/${siteId}`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);
      assert.equal(fetched.body.data.website.name, 'Primary App');

      // Owner UPDATE
      const updated = await request(app)
        .patch(`/api/v1/websites/${siteId}`)
        .set('Authorization', `Bearer ${userA.token}`)
        .send({
          name: 'Primary App v2',
          url: 'https://v2.example.com',
          monitoringInterval: 120,
          timeout: 15000,
          expectedStatusCodes: [200, 204],
        })
        .expect(200);

      assert.equal(updated.body.data.website.name, 'Primary App v2');
      assert.equal(updated.body.data.website.url, 'https://v2.example.com');
      assert.equal(updated.body.data.website.monitoringInterval, 120);
      assert.equal(updated.body.data.website.timeout, 15000);
      assert.deepEqual(updated.body.data.website.expectedStatusCodes, [200, 204]);

      // Owner PAUSE & RESUME
      const paused = await request(app)
        .patch(`/api/v1/websites/${siteId}/pause`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);
      assert.equal(paused.body.data.website.isActive, false);

      const resumed = await request(app)
        .patch(`/api/v1/websites/${siteId}/resume`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);
      assert.equal(resumed.body.data.website.isActive, true);

      // Owner DELETE
      await request(app)
        .delete(`/api/v1/websites/${siteId}`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      await request(app)
        .get(`/api/v1/websites/${siteId}`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(404);
    });
  });
});
