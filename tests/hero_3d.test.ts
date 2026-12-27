import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { SAMPLE_PHONES } from '../src/data/samplePhones';

const ROOT = path.resolve(process.cwd());

test('3D Hero 1: phone3dScene uses ACESFilmicToneMapping and warm studio palette with no violet tints', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/lib/phone3dScene.ts'), 'utf8');
  assert.ok(
    src.includes('THREE.ACESFilmicToneMapping'),
    'Renderer must use THREE.ACESFilmicToneMapping for realistic brushed metal and glass highlights',
  );
  assert.ok(
    !src.includes('THREE.NoToneMapping'),
    'Must remove THREE.NoToneMapping',
  );
  for (const forbidden of ['#1b1120', '0x3b1f31', '0xe0e7ff', '0x334155', '213, 85, 117', '#be2b5b']) {
    assert.ok(
      !src.includes(forbidden),
      `phone3dScene.ts must not retain legacy cool/violet tint: ${forbidden}`,
    );
  }
  assert.ok(
    src.includes('webglcontextrestored'),
    'WebGL stage must handle webglcontextrestored alongside webglcontextlost',
  );
  assert.ok(
    src.includes('THREE.MathUtils.damp'),
    'Interactive hero stage must use frame-rate-independent exponential damping',
  );
});

test('3D Hero 2: Hero3DShowcase uses zero backdrop-blur over WebGL, collapsible dock, and clean sibling controls', () => {
  const heroPath = path.join(ROOT, 'src/components/Hero3DShowcase.tsx');
  assert.ok(fs.existsSync(heroPath), 'Hero3DShowcase.tsx must exist');
  const src = fs.readFileSync(heroPath, 'utf8');

  assert.ok(
    !/backdrop-blur|backdrop-filter/.test(src),
    'Hero3DShowcase must not place backdrop-blur/backdrop-filter over the WebGL canvas',
  );
  assert.ok(
    src.includes('Hide controls') && src.includes('Show controls'),
    'Hero3DShowcase must include a collapsible bottom control dock toggle',
  );
  assert.ok(
    src.includes('resolveShowcasePhotoSlot'),
    '2D fallback must use resolveShowcasePhotoSlot (front -> back fallback)',
  );
  assert.ok(
    !src.includes('getMissingPhotoFilesLabel(') && !src.includes('Upload:'),
    'Hero3DShowcase must never leak raw Upload:/Need: filenames to shoppers',
  );
  assert.ok(
    !src.includes('role="button"'),
    'Hero3DShowcase controls must be native sibling <button> elements with zero nested interactive roles',
  );
});

test('3D Hero 3: CatalogHome mounts unified Hero3DShowcase instead of stacked intro + flat banner', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/components/CatalogHome.tsx'), 'utf8');
  assert.ok(
    src.includes('<Hero3DShowcase'),
    'CatalogHome must render Hero3DShowcase as the unified above-the-fold hero',
  );
  assert.ok(
    !src.includes('<MotionPhoneShowcase'),
    'CatalogHome must replace the stacked MotionPhoneShowcase banner with Hero3DShowcase',
  );
});

test('3D Hero 4: Featured lineup helper prioritizes photographed phones and selects authentic default side', async () => {
  const mod = await import('../src/lib/phone3dScene');
  assert.equal(typeof mod.resolveFeaturedHeroPhones, 'function');
  assert.equal(typeof mod.getPreferredHeroView, 'function');

  const featured = mod.resolveFeaturedHeroPhones(SAMPLE_PHONES);
  assert.ok(featured.length > 0 && featured.length <= 5, 'Should return 1..5 featured hero phones');
  // Samsung Galaxy S22 (front), Google Pixel 7a (back), Apple iPhone 13 (back) have real photos
  const firstThreeNames = featured.slice(0, 3).map((p: { name: string }) => p.name);
  assert.ok(
    firstThreeNames.includes('Samsung Galaxy S22') &&
      firstThreeNames.includes('Google Pixel 7a') &&
      firstThreeNames.includes('Apple iPhone 13'),
    `Expected photographed phones first, got: ${firstThreeNames.join(', ')}`,
  );

  const galaxy = SAMPLE_PHONES.find((p) => p.name === 'Samsung Galaxy S22')!;
  const pixel = SAMPLE_PHONES.find((p) => p.name === 'Google Pixel 7a')!;
  assert.equal(mod.getPreferredHeroView(galaxy), 'angle');
  assert.equal(mod.getPreferredHeroView(pixel), 'back');
});
