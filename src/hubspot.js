const hubspot = require('@hubspot/api-client');

let client;

function getClient() {
  if (!client) {
    client = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });
  }
  return client;
}

async function getPipelineStages(pipelineName) {
  const api = getClient();
  const response = await api.crm.pipelines.pipelinesApi.getAll('deals');
  const pipeline = response.results.find(
    (p) => p.label.toLowerCase() === pipelineName.toLowerCase()
  );

  if (!pipeline) {
    const available = response.results.map((p) => p.label).join(', ');
    throw new Error(
      `Pipeline "${pipelineName}" nicht gefunden. Verfuegbare Pipelines: ${available}`
    );
  }

  const stageMap = new Map();
  for (const stage of pipeline.stages) {
    stageMap.set(stage.id, {
      label: stage.label,
      order: stage.displayOrder,
    });
  }

  // Build a map of ALL stages across ALL pipelines for resolving historical references
  const allStagesMap = new Map();
  for (const p of response.results) {
    for (const stage of p.stages) {
      allStagesMap.set(stage.id, {
        label: stage.label,
        pipelineLabel: p.label,
      });
    }
  }

  return { pipelineId: pipeline.id, stageMap, allStagesMap };
}

async function getOwners() {
  const api = getClient();
  const response = await api.crm.owners.ownersApi.getPage();
  const ownerMap = new Map();

  for (const owner of response.results) {
    const name = `${owner.firstName || ''} ${owner.lastName || ''}`.trim();
    if (owner.userId) {
      ownerMap.set(String(owner.userId), name || owner.email || 'Unbekannt');
    }
    // Also map by owner ID for deal owner lookups
    ownerMap.set(String(owner.id), name || owner.email || 'Unbekannt');
  }

  return ownerMap;
}

async function getDealsModifiedToday(pipelineId, startMs, endMs) {
  const api = getClient();
  const allDeals = [];
  let after = undefined;

  do {
    const response = await api.crm.deals.searchApi.doSearch({
      filterGroups: [
        {
          filters: [
            {
              propertyName: 'hs_lastmodifieddate',
              operator: 'GTE',
              value: String(startMs),
            },
            {
              propertyName: 'hs_lastmodifieddate',
              operator: 'LTE',
              value: String(endMs),
            },
            {
              propertyName: 'pipeline',
              operator: 'EQ',
              value: pipelineId,
            },
          ],
        },
      ],
      properties: ['dealname', 'dealstage', 'pipeline', 'hubspot_owner_id'],
      limit: 100,
      after: after,
    });

    allDeals.push(...response.results);
    after = response.paging?.next?.after;
  } while (after);

  return allDeals;
}

async function getDealsWithHistory(dealIds) {
  if (dealIds.length === 0) return [];

  const api = getClient();
  const allResults = [];

  // Batch in chunks of 50 (HubSpot limit for propertiesWithHistory)
  for (let i = 0; i < dealIds.length; i += 50) {
    const chunk = dealIds.slice(i, i + 50);
    const response = await api.crm.deals.batchApi.read({
      inputs: chunk.map((id) => ({ id })),
      properties: ['dealname', 'dealstage', 'pipeline', 'hubspot_owner_id'],
      propertiesWithHistory: ['dealstage'],
    });
    allResults.push(...response.results);

    // Small delay between batches to respect rate limits
    if (i + 50 < dealIds.length) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  return allResults;
}

function extractStageChanges(deals, startMs, endMs, stageMap, ownerMap, excludedStages = [], allStagesMap = new Map()) {
  const changes = [];

  for (const deal of deals) {
    const history = deal.propertiesWithHistory?.dealstage;
    if (!history || history.length === 0) continue;

    // Sort by timestamp ascending
    const sorted = [...history].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );

    for (let i = 0; i < sorted.length; i++) {
      const entry = sorted[i];
      const entryTime = new Date(entry.timestamp).getTime();

      // Only include changes that happened today
      if (entryTime < startMs || entryTime > endMs) continue;

      const toStageId = entry.value;
      const fromStageId = i > 0 ? sorted[i - 1].value : null;

      // Skip if stage didn't actually change
      if (fromStageId === toStageId) continue;

      const fromLabel = fromStageId
        ? stageMap.get(fromStageId)?.label
          || allStagesMap.get(fromStageId)?.label
          || `Stufe ${fromStageId}`
        : 'Neu erstellt';
      const toLabel = stageMap.get(toStageId)?.label
        || allStagesMap.get(toStageId)?.label
        || `Stufe ${toStageId}`;

      // Skip only if the TARGET stage matches an excluded pattern
      // (moves FROM an excluded stage TO another stage are still shown)
      if (isExcludedStage(toLabel, excludedStages)) {
        continue;
      }

      const userId = entry.updatedByUserId
        ? String(entry.updatedByUserId)
        : null;

      changes.push({
        dealName: deal.properties.dealname || 'Unbenannter Deal',
        dealId: deal.id,
        timestamp: entry.timestamp,
        fromStage: fromLabel,
        toStage: toLabel,
        changedBy: userId
          ? ownerMap.get(userId) || `Unbekannter Benutzer (ID: ${userId})`
          : entry.sourceType || 'Unbekannt',
      });
    }
  }

  // Sort by timestamp descending (most recent first)
  changes.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  return changes;
}

function isExcludedStage(stageLabel, excludedPatterns) {
  if (!excludedPatterns.length) return false;
  const lower = stageLabel.toLowerCase();
  return excludedPatterns.some((pattern) => lower.includes(pattern.toLowerCase()));
}

module.exports = {
  getPipelineStages,
  getOwners,
  getDealsModifiedToday,
  getDealsWithHistory,
  extractStageChanges,
};
