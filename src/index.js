require('dotenv').config();

const { getTodayRange, formatDate } = require('./utils');
const {
  getPipelineStages,
  getOwners,
  getDealsModifiedToday,
  getDealsWithHistory,
  extractStageChanges,
} = require('./hubspot');
const { buildReportHtml, sendReport } = require('./email');

async function main() {
  const timezone = process.env.TIMEZONE || 'Europe/Berlin';
  const pipelineName = process.env.PIPELINE_NAME || 'LinkedIn';
  const excludedStages = (process.env.EXCLUDED_STAGES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const reportTitle = process.env.REPORT_TITLE || 'Tagesbericht';
  console.log(`Starte HubSpot ${reportTitle}...`);
  console.log(`Pipeline: ${pipelineName}`);
  console.log(`Timezone: ${timezone}`);
  if (excludedStages.length > 0) {
    console.log(`Ausgeschlossene Stufen-Muster: ${excludedStages.join(', ')}`);
  }

  // 1. Zeitbereich berechnen (--days=N fuer Test mit vergangenen Tagen)
  const daysBack = parseInt(process.env.DAYS_BACK || '0', 10);
  let startMs, endMs, dateStr;
  if (daysBack > 0) {
    const now = new Date();
    const end = new Date(now);
    const start = new Date(now);
    start.setDate(start.getDate() - daysBack);
    start.setHours(0, 0, 0, 0);
    startMs = start.getTime();
    endMs = end.getTime();
    dateStr = `Letzte ${daysBack} Tage`;
  } else {
    ({ startMs, endMs, dateStr } = getTodayRange(timezone));
  }
  const formattedDate = daysBack > 0 ? `Letzte ${daysBack} Tage` : formatDate(new Date(), timezone);
  console.log(`Zeitraum: ${formattedDate} (${startMs} - ${endMs})`);

  // 2. Pipeline-Stages holen
  console.log('Lade Pipeline-Stufen...');
  const { pipelineId, stageMap, allStagesMap } = await getPipelineStages(pipelineName);
  console.log(`Pipeline gefunden (ID: ${pipelineId}), ${stageMap.size} Stufen`);

  // 3. Owners holen
  console.log('Lade Mitarbeiter...');
  const ownerMap = await getOwners();
  console.log(`${ownerMap.size} Eintraege geladen`);

  // 4. Deals suchen die heute geaendert wurden
  console.log('Suche nach heute geaenderten Deals...');
  const deals = await getDealsModifiedToday(pipelineId, startMs, endMs);
  console.log(`${deals.length} Deals heute geaendert`);

  let changes = [];

  if (deals.length > 0) {
    // 5. Deals mit History laden
    console.log('Lade Deal-Historie...');
    const dealIds = deals.map((d) => d.id);
    const dealsWithHistory = await getDealsWithHistory(dealIds);

    // 6. Stage-Changes extrahieren
    changes = extractStageChanges(
      dealsWithHistory,
      startMs,
      endMs,
      stageMap,
      ownerMap,
      excludedStages,
      allStagesMap
    );
    console.log(`${changes.length} Stage-Aenderungen gefunden (nach Ausschluss-Filter)`);
  }

  // 7. HTML E-Mail rendern
  const subject = `HubSpot ${reportTitle} - ${formattedDate}`;
  const html = buildReportHtml(changes, formattedDate, timezone, reportTitle);

  // 8. E-Mail senden
  console.log(`Sende E-Mail an ${process.env.EMAIL_TO}...`);
  const result = await sendReport(html, subject);
  console.log(`E-Mail gesendet! ID: ${result.id}`);
}

main().catch((err) => {
  console.error('Fehler:', err.message);
  process.exit(1);
});
