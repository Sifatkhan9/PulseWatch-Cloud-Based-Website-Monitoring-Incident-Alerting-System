import nodemailer from 'nodemailer';
import { env } from '../../../config/env.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PROVIDER_TIMEOUT_MS = 10000;

export class EmailDeliveryError extends Error {
  constructor(message, { isPermanent = false, statusCode = null, provider = null } = {}) {
    super(message);
    this.name = 'EmailDeliveryError';
    this.isPermanent = Boolean(isPermanent);
    this.statusCode = statusCode;
    this.provider = provider;
  }
}

export function isValidEmailAddress(email) {
  const trimmed = String(email || '').trim();
  return trimmed.length > 0 && trimmed.length <= 254 && EMAIL_REGEX.test(trimmed);
}

export function getEmailProviderConfig(overrides = {}) {
  return {
    provider: overrides.provider || env.EMAIL_PROVIDER,
    resendApiKey: overrides.resendApiKey !== undefined ? overrides.resendApiKey : env.RESEND_API_KEY,
    fromEmail: overrides.fromEmail || env.EMAIL_FROM,
    fromName: overrides.fromName || env.EMAIL_FROM_NAME,
    smtpHost: overrides.smtpHost !== undefined ? overrides.smtpHost : env.SMTP_HOST,
    smtpPort: overrides.smtpPort || env.SMTP_PORT,
    smtpUser: overrides.smtpUser !== undefined ? overrides.smtpUser : env.SMTP_USER,
    smtpPassword: overrides.smtpPassword !== undefined ? overrides.smtpPassword : env.SMTP_PASSWORD,
    smtpSecure: overrides.smtpSecure !== undefined ? overrides.smtpSecure : env.SMTP_SECURE,
  };
}

export function checkEmailProviderConfiguration(overrides = {}) {
  const config = getEmailProviderConfig(overrides);

  if (config.provider === 'resend') {
    const key = String(config.resendApiKey || '').trim();
    if (!key || key.startsWith('re_replace_with_')) {
      return {
        configured: false,
        provider: 'resend',
        reason: 'RESEND_API_KEY is not configured',
      };
    }
    return { configured: true, provider: 'resend' };
  }

  if (config.provider === 'smtp') {
    if (!String(config.smtpHost || '').trim()) {
      return {
        configured: false,
        provider: 'smtp',
        reason: 'SMTP_HOST is not configured',
      };
    }
    return { configured: true, provider: 'smtp' };
  }

  return {
    configured: false,
    provider: config.provider,
    reason: `Unsupported email provider: ${config.provider}`,
  };
}

async function sendViaResend({ to, subject, html, text, idempotencyKey, config, fetchImpl = fetch }) {
  const check = checkEmailProviderConfiguration(config);
  if (!check.configured) {
    throw new EmailDeliveryError(check.reason, { isPermanent: true, provider: 'resend' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);

  try {
    const response = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': String(idempotencyKey) } : {}),
      },
      body: JSON.stringify({
        from: `${config.fromName} <${config.fromEmail}>`,
        to: [to],
        subject,
        html,
        text,
      }),
    });

    const data = await response.json().catch(() => ({}));

    if (response.ok) {
      return {
        provider: 'resend',
        providerMessageId: data?.id ? String(data.id) : null,
      };
    }

    const providerMsg = data?.message || `Resend API responded with HTTP ${response.status}`;

    // 429 (rate limit) and 5xx (provider outage) are transient; other 4xx errors are permanent
    const isPermanent = response.status >= 400 && response.status < 500 && response.status !== 429;
    throw new EmailDeliveryError(providerMsg, {
      isPermanent,
      statusCode: response.status,
      provider: 'resend',
    });
  } catch (error) {
    if (error instanceof EmailDeliveryError) {
      throw error;
    }
    const message =
      error?.name === 'AbortError'
        ? 'Resend API request timed out'
        : `Resend network error: ${error?.message || 'request failed'}`;
    throw new EmailDeliveryError(message, { isPermanent: false, provider: 'resend' });
  } finally {
    clearTimeout(timer);
  }
}

async function sendViaSmtp({ to, subject, html, text, idempotencyKey, config }) {
  const check = checkEmailProviderConfiguration(config);
  if (!check.configured) {
    throw new EmailDeliveryError(check.reason, { isPermanent: true, provider: 'smtp' });
  }

  const transporter = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: Boolean(config.smtpSecure),
    connectionTimeout: PROVIDER_TIMEOUT_MS,
    greetingTimeout: PROVIDER_TIMEOUT_MS,
    socketTimeout: PROVIDER_TIMEOUT_MS,
    ...(config.smtpUser
      ? {
          auth: {
            user: config.smtpUser,
            pass: config.smtpPassword || '',
          },
        }
      : {}),
  });

  try {
    const info = await transporter.sendMail({
      from: `"${config.fromName}" <${config.fromEmail}>`,
      to,
      subject,
      html,
      text,
      ...(idempotencyKey ? { headers: { 'X-PulseWatch-Idempotency-Key': String(idempotencyKey) } } : {}),
    });

    return {
      provider: 'smtp',
      providerMessageId: info?.messageId ? String(info.messageId) : null,
    };
  } catch (error) {
    const responseCode = Number(error?.responseCode || 0);
    // SMTP 5xx (e.g. 550 invalid mailbox, 535 bad credentials) are permanent; 4xx/network are transient
    const isPermanent = responseCode >= 500 && responseCode < 600;
    throw new EmailDeliveryError(
      `SMTP delivery failed: ${error?.message || 'unknown SMTP error'}`,
      {
        isPermanent,
        statusCode: responseCode || null,
        provider: 'smtp',
      }
    );
  } finally {
    transporter.close();
  }
}

export async function sendEmail(message, options = {}) {
  const { to, subject, html, text, idempotencyKey } = message;

  if (!isValidEmailAddress(to)) {
    throw new EmailDeliveryError('Invalid recipient email address', {
      isPermanent: true,
      provider: options.provider || env.EMAIL_PROVIDER,
    });
  }

  if (typeof options.customSender === 'function') {
    return options.customSender({ to, subject, html, text, idempotencyKey });
  }

  const config = getEmailProviderConfig(options.config);

  if (config.provider === 'resend') {
    return sendViaResend({
      to,
      subject,
      html,
      text,
      idempotencyKey,
      config,
      fetchImpl: options.fetchImpl,
    });
  }

  if (config.provider === 'smtp') {
    return sendViaSmtp({ to, subject, html, text, idempotencyKey, config });
  }

  throw new EmailDeliveryError(`Unsupported email provider: ${config.provider}`, {
    isPermanent: true,
    provider: config.provider,
  });
}
