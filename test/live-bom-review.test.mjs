import assert from 'node:assert/strict';
import test from 'node:test';
import { indexItems, observedChanges, reviewSource } from '../src/live-bom-review.mjs';

const mudmat = { lineId: 'MUD-1', description: 'Mud mats', unit: 'EA', listedQuantity: 40 };
const published = { ...mudmat, siteQuantity: 50 };
const evidence = { ...mudmat, listedQuantity: 30 };

test('repeated conflicting evidence asks a question and preserves the site override', () => {
  const shared = Object.freeze([Object.freeze(published)]);
  const proposed = [evidence];
  const first = reviewSource(shared, proposed);
  assert.deepEqual(reviewSource(shared, proposed), first);
  assert.equal(first.length, 1);
  assert.equal(first[0].type, 'quantity-conflict');
  assert.deepEqual(first[0].saved, { value: 50, basis: 'saved site quantity' });
  assert.deepEqual(first[0].evidence, { value: 30, basis: 'listed quantity' });
  assert.equal(shared[0].siteQuantity, 50);
  assert.deepEqual(reviewSource(shared, [{ ...evidence, listedQuantity: 50 }]), []);
});

test('explicit zero is meaningful; placeholder, missing and changed units get review', () => {
  const zero = { ...mudmat, siteQuantity: 0 };
  assert.deepEqual(reviewSource([zero], [{ ...evidence, listedQuantity: 0 }]), []);
  const [unitChange] = reviewSource([zero], [{ ...evidence, unit: 'SF' }]);
  assert.equal(unitChange.type, 'unit');
  const [placeholder] = reviewSource([published], [{
    ...evidence, listedQuantity: null, monroeEstimate: { quantity: 0, basis: 'PLANNING_PLACEHOLDER', formula: '1 × 0 = 0 EA' },
  }]);
  assert.equal(placeholder.type, 'missing-quantity');
  assert.deepEqual(placeholder.evidence, null);
  assert.equal(placeholder.evidenceDetails, 'Planning placeholder. Quantity needs confirmation.');
});

test('history distinguishes changes in published quantities from changes in source evidence', () => {
  const [sharedChange] = observedChanges([mudmat], [published]);
  const [sourceChange] = observedChanges([mudmat], [evidence]);
  assert.deepEqual(sharedChange.changes, [{ field: 'siteQuantity', previous: null, current: 50 }]);
  assert.deepEqual(sourceChange.changes, [{ field: 'listedQuantity', previous: 40, current: 30 }]);
  assert.throws(() => indexItems([mudmat, evidence]), /duplicate row ID/);
});


test('manually added rows without a quantity stay visible even without an export row', () => {
  const manual = {
    lineId: 'SITE-MINERAL-WOOL', description: 'Mineral wool', phase: 'Finishing',
    stage: 'Truss Area Finish', unit: 'SQFT', createdBySite: true, siteChecked: true,
  };
  const questions = reviewSource([mudmat, manual], [mudmat]);
  assert.equal(questions.length, 1);
  const [question] = questions;
  assert.equal(question.type, 'manual-quantity');
  assert.equal(question.id, manual.lineId);
  assert.equal(question.workArea, manual.stage);
  assert.equal(question.saved, null);
  assert.equal(question.evidence, null);
  assert.deepEqual(reviewSource([mudmat, { ...manual, siteQuantity: 0 }], [mudmat]), []);
  assert.deepEqual(reviewSource([mudmat, { ...manual, siteQuantity: 50 }], [mudmat]), []);
});
