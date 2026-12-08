import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NanopubClass, serialize, parse, hasTimestamp } from '../src/index';
import { sign as signRdf } from '../src/sign/sign';
import { DataFactory, Quad } from 'n3';
import { generateKeyPairSync } from 'crypto';
import { createNanopubGraphs } from '../src/utils';
import { DEFAULT_NANOPUB_URI } from '../src/constants';

const { namedNode, quad, literal } = DataFactory;

describe('Nanopub class', () => {
  let assertionQuads: Quad[];
  let provQuads: Quad[];
  let pubinfoQuads: Quad[];

  let np: NanopubClass;

  const nanopubUri = DEFAULT_NANOPUB_URI;
  const { npNode, assertionGraph, provenanceGraph, pubinfoGraph } 
    = createNanopubGraphs(nanopubUri);

  beforeEach(() => {
    const { privateKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    const privateKeyBase64 = privateKey
      .replace('-----BEGIN PRIVATE KEY-----', '')
      .replace('-----END PRIVATE KEY-----', '')
      .replace(/\r?\n|\r/g, '');

    assertionQuads = [
      quad(
        namedNode('http://example.org/s'),
        namedNode('http://example.org/p'),
        namedNode('http://example.org/o'),
        assertionGraph,
      ),
    ];

    provQuads = [
      quad(
        assertionGraph,
        namedNode('http://purl.org/dc/terms/created'),
        literal(
          '2024-01-01T00:00:00Z',
          namedNode('http://www.w3.org/2001/XMLSchema#dateTime'),
        ),
        provenanceGraph,
      ),
    ];

    pubinfoQuads = [
      quad(
        npNode,
        namedNode('http://purl.org/dc/terms/creator'),
        namedNode('https://orcid.org/0000-0000-0000-0000'),
        pubinfoGraph,
      ),
    ];

    np = new NanopubClass({
      assertion: assertionQuads,
      provenance: provQuads,
      pubinfo: pubinfoQuads,
      options: {
        name: 'Hello from nanopub-js test',
        orcid: 'https://orcid.org/0000-0000-0000-0000',
        privateKey: privateKeyBase64,
      },
    });
  });

  it('constructs a nanopub with 4 graphs', () => {
    expect(np.head.length).toBeGreaterThan(0);
    expect(np.assertion.length).toBe(1);
    expect(np.provenance.length).toBe(1);
    expect(np.pubinfo.length).toBe(1);
  });

  it('serializes all required graphs', async () => {
    const trig = await serialize(np, 'trig', nanopubUri);

    expect(trig).toContain('Head');
    expect(trig).toContain('assertion');
    expect(trig).toContain('provenance');
    expect(trig).toContain('pubinfo');
  });

  it('parses trig back to quads', async () => {
    const trig = await serialize(np, 'trig', nanopubUri);
    const parsed = parse(trig, 'trig');
    expect(parsed.length).toBeGreaterThan(0);
  });

  it('signs the nanopub', async () => {
    await np.sign();
    expect(np.signature).toBeDefined();
  });

  it('validates signature', async () => {
    const signed = await np.sign();
    const ok = await signed.hasValidSignature();
    expect(ok).toBeTruthy();
  });

  it('hasValidSignature returns false if not signed', async () => {
    const np = new NanopubClass({
      assertion: assertionQuads,
    });

    const ok = await np.hasValidSignature();
    expect(ok).toBe(false);
  });

  it('throws when signing without profile params', async () => {
    const np = new NanopubClass({
      assertion: assertionQuads,
    });

    await expect(np.sign()).rejects.toThrow(/Profile not set/);
  });

  it('publishes the nanopub', async () => {
    const TEST_ENDPOINT = 'https://test.registry.knowledgepixels.com/np/';

    await np.sign();

    const result = await np.publish(TEST_ENDPOINT);

    expect(result.uri).toBeDefined();
    expect(result.server).toBe(TEST_ENDPOINT);
    expect(result.response.ok).toBeTruthy();
    expect(np.signature).toBeDefined();
  }, 20000);

  it('publish throws on server error', async () => {
    const realFetch = global.fetch;

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      text: async () => 'invalid nanopub',
    });

    await np.sign();

    await expect(np.publish('https://mock.registry/np/')).rejects.toThrow(
      /Nanopub publish failed/,
    );

    global.fetch = realFetch;
  });

  it('auto-generates provenance when none is provided', () => {
    const np = new NanopubClass({
      assertion: assertionQuads,
    });

    expect(np.provenance.length).toBe(1);
    expect(np.provenance[0].predicate.value).toContain('generatedAtTime');
  });

  it('auto-generates pubinfo when none is provided', () => {
    const np = new NanopubClass({
      assertion: assertionQuads,
    });

    expect(np.pubinfo.length).toBe(1);
  });

  describe('timestamp', () => {
    const created = (n: NanopubClass) =>
      n.pubinfo.filter((q) => q.predicate.value === 'http://purl.org/dc/terms/created');

    it('adds dct:created when signing a nanopub without a timestamp', async () => {
      await np.sign({ keyCheck: 'off' });

      expect(hasTimestamp(np)).toBe(true);
      expect(created(np)[0].subject.value).toBe(np.sourceUri);
      expect(created(np)[0].object).toMatchObject({
        datatype: { value: 'http://www.w3.org/2001/XMLSchema#dateTime' },
      });
    });

    it('uses the timestamp option', async () => {
      const timestamp = new Date('2025-06-01T12:00:00.000Z');
      const stamped = new NanopubClass({
        assertion: assertionQuads,
        pubinfo: pubinfoQuads,
        options: { orcid: 'https://orcid.org/0000-0000-0000-0000', privateKey: np.privateKey!, timestamp },
      });
      await stamped.sign({ keyCheck: 'off' });

      expect(created(stamped)[0].object.value).toBe(timestamp.toISOString());
    });

    it('keeps an existing timestamp', async () => {
      np.pubinfo.push(
        quad(npNode, namedNode('http://purl.org/pav/createdOn'),
          literal('2024-01-01T00:00:00Z', namedNode('http://www.w3.org/2001/XMLSchema#dateTime')), pubinfoGraph),
      );
      await np.sign({ keyCheck: 'off' });

      expect(created(np)).toHaveLength(0);
    });

    it('warns when publishing a signed nanopub without a timestamp', async () => {
      const { signedRdf } = await signRdf(await serialize(np, 'trig'), np.privateKey!);
      const loaded = NanopubClass.fromRdf(signedRdf);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const realFetch = global.fetch;
      global.fetch = vi.fn().mockResolvedValue({ ok: true });

      await loaded.publish('https://mock.registry/np/', { keyCheck: 'off' });

      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/without a timestamp/));
      warn.mockRestore();
      global.fetch = realFetch;
    });
  });

  describe('NanopubClass.fromRdf', () => {
    let signedNp: NanopubClass;
    let trigRdf: string;
    let privateKeyBase64: string;
    let npFromRdf: NanopubClass;

    beforeEach(async () => {
      const { privateKey } = generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      });

      privateKeyBase64 = privateKey
        .replace('-----BEGIN PRIVATE KEY-----', '')
        .replace('-----END PRIVATE KEY-----', '')
        .replace(/\r?\n|\r/g, '');

      signedNp = await np.sign();
      trigRdf = signedNp.rdf();
    });

    it('loads nanopub from RDF without losing graphs', () => {
      npFromRdf = NanopubClass.fromRdf(trigRdf, 'trig', {
        name: 'Hello from nanopub-js',
        orcid: 'https://orcid.org/0000-0000-0000-0000',
        privateKey: privateKeyBase64,
      });

      expect(npFromRdf.head.length).toBeGreaterThan(0);
      expect(npFromRdf.assertion.length).toBe(np.assertion.length);
      expect(npFromRdf.provenance.length).toBe(np.provenance.length);
      expect(npFromRdf.pubinfo.length).toBe(np.pubinfo.length);

      expect(npFromRdf.rdf()).toBe(trigRdf);
    });

    it('can be signed after loading', async () => {
      const signed = await npFromRdf.sign();
      expect(signed.signature).toBeDefined();
      expect(signed.sourceUri).toBeDefined();
    });
    it('publishes loaded nanopub', async () => {
      const TEST_ENDPOINT = 'https://test.registry.knowledgepixels.com/np/';
      const result = await npFromRdf.publish(TEST_ENDPOINT);

      expect(result.uri).toBeDefined();
      expect(result.server).toBe(TEST_ENDPOINT);
      expect(result.response.ok).toBeTruthy();
    });

    it('works for unsigned RDF', async () => {
      const unsignedTrig = await serialize(np, 'trig');
      const npFromUnsigned = NanopubClass.fromRdf(unsignedTrig);

      expect(npFromUnsigned.assertion.length).toBe(np.assertion.length);
      expect(npFromUnsigned.provenance.length).toBe(np.provenance.length);
      expect(npFromUnsigned.pubinfo.length).toBe(np.pubinfo.length);

      expect(npFromUnsigned.rdf()).toBe(unsignedTrig);
    });

    it('handles invalid RDF gracefully', () => {
      const np = NanopubClass.fromRdf('this is not rdf');

      expect(np.assertion).toEqual([]);
      expect(np.provenance).toEqual([]);
      expect(np.pubinfo).toEqual([]);
    });
  });

  it('re-signing with the same key is a no-op', async () => {
    const first = await np.sign();
    const firstUri = first.sourceUri!;
    const firstSig = first.signature!;

    const second = await np.sign();
    expect(second.sourceUri).toBe(firstUri);
    expect(second.signature).toBe(firstSig);
  });

  it('re-signing with a different key produces a different trusty URI', async () => {
    const first = await np.sign();
    const firstUri = first.sourceUri!;

    const { privateKey: newPk } = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const newKeyB64 = newPk
      .replace('-----BEGIN PRIVATE KEY-----', '')
      .replace('-----END PRIVATE KEY-----', '')
      .replace(/\r?\n|\r/g, '');

    const reloaded = NanopubClass.fromRdf(first.rdf(), 'trig', {
      name: 'Hello from nanopub-js test',
      orcid: 'https://orcid.org/0000-0000-0000-0000',
      privateKey: newKeyB64,
    });

    const resigned = await reloaded.sign();
    expect(resigned.sourceUri).not.toBe(firstUri);
    expect(await resigned.hasValidSignature()).toBe(true);
  });

  it('signs unsigned nanopub loaded with fromRdf', async () => {
    const unsignedTrig = await serialize(np, 'trig');
    const npFromUnsigned = NanopubClass.fromRdf(unsignedTrig, 'trig', {
      name: 'Hello from nanopub-js test',
      orcid: 'https://orcid.org/0000-0000-0000-0000',
      privateKey: np.privateKey!,
    });

    const signed = await npFromUnsigned.sign();
    expect(signed.signature).toBeDefined();
    expect(signed.sourceUri).toMatch(/^https:\/\/w3id\.org\/np\/RA/);
    expect(await signed.hasValidSignature()).toBe(true);
  });

  it('signs an unsigned nanopub loaded with fromRdf when publishing it', async () => {
    const npFromUnsigned = NanopubClass.fromRdf(await serialize(np, 'trig'), 'trig', {
      name: 'Hello from nanopub-js test',
      orcid: 'https://orcid.org/0000-0000-0000-0000',
      privateKey: np.privateKey!,
    });
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);

    const { uri } = await npFromUnsigned.publish('https://mock.registry/np/', { keyCheck: 'off' });

    expect(uri).toMatch(/^https:\/\/w3id\.org\/np\/RA/);
    expect(String(fetchMock.mock.calls[0][1]?.body)).toContain('hasSignature');
    fetchMock.mockRestore();
  });

  it('returns the URI of a signed nanopub loaded with fromRdf when publishing it', async () => {
    const signed = await np.sign({ keyCheck: 'off' });
    const loaded = NanopubClass.fromRdf(signed.rdf());
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);

    const { uri } = await loaded.publish('https://mock.registry/np/', { keyCheck: 'off' });

    expect(uri).toBe(signed.sourceUri);
    expect(fetchMock.mock.calls[0][1]?.body).toBe(signed.rdf());
    fetchMock.mockRestore();
  });

  describe('editing a loaded signed nanopub', () => {
    const extra = () => quad(namedNode('http://example.org/s'), namedNode('http://example.org/p'), namedNode('http://example.org/new'), assertionGraph);
    const reload = async () => {
      const signed = await np.sign({ keyCheck: 'off' });
      const loaded = NanopubClass.fromRdf(signed.rdf(), 'trig', {
        name: 'Hello from nanopub-js test',
        orcid: 'https://orcid.org/0000-0000-0000-0000',
        privateKey: np.privateKey!,
      });
      loaded.assertion.push(quad(extra().subject, extra().predicate, extra().object, loaded.assertion[0].graph));
      return { signed, loaded };
    };

    it('re-signs it with the edit', async () => {
      const { signed, loaded } = await reload();
      await loaded.sign({ keyCheck: 'off' });
      expect(loaded.sourceUri).not.toBe(signed.sourceUri);
      expect(loaded.rdf()).toContain('/new>');
      expect(await loaded.hasValidSignature()).toBe(true);
    });

    it('re-signs it on publish', async () => {
      const { signed, loaded } = await reload();
      const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
      const { uri } = await loaded.publish('https://mock.registry/np/', { keyCheck: 'off' });
      expect(uri).not.toBe(signed.sourceUri);
      expect(String(fetchMock.mock.calls[0][1]?.body)).toContain('/new>');
      fetchMock.mockRestore();
    });
  });

  it('refuses to publish an unsigned nanopub without a profile, before contacting the registry', async () => {
    const loaded = NanopubClass.fromRdf(await serialize(np, 'trig'));
    const fetchMock = vi.spyOn(global, 'fetch');
    await expect(loaded.publish('https://mock.registry/np/', { keyCheck: 'off' })).rejects.toThrow(/Profile not set/);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockRestore();
  });

  it('ignores a signature triple outside the pubinfo', async () => {
    np.assertion.push(quad(namedNode('http://example.org/s'), namedNode('http://purl.org/nanopub/x/hasSignature'), literal('x'), assertionGraph));
    const loaded = NanopubClass.fromRdf(await serialize(np, 'trig'));
    expect(loaded.signature).toBeUndefined();
  });

  it('reports a signature without a public key as invalid', async () => {
    const signed = await np.sign({ keyCheck: 'off' });
    const rdf = signed.rdf().split('\n').filter((l) => !l.includes('hasPublicKey')).join('\n');
    expect(await NanopubClass.fromRdf(rdf).hasValidSignature()).toBe(false);
  });

  it('reads the URI and graphs of a loaded nanopub from its head and signature', async () => {
    const signed = await np.sign({ keyCheck: 'off' });
    const renamed = signed.rdf().replaceAll('sub:Head', 'sub:Pub_Head_1');
    const loaded = NanopubClass.fromRdf(renamed);
    expect(loaded.head).toHaveLength(4);
    expect(loaded.sourceUri).toBe(signed.sourceUri);
  });

  it('signs nanopub with custom base URI', async () => {
    const defaultTrig = await serialize(np, 'trig');
    const customTrig = defaultTrig.replaceAll(
      'http://purl.org/nanopub/temp/np',
      'https://example.org/mynp',
    );

    const npCustom = NanopubClass.fromRdf(customTrig, 'trig', {
      name: 'Hello from nanopub-js test',
      orcid: 'https://orcid.org/0000-0000-0000-0000',
      privateKey: np.privateKey!,
    });

    const signed = await npCustom.sign();
    expect(signed.signature).toBeDefined();
    expect(signed.sourceUri).toMatch(/^https:\/\/example\.org\/mynp\/RA/);
    expect(await signed.hasValidSignature()).toBe(true);
  });
});
