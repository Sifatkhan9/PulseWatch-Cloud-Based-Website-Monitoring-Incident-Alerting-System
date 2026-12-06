import { env } from '../../../config/env.js';
import { NOTIFICATION_TYPES } from '../notification.model.js';

export function escapeHtml(input) {
  return String(input ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatUtcTimestamp(iso) {
  if (!iso) return 'Unknown';
  try {
    return new Date(iso).toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC');
  } catch {
    return String(iso);
  }
}

function formatDuration(seconds) {
  if (seconds == null || Number.isNaN(Number(seconds))) return 'Unknown';
  const total = Math.max(0, Math.round(Number(seconds)));
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const remSec = total % 60;
  if (mins < 60) return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
}

function buildEmailShell({ accentColor, badgeText, heading, bodyHtml, ctaUrl, ctaLabel }) {
  const safeAccent = escapeHtml(accentColor);
  const safeBadge = escapeHtml(badgeText);
  const safeHeading = escapeHtml(heading);
  const safeCtaUrl = escapeHtml(ctaUrl);
  const safeCtaLabel = escapeHtml(ctaLabel);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f7fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;">
          <tr>
            <td style="padding:22px 28px;border-bottom:1px solid #e2e8f0;background-color:#0f172a;">
              <span style="font-size:16px;font-weight:700;letter-spacing:-0.01em;color:#ffffff;">PulseWatch</span>
              <span style="float:right;display:inline-block;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:600;background-color:${safeAccent};color:#ffffff;">${safeBadge}</span>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 14px 0;font-size:20px;line-height:1.35;color:#0f172a;">${safeHeading}</h1>
              ${bodyHtml}
              <div style="margin-top:24px;">
                <a href="${safeCtaUrl}" style="display:inline-block;padding:11px 20px;border-radius:10px;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;">${safeCtaLabel}</a>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;border-top:1px solid #e2e8f0;background-color:#f8fafc;font-size:12px;color:#64748b;">
              You received this alert because email notifications are enabled in your PulseWatch settings.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderNotificationEmail({
  type,
  payload = {},
  frontendUrl = env.FRONTEND_URL,
}) {
  const baseUrl = String(frontendUrl || 'http://localhost:5173').replace(/\/$/, '');

  if (
    type === NOTIFICATION_TYPES.SSL_EXPIRY_WARNING ||
    type === NOTIFICATION_TYPES.SSL_EXPIRED ||
    type === NOTIFICATION_TYPES.KEYWORD_FAILURE ||
    type === NOTIFICATION_TYPES.API_FAILURE ||
    type === NOTIFICATION_TYPES.MONITOR_RECOVERY
  ) {
    const isRecovery = type === NOTIFICATION_TYPES.MONITOR_RECOVERY;
    const isWarning = type === NOTIFICATION_TYPES.SSL_EXPIRY_WARNING;
    const monitorName = payload.monitorName || 'Advanced Monitor';
    const monitorType = payload.monitoringType || 'MONITOR';
    const targetUrl = payload.targetUrl || '';
    const incidentTitle = payload.incidentTitle || `${monitorName} alert`;
    const failureReason = payload.failureReason || 'Monitoring condition triggered';
    const severity = payload.severity || (isWarning ? 'MEDIUM' : 'HIGH');
    const timestamp = formatUtcTimestamp(payload.startedAt || payload.resolvedAt || new Date().toISOString());
    const link = payload.incidentId
      ? `${baseUrl}/incidents/${encodeURIComponent(payload.incidentId)}`
      : `${baseUrl}/advanced-monitoring`;

    const subject = isRecovery
      ? `[PulseWatch] [RESOLVED] ${monitorType} Monitor Recovered: ${monitorName}`
      : `[PulseWatch] [${severity}] ${monitorType} Alert: ${monitorName}`;

    const accentColor = isRecovery ? '#10b981' : isWarning ? '#f59e0b' : '#e11d48';
    const badgeText = isRecovery ? `RECOVERED · ${monitorType}` : `${monitorType} · ${severity}`;

    const bodyHtml = `
      <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#334155;">
        ${
          isRecovery
            ? `Your ${escapeHtml(monitorType)} monitor <strong>${escapeHtml(monitorName)}</strong> has recovered.`
            : `PulseWatch detected an alert on your ${escapeHtml(monitorType)} monitor <strong>${escapeHtml(monitorName)}</strong>.`
        }
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        <tr><td style="padding:10px 14px;color:#64748b;width:130px;border-bottom:1px solid #e2e8f0;">Alert</td><td style="padding:10px 14px;color:#0f172a;font-weight:600;border-bottom:1px solid #e2e8f0;">${escapeHtml(incidentTitle)}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;">Target</td><td style="padding:10px 14px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(targetUrl)}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;">Details</td><td style="padding:10px 14px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(failureReason)}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;">Timestamp</td><td style="padding:10px 14px;color:#0f172a;">${escapeHtml(timestamp)}</td></tr>
      </table>`;

    const html = buildEmailShell({
      accentColor,
      badgeText,
      heading: incidentTitle,
      bodyHtml,
      ctaUrl: link,
      ctaLabel: 'View in PulseWatch',
    });

    const text = [
      subject,
      '',
      `Monitor: ${monitorName} (${monitorType})`,
      `Target: ${targetUrl}`,
      `Details: ${failureReason}`,
      `Time: ${timestamp}`,
      `Link: ${link}`,
    ].join('\n');

    return { subject, html, text };
  }

  if (type === NOTIFICATION_TYPES.INCIDENT_OPENED) {
    const websiteName = payload.websiteName || 'Monitored Website';
    const websiteUrl = payload.websiteUrl || '';
    const incidentTitle = payload.incidentTitle || `${websiteName} is down`;
    const failureReason = payload.failureReason || 'Health check failed';
    const severity = payload.severity || 'MEDIUM';
    const startedAt = formatUtcTimestamp(payload.startedAt);
    const incidentLink = payload.incidentId
      ? `${baseUrl}/incidents/${encodeURIComponent(payload.incidentId)}`
      : `${baseUrl}/incidents`;

    const subject = `[PulseWatch] [${severity}] Incident Opened: ${websiteName}`;

    const bodyHtml = `
      <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#334155;">
        PulseWatch detected sustained downtime on <strong>${escapeHtml(websiteName)}</strong>.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        <tr><td style="padding:10px 14px;color:#64748b;width:130px;border-bottom:1px solid #e2e8f0;">Incident</td><td style="padding:10px 14px;color:#0f172a;font-weight:600;border-bottom:1px solid #e2e8f0;">${escapeHtml(incidentTitle)}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;">Website</td><td style="padding:10px 14px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(websiteName)} (${escapeHtml(websiteUrl)})</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;">Severity</td><td style="padding:10px 14px;color:#be123c;font-weight:700;border-bottom:1px solid #e2e8f0;">${escapeHtml(severity)}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;">Failure Reason</td><td style="padding:10px 14px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(failureReason)}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;">Started At</td><td style="padding:10px 14px;color:#0f172a;">${escapeHtml(startedAt)}</td></tr>
      </table>`;

    const html = buildEmailShell({
      accentColor: '#e11d48',
      badgeText: `INCIDENT · ${severity}`,
      heading: incidentTitle,
      bodyHtml,
      ctaUrl: incidentLink,
      ctaLabel: 'View Incident Details',
    });

    const text = [
      `PulseWatch Alert — Incident Opened (${severity})`,
      `Incident: ${incidentTitle}`,
      `Website: ${websiteName} (${websiteUrl})`,
      `Failure Reason: ${failureReason}`,
      `Started At: ${startedAt}`,
      `View Details: ${incidentLink}`,
    ].join('\n');

    return { subject, html, text };
  }

  if (type === NOTIFICATION_TYPES.INCIDENT_RESOLVED) {
    const websiteName = payload.websiteName || 'Monitored Website';
    const incidentTitle = payload.incidentTitle || `${websiteName} recovered`;
    const resolvedAt = formatUtcTimestamp(payload.resolvedAt);
    const duration = formatDuration(payload.durationSeconds);
    const incidentLink = payload.incidentId
      ? `${baseUrl}/incidents/${encodeURIComponent(payload.incidentId)}`
      : `${baseUrl}/incidents`;

    const subject = `[PulseWatch] Resolved: ${websiteName} is back UP`;

    const bodyHtml = `
      <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#334155;">
        <strong>${escapeHtml(websiteName)}</strong> has recovered and passed consecutive health checks.
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        <tr><td style="padding:10px 14px;color:#64748b;width:130px;border-bottom:1px solid #e2e8f0;">Incident</td><td style="padding:10px 14px;color:#0f172a;font-weight:600;border-bottom:1px solid #e2e8f0;">${escapeHtml(incidentTitle)}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;">Website</td><td style="padding:10px 14px;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(websiteName)}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;border-bottom:1px solid #e2e8f0;">Recovered At</td><td style="padding:10px 14px;color:#047857;font-weight:600;border-bottom:1px solid #e2e8f0;">${escapeHtml(resolvedAt)}</td></tr>
        <tr><td style="padding:10px 14px;color:#64748b;">Total Downtime</td><td style="padding:10px 14px;color:#0f172a;font-weight:600;">${escapeHtml(duration)}</td></tr>
      </table>`;

    const html = buildEmailShell({
      accentColor: '#059669',
      badgeText: 'RESOLVED',
      heading: `${websiteName} has recovered`,
      bodyHtml,
      ctaUrl: incidentLink,
      ctaLabel: 'View Incident Timeline',
    });

    const text = [
      `PulseWatch Alert — Incident Resolved`,
      `Incident: ${incidentTitle}`,
      `Website: ${websiteName}`,
      `Recovered At: ${resolvedAt}`,
      `Total Downtime: ${duration}`,
      `View Timeline: ${incidentLink}`,
    ].join('\n');

    return { subject, html, text };
  }

  // TEST_EMAIL
  const recipientName = payload.recipientName || 'PulseWatch User';
  const settingsLink = `${baseUrl}/settings`;
  const subject = '[PulseWatch] Test Email Notification';

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#334155;">
      Hello <strong>${escapeHtml(recipientName)}</strong>,
    </p>
    <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
      This test message confirms that your PulseWatch email notification pipeline is configured and operational.
    </p>`;

  const html = buildEmailShell({
    accentColor: '#4f46e5',
    badgeText: 'TEST EMAIL',
    heading: 'Email notifications are active',
    bodyHtml,
    ctaUrl: settingsLink,
    ctaLabel: 'Manage Notification Settings',
  });

  const text = [
    `Hello ${recipientName},`,
    '',
    'This test message confirms that your PulseWatch email notification pipeline is configured and operational.',
    `Manage Notification Settings: ${settingsLink}`,
  ].join('\n');

  return { subject, html, text };
}
