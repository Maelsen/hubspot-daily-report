/**
 * Test-Script: Verifiziert die HubSpot API-Verbindung und zeigt das rohe
 * Response-Format fuer Deal-Property-History.
 *
 * Ausfuehren: node src/test-api.js
 * Voraussetzung: .env mit HUBSPOT_ACCESS_TOKEN
 */
require('dotenv').config();

const hubspot = require('@hubspot/api-client');

async function main() {
  if (!process.env.HUBSPOT_ACCESS_TOKEN) {
    console.error('FEHLER: HUBSPOT_ACCESS_TOKEN nicht gesetzt. Bitte .env Datei anlegen.');
    process.exit(1);
  }

  const client = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

  // 1. Pipelines abrufen
  console.log('=== PIPELINES ===');
  const pipelines = await client.crm.pipelines.pipelinesApi.getAll('deals');
  for (const p of pipelines.results) {
    console.log(`Pipeline: "${p.label}" (ID: ${p.id})`);
    console.log(`  Stufen (${p.stages.length}):`);
    for (const s of p.stages.sort((a, b) => a.displayOrder - b.displayOrder)) {
      console.log(`    ${s.displayOrder}. "${s.label}" (ID: ${s.id})`);
    }
    console.log('');
  }

  // 2. Owners abrufen
  console.log('=== OWNERS ===');
  const owners = await client.crm.owners.ownersApi.getPage();
  for (const o of owners.results) {
    console.log(`Owner: ${o.firstName} ${o.lastName} (userId: ${o.userId}, id: ${o.id}, email: ${o.email})`);
  }
  console.log('');

  // 3. Einen Deal mit History abrufen
  console.log('=== DEAL MIT HISTORY (Stichprobe) ===');
  const pipelineName = process.env.PIPELINE_NAME || 'LinkedIn';
  const pipeline = pipelines.results.find(
    (p) => p.label.toLowerCase() === pipelineName.toLowerCase()
  );

  if (!pipeline) {
    console.error(`Pipeline "${pipelineName}" nicht gefunden!`);
    process.exit(1);
  }

  // Suche einen kuerzlich geaenderten Deal
  const searchResult = await client.crm.deals.searchApi.doSearch({
    filterGroups: [
      {
        filters: [
          { propertyName: 'pipeline', operator: 'EQ', value: pipeline.id },
        ],
      },
    ],
    properties: ['dealname', 'dealstage', 'hubspot_owner_id'],
    sorts: [{ propertyName: 'hs_lastmodifieddate', direction: 'DESCENDING' }],
    limit: 1,
  });

  if (searchResult.results.length === 0) {
    console.log('Keine Deals gefunden.');
    process.exit(0);
  }

  const dealId = searchResult.results[0].id;
  const dealName = searchResult.results[0].properties.dealname;
  console.log(`Letzter geaenderter Deal: "${dealName}" (ID: ${dealId})`);
  console.log('');

  // Batch-Read mit propertiesWithHistory
  const batchResult = await client.crm.deals.batchApi.read({
    inputs: [{ id: dealId }],
    properties: ['dealname', 'dealstage', 'hubspot_owner_id'],
    propertiesWithHistory: ['dealstage'],
  });

  const deal = batchResult.results[0];
  console.log('=== RAW HISTORY RESPONSE ===');
  console.log(JSON.stringify(deal.propertiesWithHistory, null, 2));
  console.log('');

  // Auswertung
  const history = deal.propertiesWithHistory?.dealstage;
  if (history && history.length > 0) {
    console.log(`=== HISTORY EINTRAEGE (${history.length}) ===`);
    for (const entry of history) {
      const stageLabel = pipeline.stages.find((s) => s.id === entry.value)?.label || entry.value;
      console.log(`  ${entry.timestamp} | Stage: "${stageLabel}" | Source: ${entry.sourceType} | User: ${entry.updatedByUserId || 'N/A'}`);
    }
  } else {
    console.log('Keine dealstage History fuer diesen Deal.');
  }

  console.log('');
  console.log('=== TEST ABGESCHLOSSEN ===');
}

main().catch((err) => {
  console.error('Fehler:', err.message);
  if (err.body) console.error('API Response:', JSON.stringify(err.body, null, 2));
  process.exit(1);
});
