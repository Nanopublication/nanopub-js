# nanopub-js

[![Coverage Status](https://coveralls.io/repos/github/Nanopublication/nanopub-js/badge.svg?branch=main)](https://coveralls.io/github/Nanopublication/nanopub-js?branch=main)

A TypeScript library for creating, signing, publishing, and querying nanopublications.

## Installation

```bash
# Using npm
npm install @nanopub/nanopub-js

# Using yarn
yarn add @nanopub/nanopub-js
```

### In the browser without a bundler

The default browser build imports its dependencies (`n3`, `@traqula/parser-sparql-1-1`) by name, so they are resolved and shared with the rest of your app. CDNs that rewrite imports handle this for you:

```html
<script type="module">
  import { Nanopub } from 'https://esm.sh/@nanopub/nanopub-js';
</script>
```

To load the file directly (unpkg, jsDelivr file URL, or a copy on your own site), use the self-contained bundle, which includes its dependencies:

```html
<script type="module">
  import { Nanopub } from 'https://unpkg.com/@nanopub/nanopub-js/dist/nanopub.bundle.js';
</script>
```

From a bundler, the same file is available as `@nanopub/nanopub-js/bundle`.

### Constants only

`@nanopub/nanopub-js/constants` exports the registry and query URLs, timeouts and other constants without loading the rest of the library, e.g. to read configuration before lazy-loading it:

```ts
import { NANOPUB_QUERY_URLS } from '@nanopub/nanopub-js/constants';
```

## Usage

See [`examples/`](examples/) for demo apps for browser and node usage.

## Using NanopubClass

```ts
import { NanopubClass, serialize } from '@nanopub/nanopub-js';
import { NamedNode, Quad, Literal } from 'n3';

// Create a nanopub from an RDF string
const npFromRdf = NanopubClass.fromRdf(rdfString, 'trig', {
  privateKey,
  name: 'Hello from nanopub-js',
  orcid: 'https://orcid.org/0000-0000-0000-0000',
});

// Or create a nanopub from an assertion
const assertion = [
  new Quad(
    new NamedNode('https://example.org/subject'),
    new NamedNode('https://example.org/predicate'),
    new Literal('Example object')
  )
];

const np = new NanopubClass({
  assertion,
  options: {
    privateKey: process.env.MY_PRIVATE_KEY!,
    name: 'Hello from nanopub-js',
    orcid: 'https://orcid.org/0000-0000-0000-0000',
  }
});

// Serialize (default: trig)
console.log(np.rdf());

// Or use the serialize helper
console.log(await serialize(np, 'turtle'));
console.log(await serialize(np, 'json-ld'));
```

### Signing and publishing

Nanopublications must be signed before publishing.

Calling `publish()` will automatically sign the nanopublication if it has not been signed yet.

```ts
// Sign the nanopublication
await np.sign();

// Check signature validity
const valid = await np.hasValidSignature();
console.log('Signature valid:', valid);

// Publish to a nanopub server (in this example, we use the test server)
const { uri, server } = await np.publish('https://test.registry.knowledgepixels.com/np/');
console.log(`Published at ${uri} on ${server}`);
```

### Prefixes

Serialized and signed nanopubs use a default set of prefixes. Add more with the `prefixes` option; `fromRdf()` also keeps the prefixes declared in its input. Only prefixes that are used are written, and `this` and `sub` cannot be changed.

```ts
const np = new NanopubClass({
  assertion,
  options: { privateKey, orcid, prefixes: { cito: 'http://purl.org/spar/cito/' } },
});
```

### Private key formats

The `privateKey` given to a nanopub is accepted in any of the usual RSA
serializations, so a key can be passed straight from wherever it was generated:

- PEM armor around a PKCS#8 key (`-----BEGIN PRIVATE KEY-----`), what
  `openssl genpkey`, Node's `export({format: 'pem', type: 'pkcs8'})` and
  pycryptodome's `export_key('PEM', pkcs=8)` produce;
- PEM armor around a PKCS#1 key (`-----BEGIN RSA PRIVATE KEY-----`), what
  `openssl genrsa` produces, converted to PKCS#8 on the way in;
- the bare base64 of the DER with no armor, with or without line breaks — the
  form nanopub itself stores in `~/.nanopub/id_rsa` and records in a signature.

Public keys are accepted the same way (`-----BEGIN PUBLIC KEY-----`,
`-----BEGIN RSA PUBLIC KEY-----`, or bare base64). A key that cannot be used
is reported by its format rather than as an opaque crypto error: a
passphrase-protected key, for instance, names `openssl pkcs8 -topk8 -nocrypt`
as the fix. The normalization is available on its own:

```ts
import { normalizePrivateKey, normalizePublicKey } from '@nanopub/nanopub-js';

normalizePrivateKey(pem); // base64 of the PKCS#8 DER, single line
normalizePublicKey(pem); // base64 of the SubjectPublicKeyInfo DER, single line
```

### Reading JSON-LD

`parse()` and `Nanopub.fromRdf()` handle TriG, Turtle and the N-Triples family through
n3, which does not parse JSON-LD. To read that syntax, pass a parser:

```ts
import jsonld from 'jsonld';

const parser = (input: string) => jsonld.toRDF(JSON.parse(input)) as Quad[];

const np = Nanopub.fromRdf(json, 'jsonld', { parser });
```

Asking for `'jsonld'` without a parser throws, rather than parsing to nothing.

### Introducing a key

Before the network trusts what you publish, the key you sign with has to be
declared in an introduction nanopublication. `createIntroNanopub` builds one:

```ts
import { createIntroNanopub } from '@nanopub/nanopub-js';

const intro = await createIntroNanopub({
  agent: 'https://orcid.org/0000-0002-1267-0234',
  privateKey,
  name: 'Tobias Kuhn',
});

await intro.sign();
const { uri } = await intro.publish();
```

The agent IRI is usually an ORCID iD, but any `foaf:Agent` IRI works, a WebID
included. The public key is derived from the private key unless you pass
`publicKey`, and the introduction is self-signed by the key it declares.

For software, pass `agentType` (`'SoftwareAgent'`, `'Bot'` or `'SoftwareTool'`)
to type the agent with the matching `npx:` class.

Trust is granted per key rather than per agent, so an agent that already has an
approved key adds another by publishing a further introduction under the same
`agent` IRI, signed with the key they already have and declaring it alongside
the new one, since an introduction only counts when it is signed by one of the
keys it declares:

```ts
const intro = await createIntroNanopub({
  agent: 'https://orcid.org/0000-0002-1267-0234',
  privateKey,
  keys: [
    { publicKey: existingPublicKey, keyLocation: 'https://nanodash.net/' },
    { publicKey: newPublicKey },
  ],
});
```

Publishing an introduction does not by itself make the key trusted: an already
trusted agent still has to endorse it.

### Checking the signing key

A nanopublication signed with a key that no introduction declares for its signer
is cryptographically valid: it publishes, and it verifies. What it cannot be is
attributed. The registry has nothing tying the key to the person, so the
nanopublication shows up under an unapproved agent, and since it cannot be
edited afterwards, the only remedy is publishing it again under a declared key
and retracting the first.

`sign()` and `publish()` therefore ask the network about the signer and key
first, and warn when the key cannot be attributed:

| Status | Meaning |
| --- | --- |
| `declared` | An introduction declares this key for this signer and is signed by one of the keys it declares |
| `declared_without_authority` | An introduction declares it, but none that is signed by a key it declares |
| `key_not_declared` | The signer is introduced, but by another key |
| `signer_not_introduced` | Nothing introduces this signer |
| `not_checked` | The network could not be asked |

```ts
await np.sign();                           // checks, and warns with console.warn
await np.sign({ keyCheck: 'strict' });     // refuses to sign with such a key
await np.sign({ keyCheck: 'off' });        // does not ask the network
await np.publish(server, {
  onKeyCheck: (result) => showInYourUi(result.status, result.message),
});
```

`publish()` checks a nanopublication that is already signed by its own
signature's `npx:signedBy` and `npx:hasPublicKey`, since it may have been signed
elsewhere; one it signs itself is checked once, by `sign()`. An introduction
declaring the key it is signed with is not checked, since it is what makes the
key known. The check can also be run on its own: `checkSigningKey(signer,
publicKey)` returns the status, a message, and the introductions declaring the
key; `hasValidIntroduction(signer, publicKey)` is the yes-or-no form.

The check fails open: when no query endpoint answers, the result is
`not_checked` and signing goes ahead, in strict mode too, so a service outage
never stops anyone from signing. The introductions of a signer are fetched once
and reused for five minutes (`clearSigningKeyCheckCache()` forgets them), so
publishing many nanopublications asks once.

### Validating

```js
import { validate } from '@nanopub/nanopub-js';

const { structureValid, signatureValid, errors, warnings } = await validate(np);
```

`errors`: structural problems and ill-typed literals. `warnings`: discouraged
URIs such as `http://schema.org/`. SHACL is not supported yet.

`sign()` and `publish()` run it, refuse on errors and log warnings.
`{ validate: 'warn' }` logs errors instead, `{ validate: 'off' }` skips it,
`onValidate` gets the result.

### grlc queries

A nanopublication cannot be edited after the fact, so a grlc query whose SPARQL
doesn't parse is broken permanently: it can never run, and the only remedy is
publishing a corrected version. The SPARQL carried by
`https://w3id.org/kpxl/grlc/sparql` is therefore checked before the
nanopublication is signed, and again before it is published — before any server
is contacted. Nanopublications published before this check existed still load
and read as before.

Where the query is broken by a character that reads as an ordinary one, which is
the usual way it happens, the error names that character:

```text
Nanopub has invalid SPARQL and cannot be signed: Invalid SPARQL as object of
https://w3id.org/kpxl/grlc/sparql: This is not valid SPARQL. The character at
line 2, column 8 is U+00A0 (NO-BREAK SPACE), which SPARQL doesn't allow there.
Characters like this one tend to slip in when a query is copied from a word
processor or a web page, and replacing them with their plain equivalents makes
the query valid again.
```

The same check is available on its own:

```ts
import { getSparqlSyntaxError, isValidSparql, getInvalidSparql } from '@nanopub/nanopub-js';

await isValidSparql('select ?np where { ?np ?p ?o }'); // true
await getSparqlSyntaxError(query); // the description above, or null
await getInvalidSparql(np); // one entry per broken query the nanopub carries
```

The check has to accept what grlc's own endpoint accepts, so it uses
[Traqula](https://github.com/comunica/traqula)'s SPARQL 1.1 parser configured to
match RDF4J: the prefixes RDF4J declares for every query are pre-declared, and
the restrictions Traqula enforces that RDF4J does not are left to the endpoint
that runs the query. Measured against the 1364 grlc queries published so far, it
agrees with RDF4J on all but two, and rejects none that RDF4J accepts.

The parser is loaded only when a nanopublication actually carries a grlc query,
so it stays out of the bundle everything else pays for.

## Using `NanopubClient`

```ts
import { NanopubClient } from '@nanopub/nanopub-js';

const client = new NanopubClient({
  endpoints: ['https://query.knowledgepixels.com/'],
});

// Fetch a nanopublication in Trig format
const trig = await client.fetchNanopub(
  'https://w3id.org/np/RAO0soO0mUWTqqMaz1QcGbdIt90MJ55RXJck8w8wGGc0U'
);
console.log(trig);

// Fetch a nanopublication in JSON-LD
const jsonld = await client.fetchNanopub(
  'https://w3id.org/np/RAO0soO0mUWTqqMaz1QcGbdIt90MJ55RXJck8w8wGGc0U',
  'jsonld'
);
console.log(jsonld);

// Run a text search
for await (const np of client.findNanopubsWithText('example search')) {
  console.log(np);
}

// Run a pattern search
for await (const np of client.findNanopubsWithPattern(
  'http://www.w3.org/2002/07/owl#Thing',
  undefined,
  undefined
)) {
  console.log(np);
}

// Find "things" (concepts)
for await (const thing of client.findThings(
  'http://www.w3.org/2002/07/owl#Class'
)) {
  console.log(thing);
}

// Run a query template
for await (const row of client.runQueryTemplate(
  'RAOGCU2nQzZ0aE2iXwJ20jJtnZsjVR0pfFg0qlSxYtBIA/get-news-content',
  { resource: 'https://w3id.org/spaces/knowledgepixels' }
)) {
  console.log(row);
}
```

## License

This project is licensed under the [MIT License](./LICENSE).

## Funding

This project has received funding from [NGI0 Commons Fund](https://nlnet.nl/commonsfund), a fund established by [NLnet](https://nlnet.nl) with financial support from the European Commission's [Next Generation Internet](https://ngi.eu) program. Learn more at the [NLnet project page](https://nlnet.nl/project/Nanoarguments).

[<img src="https://nlnet.nl/logo/banner.png" alt="NLnet foundation logo" width="20%" />](https://nlnet.nl)
[<img src="https://nlnet.nl/image/logos/NGI0_tag.svg" alt="NGI Zero Logo" width="20%" />](https://nlnet.nl/commonsfund)

