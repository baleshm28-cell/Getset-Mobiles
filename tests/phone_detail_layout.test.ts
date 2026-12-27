import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const detailSource = readFileSync(
  resolve(process.cwd(), 'src/components/PhoneDetailView.tsx'),
  'utf8',
);

test('PhoneDetailView: Condition, inclusions & checks uses single-column rows with safe text wrapping', () => {
  const condSectionMatch = detailSource.match(
    /<section\s+aria-label=\{tr\.conditionChecksHeading\}[\s\S]*?<\/section>/,
  );
  assert.ok(condSectionMatch, 'Condition, inclusions & checks section should exist');
  const condSection = condSectionMatch[0];

  assert.ok(
    condSection.includes('min-w-0') && condSection.includes('overflow-hidden'),
    'Condition section card must include min-w-0 and overflow-hidden to prevent grid blowout',
  );
  assert.ok(
    !condSection.includes('sm:grid-cols-2'),
    'Condition rows must not squeeze long descriptions into a 2-column sub-grid',
  );
  assert.ok(
    condSection.includes('grid-cols-1 gap-2'),
    'Condition rows should use full-card-width single-column layout',
  );
  assert.ok(
    condSection.includes('min-w-0 flex-1 break-words [overflow-wrap:anywhere]'),
    'Condition row values must wrap safely within their flex bounds',
  );
});

test('PhoneDetailView: Phone specs section stacks label above value without horizontal cramping', () => {
  const specsIdx = detailSource.indexOf('{tr.phoneSpecsHeading}');
  const condIdx = detailSource.indexOf('{tr.conditionChecksHeading}');
  assert.ok(specsIdx > 0 && condIdx > specsIdx, 'Phone specs section should precede Condition checks');
  const specsSection = detailSource.slice(specsIdx - 160, condIdx);

  assert.ok(
    specsSection.includes('min-w-0') && specsSection.includes('overflow-hidden'),
    'Phone specs card must constrain width with min-w-0 overflow-hidden',
  );
  assert.ok(
    specsSection.includes('flex-col items-start gap-1.5 overflow-hidden'),
    'Phone specs tiles should stack label above value cleanly',
  );
  assert.ok(
    specsSection.includes('break-words [overflow-wrap:anywhere]'),
    'Phone specs values should wrap cleanly without overflowing tile bounds',
  );
});
