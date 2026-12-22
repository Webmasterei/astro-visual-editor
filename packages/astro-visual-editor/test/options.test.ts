import { describe, expect, it } from 'vitest';
import { normalizeOptions, toClientConfig } from '../src/options.js';

describe('normalizeOptions', () => {
  it('provides safe defaults and client configuration', () => {
    const options = normalizeOptions();
    expect(options.enabled).toBe(true);
    expect(options.allowedExtensions).toContain('.astro');
    expect(options.allowUnsafeSourceText).toBe(false);
    expect(options.allowRemoteDev).toBe(false);
    expect(options.editabilityRole).toBe('owner');
    expect(options.editabilityPolicyFile).toBe('astro-visual-editor.policy.json');
    expect(options.sectionTemplates.map((template) => template.id)).toEqual([
      'hero',
      'features',
      'text',
    ]);
    expect(toClientConfig(options)).not.toHaveProperty('allowedExtensions');
    expect(toClientConfig(options).canManageEditability).toBe(true);
    expect(toClientConfig(options).demoPages).toEqual([]);
  });

  it('preserves user selector mappings without injecting phantom defaults', () => {
    const options = normalizeOptions({
      selectorMappings: { nav: 'src/components/Nav.astro' },
      maxChanges: 12,
    });
    expect(options.selectorMappings.nav).toBe('src/components/Nav.astro');
    expect(options.selectorMappings).not.toHaveProperty('header');
    expect(options.maxChanges).toBe(12);
  });

  it('rejects unsafe mapping and duplicate template configuration', () => {
    expect(() => normalizeOptions({ fileMappings: { '/': '/tmp/page.astro' } })).toThrow(
      'project-relative',
    );
    expect(() =>
      normalizeOptions({
        sectionTemplates: [
          { id: 'hero', name: 'One', description: '', markup: '<section></section>' },
          { id: 'hero', name: 'Two', description: '', markup: '<section></section>' },
        ],
      }),
    ).toThrow('duplicated');
    expect(() => normalizeOptions({ editabilityPolicyFile: '../outside.json' })).toThrow(
      'project root',
    );
    expect(
      toClientConfig(normalizeOptions({ editabilityRole: 'editor' })).canManageEditability,
    ).toBe(false);
    expect(() =>
      normalizeOptions({
        demoPages: [
          { id: 'simple', label: 'Simple', path: '/', description: 'The simple page.' },
          { id: 'again', label: 'Again', path: '/', description: 'A duplicate route.' },
        ],
      }),
    ).toThrow('duplicated');
  });

  it('passes an explicit local demo switcher to the toolbar', () => {
    const options = normalizeOptions({
      demoPages: [
        {
          id: 'simple',
          label: 'Simple demo',
          path: '/',
          description: 'A direct single-file test page.',
        },
        {
          id: 'complex',
          label: 'Complex sources',
          path: '/fixtures/complex',
          description: 'A composed source test page.',
        },
      ],
    });
    expect(toClientConfig(options).demoPages.map((page) => page.path)).toEqual([
      '/',
      '/fixtures/complex',
    ]);
  });

  it('normalizes and validates locked-area messages', () => {
    const options = normalizeOptions({
      lockedAreaMessages: [
        {
          selector: '.service-body',
          route: '/services*',
          message: 'Service page content is generated from the migration data.',
          action: 'It becomes editable after the content migration.',
        },
      ],
    });
    expect(toClientConfig(options).lockedAreaMessages).toEqual([
      {
        selector: '.service-body',
        route: '/services*',
        message: 'Service page content is generated from the migration data.',
        action: 'It becomes editable after the content migration.',
      },
    ]);
    expect(toClientConfig(normalizeOptions({})).lockedAreaMessages).toEqual([]);
    expect(() =>
      normalizeOptions({ lockedAreaMessages: [{ selector: ' ', message: 'Why.' }] }),
    ).toThrow('invalid CSS selector');
    expect(() =>
      normalizeOptions({ lockedAreaMessages: [{ selector: '.a', message: '  ' }] }),
    ).toThrow('needs a message');
    expect(() =>
      normalizeOptions({
        lockedAreaMessages: [{ selector: '.a', route: 'https://x', message: 'Why.' }],
      }),
    ).toThrow('invalid route');
  });

  it('validates and copies the opt-in routeField option', () => {
    expect(normalizeOptions().routeField).toBeUndefined();
    expect(toClientConfig(normalizeOptions()).routeFieldEnabled).toBe(false);

    const directories = ['src/content/guides'];
    const options = normalizeOptions({ routeField: { field: 'route', directories } });
    expect(options.routeField).toEqual({ field: 'route', directories: ['src/content/guides'] });
    directories.push('src/other');
    expect(options.routeField?.directories).toEqual(['src/content/guides']);
    expect(toClientConfig(options).routeFieldEnabled).toBe(true);
    expect(toClientConfig(options)).not.toHaveProperty('routeField');

    expect(() => normalizeOptions({ routeField: { field: ' ', directories } })).toThrow(
      'routeField.field must be a non-empty key.',
    );
    for (const invalid of [
      [],
      ['/abs/content'],
      ['src/../secrets'],
      ['src/a\0b'],
      ['src/a\nb'],
      [''],
    ]) {
      expect(() =>
        normalizeOptions({ routeField: { field: 'route', directories: invalid } }),
      ).toThrow('routeField.directories must list project-relative directories.');
    }
  });

  it('validates and copies the seoFields option, defaulting to every field', () => {
    expect(normalizeOptions().seoFields).toEqual([
      'title',
      'description',
      'keywords',
      'canonical',
      'ogTitle',
      'ogDescription',
      'robots',
    ]);
    const fields: Array<'title' | 'description'> = ['title', 'description'];
    const options = normalizeOptions({ seoFields: fields });
    fields.pop();
    expect(options.seoFields).toEqual(['title', 'description']);
    expect(toClientConfig(options).seoFields).toEqual(['title', 'description']);

    expect(() => normalizeOptions({ seoFields: [] })).toThrow(
      'seoFields must list at least one SEO field.',
    );
    expect(() => normalizeOptions({ seoFields: ['title', 'slug' as 'title'] })).toThrow(
      'seoFields contains an unknown or duplicate field: slug',
    );
    expect(() => normalizeOptions({ seoFields: ['title', 'title'] })).toThrow(
      'seoFields contains an unknown or duplicate field: title',
    );
  });

  it('validates the zero-step text limit, defaulting to 60', () => {
    expect(normalizeOptions().zeroStepTextLimit).toBe(60);
    expect(toClientConfig(normalizeOptions()).zeroStepTextLimit).toBe(60);
    expect(normalizeOptions({ zeroStepTextLimit: 1 }).zeroStepTextLimit).toBe(1);
    expect(toClientConfig(normalizeOptions({ zeroStepTextLimit: 500 })).zeroStepTextLimit).toBe(
      500,
    );
    for (const invalid of [0, 501, 1.5, Number.NaN]) {
      expect(() => normalizeOptions({ zeroStepTextLimit: invalid })).toThrow(
        'zeroStepTextLimit must be an integer from 1 to 500.',
      );
    }
  });

  it('validates markdownBodyMatch, defaulting to substring', () => {
    expect(normalizeOptions().markdownBodyMatch).toBe('substring');
    expect(normalizeOptions({ markdownBodyMatch: 'whole' }).markdownBodyMatch).toBe('whole');
    expect(() => normalizeOptions({ markdownBodyMatch: 'exact' as 'whole' })).toThrow(
      'markdownBodyMatch must be substring or whole.',
    );
  });

  it('keeps Editor Setup hidden unless showEditorSetup is set', () => {
    expect(normalizeOptions().showEditorSetup).toBe(false);
    expect(toClientConfig(normalizeOptions()).showEditorSetup).toBe(false);
    expect(toClientConfig(normalizeOptions({ showEditorSetup: true })).showEditorSetup).toBe(true);
  });
});

