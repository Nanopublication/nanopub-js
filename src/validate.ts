import type { Quad, Term } from '@rdfjs/types';
import type { NanopubData, ValidationOptions, ValidationResult } from './types/types';
import { NP, RDF, XSD } from './vocab';
import { serialize } from './serialize';
import { verifySignature } from './sign/verify';

export type ValidationMode = 'warn' | 'strict' | 'off';

export interface ValidationCheckOptions {
  /** Defaults to `strict`. */
  validate?: ValidationMode;
  /** Gets the result without `signatureValid`. */
  onValidate?: (result: Omit<ValidationResult, 'signatureValid'>) => void;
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
const FLOAT = /^([+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?|-?INF|NaN)$/;
const TZ = '(Z|[+-]((0\\d|1[0-3]):[0-5]\\d|14:00))';
const YEAR = '(?<y>-?([1-9]\\d{4,}|(?!0000)\\d{4}))';
const MONTH = '(?<m>0[1-9]|1[0-2])';
const DAY = '(?<d>0[1-9]|[12]\\d|3[01])';
const DATE = `${YEAR}-${MONTH}-${DAY}`;
const TIME = '(([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d(\\.\\d+)?|24:00:00(\\.0+)?)';

/** Inclusive [min, max]. */
const INTEGER_RANGES = new Map<string, [bigint?, bigint?]>([
  ['integer', []],
  ['long', [-(2n ** 63n), 2n ** 63n - 1n]],
  ['int', [-(2n ** 31n), 2n ** 31n - 1n]],
  ['short', [-32768n, 32767n]],
  ['byte', [-128n, 127n]],
  ['nonNegativeInteger', [0n]],
  ['positiveInteger', [1n]],
  ['nonPositiveInteger', [undefined, 0n]],
  ['negativeInteger', [undefined, -1n]],
  ['unsignedLong', [0n, 2n ** 64n - 1n]],
  ['unsignedInt', [0n, 2n ** 32n - 1n]],
  ['unsignedShort', [0n, 65535n]],
  ['unsignedByte', [0n, 255n]],
]);

const LEXICAL_FORMS = new Map<string, RegExp>([
  ['decimal', DECIMAL],
  ['double', FLOAT],
  ['float', FLOAT],
  ['boolean', /^(true|false|1|0)$/],
  ['dateTime', new RegExp(`^${DATE}T${TIME}${TZ}?$`)],
  ['dateTimeStamp', new RegExp(`^${DATE}T${TIME}${TZ}$`)],
  ['date', new RegExp(`^${DATE}${TZ}?$`)],
  ['time', new RegExp(`^${TIME}${TZ}?$`)],
  ['gYear', new RegExp(`^${YEAR}${TZ}?$`)],
  ['gYearMonth', new RegExp(`^${YEAR}-${MONTH}${TZ}?$`)],
  ['gMonthDay', new RegExp(`^--${MONTH}-${DAY}${TZ}?$`)],
  ['gMonth', new RegExp(`^--${MONTH}${TZ}?$`)],
  ['gDay', new RegExp(`^---${DAY}${TZ}?$`)],
  ['duration', /^-?P(?=\d|T\d)(\d+Y)?(\d+M)?(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+(\.\d+)?S)?)?$/],
  ['dayTimeDuration', /^-?P(?=\d|T\d)(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+(\.\d+)?S)?)?$/],
  ['yearMonthDuration', /^-?P(?=\d)(\d+Y)?(\d+M)?$/],
]);

const TRIMMED = new Set([...INTEGER_RANGES.keys(), 'decimal', 'double', 'float', 'boolean', 'dateTime']);

function dayExists(year: string | undefined, month: string, day: string): boolean {
  const y = year === undefined ? 2000 : Number(year);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][Number(month) - 1];
  return Number(day) <= days;
}

