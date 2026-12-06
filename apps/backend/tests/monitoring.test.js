process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/pulsewatch_monitoring_test';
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
const { MonitoringCheck, MONITORING_ERROR_TYPES } = await import(
  '../src/modules/monitoring/monitoring.model.js'
);
const { performHealthCheck } = await import(
  '../src/modules/monitoring/services/health-check.service.js'
);

const app = createApp();
const STRONG_PASSWORD = 'PulseWatch!2026';
const PUBLIC_DNS_STUB = async () => [{ address: '93.184.216.34', family: 4 }];

async function registerUser(name, email) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ name, email, password: STRONG_PASSWORD })
    .expect(201);
  return {
    token: res.body.data.accessToken,
    user: res.body.data.user,
  };
}

async function createSiteDoc(userId, overrides = {}) {
  return Website.create({
    userId,
    name: overrides.name || 'Example Monitor',
    url: overrides.url || 'https://example.com',
    normalizedUrl: (overrides.url || 'https://example.com').toLowerCase(),
    monitoringInterval: 60,
    timeout: overrides.timeout || 5000,
    isActive: overrides.isActive !== undefined ? overrides.isActive : true,
    currentStatus: 'UNKNOWN',
    checkType: 'HTTP',
    expectedStatusCodes: overrides.expectedStatusCodes || [200],
  });
}

