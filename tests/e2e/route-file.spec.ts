import { expect, test, type Locator, type Page } from '@playwright/test';

// Runs only through playwright.route-file.config.ts, against the demo started
// with AVE_DEMO_PROFILE=route-file (see demo/astro.config.mjs). The same cell
// is editable in the options profile: options.spec.ts, "selects a table cell
// like other inventoried text".

// enableEditor and openGuide are copied from options.spec.ts.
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

async function expectUnlocked(locator: Locator): Promise<void> {
  await expect
    .poll(async () => locator.getAttribute('data-astro-ve-protection'), { timeout: 10_000 })
    .toBe('unlocked');
}

test("routeField automaticMatch route-file accepts only texts from the route's own file", async ({
  page,
}) => {
  await openGuide(page, '/guides/welcome/');
  const { toolbar } = await enableEditor(page);
  await expectUnlocked(page.locator('main h1'));
  await expectUnlocked(page.locator('main p.eyebrow'));

  // Occurs exactly once in the source tree, but in the template. The heading
  // resolved in the same pass, so the pass has answered for the cell too.
  const cell = page.locator('main table.facts td');
  await expect(cell).toHaveText('Collection file');
  expect(await cell.getAttribute('data-astro-ve-protection')).not.toBe('unlocked');

  await cell.dispatchEvent('click');
  const lockCard = toolbar.locator('.selection-inspector .selection-lock-card');
  await expect(lockCard).toContainText('is not in this page’s own file');
  await expect(lockCard).toContainText('src/content/guides/welcome.md');
});

test("Find source shows the dialog for a single candidate outside the route's own file", async ({
  page,
}) => {
  await openGuide(page, '/guides/welcome/');
  const { toolbar, workbench } = await enableEditor(page);
  await expectUnlocked(page.locator('main h1'));

  await workbench.locator('.setup-toggle').click();
  const manager = workbench.locator('details.manage-text');
  if (await manager.count()) {
    await manager.evaluate((element: HTMLDetailsElement) => {
      element.open = true;
    });
  }
  const row = workbench
    .locator('article.inventory-item.status-unresolved')
    .filter({ has: page.locator('.inventory-copy', { hasText: 'Collection file' }) })
    .first();
  await row.locator('.discover-source').click();

  const dialog = toolbar.getByRole('dialog', { name: 'Which source owns this text?' });
  await expect(dialog).toBeVisible();
  const candidates = dialog.locator('.source-candidate');
  await expect(candidates).toHaveCount(1);
  await expect(candidates.locator('strong')).toHaveText('src/pages/guides/[...slug].astro');
  await expect(dialog.locator('input[name="source-candidate"]:checked')).toHaveCount(0);
  await expect(dialog.locator('.confirm-source')).toBeDisabled();

  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await expect(toolbar.getByRole('dialog', { name: 'Save these editor choices?' })).toBeHidden();
});
