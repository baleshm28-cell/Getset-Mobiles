import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { SAMPLE_PHONES } from '../src/data/samplePhones';
import { resolveShowcasePhotoSlot } from '../src/components/PhoneVisual';

const ROOT = path.resolve(process.cwd());

test('Live browser fix 1: MotionPhoneShowcase does not wrap inner button inside role="button"', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/MotionPhoneShowcase.tsx'), 'utf8');
  const pillIdx = src.indexOf('ref={pillRef}');
  assert.ok(pillIdx > 0, 'Expected pillRef container in MotionPhoneShowcase');
  const pillTag = src.slice(Math.max(0, pillIdx - 40), pillIdx + 300);
  assert.ok(
    !pillTag.includes('role="button"'),
    'Outer pill container must not carry role="button" when it contains the add-to-bag <button>',
  );
  assert.ok(
    src.includes('onClick={openConfigurator}') || src.includes('openConfigurator()'),
    'Inspect CTA must remain wired as an accessible sibling button',
  );
});

test('Live browser fix 2: resolveShowcasePhotoSlot falls back to back/available slot when front is missing', () => {
  const backOnlyPhone = {
    ...SAMPLE_PHONES[0],
    id: 901,
    frontPhotoUrl: undefined,
    backPhotoUrl: 'https://example.com/back.jpg',
    unitPhotos: undefined,
    referencePhotos: undefined,
  };
  const slot = resolveShowcasePhotoSlot(backOnlyPhone, 'front');
  assert.ok(slot, 'Expected a fallback slot when back photo exists');
  assert.equal(slot?.url, 'https://example.com/back.jpg');
  assert.equal(slot?.side, 'back');
});

test('Live browser fix 3: Public storefront cards and showcase do not leak raw Need:/Upload: filenames', () => {
  const visualSrc = fs.readFileSync(path.join(ROOT, 'src/components/PhoneVisual.tsx'), 'utf8');
  const showcaseSrc = fs.readFileSync(path.join(ROOT, 'src/components/MotionPhoneShowcase.tsx'), 'utf8');

  assert.ok(
    !visualSrc.includes('Upload: {expectedFile}'),
    'PhoneSlotImage must not display raw Upload: filename checklist to shoppers',
  );
  assert.ok(
    !visualSrc.includes('{missingNeedLine}'),
    'PhoneDuo must not display raw Need: filename checklist to shoppers',
  );
  assert.ok(
    !showcaseSrc.includes('getMissingPhotoFilesLabel('),
    'MotionPhoneShowcase must not display raw Need: filename checklist to shoppers',
  );
});
