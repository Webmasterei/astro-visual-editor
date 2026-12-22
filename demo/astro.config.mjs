import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import visualEditor from '@opacedev/astro-visual-editor';

// The options profile (AVE_DEMO_PROFILE=options) turns on opt-in options that
// change discovery; the default profile keeps the upstream behaviour the main
// Playwright suite describes. The route-file profile is the same with automatic
// matching limited to the file that declares the route. The source-value
// profile is the options profile with allowSourceValueEditing turned on. The
// markdoc profile is the route-file profile with .mdoc sources turned on.
const profile = process.env.AVE_DEMO_PROFILE;
const optionsProfile =
  profile === 'options' ||
  profile === 'route-file' ||
  profile === 'source-value' ||
  profile === 'markdoc'
    ? {
        routeField: {
          field: 'route',
          directories:
            profile === 'markdoc' ? ['src/content/guides', 'src/markdoc'] : ['src/content/guides'],
          ...(profile === 'route-file' || profile === 'markdoc'
            ? { automaticMatch: 'route-file' }
            : {}),
        },
        seoFields: ['title', 'description'],
        markdownBodyMatch: 'whole',
        showEditorSetup: true,
        showDiscoveryReasons: true,
        ...(profile === 'source-value' ? { allowSourceValueEditing: true } : {}),
        ...(profile === 'markdoc'
          ? {
              allowedExtensions: [
                '.astro',
                '.md',
                '.mdx',
                '.json',
                '.jsonc',
                '.yaml',
                '.yml',
                '.mdoc',
              ],
            }
          : {}),
      }
    : {};

export default defineConfig({
  site: 'http://localhost:4321',
  integrations: [
    sitemap(),
    visualEditor({
      ...optionsProfile,
      editabilityRole: 'owner',
      fileMappings: {
        '/': 'src/pages/index.astro',
        '/fixtures/complex': 'src/pages/fixtures/complex.astro',
      },
      selectorMappings: {
        '[data-demo-banner]': 'src/pages/index.astro',
      },
      lockedAreaMessages: [
        {
          selector: '[data-section="commit"]',
          route: '/',
          message:
            'This card explains the save flow, so its label is fixed as part of the demo chrome.',
          action: 'A developer can change it in demo/src/pages/index.astro.',
        },
      ],
      demoPages: [
        {
          id: 'simple',
          label: 'Simple demo',
          path: '/',
          description: 'The original single-page Beta 4 fixture.',
        },
        {
          id: 'complex',
          label: 'Complex sources',
          path: '/fixtures/complex',
          description: 'A layout, components, JSON data and Content Collection fixture.',
        },
        {
          id: 'plain',
          label: 'Plain (zero setup)',
          path: '/fixtures/plain',
          description: 'No annotations, no mappings, no policy: everything is inferred.',
        },
      ],
    }),
  ],
});