describe('showDiscoveryReasons', () => {
  it('is off by default and reaches the client config', () => {
    expect(normalizeOptions().showDiscoveryReasons).toBe(false);
    expect(toClientConfig(normalizeOptions()).showDiscoveryReasons).toBe(false);
    expect(
      toClientConfig(normalizeOptions({ showDiscoveryReasons: true })).showDiscoveryReasons,
    ).toBe(true);
  });
});

describe('routeField.automaticMatch', () => {
  const routeField = { field: 'route', directories: ['src/content/guides'] };

  it('reaches the client config and defaults to any-file', () => {
    const options = normalizeOptions({
      routeField: { ...routeField, automaticMatch: 'route-file' },
    });
    expect(options.routeField).toEqual({ ...routeField, automaticMatch: 'route-file' });
    expect(toClientConfig(options).routeFieldAutomaticMatch).toBe('route-file');

    const withoutMatch = normalizeOptions({ routeField });
    expect(withoutMatch.routeField).not.toHaveProperty('automaticMatch');
    expect(toClientConfig(withoutMatch).routeFieldAutomaticMatch).toBe('any-file');
    expect(toClientConfig(normalizeOptions()).routeFieldAutomaticMatch).toBe('any-file');
  });

  it('refuses an unknown value', () => {
    expect(() =>
      normalizeOptions({ routeField: { ...routeField, automaticMatch: 'all' as 'any-file' } }),
    ).toThrow('routeField.automaticMatch must be any-file or route-file.');
  });
});

describe('allowSourceValueEditing', () => {
  it('is off by default and reaches the client config when turned on', () => {
    expect(normalizeOptions().allowSourceValueEditing).toBe(false);
    expect(normalizeOptions({ allowSourceValueEditing: true }).allowSourceValueEditing).toBe(true);
    expect(toClientConfig(normalizeOptions()).allowSourceValueEditing).toBe(false);
    expect(
      toClientConfig(normalizeOptions({ allowSourceValueEditing: true })).allowSourceValueEditing,
    ).toBe(true);
  });
});

describe('allowedExtensions with .mdoc', () => {
  it('keeps .mdoc when listed and leaves it out by default', () => {
    expect(normalizeOptions({ allowedExtensions: ['.md', '.mdoc'] }).allowedExtensions).toEqual([
      '.md',
      '.mdoc',
    ]);
    expect(normalizeOptions().allowedExtensions).not.toContain('.mdoc');
  });
});
