import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Runs only through playwright.options.config.ts, against the demo started
// with AVE_DEMO_PROFILE=options (see demo/astro.config.mjs).

const welcomeSource = fileURLToPath(
  new URL('../../demo/src/content/guides/welcome.md', import.meta.url),
);
const secondSource = fileURLToPath(
  new URL('../../demo/src/content/guides/second.md', import.meta.url),
);

async function enableEditor(page: Page): Promise<{ toolbar: Locator; workbench: Locator }> {
  const toolbar = page.locator('astro-dev-toolbar').last();
  const workbench = toolbar.locator('.workbench');
  if (!(await workbench.isVisible().catch(() => false))) {
    const opener = toolbar.getByRole('button', { name: 'Visual Editor', exact: true });
    await opener.click();
    const deadline = Date.now() + 2_000;
    let opened = false;
    while (!opened && Date.now() < deadline) {
      opened = await workbench.isVisible().catch(() => false);
      if (!opened) await page.waitForTimeout(100);
    }
    if (!opened) await opener.evaluate((element: HTMLElement) => element.click());
  }
  await expect(workbench).toBeVisible();
  return { toolbar, workbench };
}

async function openGuide(page: Page, path: string): Promise<void> {
  // First-ever hit on a route can abort while Vite optimises; retry once.
  await page.goto(path).catch(() => page.goto(path));
}

/**
 * Restores fixture files and waits for the reload Astro triggers for a changed
 * content file, so the next test does not race that navigation.
 */
async function restoreFiles(page: Page, files: Array<[string, string]>): Promise<void> {
  let changed = false;
  for (const [path, contents] of files) {
    if ((await readFile(path, 'utf8')) === contents) continue;
    await writeFile(path, contents);
    changed = true;
  }
  if (changed) await page.waitForEvent('load', { timeout: 5_000 }).catch(() => undefined);
}

function changedLines(before: string, after: string): Array<[string, string]> {
  const left = before.split('\n');
  const right = after.split('\n');
  expect(right).toHaveLength(left.length);
  return left
    .map((line, index): [string, string] => [line, right[index]!])
    .filter(([line, next]) => line !== next);
}

test('routeField saves a repeated frontmatter label to the route file without a dialog', async ({
  page,
}) => {
  const originalWelcome = await readFile(welcomeSource, 'utf8');
  const originalSecond = await readFile(secondSource, 'utf8');
  try {
    await openGuide(page, '/guides/welcome/');
    const { toolbar, workbench } = await enableEditor(page);
    const eyebrow = page.locator('main p.eyebrow');
    await expect(eyebrow).toHaveText('Field guide');
    // "Field guide" exists in welcome.md and second.md. Without routeField it
    // stays ambiguous; with it, the route's own file wins.
    await expect
      .poll(async () => eyebrow.getAttribute('data-astro-ve-protection'), { timeout: 10_000 })
      .toBe('unlocked');

    await eyebrow.dispatchEvent('click');
    const inspector = toolbar.locator('.selection-inspector');
    await expect(inspector).toBeVisible();
    await inspector.getByRole('tab', { name: 'Advanced' }).click();
    await expect(inspector.locator('.inspector-file')).toHaveText('src/content/guides/welcome.md');
    await expect(inspector.locator('.inspector-source-path')).toHaveText('frontmatter.eyebrow');
    await inspector.getByRole('tab', { name: 'Content' }).click();
    await inspector.locator('textarea').fill('Field guide, edited');
    await page.waitForTimeout(450);

    await workbench.getByRole('button', { name: 'Open changes tray, 1 queued change' }).click();
    await workbench.getByRole('button', { name: /Save and apply \(1\)/ }).click();
    const review = toolbar.getByRole('dialog', { name: 'Save and apply' });
    await expect(review).toBeVisible();
    await review.getByRole('button', { name: 'Save and apply' }).dispatchEvent('click');

    await expect
      .poll(async () => readFile(welcomeSource, 'utf8'))
      .toContain('eyebrow: Field guide, edited');
    expect(changedLines(originalWelcome, await readFile(welcomeSource, 'utf8'))).toEqual([
      ['eyebrow: Field guide', 'eyebrow: Field guide, edited'],
    ]);
    expect(await readFile(secondSource, 'utf8')).toBe(originalSecond);
  } finally {
    await restoreFiles(page, [
      [welcomeSource, originalWelcome],
      [secondSource, originalSecond],
    ]);
  }
});

