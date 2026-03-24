const { Resend } = require('resend');
const { formatTime, formatDate } = require('./utils');

function buildSummaryStats(changes) {
  const byEmployee = {};
  const byTransition = {};
  const dealIds = new Set();

  for (const c of changes) {
    byEmployee[c.changedBy] = (byEmployee[c.changedBy] || 0) + 1;
    const key = `${c.fromStage} → ${c.toStage}`;
    byTransition[key] = (byTransition[key] || 0) + 1;
    dealIds.add(c.dealId);
  }

  return {
    total: changes.length,
    uniqueDeals: dealIds.size,
    employeeCount: Object.keys(byEmployee).length,
    byEmployee: Object.entries(byEmployee).sort((a, b) => b[1] - a[1]),
    byTransition: Object.entries(byTransition).sort((a, b) => b[1] - a[1]),
  };
}

function buildReportHtml(changes, dateStr, timezone, reportTitle = 'Tagesbericht') {
  const stats = buildSummaryStats(changes);

  if (changes.length === 0) {
    return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; color: #333;">
  <div style="background: #2563eb; color: white; padding: 24px; border-radius: 8px 8px 0 0;">
    <h1 style="margin: 0; font-size: 20px;">HubSpot ${reportTitle}</h1>
    <p style="margin: 4px 0 0; opacity: 0.9;">LinkedIn Pipeline - ${dateStr}</p>
  </div>
  <div style="border: 1px solid #e5e7eb; border-top: none; padding: 32px; border-radius: 0 0 8px 8px; text-align: center;">
    <p style="font-size: 16px; color: #6b7280;">Keine Bewegungen in der Pipeline heute.</p>
  </div>
</body>
</html>`;
  }

  const employeeRows = stats.byEmployee
    .map(
      ([name, count]) =>
        `<tr><td style="padding: 8px 12px; border-bottom: 1px solid #f3f4f6;">${name}</td><td style="padding: 8px 12px; border-bottom: 1px solid #f3f4f6; text-align: right; font-weight: 600;">${count}</td></tr>`
    )
    .join('');

  const transitionRows = stats.byTransition
    .map(
      ([transition, count]) =>
        `<tr><td style="padding: 8px 12px; border-bottom: 1px solid #f3f4f6;">${transition}</td><td style="padding: 8px 12px; border-bottom: 1px solid #f3f4f6; text-align: right; font-weight: 600;">${count}</td></tr>`
    )
    .join('');

  const detailRows = changes
    .map(
      (c, i) => `
    <tr style="background: ${i % 2 === 0 ? '#ffffff' : '#f9fafb'};">
      <td style="padding: 10px 12px; border-bottom: 1px solid #f3f4f6; white-space: nowrap;">${reportTitle === 'Wochenbericht' ? formatDate(c.timestamp, timezone) + ' ' : ''}${formatTime(c.timestamp, timezone)}</td>
      <td style="padding: 10px 12px; border-bottom: 1px solid #f3f4f6;">${c.changedBy}</td>
      <td style="padding: 10px 12px; border-bottom: 1px solid #f3f4f6; font-weight: 500;">${c.dealName}</td>
      <td style="padding: 10px 12px; border-bottom: 1px solid #f3f4f6;">
        <span style="color: #6b7280;">${c.fromStage}</span>
        <span style="color: #2563eb; font-weight: 600;"> → </span>
        <span style="color: #059669; font-weight: 500;">${c.toStage}</span>
      </td>
    </tr>`
    )
    .join('');

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; color: #333; background: #f9fafb;">

  <!-- Header -->
  <div style="background: #2563eb; color: white; padding: 24px; border-radius: 8px 8px 0 0;">
    <h1 style="margin: 0; font-size: 20px;">HubSpot ${reportTitle}</h1>
    <p style="margin: 4px 0 0; opacity: 0.9;">LinkedIn Pipeline - ${dateStr}</p>
  </div>

  <div style="background: white; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 8px 8px; overflow: hidden;">

    <!-- Zusammenfassung -->
    <div style="padding: 20px 24px; border-bottom: 2px solid #e5e7eb;">
      <h2 style="margin: 0 0 12px; font-size: 16px; color: #374151;">Zusammenfassung</h2>
      <table style="width: 100%; border-collapse: collapse;">
        <tr>
          <td style="text-align: center; padding: 8px;">
            <div style="font-size: 28px; font-weight: 700; color: #2563eb;">${stats.total}</div>
            <div style="font-size: 12px; color: #6b7280; text-transform: uppercase;">Bewegungen</div>
          </td>
          <td style="text-align: center; padding: 8px;">
            <div style="font-size: 28px; font-weight: 700; color: #2563eb;">${stats.uniqueDeals}</div>
            <div style="font-size: 12px; color: #6b7280; text-transform: uppercase;">Deals</div>
          </td>
          <td style="text-align: center; padding: 8px;">
            <div style="font-size: 28px; font-weight: 700; color: #2563eb;">${stats.employeeCount}</div>
            <div style="font-size: 12px; color: #6b7280; text-transform: uppercase;">Mitarbeiter</div>
          </td>
        </tr>
      </table>
    </div>

    <!-- Pro Mitarbeiter -->
    <div style="padding: 20px 24px; border-bottom: 2px solid #e5e7eb;">
      <h2 style="margin: 0 0 12px; font-size: 16px; color: #374151;">Bewegungen pro Mitarbeiter</h2>
      <table style="width: 100%; border-collapse: collapse;">
        ${employeeRows}
      </table>
    </div>

    <!-- Pro Stufe -->
    <div style="padding: 20px 24px; border-bottom: 2px solid #e5e7eb;">
      <h2 style="margin: 0 0 12px; font-size: 16px; color: #374151;">Bewegungen pro Stufe</h2>
      <table style="width: 100%; border-collapse: collapse;">
        ${transitionRows}
      </table>
    </div>

    <!-- Detail-Tabelle -->
    <div style="padding: 20px 24px;">
      <h2 style="margin: 0 0 12px; font-size: 16px; color: #374151;">Alle Bewegungen</h2>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <thead>
          <tr style="background: #f3f4f6;">
            <th style="padding: 10px 12px; text-align: left; font-weight: 600; border-bottom: 2px solid #e5e7eb;">Zeit</th>
            <th style="padding: 10px 12px; text-align: left; font-weight: 600; border-bottom: 2px solid #e5e7eb;">Mitarbeiter</th>
            <th style="padding: 10px 12px; text-align: left; font-weight: 600; border-bottom: 2px solid #e5e7eb;">Deal</th>
            <th style="padding: 10px 12px; text-align: left; font-weight: 600; border-bottom: 2px solid #e5e7eb;">Verschiebung</th>
          </tr>
        </thead>
        <tbody>
          ${detailRows}
        </tbody>
      </table>
    </div>

  </div>

  <p style="text-align: center; font-size: 12px; color: #9ca3af; margin-top: 16px;">
    Automatisch generiert &bull; HubSpot ${reportTitle}
  </p>
</body>
</html>`;
}

async function sendReport(html, subject) {
  const resend = new Resend(process.env.RESEND_API_KEY);

  const to = process.env.EMAIL_TO.split(',').map((e) => e.trim());

  const { data, error } = await resend.emails.send({
    from: process.env.EMAIL_FROM,
    to,
    subject,
    html,
  });

  if (error) {
    throw new Error(`E-Mail Versand fehlgeschlagen: ${JSON.stringify(error)}`);
  }

  return data;
}

module.exports = { buildReportHtml, sendReport };
