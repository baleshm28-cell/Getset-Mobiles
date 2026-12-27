import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

test('Bug 2: App.tsx clears accessDeniedRoute on Back, Shop Section, Orders Tab, and Checkout exits', () => {
  const src = readProjectFile('src/App.tsx');
  assert.ok(src.includes('const clearAccessDenied = useCallback('), 'clearAccessDenied helper must exist');

  for (const fnName of [
    'const handleNavigate =',
    'const handleSelectShopSection =',
    'const handleSelectOrdersTab =',
    'const handleGoBack =',
    'const handleOpenCheckout =',
  ]) {
    const start = src.indexOf(fnName);
    assert.ok(start > 0, `${fnName} must exist`);
    const snippet = src.slice(start, start + 650);
    assert.ok(
      snippet.includes('clearAccessDenied()'),
      `${fnName} must invoke clearAccessDenied() so users cannot get trapped on Access restricted`,
    );
  }
});

test('Bug 3: handleToggleCart allows removing Reserved/Sold phones already in cart', () => {
  const appSrc = readProjectFile('src/App.tsx');
  const start = appSrc.indexOf('const handleToggleCart =');
  assert.ok(start > 0, 'handleToggleCart must exist');
  const snippet = appSrc.slice(start, start + 650);
  assert.ok(
    snippet.includes('toggleCartItem(cart, phones, phoneId)'),
    'handleToggleCart must delegate to toggleCartItem',
  );
  assert.ok(
    appSrc.includes('onRemoveUnavailable={handleRemoveUnavailableFromCart}'),
    'CartDrawer must receive onRemoveUnavailable handler',
  );
  const stateSrc = readProjectFile('src/lib/storefrontState.ts');
  const existsIdx = stateSrc.indexOf('if (cart.includes(phoneId))');
  const statusCheckIdx = stateSrc.indexOf("phone.status !== 'Available'");
  assert.ok(existsIdx > 0 && statusCheckIdx > 0, 'Both exists check and status check must exist');
  assert.ok(
    existsIdx < statusCheckIdx,
    'exists check must execute BEFORE availability guard so removing unavailable phones always succeeds',
  );
});

test('Bug 4: CheckoutView is keyed by selectedPhoneId and checkoutMode to reset wizard state', () => {
  const src = readProjectFile('src/App.tsx');
  const idx = src.indexOf('<CheckoutView');
  assert.ok(idx > 0, 'CheckoutView render must exist');
  const snippet = src.slice(idx, idx + 220);
  assert.ok(
    snippet.includes("key={`${selectedPhoneId ?? 'none'}-${checkoutMode}`}"),
    'CheckoutView must be keyed by phone ID and checkout mode',
  );
});

test('Bug 5: CatalogHome View all handlers and brand tiles sync galleryCategory', () => {
  const src = readProjectFile('src/components/CatalogHome.tsx');
  const under10kIdx = src.indexOf("id: 'under-10k'");
  assert.ok(under10kIdx > 0);
  assert.ok(
    src.slice(under10kIdx, under10kIdx + 240).includes("setGalleryCategory('all')"),
    'Under ₹10,000 View all must reset galleryCategory to all',
  );
  const likeNewIdx = src.indexOf("id: 'like-new'");
  assert.ok(likeNewIdx > 0);
  assert.ok(
    src.slice(likeNewIdx, likeNewIdx + 240).includes("setGalleryCategory('likenew')"),
    'Like new View all must set galleryCategory to likenew',
  );
  const brandIdx = src.indexOf('brandSummaries.map((b) =>');
  assert.ok(brandIdx > 0);
  assert.ok(
    src.slice(brandIdx, brandIdx + 420).includes("setGalleryCategory('all')"),
    'Brand filter card click must reset galleryCategory to all',
  );
});

test('Bug 6: CartDrawer resolves any available gallery slot with compactFallback', () => {
  const src = readProjectFile('src/components/CartDrawer.tsx');
  assert.ok(
    src.includes('resolvePhoneGallery(phone)'),
    'CartDrawer must use resolvePhoneGallery so non-front photos display',
  );
  assert.ok(
    src.includes('allAvailableSlots[0]'),
    'CartDrawer must pick the first available gallery slot',
  );
  assert.ok(
    src.includes('compactFallback'),
    'CartDrawer thumbnail must use compactFallback inside 80x80 frame',
  );
});

test('Bug 7: Leftover violet/purple theme tokens removed from active storefront chrome and styles', () => {
  const css = readProjectFile('src/index.css');
  const nav = readProjectFile('src/components/NavigationShell.tsx');
  const map = readProjectFile('src/components/AdminShopMap.tsx');
  const sell = readProjectFile('src/components/SellView.tsx');

  assert.equal(/rgba\((46,\s*16,\s*101|14,\s*5,\s*42|15,\s*7,\s*45)/.test(css), false);
  assert.equal(nav.includes('bg-[#6d28d9]'), false);
  assert.equal(map.includes('#7C3AED'), false);
  assert.equal(sell.includes('bg-violet-500/15'), false);
});