test('routeField points the SEO dialog at the content file that declares the route', async ({
  page,
}) => {
  const originalWelcome = await readFile(welcomeSource, 'utf8');
  try {
    await openGuide(page, '/guides/welcome/');
    const { toolbar, workbench } = await enableEditor(page);
    await workbench.getByRole('tab', { name: 'Page' }).click();
    const seoDialog = toolbar.locator('dialog').filter({ hasText: 'Edit SEO' });
    await expect(seoDialog).toBeVisible();
    // Without routeField the dialog would name src/pages/guides/welcome.astro,
    // which does not exist.
    await expect(seoDialog.locator('.dialog-file')).toHaveText('src/content/guides/welcome.md');
    await expect(seoDialog.locator('[name="title"]')).toBeEnabled();
    await expect(seoDialog.locator('[name="title"]')).toHaveValue('Welcome to the guides');
    await seoDialog.locator('[name="title"]').fill('Welcome to the guides, reviewed');
    await seoDialog.getByRole('button', { name: 'Queue SEO change' }).click();
    await expect(page).toHaveTitle('Welcome to the guides, reviewed');

    await workbench.getByRole('button', { name: 'Open changes tray, 1 queued change' }).click();
    await workbench.getByRole('button', { name: /Save and apply \(1\)/ }).click();
    const review = toolbar.getByRole('dialog', { name: 'Save and apply' });
    await expect(review).toBeVisible();
    await expect(review).toContainText('src/content/guides/welcome.md');
    await review.getByRole('button', { name: 'Save and apply' }).dispatchEvent('click');

    await expect
      .poll(async () => readFile(welcomeSource, 'utf8'))
      .toContain('title: Welcome to the guides, reviewed');
    expect(changedLines(originalWelcome, await readFile(welcomeSource, 'utf8'))).toEqual([
      ['title: Welcome to the guides', 'title: Welcome to the guides, reviewed'],
    ]);
  } finally {
    await restoreFiles(page, [[welcomeSource, originalWelcome]]);
  }
});

test('seoFields offers only the configured SEO fields', async ({ page }) => {
  await openGuide(page, '/guides/second/');
  const { toolbar, workbench } = await enableEditor(page);
  await workbench.getByRole('tab', { name: 'Page' }).click();
  const seoDialog = toolbar.locator('dialog').filter({ hasText: 'Edit SEO' });
  await expect(seoDialog).toBeVisible();
  await expect(seoDialog.locator('.dialog-file')).toHaveText('src/content/guides/second.md');
  await expect(seoDialog.locator('[name="title"]')).toBeVisible();
  await expect(seoDialog.locator('[name="title"]')).toBeEnabled();
  await expect(seoDialog.locator('[name="description"]')).toBeVisible();
  for (const hidden of ['keywords', 'canonical', 'ogTitle', 'ogDescription', 'robots']) {
    await expect(seoDialog.locator(`[name="${hidden}"]`)).toBeHidden();
  }
  // Hidden fields are not reported as greyed out.
  await expect(seoDialog.locator('.seo-status')).toHaveText('');
  await seoDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(seoDialog).toBeHidden();
});

test('markdownBodyMatch: whole keeps a label that only occurs inside a word protected', async ({
  page,
}) => {
  await openGuide(page, '/guides/welcome/');
  await enableEditor(page);
  // The eyebrow resolves in the same zero-step pass, so once it is unlocked
  // the pass has answered for the crumb too.
  await expect
    .poll(async () => page.locator('main p.eyebrow').getAttribute('data-astro-ve-protection'), {
      timeout: 10_000,
    })
    .toBe('unlocked');
  const crumb = page.locator('main p.crumb');
  await expect(crumb).toHaveText('Guide');
  // With substring matching "Guide" would map into "Guidelines" in welcome.md.
  expect(await crumb.getAttribute('data-astro-ve-protection')).not.toBe('unlocked');
});

test('showEditorSetup lets a local owner open Editor Setup', async ({ page }) => {
  await openGuide(page, '/guides/second/');
  const { workbench } = await enableEditor(page);
  const setup = workbench.locator('.setup-toggle');
  await expect(setup).toBeVisible();
  await setup.click();
  await expect(workbench).toHaveAttribute('data-mode', 'setup');
  await expect(setup).toHaveAttribute('aria-pressed', 'true');
  await workbench.getByRole('button', { name: '← Back to editor' }).click();
  await expect(workbench).not.toHaveAttribute('data-mode', 'setup');
  await expect(setup).toBeVisible();
});

test('selects a table cell like other inventoried text', async ({ page }) => {
  await openGuide(page, '/guides/welcome/');
  const { toolbar } = await enableEditor(page);
  const cell = page.locator('main table.facts td');
  await expect(cell).toHaveText('Collection file');
  await expect
    .poll(async () => cell.getAttribute('data-astro-ve-protection'), { timeout: 10_000 })
    .toBe('unlocked');

  await cell.dispatchEvent('click');
  const inspector = toolbar.locator('.selection-inspector');
  await expect(inspector).toBeVisible();
  await inspector.getByRole('tab', { name: 'Advanced' }).click();
  await expect(inspector.locator('.inspector-file')).toHaveText('src/pages/guides/[...slug].astro');
});