export function isValidLiteral(value: string, datatype: string): boolean {
  if (!datatype.startsWith(XSD('').value)) return true;
  const type = datatype.slice(XSD('').value.length);
  const collapsed = TRIMMED.has(type) ? value.replace(/[\t\n\r ]+/g, ' ').trim() : value;

  const range = INTEGER_RANGES.get(type);
  if (range) {
    if (!INTEGER.test(collapsed)) return false;
    const [min, max] = range;
    const n = BigInt(collapsed);
    return (min === undefined || n >= min) && (max === undefined || n <= max);
  }
  const form = LEXICAL_FORMS.get(type);
  if (!form) return true;
  const match = form.exec(collapsed);
  if (!match) return false;
  const { y, m, d } = match.groups ?? {};
  return !(m && d) || dayExists(y, m, d);
}

function discouragedUriWarning(term: Term): string | undefined {
  if (term.termType !== 'NamedNode') return undefined;
  const match = DISCOURAGED_URI_PREFIXES.find(([prefix]) => term.value.startsWith(prefix));
  return match && `Discouraged URI <${term.value}>: use ${match[1]} instead of ${match[0]}.`;
}

function structureErrors(quads: Quad[]): string[] {
  const typeQuad = quads.find((q) => q.predicate.equals(RDF('type')) && q.object.equals(NP('Nanopublication')));
  if (!typeQuad) return ['No np:Nanopublication is declared.'];
  const head = quads.filter((q) => q.graph.equals(typeQuad.graph));

  const errors: string[] = [];
  const graphs = new Set([typeQuad.graph.value]);
  for (const predicate of ['hasAssertion', 'hasProvenance', 'hasPublicationInfo']) {
    const graph = head.find((q) => q.subject.equals(typeQuad.subject) && q.predicate.equals(NP(predicate)))?.object;
    if (!graph) {
      errors.push(`The head graph has no np:${predicate}.`);
      continue;
    }
    if (graphs.has(graph.value)) errors.push(`<${graph.value}> is used for more than one graph.`);
    graphs.add(graph.value);
    if (!quads.some((q) => q.graph.equals(graph))) errors.push(`The graph of np:${predicate} is empty.`);
  }
  for (const q of quads) {
    if (!graphs.has(q.graph.value)) errors.push(`<${q.graph.value}> is not declared in the head graph.`);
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

function checkQuads(np: NanopubData): Omit<ValidationResult, 'signatureValid'> {
  const quads = [...np.head, ...np.assertion, ...np.provenance, ...np.pubinfo];
  const structure = structureErrors(quads);
  const errors = new Set(structure);
  const warnings = new Set<string>();

  for (const q of quads) {
    for (const term of [q.subject, q.predicate, q.object]) {
      const warning = discouragedUriWarning(term);
      if (warning) warnings.add(warning);
    }
    const o = q.object;
    if (o.termType === 'Literal' && !isValidLiteral(o.value, o.datatype.value)) {
      errors.add(`Invalid <${o.datatype.value}> literal "${o.value}" for <${q.predicate.value}>.`);
    }
  }
  return { structureValid: structure.length === 0, errors: [...errors], warnings: [...warnings] };
}

export async function validate(np: NanopubData, options?: ValidationOptions): Promise<ValidationResult> {
  if (options?.shaclShapes) throw new Error('SHACL validation is not supported yet.');
  return { ...checkQuads(np), signatureValid: await hasValidSignature(np) };
}

export function enforceValidation(
  np: NanopubData,
  action: 'signed' | 'published',
  options: ValidationCheckOptions = {},
): boolean {
  const mode = options.validate ?? 'strict';
  if (mode === 'off') return false;
  const result = checkQuads(np);
  options.onValidate?.(result);
  const errors = result.errors ?? [];
  if (mode === 'strict' && errors.length) {
    throw new Error(`Nanopub is invalid and cannot be ${action}: ${errors.join(' ')}`);
  }
  for (const message of [...errors, ...(result.warnings ?? [])]) console.warn(message);
  return errors.length === 0;
}
