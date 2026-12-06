import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
const app = createApp();
import { env } from '../src/config/env.js';
import { User } from '../src/modules/auth/models/user.model.js';
import { Incident, INCIDENT_CATEGORIES, INCIDENT_STATUSES } from '../src/modules/incidents/incident.model.js';
import { IncidentEvent } from '../src/modules/incidents/incident-event.model.js';
import { Notification, NOTIFICATION_TYPES } from '../src/modules/notifications/notification.model.js';
import { NotificationPreference } from '../src/modules/notifications/notification-preference.model.js';
import {
  AdvancedMonitor,
  ADVANCED_MONITOR_STATUSES,
  ADVANCED_MONITOR_TYPES,
  KEYWORD_CONDITIONS,
} from '../src/modules/advanced-monitoring/models/advanced-monitor.model.js';
import {
  AdvancedMonitoringCheck,
  ADVANCED_ERROR_TYPES,
} from '../src/modules/advanced-monitoring/models/advanced-check.model.js';
import { performSslCheck } from '../src/modules/advanced-monitoring/services/ssl-monitor.service.js';
import { performKeywordCheck } from '../src/modules/advanced-monitoring/services/keyword-monitor.service.js';
import { performApiCheck } from '../src/modules/advanced-monitoring/services/api-monitor.service.js';
import { performAdvancedCheck } from '../src/modules/advanced-monitoring/services/advanced-check-runner.service.js';
import { dispatchDueAdvancedMonitors } from '../src/modules/advanced-monitoring/services/advanced-dispatcher.service.js';
import {
  decryptSecret,
  encryptSecret,
  redactSensitiveText,
} from '../src/modules/advanced-monitoring/utils/crypto.util.js';
import { MonitoringError } from '../src/modules/monitoring/utils/error-classifier.js';

const TEST_DB_URI = env.MONGODB_URI.replace(/\/[^/?]+(\?|$)/, '/pulsewatch_phase10_test$1');
const PUBLIC_DNS_LOOKUP = async () => [{ address: '93.184.216.34', family: 4 }];

async function registerUser(email, name = 'Phase10 User') {
  const res = await request(app).post('/api/v1/auth/register').send({
    name,
    email,
    password: 'StrongPassword123!',
  });
  assert.equal(res.status, 201);
  return {
    token: res.body.data.accessToken,
    user: res.body.data.user,
  };
}

