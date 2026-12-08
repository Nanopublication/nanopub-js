import { describe, it, expect, vi, afterEach } from 'vitest';
import { DataFactory } from 'n3';
import { generateKeyPairSync } from 'crypto';
import { Nanopub, validate, isValidLiteral, XSD } from '../src/index';

const { namedNode, quad, literal } = DataFactory;
const ex = (local: string) => namedNode(`http://example.org/${local}`);

function newPrivateKey(): string {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  return privateKey.replace(/-----(BEGIN|END) PRIVATE KEY-----|\s/g, '');
}

const nanopubWith = (object: Parameters<typeof quad>[2], predicate = ex('p')) =>
  new Nanopub({
    assertion: [quad(ex('s'), predicate, object)],
    options: { privateKey: newPrivateKey(), orcid: 'https://orcid.org/0000-0000-0000-0000', name: 'Test' },
  });

describe('validate', () => {
  it('accepts a well-formed signed nanopub', async () => {
    const np = await nanopubWith(literal('42', XSD('integer'))).sign({ keyCheck: 'off' });
    expect(await validate(np)).toEqual({ structureValid: true, signatureValid: true, errors: [], warnings: [] });
  });

  it('reports an unsigned nanopub as not signature-valid', async () => {
    expect((await validate(nanopubWith(ex('o')))).signatureValid).toBe(false);
  });

  it('reports a nanopub changed after signing as not signature-valid', async () => {
    const np = await nanopubWith(ex('o')).sign({ keyCheck: 'off' });
    np.assertion.push(quad(ex('s'), ex('p'), ex('other'), np.assertion[0].graph));
    expect((await validate(np)).signatureValid).toBe(false);
  });

  it('reports ill-typed literals as errors', async () => {
    const result = await validate(nanopubWith(literal('not-a-number', XSD('integer'))));
    expect(result.structureValid).toBe(true);
    expect(result.errors).toEqual([`"not-a-number" is not a valid <${XSD('integer').value}>.`]);
  });

  it('warns about discouraged URIs once each', async () => {
    const np = nanopubWith(namedNode('http://schema.org/Person'), namedNode('http://schema.org/name'));
    np.provenance.push(quad(ex('s'), ex('p'), namedNode('http://schema.org/Person'), np.provenance[0].graph));
    const { warnings, errors } = await validate(np);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([
      'Discouraged URI <http://schema.org/name>: use https://schema.org/ instead of http://schema.org/.',
      'Discouraged URI <http://schema.org/Person>: use https://schema.org/ instead of http://schema.org/.',
    ]);
  });

  it('reports a missing or empty graph', async () => {
    const np = nanopubWith(ex('o'));
    np.assertion = [];
    np.head = np.head.filter((q) => !q.predicate.value.endsWith('hasProvenance'));
    const result = await validate(np);
    expect(result.structureValid).toBe(false);
    expect(result.errors).toEqual([
      'The graph of np:hasAssertion is empty.',
      'The head graph has no np:hasProvenance.',
    ]);
  });

  it('refuses SHACL shapes for now', async () => {
    await expect(validate(nanopubWith(ex('o')), { shaclShapes: [] })).rejects.toThrow(/not supported yet/);
  });
});

describe('isValidLiteral', () => {
  it.each([
    ['42', 'integer'],
    ['-0', 'int'],
    ['255', 'unsignedByte'],
    ['3.14', 'decimal'],
    ['1e10', 'double'],
    ['INF', 'float'],
    ['true', 'boolean'],
    ['2024-01-01T00:00:00Z', 'dateTime'],
    ['2024-01-01T24:00:00', 'dateTime'],
    ['2024-01-01', 'date'],
    ['2024', 'gYear'],
    ['P1Y2M3DT4H5M6.5S', 'duration'],
    ['anything', 'string'],
  ])('accepts "%s" as xsd:%s', (value, type) => {
    expect(isValidLiteral(value, XSD(type).value)).toBe(true);
  });

  it.each([
    ['4.2', 'integer'],
    ['128', 'byte'],
    ['-1', 'nonNegativeInteger'],
    ['0', 'positiveInteger'],
    ['1,5', 'decimal'],
    ['yes', 'boolean'],
    ['2024-13-01T00:00:00Z', 'dateTime'],
    ['2024-01-01 00:00:00', 'dateTime'],
    ['2024-01-01T00:00:00', 'dateTimeStamp'],
    ['P', 'duration'],
    ['PT', 'duration'],
  ])('rejects "%s" as xsd:%s', (value, type) => {
    expect(isValidLiteral(value, XSD(type).value)).toBe(false);
  });

  it('accepts datatypes outside XSD', () => {
    expect(isValidLiteral('x', 'http://example.org/type')).toBe(true);
  });
});

describe('validation in sign() and publish()', () => {
  const illTyped = () => nanopubWith(literal('not-a-number', XSD('integer')));
  const message = `"not-a-number" is not a valid <${XSD('integer').value}>.`;

  afterEach(() => vi.restoreAllMocks());

  it('warns and signs by default', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const np = await illTyped().sign({ keyCheck: 'off' });
    expect(np.signature).toBeDefined();
    expect(warn).toHaveBeenCalledWith(message);
  });

  it('refuses to sign in strict mode', async () => {
    await expect(illTyped().sign({ keyCheck: 'off', validate: 'strict' })).rejects.toThrow(
      `Nanopub is invalid and cannot be signed: ${message}`,
    );
  });

  it('only warns about discouraged URIs in strict mode', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const np = await nanopubWith(namedNode('https://schema.org/x'), namedNode('http://schema.org/name'))
      .sign({ keyCheck: 'off', validate: 'strict' });
    expect(np.signature).toBeDefined();
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^Discouraged URI/));
  });

  it('passes the result to onValidate', async () => {
    const onValidate = vi.fn();
    await illTyped().sign({ keyCheck: 'off', onValidate, validate: 'strict' }).catch(() => {});
    expect(onValidate).toHaveBeenCalledWith(expect.objectContaining({ errors: [message] }));
  });

  it('does not validate when off', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await illTyped().sign({ keyCheck: 'off', validate: 'off' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('validates once when publish signs the nanopub itself', async () => {
    const fetchMock = vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
    const onValidate = vi.fn();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await illTyped().publish('https://mock.registry/np/', { keyCheck: 'off', onValidate });
    expect(onValidate).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses to publish a signed invalid nanopub in strict mode, before contacting the registry', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const signed = await illTyped().sign({ keyCheck: 'off' });
    const loaded = Nanopub.fromRdf(signed.rdf());
    const fetchMock = vi.spyOn(global, 'fetch');
    await expect(
      loaded.publish('https://mock.registry/np/', { keyCheck: 'off', validate: 'strict' }),
    ).rejects.toThrow(`Nanopub is invalid and cannot be published: ${message}`);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
