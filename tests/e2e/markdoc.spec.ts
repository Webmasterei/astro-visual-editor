import { readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Runs only through playwright.markdoc.config.ts, against the demo started
// with AVE_DEMO_PROFILE=markdoc (see demo/astro.config.mjs).

const route = '/markdoc/release-notes/';
const notesSource = fileURLToPath(
  new URL('../../demo/src/markdoc/release-notes.mdoc', import.meta.url),
);

// enableEditor, openGuide, expectUnlocked, restoreFiles and changedLines are
// copied from source-value.spec.ts. restoreFiles differs in one point: it
// replaces the file in one step, as the editor does. The page imports the file
// with ?raw. When Vite reads it between truncating and writing, it keeps the
// empty text, because the file watcher drops a second change that follows
// within milliseconds.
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

/**
 * Restores fixture files and waits for the reload Astro triggers for a changed
 * content file, so the next test does not race that navigation.
 */
async function restoreFiles(page: Page, files: Array<[string, string]>): Promise<void> {
  let changed = false;
  for (const [path, contents] of files) {
    if ((await readFile(path, 'utf8')) === contents) continue;
    await writeFile(`${path}.tmp`, contents);
    await rename(`${path}.tmp`, path);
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

/** Types a new text for one element in the inspector and confirms "Save and apply". */
async function saveText(
  { toolbar, workbench }: { toolbar: Locator; workbench: Locator },
  element: Locator,
  text: string,
): Promise<void> {
  await expectUnlocked(element);
  await element.dispatchEvent('click');
  const textBox = toolbar.locator('#ave-inspector-text');
  await expect(textBox).toHaveValue((await element.textContent())!);
  await textBox.fill(text);
  await workbench.getByRole('button', { name: 'Open changes tray, 1 queued change' }).click();
  await workbench.getByRole('button', { name: /Save and apply \(1\)/ }).click();
  const review = toolbar.getByRole('dialog', { name: 'Save and apply' });
  await expect(review).toBeVisible();
  await review.getByRole('button', { name: 'Save and apply' }).dispatchEvent('click');
}

test('edits a Markdoc paragraph and writes only its line', async ({ page }) => {
  const original = await readFile(notesSource, 'utf8');
  const edited = 'The importer now keeps every line.';
  try {
    await openGuide(page, route);
    const editor = await enableEditor(page);
    const paragraph = page.locator('main p', { hasText: 'The importer now keeps empty lines.' });
    await saveText(editor, paragraph, edited);

    await expect.poll(async () => readFile(notesSource, 'utf8')).toContain(edited);
    expect(changedLines(original, await readFile(notesSource, 'utf8'))).toEqual([
      ['The importer now keeps empty lines.', edited],
    ]);
    await expect(page.locator('main > p').first()).toHaveText(edited);
  } finally {
    await restoreFiles(page, [[notesSource, original]]);
  }
});

test('edits a heading that also occurs in a code fence', async ({ page }) => {
  const original = await readFile(notesSource, 'utf8');
  try {
    await openGuide(page, route);
    const editor = await enableEditor(page);
    await expect(page.locator('main pre code')).toHaveText('What changed');
    await saveText(editor, page.locator('main h2'), 'What is new');

    await expect.poll(async () => readFile(notesSource, 'utf8')).toContain('What is new');
    expect(changedLines(original, await readFile(notesSource, 'utf8'))).toEqual([
      ['## What changed', '## What is new'],
    ]);
  } finally {
    await restoreFiles(page, [[notesSource, original]]);
  }
});

test('edits a frontmatter field of a Markdoc file', async ({ page }) => {
  const original = await readFile(notesSource, 'utf8');
  try {
    await openGuide(page, route);
    const editor = await enableEditor(page);
    await saveText(editor, page.locator('main h1'), 'Release news');

    await expect.poll(async () => readFile(notesSource, 'utf8')).toContain('Release news');
    expect(changedLines(original, await readFile(notesSource, 'utf8'))).toEqual([
      ['title: Release notes', 'title: Release news'],
    ]);
  } finally {
    await restoreFiles(page, [[notesSource, original]]);
  }
});

test('keeps a text inside a Markdoc tag protected and names the reason', async ({ page }) => {
  await openGuide(page, route);
  const { toolbar } = await enableEditor(page);
  // The paragraph below the title resolved, so the pass has answered for both.
  await expectUnlocked(page.locator('.callout p:not(.callout-title)'));
  const title = page.locator('.callout-title');
  await expect(title).toHaveText('Before you upgrade');
  expect(await title.getAttribute('data-astro-ve-protection')).not.toBe('unlocked');

  await title.dispatchEvent('click');
  const lockCard = toolbar.locator('.selection-inspector .selection-lock-card');
  await expect(lockCard).toContainText('only inside Markdoc markup');
});

test('edits one table cell', async ({ page }) => {
  const original = await readFile(notesSource, 'utf8');
  try {
    await openGuide(page, route);
    const editor = await enableEditor(page);
    await saveText(editor, page.locator('main td', { hasText: '30 seconds' }), '45 seconds');

    await expect.poll(async () => readFile(notesSource, 'utf8')).toContain('45 seconds');
    expect(changedLines(original, await readFile(notesSource, 'utf8'))).toEqual([
      ['| Timeout | 30 seconds |', '| Timeout | 45 seconds |'],
    ]);
  } finally {
    await restoreFiles(page, [[notesSource, original]]);
  }
});

test('refuses a pipe in a table cell', async ({ page }) => {
  const original = await readFile(notesSource, 'utf8');
  try {
    await openGuide(page, route);
    const { toolbar, workbench } = await enableEditor(page);
    const cell = page.locator('main td', { hasText: '30 seconds' });
    await expectUnlocked(cell);
    await cell.dispatchEvent('click');
    const textBox = toolbar.locator('#ave-inspector-text');
    await expect(textBox).toHaveValue('30 seconds');
    await textBox.fill('30 | 45 seconds');
    await workbench.getByRole('button', { name: 'Open changes tray, 1 queued change' }).click();
    await workbench.getByRole('button', { name: /Save and apply \(1\)/ }).click();

    // The preview already refuses, so there is no confirm dialog. The editor
    // shows its general sentence; the dev-server log names the pipe.
    await expect(workbench.getByText('We could not safely apply one of these')).toBeVisible();
    await expect(workbench.locator('.change[data-failed="true"]')).toBeVisible();
    expect(await readFile(notesSource, 'utf8')).toBe(original);
  } finally {
    await restoreFiles(page, [[notesSource, original]]);
  }
});
