import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Runs only through playwright.source-value.config.ts, against the demo
// started with AVE_DEMO_PROFILE=source-value (see demo/astro.config.mjs). The
// same paragraph stays protected without the option: options.spec.ts, "keeps a
// text with nested markup protected without allowSourceValueEditing".

const noteSource = fileURLToPath(
  new URL('../../demo/src/content/guides/linked-note.md', import.meta.url),
);
const noteValue = 'Read the [welcome guide](/guides/welcome/) before you **start**.';
const editedValue = 'Read the [welcome guide](/guides/welcome/) before you **begin**.';

// enableEditor, openGuide, expectUnlocked, restoreFiles and changedLines are
// copied from options.spec.ts and route-file.spec.ts.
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
    await writeFile(path, contents);
    changed = true;
  }
  if (changed) await page.waitForEvent('load', { timeout: 5_000 }).catch(() => undefined);
}

/**
 * On a narrow screen activation shows only the picker, not the workbench
 * (same wait as enableEditor in editor.spec.ts).
 */
async function enableEditorOnPhone(page: Page): Promise<Locator> {
  const toolbar = page.locator('astro-dev-toolbar').last();
  const picker = toolbar.locator('.picker[data-open="true"]');
  const opener = toolbar.getByRole('button', { name: 'Visual Editor', exact: true });
  await opener.click();
  const deadline = Date.now() + 2_000;
  let opened = false;
  while (!opened && Date.now() < deadline) {
    opened = await picker.isVisible().catch(() => false);
    if (!opened) await page.waitForTimeout(100);
  }
  if (!opened) await opener.evaluate((element: HTMLElement) => element.click());
  await expect(picker).toBeVisible();
  return toolbar;
}

function changedLines(before: string, after: string): Array<[string, string]> {
  const left = before.split('\n');
  const right = after.split('\n');
  expect(right).toHaveLength(left.length);
  return left
    .map((line, index): [string, string] => [line, right[index]!])
    .filter(([line, next]) => line !== next);
}

test('edits a value with a link as its source text and writes only its line', async ({ page }) => {
  const originalNote = await readFile(noteSource, 'utf8');
  try {
    await openGuide(page, '/guides/linked-note/');
    const { toolbar, workbench } = await enableEditor(page);
    const note = page.locator('main p.note');
    await expect(note.locator('a')).toHaveText('welcome guide');
    await expectUnlocked(note);

    // A click on the link selects the whole paragraph and loads its field.
    await note.locator('a').dispatchEvent('click');
    await expect(page).toHaveURL(/\/guides\/linked-note\/$/u);
    const inspector = toolbar.locator('.selection-inspector');
    await expect(inspector).toBeVisible();
    const textBox = inspector.locator('#ave-inspector-text');
    await expect(textBox).toHaveValue(noteValue);
    await expect(textBox).toBeEnabled();
    await expect(inspector.locator('.source-value-note')).toBeVisible();
    await expect(inspector.locator('.source-value-note')).toContainText(
      'src/content/guides/linked-note.md → note',
    );
    await inspector.getByRole('tab', { name: 'Advanced' }).click();
    await expect(inspector.locator('.inspector-file')).toHaveText(
      'src/content/guides/linked-note.md',
    );
    await expect(inspector.locator('.inspector-source-path')).toHaveText('note');
    await inspector.getByRole('tab', { name: 'Content' }).click();

    // Double-click never makes the paragraph editable on the page.
    await note.dblclick();
    await expect(note).not.toHaveAttribute('contenteditable', /.*/u);
    await expect(textBox).toHaveValue(noteValue);

    await textBox.fill(editedValue);
    await page.waitForTimeout(450);
    // The page keeps its rendered markup until the file is saved.
    await expect(note.locator('a')).toHaveText('welcome guide');
    expect(await note.textContent()).not.toContain('](');

    await workbench.getByRole('button', { name: 'Open changes tray, 1 queued change' }).click();
    await expect(workbench.locator('.change-summary').first()).toHaveText('Changed source text');
    await workbench.getByRole('button', { name: /Save and apply \(1\)/ }).click();
    const review = toolbar.getByRole('dialog', { name: 'Save and apply' });
    await expect(review).toBeVisible();
    await review.getByRole('button', { name: 'Save and apply' }).dispatchEvent('click');

    await expect.poll(async () => readFile(noteSource, 'utf8')).toContain('**begin**');
    const saved = await readFile(noteSource, 'utf8');
    expect(changedLines(originalNote, saved)).toEqual([
      [`note: '${noteValue}'`, `note: '${editedValue}'`],
    ]);
    expect(saved).toContain('[welcome guide](/guides/welcome/)');
    // Astro reloads the page for the changed content file.
    await expect(page.locator('main p.note strong')).toHaveText('begin', { timeout: 10_000 });
    await expect(page.locator('main p.note a')).toHaveText('welcome guide');
  } finally {
    await restoreFiles(page, [[noteSource, originalNote]]);
  }
});

test('opens the source value in the text dialog on a narrow screen', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: `http://localhost:${process.env.PW_SOURCE_VALUE_PORT ?? 4360}`,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  try {
    await openGuide(page, '/guides/linked-note/');
    const toolbar = await enableEditorOnPhone(page);
    const note = page.locator('main p.note');
    await expectUnlocked(note);
    await note.tap();
    const textDialog = toolbar.locator('dialog').filter({ hasText: 'Edit text' });
    await expect(textDialog).toBeVisible();
    await expect(textDialog.locator('textarea')).toHaveValue(noteValue);
    await expect(textDialog.locator('.source-value-note')).toBeVisible();
    await expect(note.locator('a')).toHaveText('welcome guide');
    await textDialog.getByRole('button', { name: 'Close' }).click();
  } finally {
    await context.close();
  }
});

test('keeps the block style of a multi-line value', async ({ page }) => {
  const originalNote = await readFile(noteSource, 'utf8');
  // A folded block ends with a line break that belongs to the value. Dropping
  // it would rewrite the block header as well (`>` to `>-`).
  const blockNote = originalNote.replace(
    `note: '${noteValue}'`,
    'note: >\n  Read the [welcome guide](/guides/welcome/)\n  before you **start**.',
  );
  expect(blockNote).not.toBe(originalNote);
  try {
    await openGuide(page, '/guides/linked-note/');
    // Writes the block and waits for the reload, before the editor opens.
    await restoreFiles(page, [[noteSource, blockNote]]);
    const { toolbar, workbench } = await enableEditor(page);
    const note = page.locator('main p.note');
    await expectUnlocked(note);
    await note.dispatchEvent('click');
    const textBox = toolbar.locator('#ave-inspector-text');
    await expect(textBox).toHaveValue(`${noteValue}\n`);
    await textBox.fill(`${editedValue}\n`);
    await page.waitForTimeout(450);

    await workbench.getByRole('button', { name: 'Open changes tray, 1 queued change' }).click();
    await workbench.getByRole('button', { name: /Save and apply \(1\)/ }).click();
    const review = toolbar.getByRole('dialog', { name: 'Save and apply' });
    await expect(review).toBeVisible();
    await review.getByRole('button', { name: 'Save and apply' }).dispatchEvent('click');

    await expect.poll(async () => readFile(noteSource, 'utf8')).toContain('**begin**');
    expect(await readFile(noteSource, 'utf8')).toMatch(/^note: >$/mu);
  } finally {
    await restoreFiles(page, [[noteSource, originalNote]]);
  }
});
