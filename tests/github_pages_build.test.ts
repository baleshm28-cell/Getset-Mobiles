import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { LICENSED_PHONE_MEDIA } from '../src/data/phoneMediaLicense.ts';

test('Vite config uses relative base "./" for GitHub Pages subpath compatibility', () => {
  const viteConfig = fs.readFileSync(path.resolve(process.cwd(), 'vite.config.ts'), 'utf8');
  assert.match(viteConfig, /base:\s*['"]\.\/['"]/);
});

test('Licensed phone media uses relative asset paths without leading slash', () => {
  for (const media of Object.values(LICENSED_PHONE_MEDIA)) {
    assert.ok(
      media.localPath.startsWith('./assets/phones/'),
      `Expected relative ./assets/phones/ path for ${media.modelName}, got ${media.localPath}`,
    );
  }
});

test('GitHub Pages deployment artifacts (.nojekyll and deploy-pages workflow) are present', () => {
  assert.ok(
    fs.existsSync(path.resolve(process.cwd(), 'public/.nojekyll')),
    'public/.nojekyll should exist',
  );
  const workflowPath = path.resolve(process.cwd(), '.github/workflows/deploy-pages.yml');
  assert.ok(fs.existsSync(workflowPath), 'GitHub Pages deploy workflow should exist');
  const workflow = fs.readFileSync(workflowPath, 'utf8');
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /path:\s*\.\/dist/);
  assert.ok(!workflow.includes('npm ci'), 'Workflow should use npm install since package-lock.json is not tracked');
});