describe('PulseWatch Phase 4 - Automated Website Health Check Engine', () => {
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
      MonitoringCheck.deleteMany({}),
    ]);

    userA = await registerUser('Alice SRE', 'alice.sre@example.com');
    userB = await registerUser('Bob Other', 'bob.sre@example.com');
  });

  after(async () => {
    await Promise.all([
      User.deleteMany({}),
      RefreshSession.deleteMany({}),
      Website.deleteMany({}),
      MonitoringCheck.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  describe('HTTP Status Classification & Persistence', () => {
    it('classifies 200 and custom expected status codes as UP and updates website', async () => {
      const site200 = await createSiteDoc(userA.user.id, {
        name: 'OK Site',
        url: 'https://ok.example.com',
      });

      const res200 = await performHealthCheck(site200, {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async (dest) => {
          assert.equal(dest.address, '93.184.216.34');
          return { statusCode: 200, headers: { 'content-type': 'text/html' } };
        },
      });

      assert.equal(res200.status, 'UP');
      assert.equal(res200.statusCode, 200);
      assert.equal(res200.errorType, null);
      assert.ok(res200.responseTime >= 0);

      const refreshedSite = await Website.findById(site200._id);
      assert.equal(refreshedSite.currentStatus, 'UP');
      assert.equal(refreshedSite.lastStatusCode, 200);
      assert.equal(refreshedSite.lastError, null);
      assert.ok(refreshedSite.lastCheckedAt instanceof Date);

      // Custom expected status code (204)
      const siteCustom = await createSiteDoc(userA.user.id, {
        name: 'Custom 204 API',
        url: 'https://custom.example.com/health',
        expectedStatusCodes: [204],
      });

      const res204 = await performHealthCheck(siteCustom, {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async () => ({ statusCode: 204, headers: {} }),
      });

      assert.equal(res204.status, 'UP');
      assert.equal(res204.statusCode, 204);
    });

    it('records 404, 500, and unexpected status codes as DOWN while preserving actual statusCode', async () => {
      for (const code of [404, 500, 201]) {
        const site = await createSiteDoc(userA.user.id, {
          name: `Status ${code}`,
          url: `https://status-${code}.example.com`,
          expectedStatusCodes: [200],
        });

        const result = await performHealthCheck(site, {
          dnsLookup: PUBLIC_DNS_STUB,
          requestExecutor: async () => ({ statusCode: code, headers: {} }),
        });

        assert.equal(result.status, 'DOWN');
        assert.equal(result.statusCode, code);
        assert.equal(result.errorType, MONITORING_ERROR_TYPES.HTTP_ERROR);
      }
    });
  });

  describe('Network Failures & Timeout Classification', () => {
    it('classifies DNS, connection refused, TLS, and AbortController timeout failures', async () => {
      // DNS error
      const dnsSite = await createSiteDoc(userA.user.id, { url: 'https://missing.example.com' });
      const dnsRes = await performHealthCheck(dnsSite, {
        dnsLookup: async () => {
          const err = new Error('getaddrinfo ENOTFOUND');
          err.code = 'ENOTFOUND';
          throw err;
        },
      });
      assert.equal(dnsRes.status, 'DOWN');
      assert.equal(dnsRes.errorType, MONITORING_ERROR_TYPES.DNS_ERROR);

      // Connection refused
      const connSite = await createSiteDoc(userA.user.id, { url: 'https://refused.example.com' });
      const connRes = await performHealthCheck(connSite, {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async () => {
          const err = new Error('connect ECONNREFUSED');
          err.code = 'ECONNREFUSED';
          throw err;
        },
      });
      assert.equal(connRes.status, 'DOWN');
      assert.equal(connRes.errorType, MONITORING_ERROR_TYPES.CONNECTION_ERROR);

      // TLS failure
      const tlsSite = await createSiteDoc(userA.user.id, { url: 'https://expired-tls.example.com' });
      const tlsRes = await performHealthCheck(tlsSite, {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async () => {
          const err = new Error('certificate has expired');
          err.code = 'CERT_HAS_EXPIRED';
          throw err;
        },
      });
      assert.equal(tlsRes.status, 'DOWN');
      assert.equal(tlsRes.errorType, MONITORING_ERROR_TYPES.TLS_ERROR);

      // Timeout via AbortController
      const timeoutSite = await createSiteDoc(userA.user.id, {
        url: 'https://slow.example.com',
        timeout: 1000,
      });
      const timeoutRes = await performHealthCheck(timeoutSite, {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: (_dest, { signal }) =>
          new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              const err = new Error('Request aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }),
      });
      assert.equal(timeoutRes.status, 'DOWN');
      assert.equal(timeoutRes.errorType, MONITORING_ERROR_TYPES.TIMEOUT);
      assert.ok(timeoutRes.responseTime >= 900);
    });
  });

  describe('SSRF, DNS Rebinding & Redirect Protection', () => {
    it('blocks localhost, private IPv4/IPv6, cloud metadata, and DNS resolving to private IPs without issuing requests', async () => {
      const unsafeUrls = [
        'http://localhost:5000/health',
        'http://127.0.0.1:6379/',
        'http://10.0.0.1/internal',
        'http://192.168.1.10/',
        'http://169.254.169.254/latest/meta-data/',
        'http://[::1]:5000/',
        'http://[fd00::1]/',
      ];

      let executorCalls = 0;

      for (const unsafeUrl of unsafeUrls) {
        const site = await createSiteDoc(userA.user.id, { url: unsafeUrl });
        const result = await performHealthCheck(site, {
          dnsLookup: PUBLIC_DNS_STUB,
          requestExecutor: async () => {
            executorCalls += 1;
            return { statusCode: 200, headers: {} };
          },
        });

        assert.equal(result.status, 'DOWN');
        assert.equal(result.errorType, MONITORING_ERROR_TYPES.UNSAFE_DESTINATION);
      }

      // DNS resolving to private IP (including mixed public + private records -> fail closed)
      const privateDnsSite = await createSiteDoc(userA.user.id, {
        url: 'https://rebind.example.com',
      });
      const privateDnsRes = await performHealthCheck(privateDnsSite, {
        dnsLookup: async () => [
          { address: '93.184.216.34', family: 4 },
          { address: '10.0.0.5', family: 4 },
        ],
        requestExecutor: async () => {
          executorCalls += 1;
          return { statusCode: 200, headers: {} };
        },
      });

      assert.equal(privateDnsRes.status, 'DOWN');
      assert.equal(privateDnsRes.errorType, MONITORING_ERROR_TYPES.UNSAFE_DESTINATION);
      assert.equal(executorCalls, 0, 'Unsafe destinations must never trigger outbound HTTP requests');
    });

    it('blocks unsafe redirects to metadata/private endpoints, DNS rebinding on redirect, and redirect loops', async () => {
      // 1. Unsafe redirect target
      const unsafeRedirectSite = await createSiteDoc(userA.user.id, {
        url: 'https://redirect-meta.example.com',
      });
      let hopCount = 0;
      const unsafeRedirectRes = await performHealthCheck(unsafeRedirectSite, {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async () => {
          hopCount += 1;
          return {
            statusCode: 302,
            headers: { location: 'http://169.254.169.254/latest/meta-data/' },
          };
        },
      });
      assert.equal(unsafeRedirectRes.status, 'DOWN');
      assert.equal(unsafeRedirectRes.errorType, MONITORING_ERROR_TYPES.UNSAFE_DESTINATION);
      assert.equal(hopCount, 1);

      // 2. DNS rebinding on second hop
      const rebindRedirectSite = await createSiteDoc(userA.user.id, {
        url: 'https://hop1.example.com',
      });
      let dnsCalls = 0;
      const rebindRes = await performHealthCheck(rebindRedirectSite, {
        dnsLookup: async (host) => {
          dnsCalls += 1;
          if (host === 'hop1.example.com') {
            return [{ address: '93.184.216.34', family: 4 }];
          }
          // Second hop resolves to internal loopback
          return [{ address: '127.0.0.1', family: 4 }];
        },
        requestExecutor: async (dest) => {
          if (dest.hostname === 'hop1.example.com') {
            return { statusCode: 302, headers: { location: 'https://hop2.example.com/secret' } };
          }
          assert.fail('Should never connect to rebound private IP');
        },
      });
      assert.equal(dnsCalls, 2);
      assert.equal(rebindRes.status, 'DOWN');
      assert.equal(rebindRes.errorType, MONITORING_ERROR_TYPES.UNSAFE_DESTINATION);

      // 3. Redirect loop
      const loopSite = await createSiteDoc(userA.user.id, { url: 'https://loop-a.example.com' });
      const loopRes = await performHealthCheck(loopSite, {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async (dest) => ({
          statusCode: 302,
          headers: {
            location:
              dest.hostname === 'loop-a.example.com'
                ? 'https://loop-b.example.com'
                : 'https://loop-a.example.com',
          },
        }),
      });
      assert.equal(loopRes.status, 'DOWN');
      assert.equal(loopRes.errorType, MONITORING_ERROR_TYPES.HTTP_ERROR);
      assert.match(loopRes.errorMessage, /redirect loop/i);
    });
  });

  describe('Concurrency, Stale Result Protection, Paused Websites & API Endpoints', () => {
    it('prevents stale results and paused websites from overwriting newer/paused status', async () => {
      const site = await createSiteDoc(userA.user.id, { url: 'https://stale.example.com' });

      const newerTime = new Date(Date.now() + 5000);
      const olderTime = new Date(Date.now() - 5000);

      // Newer check finishes first (DOWN)
      await performHealthCheck(site, {
        dnsLookup: PUBLIC_DNS_STUB,
        checkedAt: newerTime,
        requestExecutor: async () => ({ statusCode: 500, headers: {} }),
      });

      // Older stale check completes afterwards (UP) -> must NOT overwrite newer DOWN status
      const staleRes = await performHealthCheck(site, {
        dnsLookup: PUBLIC_DNS_STUB,
        checkedAt: olderTime,
        requestExecutor: async () => ({ statusCode: 200, headers: {} }),
      });

      assert.equal(staleRes.websiteUpdated, false);
      const afterStale = await Website.findById(site._id);
      assert.equal(afterStale.currentStatus, 'DOWN');
      assert.equal(afterStale.lastStatusCode, 500);

      // Pause website while a check is in flight -> must NOT mark paused website UP
      const inflightSite = await createSiteDoc(userA.user.id, {
        url: 'https://pause-race.example.com',
      });
      const raceRes = await performHealthCheck(inflightSite, {
        dnsLookup: PUBLIC_DNS_STUB,
        requestExecutor: async () => {
          await Website.updateOne(
            { _id: inflightSite._id },
            { $set: { isActive: false, currentStatus: 'UNKNOWN' } }
          );
          return { statusCode: 200, headers: {} };
        },
      });

      assert.equal(raceRes.websiteUpdated, false);
      const afterPause = await Website.findById(inflightSite._id);
      assert.equal(afterPause.isActive, false);
      assert.equal(afterPause.currentStatus, 'UNKNOWN');

      // Concurrent checks all persist separate history records
      const concSite = await createSiteDoc(userA.user.id, { url: 'https://concurrent.example.com' });
      await Promise.all(
        [1, 2, 3, 4, 5].map(() =>
          performHealthCheck(concSite, {
            dnsLookup: PUBLIC_DNS_STUB,
            requestExecutor: async () => ({ statusCode: 200, headers: {} }),
          })
        )
      );
      const savedCount = await MonitoringCheck.countDocuments({ websiteId: concSite._id });
      assert.equal(savedCount, 5);
    });

    it('enforces auth, ownership, paused check rejection, history pagination, and latest check API', async () => {
      const site = await createSiteDoc(userA.user.id, {
        name: 'API History Site',
        url: 'https://history.example.com',
      });

      // Unauthenticated -> 401
      await request(app).post(`/api/v1/websites/${site._id}/check`).expect(401);
      await request(app).get(`/api/v1/websites/${site._id}/checks`).expect(401);
      await request(app).get(`/api/v1/websites/${site._id}/checks/latest`).expect(401);

      // Cross-user -> 404
      await request(app)
        .post(`/api/v1/websites/${site._id}/check`)
        .set('Authorization', `Bearer ${userB.token}`)
        .expect(404);
      await request(app)
        .get(`/api/v1/websites/${site._id}/checks`)
        .set('Authorization', `Bearer ${userB.token}`)
        .expect(404);
      await request(app)
        .get(`/api/v1/websites/${site._id}/checks/latest`)
        .set('Authorization', `Bearer ${userB.token}`)
        .expect(404);

      // Seed 3 historical checks with distinct timestamps
      const t1 = new Date('2026-12-06T10:00:00.000Z');
      const t2 = new Date('2026-12-06T10:01:00.000Z');
      const t3 = new Date('2026-12-06T10:02:00.000Z');

      await MonitoringCheck.insertMany([
        { websiteId: site._id, userId: userA.user.id, status: 'UP', statusCode: 200, responseTime: 120, checkedAt: t1 },
        { websiteId: site._id, userId: userA.user.id, status: 'DOWN', statusCode: 500, responseTime: 240, errorType: 'HTTP_ERROR', errorMessage: 'HTTP 500', checkedAt: t2 },
        { websiteId: site._id, userId: userA.user.id, status: 'UP', statusCode: 200, responseTime: 95, checkedAt: t3 },
      ]);

      // Paginated history sorted newest-first
      const historyRes = await request(app)
        .get(`/api/v1/websites/${site._id}/checks?page=1&limit=2`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      assert.equal(historyRes.body.data.items.length, 2);
      assert.equal(historyRes.body.data.pagination.total, 3);
      assert.equal(historyRes.body.data.pagination.hasNextPage, true);
      assert.equal(historyRes.body.data.items[0].responseTime, 95);
      assert.equal(historyRes.body.data.items[1].statusCode, 500);

      // Latest check
      const latestRes = await request(app)
        .get(`/api/v1/websites/${site._id}/checks/latest`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      assert.equal(latestRes.body.data.check.responseTime, 95);
      assert.equal(latestRes.body.data.check.status, 'UP');

      // Pause website -> manual Check Now rejected with 400
      await request(app)
        .patch(`/api/v1/websites/${site._id}/pause`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(200);

      await request(app)
        .post(`/api/v1/websites/${site._id}/check`)
        .set('Authorization', `Bearer ${userA.token}`)
        .expect(400);
    });
  });
});