test('showDiscoveryReasons explains why a text stays protected', async ({ page }) => {
  await openGuide(page, '/guides/welcome/');
  const { toolbar } = await enableEditor(page);
  // The eyebrow resolves in the same zero-step pass, so once it is unlocked
  // the pass has answered for the other texts too.
  await expect
    .poll(async () => page.locator('main p.eyebrow').getAttribute('data-astro-ve-protection'), {
      timeout: 10_000,
    })
    .toBe('unlocked');
  const inspector = toolbar.locator('.selection-inspector');
  const lockCard = inspector.locator('.selection-lock-card');

  // Only occurs inside the word "Guidelines" of a Markdown body.
  await page.locator('main p.crumb').dispatchEvent('click');
  await expect(inspector).toBeVisible();
  await expect(lockCard).toContainText('inside a longer word');

  // Assembled from parts in code, so no source file holds it.
  await page.locator('main p.stamp').dispatchEvent('click');
  await expect(lockCard).toContainText('does not occur literally in any of the');

  // The same paragraph twice in the route's own file.
  await openGuide(page, '/guides/second/');
  await enableEditor(page);
  // The eyebrow of this page is ambiguous (see the source dialog test), so the
  // heading, owned by the route's file, marks the end of the pass.
  await expect
    .poll(async () => page.locator('main h1').getAttribute('data-astro-ve-protection'), {
      timeout: 10_000,
    })
    .toBe('unlocked');
  await page.locator('main p', { hasText: 'Read this line twice.' }).first().dispatchEvent('click');
  await expect(lockCard).toContainText('occurs 2 times in one source file');
  await expect(lockCard).toContainText('2 of them are in this page’s own file');
});

test('source dialog names file and field path and preselects nothing', async ({ page }) => {
  const originalWelcome = await readFile(welcomeSource, 'utf8');
  const originalSecond = await readFile(secondSource, 'utf8');
  try {
    await openGuide(page, '/guides/second/');
    const { toolbar, workbench } = await enableEditor(page);
    const eyebrow = page.locator('main p.eyebrow');
    await expect(eyebrow).toHaveText('Field guide');
    // The heading is owned by this route's file and unlocks on its own. The
    // eyebrow stays locked: two candidates carry a route-field match.
    await expect
      .poll(async () => page.locator('main h1').getAttribute('data-astro-ve-protection'), {
        timeout: 10_000,
      })
      .toBe('unlocked');
    expect(await eyebrow.getAttribute('data-astro-ve-protection')).not.toBe('unlocked');

    await workbench.locator('.setup-toggle').click();
    const manager = workbench.locator('details.manage-text');
    if (await manager.count()) {
      await manager.evaluate((element: HTMLDetailsElement) => {
        element.open = true;
      });
    }
    const row = workbench
      .locator('article.inventory-item.status-unresolved')
      .filter({ has: page.locator('.inventory-copy', { hasText: 'Field guide' }) })
      .first();
    await row.locator('.discover-source').click();

    const dialog = toolbar.getByRole('dialog', { name: 'Which source owns this text?' });
    await expect(dialog).toBeVisible();
    const candidates = dialog.locator('.source-candidate');
    await expect(candidates).toHaveCount(3);
    const files = await candidates.locator('strong').allTextContents();
    expect([...files].sort()).toEqual([
      'src/content/guides/second.md',
      'src/content/guides/second.md',
      'src/content/guides/welcome.md',
    ]);
    const locations = (await candidates.locator('small').allTextContents()).join('\n');
    expect(locations).toContain('frontmatter.eyebrow');
    expect(locations).toContain('frontmatter.navLabel');
    expect(await dialog.textContent()).not.toContain('Project source');
    await expect(dialog.locator('input[name="source-candidate"]:checked')).toHaveCount(0);
    await expect(dialog.locator('.confirm-source')).toBeDisabled();

    await candidates
      .filter({ hasText: 'src/content/guides/second.md' })
      .filter({ hasText: 'frontmatter.eyebrow' })
      .locator('input')
      .check();
    await expect(dialog.locator('.confirm-source')).toBeEnabled();
    await dialog.getByRole('button', { name: 'Use selected source' }).click();

    const policy = toolbar.getByRole('dialog', { name: 'Save these editor choices?' });
    await expect(policy).toBeVisible();
    await expect(policy.locator('.policy-diff-list')).toContainText('src/content/guides/second.md');
    await expect(policy.locator('.policy-diff-list')).toContainText('frontmatter.eyebrow');
    await policy.getByRole('button', { name: 'Keep editing' }).click();

    expect(await readFile(welcomeSource, 'utf8')).toBe(originalWelcome);
    expect(await readFile(secondSource, 'utf8')).toBe(originalSecond);
  } finally {
    await restoreFiles(page, [
      [welcomeSource, originalWelcome],
      [secondSource, originalSecond],
    ]);
  }
});

test('keeps a text with nested markup protected without allowSourceValueEditing', async ({
  page,
}) => {
  await openGuide(page, '/guides/linked-note/');
  const { toolbar } = await enableEditor(page);
  const note = page.locator('main p.note');
  await expect(note.locator('a')).toHaveText('welcome guide');
  await expect
    .poll(async () => note.getAttribute('data-astro-ve-protection'), { timeout: 10_000 })
    .toBe('protected');
  await note.dispatchEvent('click');
  const lockCard = toolbar.locator('.selection-lock-card');
  await expect(lockCard).toBeVisible();
  await expect(lockCard).toContainText('other content inside it');
  await expect(toolbar.locator('.source-value-note')).toHaveCount(2);
  for (const hint of await toolbar.locator('.source-value-note').all()) {
    await expect(hint).toBeHidden();
  }
});
