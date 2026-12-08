import type { Quad, Term } from '@rdfjs/types';
import type { NanopubData, ValidationOptions, ValidationResult } from './types/types';
import { NP, XSD } from './vocab';
import { serialize } from './serialize';
import { verifySignature } from './sign/verify';

export type ValidationMode = 'warn' | 'strict' | 'off';

export interface ValidationCheckOptions {
  /** Defaults to `warn`. */
  validate?: ValidationMode;
  onValidate?: (result: ValidationResult) => void;
}

/** [discouraged, use instead] */
export const DISCOURAGED_URI_PREFIXES: [string, string][] = [
  ['http://schema.org/', 'https://schema.org/'],
  ['http://orcid.org', 'https://orcid.org/'],
  ['https://www.wikidata.org/entity/', 'http://www.wikidata.org/entity/'],
  ['https://www.wikidata.org/wiki/', 'http://www.wikidata.org/entity/'],
  ['http://www.wikidata.org/wiki/', 'http://www.wikidata.org/entity/'],
];

const INTEGER = /^[+-]?\d+$/;
const DECIMAL = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;
const FLOAT = /^([+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?|[+-]?INF|NaN)$/;
const TZ = '(Z|[+-]((0\\d|1[0-3]):[0-5]\\d|14:00))?';
const YEAR = '-?([1-9]\\d{4,}|\\d{4})';
const DATE = `${YEAR}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])`;
const TIME = '(([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(\\.\\d+)?|24:00:00(\\.0+)?)';

/** Inclusive [min, max]. */
const INTEGER_RANGES: Record<string, [bigint?, bigint?]> = {
  integer: [],
  long: [-(2n ** 63n), 2n ** 63n - 1n],
  int: [-(2n ** 31n), 2n ** 31n - 1n],
  short: [-32768n, 32767n],
  byte: [-128n, 127n],
  nonNegativeInteger: [0n],
  positiveInteger: [1n],
  nonPositiveInteger: [undefined, 0n],
  negativeInteger: [undefined, -1n],
  unsignedLong: [0n, 2n ** 64n - 1n],
  unsignedInt: [0n, 2n ** 32n - 1n],
  unsignedShort: [0n, 65535n],
  unsignedByte: [0n, 255n],
};

const LEXICAL_FORMS: Record<string, RegExp> = {
  decimal: DECIMAL,
  double: FLOAT,
  float: FLOAT,
  boolean: /^(true|false|1|0)$/,
  dateTime: new RegExp(`^${DATE}T${TIME}${TZ}$`),
  dateTimeStamp: new RegExp(`^${DATE}T${TIME}(Z|[+-]((0\\d|1[0-3]):[0-5]\\d|14:00))$`),
  date: new RegExp(`^${DATE}${TZ}$`),
  time: new RegExp(`^${TIME}${TZ}$`),
  gYear: new RegExp(`^${YEAR}${TZ}$`),
  gYearMonth: new RegExp(`^${YEAR}-(0[1-9]|1[0-2])${TZ}$`),
  duration: /^-?P(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+(\.\d+)?S)?)?$/,
};

export function isValidLiteral(value: string, datatype: string): boolean {
  if (!datatype.startsWith(XSD('').value)) return true;
  const type = datatype.slice(XSD('').value.length);

  if (type in INTEGER_RANGES) {
    if (!INTEGER.test(value)) return false;
    const [min, max] = INTEGER_RANGES[type];
    const n = BigInt(value);
    return (min === undefined || n >= min) && (max === undefined || n <= max);
  }
  return LEXICAL_FORMS[type]?.test(value) ?? true;
}

function discouragedUriWarning(term: Term): string | undefined {
  if (term.termType !== 'NamedNode') return undefined;
  const match = DISCOURAGED_URI_PREFIXES.find(([prefix]) => term.value.startsWith(prefix));
  return match && `Discouraged URI <${term.value}>: use ${match[1]} instead of ${match[0]}.`;
}

function structureErrors(np: NanopubData): string[] {
  const errors: string[] = [];
  const npNode = np.head.find((q) => q.object.equals(NP('Nanopublication')))?.subject;
  if (!npNode) return ['The head graph does not declare a np:Nanopublication.'];

  const parts: [string, Quad[]][] = [
    ['hasAssertion', np.assertion],
    ['hasProvenance', np.provenance],
    ['hasPublicationInfo', np.pubinfo],
  ];
  const graphs = new Set<string>();
  for (const [predicate, quads] of parts) {
    const graph = np.head.find((q) => q.subject.equals(npNode) && q.predicate.equals(NP(predicate)))?.object;
    if (!graph) {
      errors.push(`The head graph has no np:${predicate}.`);
      continue;
    }
    if (graphs.has(graph.value)) errors.push(`<${graph.value}> is used for more than one graph.`);
    graphs.add(graph.value);
    if (quads.length === 0) errors.push(`The graph of np:${predicate} is empty.`);
  }
  return errors;
}

async function hasValidSignature(np: NanopubData): Promise<boolean> {
  if (!np.signature) return false;
  try {
    return (await verifySignature(await serialize(np, 'trig'))).valid;
  } catch {
    return false;
  }
}

export async function validate(np: NanopubData, options?: ValidationOptions): Promise<ValidationResult> {
  if (options?.shaclShapes) throw new Error('SHACL validation is not supported yet.');

  const errors = structureErrors(np);
  const structureValid = errors.length === 0;
  const warnings = new Set<string>();

  for (const q of [...np.head, ...np.assertion, ...np.provenance, ...np.pubinfo]) {
    for (const term of [q.subject, q.predicate, q.object]) {
      const warning = discouragedUriWarning(term);
      if (warning) warnings.add(warning);
    }
    const o = q.object;
    if (o.termType === 'Literal' && !isValidLiteral(o.value, o.datatype.value)) {
      errors.push(`"${o.value}" is not a valid <${o.datatype.value}>.`);
    }
  }

  return {
    structureValid,
    signatureValid: await hasValidSignature(np),
    errors,
    warnings: [...warnings],
  };
}

export async function enforceValidation(
  np: NanopubData,
  action: 'signed' | 'published',
  options: ValidationCheckOptions = {},
): Promise<void> {
  const mode = options.validate ?? 'warn';
  if (mode === 'off') return;
  const result = await validate(np);
  options.onValidate?.(result);
  const errors = result.errors ?? [];
  if (mode === 'strict' && errors.length) {
    throw new Error(`Nanopub is invalid and cannot be ${action}: ${errors.join(' ')}`);
  }
  for (const message of [...errors, ...(result.warnings ?? [])]) console.warn(message);
}