describe('PulseWatch Phase 10 - SSL, Keyword & Advanced API Monitoring', () => {
  before(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI);
    await Promise.all([
      User.syncIndexes(),
      AdvancedMonitor.syncIndexes(),
      AdvancedMonitoringCheck.syncIndexes(),
      Incident.syncIndexes(),
      IncidentEvent.syncIndexes(),
      Notification.syncIndexes(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      AdvancedMonitor.deleteMany({}),
      AdvancedMonitoringCheck.deleteMany({}),
      Incident.deleteMany({}),
      IncidentEvent.deleteMany({}),
      Notification.deleteMany({}),
      NotificationPreference.deleteMany({}),
    ]);
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  describe('SSL Certificate Monitoring Engine', () => {
    const fixedNow = new Date('2026-12-06T00:00:00.000Z');

    it('handles valid, expiring-soon (30/14/7d), expired, invalid hostname, invalid cert, timeout, unreachable, invalid URL, and SSRF', async () => {
      // 1. Valid certificate (60 days left)
      const validRes = await performSslCheck(
        { targetUrl: 'https://secure.example.com', warningThresholdsDays: [30, 14, 7] },
        {
          now: fixedNow,
          dnsLookup: PUBLIC_DNS_LOOKUP,
          tlsConnector: async () => ({
            authorized: true,
            cert: {
              issuer: { O: "Let's Encrypt", CN: 'R10' },
              valid_from: '2026-10-01T00:00:00.000Z',
              valid_to: '2027-02-04T00:00:00.000Z',
            },
          }),
        }
      );
      assert.equal(validRes.status, ADVANCED_MONITOR_STATUSES.HEALTHY);
      assert.equal(validRes.hostname, 'secure.example.com');
      assert.match(validRes.issuer, /Let's Encrypt/);
      assert.equal(validRes.daysRemaining, 60);

      // 2. Expiry warning thresholds (10 days left triggers 14-day threshold)
      const warnRes = await performSslCheck(
        { targetUrl: 'https://secure.example.com', warningThresholdsDays: [30, 14, 7] },
        {
          now: fixedNow,
          dnsLookup: PUBLIC_DNS_LOOKUP,
          tlsConnector: async () => ({
            authorized: true,
            cert: {
              issuer: { O: 'DigiCert' },
              valid_from: '2026-01-01T00:00:00.000Z',
              valid_to: '2026-12-16T00:00:00.000Z',
            },
          }),
        }
      );
      assert.equal(warnRes.status, ADVANCED_MONITOR_STATUSES.WARNING);
      assert.equal(warnRes.daysRemaining, 10);
      assert.equal(warnRes.warningThresholdTriggered, 14);
      assert.equal(warnRes.errorType, ADVANCED_ERROR_TYPES.CERT_EXPIRING_SOON);

      // 3. Expired certificate
      const expiredRes = await performSslCheck(
        { targetUrl: 'https://expired.example.com' },
        {
          now: fixedNow,
          dnsLookup: PUBLIC_DNS_LOOKUP,
          tlsConnector: async () => ({
            authorized: true,
            cert: {
              issuer: { O: 'TestCA' },
              valid_from: '2025-01-01T00:00:00.000Z',
              valid_to: '2026-12-01T00:00:00.000Z',
            },
          }),
        }
      );
      assert.equal(expiredRes.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(expiredRes.errorType, ADVANCED_ERROR_TYPES.CERT_EXPIRED);

      // 4. Invalid hostname
      const mismatchRes = await performSslCheck(
        { targetUrl: 'https://mismatch.example.com' },
        {
          now: fixedNow,
          dnsLookup: PUBLIC_DNS_LOOKUP,
          tlsConnector: async () => {
            const err = new Error('Hostname mismatch');
            err.code = 'ERR_TLS_CERT_ALTNAME_INVALID';
            throw err;
          },
        }
      );
      assert.equal(mismatchRes.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(mismatchRes.errorType, ADVANCED_ERROR_TYPES.HOSTNAME_MISMATCH);

      // 5. Invalid / self-signed certificate
      const selfSignedRes = await performSslCheck(
        { targetUrl: 'https://selfsigned.example.com' },
        {
          now: fixedNow,
          dnsLookup: PUBLIC_DNS_LOOKUP,
          tlsConnector: async () => {
            const err = new Error('self signed certificate');
            err.code = 'DEPTH_ZERO_SELF_SIGNED_CERT';
            throw err;
          },
        }
      );
      assert.equal(selfSignedRes.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(selfSignedRes.errorType, ADVANCED_ERROR_TYPES.TLS_ERROR);

      // 6. Timeout
      const timeoutRes = await performSslCheck(
        { targetUrl: 'https://slow.example.com', timeout: 1000 },
        {
          now: fixedNow,
          dnsLookup: PUBLIC_DNS_LOOKUP,
          tlsConnector: async () => {
            throw new MonitoringError(ADVANCED_ERROR_TYPES.TIMEOUT, 'SSL handshake timed out');
          },
        }
      );
      assert.equal(timeoutRes.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(timeoutRes.errorType, ADVANCED_ERROR_TYPES.TIMEOUT);

      // 7. Unreachable host
      const unreachRes = await performSslCheck(
        { targetUrl: 'https://down.example.com' },
        {
          now: fixedNow,
          dnsLookup: PUBLIC_DNS_LOOKUP,
          tlsConnector: async () => {
            const err = new Error('connect ECONNREFUSED');
            err.code = 'ECONNREFUSED';
            throw err;
          },
        }
      );
      assert.equal(unreachRes.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(unreachRes.errorType, ADVANCED_ERROR_TYPES.CONNECTION_ERROR);

      // 8. Invalid / non-HTTPS URL
      const nonHttps = await performSslCheck({ targetUrl: 'http://example.com' });
      assert.equal(nonHttps.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(nonHttps.errorType, ADVANCED_ERROR_TYPES.INVALID_URL);

      // 9. SSRF protection (localhost, metadata, private DNS rebinding)
      const ssrfLocal = await performSslCheck({ targetUrl: 'https://127.0.0.1' });
      assert.equal(ssrfLocal.errorType, ADVANCED_ERROR_TYPES.UNSAFE_DESTINATION);

      const ssrfMetadata = await performSslCheck({ targetUrl: 'https://169.254.169.254' });
      assert.equal(ssrfMetadata.errorType, ADVANCED_ERROR_TYPES.UNSAFE_DESTINATION);

      const ssrfRebind = await performSslCheck(
        { targetUrl: 'https://rebind.example.com' },
        {
          dnsLookup: async () => [{ address: '10.0.0.5', family: 4 }],
        }
      );
      assert.equal(ssrfRebind.errorType, ADVANCED_ERROR_TYPES.UNSAFE_DESTINATION);
    });
  });

  describe('Keyword Monitoring Engine', () => {
    it('validates exists, missing, case sensitivity, empty body, large body protection, timeout, SSRF, and unsafe redirects', async () => {
      const htmlExecutor = async () => ({
        statusCode: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
        body: '<html><body><script>var hidden="SecretScript";</script><h1>All Systems Operational</h1></body></html>',
        bytesRead: 100,
      });

      // 1. Keyword exists (case-insensitive)
      const okExists = await performKeywordCheck(
        {
          targetUrl: 'https://example.com',
          keyword: 'all systems operational',
          condition: KEYWORD_CONDITIONS.KEYWORD_EXISTS,
          caseSensitive: false,
        },
        { dnsLookup: PUBLIC_DNS_LOOKUP, requestExecutor: htmlExecutor }
      );
      assert.equal(okExists.status, ADVANCED_MONITOR_STATUSES.HEALTHY);
      assert.equal(okExists.keywordFound, true);

      // 2. Case-sensitive mismatch
      const caseFail = await performKeywordCheck(
        {
          targetUrl: 'https://example.com',
          keyword: 'all systems operational',
          condition: KEYWORD_CONDITIONS.KEYWORD_EXISTS,
          caseSensitive: true,
        },
        { dnsLookup: PUBLIC_DNS_LOOKUP, requestExecutor: htmlExecutor }
      );
      assert.equal(caseFail.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(caseFail.errorType, ADVANCED_ERROR_TYPES.KEYWORD_NOT_FOUND);

      // 3. Keyword missing condition (fails when forbidden keyword is present, passes when absent)
      const forbiddenFound = await performKeywordCheck(
        {
          targetUrl: 'https://example.com',
          keyword: 'Operational',
          condition: KEYWORD_CONDITIONS.KEYWORD_MISSING,
        },
        { dnsLookup: PUBLIC_DNS_LOOKUP, requestExecutor: htmlExecutor }
      );
      assert.equal(forbiddenFound.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(forbiddenFound.errorType, ADVANCED_ERROR_TYPES.FORBIDDEN_KEYWORD_FOUND);

      const forbiddenAbsent = await performKeywordCheck(
        {
          targetUrl: 'https://example.com',
          keyword: 'SecretScript', // stripped from <script> in TEXT mode!
          condition: KEYWORD_CONDITIONS.KEYWORD_MISSING,
        },
        { dnsLookup: PUBLIC_DNS_LOOKUP, requestExecutor: htmlExecutor }
      );
      assert.equal(forbiddenAbsent.status, ADVANCED_MONITOR_STATUSES.HEALTHY);

      // 4. Empty response
      const emptyRes = await performKeywordCheck(
        { targetUrl: 'https://example.com', keyword: 'hello', condition: KEYWORD_CONDITIONS.KEYWORD_EXISTS },
        {
          dnsLookup: PUBLIC_DNS_LOOKUP,
          requestExecutor: async () => ({ statusCode: 200, headers: {}, body: '', bytesRead: 0 }),
        }
      );
      assert.equal(emptyRes.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(emptyRes.errorType, ADVANCED_ERROR_TYPES.KEYWORD_NOT_FOUND);

      // 5. Large response protection
      const largeRes = await performKeywordCheck(
        { targetUrl: 'https://example.com', keyword: 'ok', maxResponseSizeBytes: 1024 },
        {
          dnsLookup: PUBLIC_DNS_LOOKUP,
          requestExecutor: async () => {
            throw new MonitoringError(ADVANCED_ERROR_TYPES.RESPONSE_TOO_LARGE, 'Response body exceeded limit');
          },
        }
      );
      assert.equal(largeRes.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(largeRes.errorType, ADVANCED_ERROR_TYPES.RESPONSE_TOO_LARGE);

      // 6. Timeout
      const timeoutRes = await performKeywordCheck(
        { targetUrl: 'https://example.com', keyword: 'ok', timeout: 1000 },
        {
          dnsLookup: PUBLIC_DNS_LOOKUP,
          requestExecutor: async () => {
            throw new MonitoringError(ADVANCED_ERROR_TYPES.TIMEOUT, 'Request timed out');
          },
        }
      );
      assert.equal(timeoutRes.errorType, ADVANCED_ERROR_TYPES.TIMEOUT);

      // 7. Unsafe URL (SSRF)
      const unsafeRes = await performKeywordCheck({ targetUrl: 'http://192.168.1.1/admin', keyword: 'ok' });
      assert.equal(unsafeRes.errorType, ADVANCED_ERROR_TYPES.UNSAFE_DESTINATION);

      // 8. Unsafe redirect to localhost blocked
      const unsafeRedirect = await performKeywordCheck(
        { targetUrl: 'https://example.com/start', keyword: 'ok' },
        {
          dnsLookup: PUBLIC_DNS_LOOKUP,
          requestExecutor: async () => ({
            statusCode: 302,
            headers: { location: 'http://127.0.0.1:8080/internal' },
            body: '',
          }),
        }
      );
      assert.equal(unsafeRedirect.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(unsafeRedirect.errorType, ADVANCED_ERROR_TYPES.UNSAFE_DESTINATION);
    });
  });

  describe('Advanced API Monitoring Engine, Encryption & Redaction', () => {
    it('validates GET/POST, status codes, JSON parsing, all assertion operators, latency threshold, timeout, encryption & redaction', async () => {
      // Encryption & redaction unit assertions
      const cipher = encryptSecret('Bearer super-secret-jwt-token');
      assert.ok(cipher.startsWith('enc:v1:'));
      assert.notEqual(cipher, 'Bearer super-secret-jwt-token');
      assert.equal(decryptSecret(cipher), 'Bearer super-secret-jwt-token');
      assert.match(redactSensitiveText('Failed with Bearer abc123xyz'), /Bearer \[REDACTED\]/);

      let capturedRequest = null;
      const apiExecutor = async (_dest, reqOpts) => {
        capturedRequest = reqOpts;
        return {
          statusCode: 201,
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({
            status: 'success',
            meta: { version: 2, tags: ['prod', 'eu'] },
            metrics: { latency: 42 },
          }),
        };
      };

      // 1. POST with encrypted header & body + all JSON assertion operators
      const postOk = await performApiCheck(
        {
          targetUrl: 'https://api.example.com/v1/orders',
          apiConfig: {
            method: 'POST',
            expectedStatusCodes: [200, 201],
            contentType: 'application/json',
            expectedContentType: 'application/json',
            headers: [
              { name: 'Authorization', encryptedValue: encryptSecret('Bearer secret-123'), isSecret: true },
              { name: 'X-Client', value: 'pulsewatch', isSecret: false },
            ],
            encryptedRequestBody: encryptSecret(JSON.stringify({ check: true })),
            assertions: [
              { path: 'status', operator: 'equals', expectedValue: 'success' },
              { path: 'status', operator: 'notEquals', expectedValue: 'failed' },
              { path: 'meta.version', operator: 'exists' },
              { path: 'meta.missingField', operator: 'notExists' },
              { path: 'meta.tags', operator: 'contains', expectedValue: 'prod' },
              { path: 'metrics.latency', operator: 'greaterThan', expectedValue: 10 },
              { path: 'metrics.latency', operator: 'lessThan', expectedValue: 100 },
            ],
          },
        },
        { dnsLookup: PUBLIC_DNS_LOOKUP, requestExecutor: apiExecutor }
      );
      assert.equal(postOk.status, ADVANCED_MONITOR_STATUSES.HEALTHY);
      assert.equal(postOk.statusCode, 201);
      assert.equal(capturedRequest.method, 'POST');
      assert.equal(capturedRequest.headers.Authorization, 'Bearer secret-123');
      assert.equal(capturedRequest.body, '{"check":true}');

      // 2. Unexpected HTTP status
      const badStatus = await performApiCheck(
        {
          targetUrl: 'https://api.example.com/v1/health',
          apiConfig: { method: 'GET', expectedStatusCodes: [200] },
        },
        {
          dnsLookup: PUBLIC_DNS_LOOKUP,
          requestExecutor: async () => ({ statusCode: 503, headers: {}, body: 'Service Unavailable' }),
        }
      );
      assert.equal(badStatus.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(badStatus.errorType, ADVANCED_ERROR_TYPES.HTTP_ERROR);

      // 3. Invalid JSON
      const badJson = await performApiCheck(
        {
          targetUrl: 'https://api.example.com/v1/health',
          apiConfig: {
            method: 'GET',
            expectedStatusCodes: [200],
            assertions: [{ path: 'status', operator: 'equals', expectedValue: 'ok' }],
          },
        },
        {
          dnsLookup: PUBLIC_DNS_LOOKUP,
          requestExecutor: async () => ({
            statusCode: 200,
            headers: { 'content-type': 'application/json' },
            body: '{broken-json',
          }),
        }
      );
      assert.equal(badJson.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(badJson.errorType, ADVANCED_ERROR_TYPES.INVALID_JSON);

      // 4. Failed JSON assertion & missing field on HTTP 200
      const failedAssertion = await performApiCheck(
        {
          targetUrl: 'https://api.example.com/v1/health',
          apiConfig: {
            method: 'GET',
            expectedStatusCodes: [200],
            assertions: [
              { path: 'status', operator: 'equals', expectedValue: 'ok' },
              { path: 'missing.nested', operator: 'exists' },
            ],
          },
        },
        {
          dnsLookup: PUBLIC_DNS_LOOKUP,
          requestExecutor: async () => ({
            statusCode: 200,
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ status: 'degraded' }),
          }),
        }
      );
      assert.equal(failedAssertion.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(failedAssertion.errorType, ADVANCED_ERROR_TYPES.ASSERTION_FAILED);

      // 5. Response-time threshold exceeded
      const slowApi = await performApiCheck(
        {
          targetUrl: 'https://api.example.com/v1/slow',
          apiConfig: { method: 'GET', expectedStatusCodes: [200], responseTimeThresholdMs: 1 },
        },
        {
          dnsLookup: PUBLIC_DNS_LOOKUP,
          requestExecutor: async () => {
            await new Promise((r) => setTimeout(r, 20));
            return { statusCode: 200, headers: {}, body: '{}' };
          },
        }
      );
      assert.equal(slowApi.status, ADVANCED_MONITOR_STATUSES.FAILED);
      assert.equal(slowApi.errorType, ADVANCED_ERROR_TYPES.RESPONSE_TIME_EXCEEDED);
    });
  });

  describe('API CRUD, Secret Protection, Ownership, Incidents, Notifications, Dispatcher & Analytics', () => {
    it('enforces ownership, masks secrets, dispatches without duplicates, manages incidents/notifications, and aggregates analytics', async () => {
      const owner = await registerUser('owner10@example.com', 'Owner');
      const other = await registerUser('other10@example.com', 'Other');

      // Create API monitor with sensitive Authorization header & request body
      const createApiRes = await request(app)
        .post('/api/v1/api-monitors')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          name: 'Payments API',
          targetUrl: 'https://api.example.com/v1/payments',
          method: 'POST',
          expectedStatusCodes: [200],
          headers: [
            { name: 'Authorization', value: 'Bearer top-secret-key-999', isSecret: true },
            { name: 'X-Region', value: 'us-east-1', isSecret: false },
          ],
          requestBody: JSON.stringify({ apiSecret: 'do-not-expose' }),
          assertions: [{ path: 'ok', operator: 'equals', expectedValue: true }],
        });

      assert.equal(createApiRes.status, 201);
      const apiMonitorId = createApiRes.body.data.id;
      const serialized = JSON.stringify(createApiRes.body.data);
      assert.equal(serialized.includes('top-secret-key-999'), false);
      assert.equal(serialized.includes('do-not-expose'), false);
      assert.equal(serialized.includes('enc:v1:'), false);
      assert.equal(createApiRes.body.data.apiConfig.hasRequestBody, true);

      // Verify raw MongoDB document stores encrypted secret (not plaintext)
      const rawApiDoc = await AdvancedMonitor.findById(apiMonitorId).lean();
      assert.equal(rawApiDoc.apiConfig.headers[0].value, null);
      assert.ok(rawApiDoc.apiConfig.headers[0].encryptedValue.startsWith('enc:v1:'));
      assert.ok(rawApiDoc.apiConfig.encryptedRequestBody.startsWith('enc:v1:'));

      // Ownership isolation: other user gets 404
      const otherGet = await request(app)
        .get(`/api/v1/api-monitors/${apiMonitorId}`)
        .set('Authorization', `Bearer ${other.token}`);
      assert.equal(otherGet.status, 404);

      // Create SSL monitor and verify warning vs expired incident separation + recovery + notifications
      const createSslRes = await request(app)
        .post('/api/v1/ssl-monitors')
        .set('Authorization', `Bearer ${owner.token}`)
        .send({
          name: 'Main SSL Cert',
          targetUrl: 'https://secure.example.com',
          warningThresholdsDays: [30, 14, 7],
        });
      assert.equal(createSslRes.status, 201);
      const sslDoc = await AdvancedMonitor.findById(createSslRes.body.data.id);

      const baseTime = new Date('2026-12-06T10:00:00.000Z');
      // 1) SSL expiring in 10 days -> WARNING incident + SSL_EXPIRY_WARNING notification
      const warnCheck = await performAdvancedCheck(sslDoc, {
        now: baseTime,
        dnsLookup: PUBLIC_DNS_LOOKUP,
        skipImmediatePublish: true,
        tlsConnector: async () => ({
          authorized: true,
          cert: {
            issuer: { O: "Let's Encrypt" },
            valid_from: '2026-01-01T00:00:00.000Z',
            valid_to: '2026-12-16T10:00:00.000Z',
          },
        }),
      });
      assert.equal(warnCheck.status, ADVANCED_MONITOR_STATUSES.WARNING);
      assert.equal(warnCheck.incidentAction, 'opened');

      const openWarningIncidents = await Incident.find({
        monitorId: sslDoc._id,
        status: INCIDENT_STATUSES.OPEN,
        incidentCategory: INCIDENT_CATEGORIES.SSL_EXPIRY_WARNING,
      });
      assert.equal(openWarningIncidents.length, 1);

      // 2) Second warning check should NOT create duplicate incident or duplicate notification
      const warnCheck2 = await performAdvancedCheck(await AdvancedMonitor.findById(sslDoc._id), {
        now: new Date(baseTime.getTime() + 60000),
        dnsLookup: PUBLIC_DNS_LOOKUP,
        skipImmediatePublish: true,
        tlsConnector: async () => ({
          authorized: true,
          cert: {
            issuer: { O: "Let's Encrypt" },
            valid_from: '2026-01-01T00:00:00.000Z',
            valid_to: '2026-12-16T10:00:00.000Z',
          },
        }),
      });
      assert.equal(warnCheck2.incidentAction, 'updated');
      assert.equal(
        await Notification.countDocuments({ monitorId: sslDoc._id, type: NOTIFICATION_TYPES.SSL_EXPIRY_WARNING }),
        1
      );

      // 3) Recovery after 2 consecutive healthy checks resolves the incident and generates recovery notification
      const healthyTls = async () => ({
        authorized: true,
        cert: {
          issuer: { O: "Let's Encrypt" },
          valid_from: '2026-12-01T00:00:00.000Z',
          valid_to: '2027-03-01T10:00:00.000Z',
        },
      });
      await performAdvancedCheck(await AdvancedMonitor.findById(sslDoc._id), {
        now: new Date(baseTime.getTime() + 120000),
        dnsLookup: PUBLIC_DNS_LOOKUP,
        skipImmediatePublish: true,
        tlsConnector: healthyTls,
      });
      const recoverRes = await performAdvancedCheck(await AdvancedMonitor.findById(sslDoc._id), {
        now: new Date(baseTime.getTime() + 180000),
        dnsLookup: PUBLIC_DNS_LOOKUP,
        skipImmediatePublish: true,
        tlsConnector: healthyTls,
      });
      assert.equal(recoverRes.incidentAction, 'resolved');
      assert.equal(
        await Notification.countDocuments({ monitorId: sslDoc._id, type: NOTIFICATION_TYPES.MONITOR_RECOVERY }),
        1
      );

      // 4) Background dispatcher leases due monitors and prevents duplicate dispatch
      const fakeQueueJobs = [];
      const fakeQueue = {
        add: async (name, data, opts) => {
          fakeQueueJobs.push({ name, data, opts });
        },
      };
      const firstDispatch = await dispatchDueAdvancedMonitors({ queue: fakeQueue });
      assert.equal(firstDispatch.dispatchedCount, 2); // API + SSL monitor
      const secondDispatch = await dispatchDueAdvancedMonitors({ queue: fakeQueue });
      assert.equal(secondDispatch.dispatchedCount, 0); // Already leased!

      // 5) Analytics endpoint returns separated SSL/Keyword/API metrics
      const analyticsRes = await request(app)
        .get('/api/v1/analytics/advanced?range=7d')
        .set('Authorization', `Bearer ${owner.token}`);
      assert.equal(analyticsRes.status, 200);
      assert.equal(analyticsRes.body.data.sslOverview.totalMonitors, 1);
      assert.equal(analyticsRes.body.data.sslOverview.healthyCount, 1);
    });
  });
});
