import { describe, expect, it } from 'vitest';
import {
  parseEditabilityPolicyChangeRequest,
  parseSaveRequest,
  parseSectionDiscoveryRequest,
  parseSeoCapabilitiesRequest,
  parseSourceDiscoveryRequest,
} from '../src/shared/protocol.js';

describe('toolbar protocol', () => {
  const valid = {
    clientId: 'tab-1',
    requestId: 'request-1',
    changes: [
      {
        kind: 'text',
        id: 'change-1',
        filePath: 'src/pages/index.astro',
        route: '/',
        oldText: 'Old',
        newText: 'New',
        selector: '#title',
      },
    ],
  };

  it('accepts a bounded discriminated request', () => {
    expect(parseSaveRequest(valid, 10, 10_000)).toEqual(valid);
  });

  it('rejects malformed, oversized and over-count requests', () => {
    expect(() => parseSaveRequest({ ...valid, clientId: '' }, 10, 10_000)).toThrow('validation');
    expect(() => parseSaveRequest(valid, 0, 10_000)).toThrow('validation');
    expect(() => parseSaveRequest(valid, 10, 10)).toThrow('byte');
  });

  it('validates bounded editability policy changes', () => {
    const policyRequest = {
      clientId: 'tab-1',
      requestId: 'policy-1',
      expectedHash: '',
      policy: {
        version: 1,
        rules: [
          {
            id: 'allow-strong',
            effect: 'allow',
            scope: 'selector',
            route: '/',
            selector: 'strong',
            filePath: 'src/pages/index.astro',
          },
        ],
      },
    };
    expect(parseEditabilityPolicyChangeRequest(policyRequest, 10_000)).toEqual(policyRequest);
    expect(() =>
      parseEditabilityPolicyChangeRequest(
        { ...policyRequest, policy: { version: 1, rules: [{ selector: 'strong' }] } },
        10_000,
      ),
    ).toThrow('validation');
    expect(() => parseEditabilityPolicyChangeRequest(policyRequest, 10)).toThrow('byte');
  });

  it('validates bounded text and section discovery requests', () => {
    const source = {
      clientId: 'tab-1',
      requestId: 'source-1',
      route: '/',
      selector: 'main > h1',
      text: 'Visible heading',
    };
    expect(parseSourceDiscoveryRequest(source, 10_000)).toEqual(source);
    expect(() => parseSourceDiscoveryRequest({ ...source, text: '' }, 10_000)).toThrow(
      'validation',
    );
    const sections = {
      clientId: 'tab-1',
      requestId: 'sections-1',
      route: '/',
      selector: 'main',
      itemCount: 4,
    };
    expect(parseSectionDiscoveryRequest(sections, 10_000)).toEqual(sections);
    expect(() => parseSectionDiscoveryRequest({ ...sections, itemCount: 1 }, 10_000)).toThrow(
      'validation',
    );
  });

  it('accepts an optional route on SEO capability requests', () => {
    const base = { clientId: 'client', requestId: 'request', filePath: 'src/pages/a.astro' };
    expect(parseSeoCapabilitiesRequest(base)).toEqual(base);
    expect(parseSeoCapabilitiesRequest({ ...base, route: '/guides/welcome/' }).route).toBe(
      '/guides/welcome/',
    );
    for (const route of ['', 'guides/welcome', 42, `/${'a'.repeat(2_000)}`]) {
      expect(() => parseSeoCapabilitiesRequest({ ...base, route })).toThrow(
        'SEO capabilities request failed runtime validation.',
      );
    }
  });

  it('bounds a zero-step batch by the configured text limit', () => {
    const batch = (size: number) => ({
      clientId: 'client',
      requestId: 'request',
      route: '/',
      selector: '',
      text: '',
      batch: Array.from({ length: size }, (_, index) => ({ selector: `p${index}`, text: 'x' })),
    });
    expect(parseSourceDiscoveryRequest(batch(60), 1_000_000).batch).toHaveLength(60);
    expect(() => parseSourceDiscoveryRequest(batch(61), 1_000_000)).toThrow('runtime validation');
    expect(parseSourceDiscoveryRequest(batch(120), 1_000_000, 120).batch).toHaveLength(120);
    expect(() => parseSourceDiscoveryRequest(batch(121), 1_000_000, 120)).toThrow(
      'runtime validation',
    );
  });
});
