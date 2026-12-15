import { isDeepStrictEqual } from 'node:util';

const trackedFields = ['description', 'phase', 'stage', 'categoryPath', 'unit', 'listedQuantity',
  'siteQuantity', 'siteChecked', 'specification', 'vendor', 'partNumber', 'itemNotes',
  'lineNotes', 'owner', 'procurementMethod', 'manualOrder', 'quantityBasis', 'monroeEstimate'];

export function indexItems(items) {
  if (!Array.isArray(items) || !items.length) throw new Error('Missing BOM items.');
  const indexed = new Map();
  for (const item of items) {
    if (typeof item?.lineId !== 'string' || !item.lineId || indexed.has(item.lineId) ||
        typeof item.description !== 'string' || !item.description.trim()) {
      throw new Error('BOM has a missing or duplicate row ID, or an invalid item name.');
    }
    indexed.set(item.lineId, item);
  }
  return indexed;
}

function changesBetween(before, after, fields) {
  return fields.flatMap(field => {
    const previous = before[field] ?? null;
    const current = after[field] ?? null;
    return isDeepStrictEqual(previous, current) ? [] : [{ field, previous, current }];
  });
}

export function observedChanges(before, after) {
  const old = indexItems(before);
  const current = indexItems(after);
  return [...new Set([...old.keys(), ...current.keys()])].sort().flatMap(id => {
    const a = old.get(id), b = current.get(id);
    const item = { id, name: (b ?? a).description };
    if (!a) return [{ ...item, type: 'Added' }];
    if (!b) return [{ ...item, type: 'Removed' }];
    const changes = changesBetween(a, b, trackedFields);
    return changes.length ? [{ ...item, type: 'Updated', changes }] : [];
  });
}

function quantity(item, includeSite) {
  if (includeSite && Number.isFinite(item.siteQuantity)) {
    return { value: item.siteQuantity, basis: 'saved site quantity' };
  }
  if (Number.isFinite(item.listedQuantity)) {
    return { value: item.listedQuantity, basis: 'listed quantity' };
  }
  const estimate = item.monroeEstimate;
  if (Number.isFinite(estimate?.quantity) && estimate.basis !== 'PLANNING_PLACEHOLDER') {
    return { value: estimate.quantity, basis: estimate.basis || 'planning estimate' };
  }
  return null;
}

export function reviewSource(liveItems, sourceItems) {
  const shared = indexItems(liveItems);
  const source = indexItems(sourceItems);
  return [...new Set([...shared.keys(), ...source.keys()])].sort().flatMap(id => {
    const live = shared.get(id);
    const incoming = source.get(id);
    const row = live ?? incoming;
    const item = { id, name: row.description, phase: row.phase ?? null, workArea: row.stage ?? null,
      liveUnit: live?.unit ?? null, sourceUnit: incoming?.unit ?? null,
      saved: live ? quantity(live, true) : null, evidence: incoming ? quantity(incoming, false) : null,
      evidenceDetails: incoming?.listedQuantity != null
        ? (typeof incoming.checklistSource === 'string' && incoming.checklistSource) || 'Source export listed quantity'
        : incoming?.monroeEstimate?.basis === 'PLANNING_PLACEHOLDER'
          ? 'Planning placeholder. Quantity needs confirmation.'
          : incoming?.monroeEstimate?.formula ?? incoming?.monroeEstimate?.assumption ?? null };
    if (!live) return [{ ...item, type: 'new-row', question: 'Does this source row belong in the shared site BOM?' }];
    if (live.createdBySite && !item.saved && !item.evidence) return [{
      ...item, type: 'manual-quantity',
      question: 'Confirm the site scope, quantity and supporting evidence for this manually added item.',
    }];
    if (!incoming) return live.createdBySite ? [] : [{
      ...item, type: 'missing-source', question: 'Is this still needed on site, or did the source omit or replace it?',
    }];
    if (live.unit?.trim().toUpperCase() !== incoming.unit?.trim().toUpperCase()) return [{
      ...item, type: 'unit', question: 'Which unit and package size apply to this item?',
    }];
    if (item.saved && item.evidence && item.saved.value !== item.evidence.value) return [{
      ...item, type: 'quantity-conflict',
      question: 'Which quantity should the site use? Confirm whether the difference is scope, a site override, or newer evidence.',
    }];
    if (!item.saved && item.evidence) return [{
      ...item, type: 'new-quantity', question: 'Does this evidence support entering a site quantity?',
    }];
    if (!item.evidence && (item.saved || (!live.siteChecked && !live.createdBySite))) return [{
      ...item, type: 'missing-quantity', question: 'What source confirms the quantity or that this item is conditional?',
    }];
    return [];
  });
}
