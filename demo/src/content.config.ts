import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const caseStudies = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/case-studies' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    client: z.string(),
  }),
});

// Entries declare their own route; the options demo profile maps routes to
// files through this field (routeField).
const guides = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/guides' }),
  schema: z.object({
    route: z.string(),
    eyebrow: z.string(),
    title: z.string(),
    description: z.string(),
    // Inline Markdown (links, bold text); only the linked-note entry sets it.
    note: z.string().optional(),
  }),
});

export const collections = { caseStudies, guides };
