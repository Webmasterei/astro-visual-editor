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
    await writeFile(welcomeSource, originalWelcome);
    await writeFile(secondSource, originalSecond);
  }
});
