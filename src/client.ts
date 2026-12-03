import { SparqlBindingValue, SparqlJsonResult } from "./types/types";
import {
  NANOPUB_QUERY_URLS,
  QUERY_SERVICE_TYPE,
  QUERY_TIMEOUT_MS,
} from "./constants";

const ENDPOINT_UUIDS: Record<string, string> = {
  findNanopubsWithText:
    'RAMJaSqIk4-qgCud7Kf-ltdE3i8DVP239uQv-BiTGvwUU/fulltext-search-on-labels-all',
  findValidNanopubsWithText:
    'RAWruhiSmyzgZhVRs8QY8YQPAgHzTfl7anxII1de-yaCs/fulltext-search-on-labels',
  findNanopubsWithPattern:
    'RAuE9jU8LLwco-iJHiNjzQgEHfx5j-XkbzlutT59cQYiU/find_nanopubs_with_pattern',
  findValidNanopubsWithPattern:
    'RAIDPTdWRrYy-TOcdEVmGi7JHwn8fBriVphmsCy3mn4r0/find_valid_nanopubs_with_pattern',
  findThings: 'RA99xFu2qrCrpOYc1zc7h0SYV4m6Z4OE530dguEhYeoOM/find-things',
  findValidThings:
    'RARqGauUpDMEA1o4KBSKC8AeP694qJjpbf7x7FOWHDfM8/find-valid-things',
  getServices: 'RAKGsIqfEKG2h1e4PwBW26vLOT_QDk26mOFZ9QK3NoLKE/get-services',
};

export class NanopubClient {
  endpoints: string[];
  timeoutMs: number;

  constructor(config?: { endpoints?: string[]; timeoutMs?: number }) {
    this.endpoints = config?.endpoints ?? [...NANOPUB_QUERY_URLS];
    this.timeoutMs = config?.timeoutMs ?? QUERY_TIMEOUT_MS;
  }

  /** Replace the endpoints with the query services currently registered. */
  async refreshEndpoints(): Promise<string[]> {
    const found: string[] = [];
    try {
      for await (const row of this._search(ENDPOINT_UUIDS.getServices)) {
        if (row.serviceType === QUERY_SERVICE_TYPE && row.service) {
          found.push(row.service);
        }
      }
    } catch {
      return this.endpoints;
    }
    if (found.length) this.endpoints = found;
    return this.endpoints;
  }

  /** Fetch a nanopub by URI in the requested format */
  async fetchNanopub(uri: string, format?: 'trig'): Promise<string>;
  async fetchNanopub(uri: string, format: 'jsonld'): Promise<Record<string, unknown>[]>;
  async fetchNanopub(
    uri: string,
    format: 'trig' | 'jsonld' = 'trig',
  ): Promise<string | Record<string, unknown>[]> {
    if (format !== 'trig' && format !== 'jsonld') {
      throw new Error(`Unsupported format: ${format}`);
    }

    const accept =
      format === 'trig' ? 'application/trig' : 'application/ld+json';

    const res = await fetch(uri, { headers: { Accept: accept } });
    if (!res.ok) {
      throw new Error(
        `Failed to fetch nanopub: ${res.status} ${res.statusText}`,
      );
    }

    return format === 'trig' ? await res.text() : await res.json();
  }

  /** Raw SPARQL query */
  async querySparql(
    query: string,
    returnFormat: 'json' | 'csv' = 'json',
  ): Promise<Record<string, string>[] | string> {
    const endpoints = this.endpoints.map(
      base => new URL('repo/full', base).toString(),
    );
    let lastError: unknown;

    for (const endpoint of endpoints) {
      const url = new URL(endpoint);
      url.searchParams.append('query', query);

      let res: Response;
      try {
        res = await fetch(url.toString(), {
          headers: {
            Accept:
              returnFormat === 'json'
                ? 'application/sparql-results+json'
                : 'text/csv',
          },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        lastError = err;
        continue;
      }

      // a malformed query fails the same way on every endpoint
      if (res.status === 400) {
        const detail = (await res.text().catch(() => '')).split('\n')[0].trim();
        throw new Error(`SPARQL query rejected: ${detail || res.statusText}`);
      }

      if (!res.ok) {
        lastError = new Error(`SPARQL query failed: ${res.status} ${res.statusText}`);
        continue;
      }

      try {
        if (returnFormat === 'json') {
          const data: SparqlJsonResult = await res.json();
          return data.results.bindings.map((row) => {
            const obj: Record<string, string> = {};
            Object.entries(row).forEach(([k, v]) => {
              obj[k] = v.value;
            });
            return obj;
          });
        } else {
          return await res.text();
        }
      } catch (err) {
        lastError = err;
      }
    }

    throw new Error('SPARQL query failed on all nanopub endpoints', { cause: lastError });
  }
  

  /** Text search */
  async *findNanopubsWithText(
    text: string,
    pubkey?: string,
    filterRetracted = true,
  ) {
    if (!text) return;

    const queryId = filterRetracted
      ? ENDPOINT_UUIDS.findValidNanopubsWithText
      : ENDPOINT_UUIDS.findNanopubsWithText;

    const params: Record<string, string> = { query: text };
    if (pubkey) params.pubkey = pubkey;

    yield* this._search(queryId, params);
  }

  /** Pattern search (subj, pred, obj) */
  async *findNanopubsWithPattern(
    subj?: string,
    pred?: string,
    obj?: string,
    pubkey?: string,
    filterRetracted = true,
  ) {
    const queryId = filterRetracted
      ? ENDPOINT_UUIDS.findValidNanopubsWithPattern
      : ENDPOINT_UUIDS.findNanopubsWithPattern;

    const params: Record<string, string> = {};
    if (subj) params.subj = subj;
    if (pred) params.pred = pred;
    if (obj) params.obj = obj;
    if (pubkey) params.pubkey = pubkey;

    yield* this._search(queryId, params);
  }

  /** Find "things" (concepts) */
  async *findThings(
    type: string,
    searchTerm = '*:*',
    pubkey?: string,
    filterRetracted = true,
  ) {
    const queryId = filterRetracted
      ? ENDPOINT_UUIDS.findValidThings
      : ENDPOINT_UUIDS.findThings;

    const params: Record<string, string> = {
      type,
      query: searchTerm,
    };
    if (pubkey) params.pubkey = pubkey;

    yield* this._search(queryId, params);
  }

  /** Find retractions of a nanopub URI */
  async findRetractionsOf(uri: string): Promise<string[]> {
    const results: string[] = [];
    for await (const np of this.findNanopubsWithPattern(
      undefined,
      'http://www.nanopub.org/nschema#retracts',
      uri,
    )) {
      results.push(np.np);
    }
    return results;
  }

  /** Internal generic search */
  private async *_search(queryId: string, params: Record<string, string> = {}) {
    let lastError: Error | undefined;

    for (const baseUrl of this.endpoints) {
      const url = new URL(`api/${queryId}`, baseUrl);
      Object.entries(params).forEach(([k, v]) => url.searchParams.append(k, v));

      let res: Response;
      try {
        res = await fetch(url.toString(), {
          headers: { Accept: 'application/sparql-results+json' },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        lastError = new Error(`Query failed at ${baseUrl}`, { cause: err });
        continue;
      }

      // bad parameters fail the same way on every endpoint
      if (res.status === 400) {
        const detail = (await res.text().catch(() => '')).split('\n')[0].trim();
        throw new Error(`Query rejected: ${detail || res.statusText}`);
      }

      if (!res.ok) {
        lastError = new Error(`Query failed at ${baseUrl}: ${res.status} ${res.statusText}`);
        continue;
      }

      let rows: Record<string, string>[];
      try {
        const data: SparqlJsonResult = await res.json();
        rows = data.results.bindings.map((row) => {
          const parsed: Record<string, string> = {};
          for (const [k, v] of Object.entries(row)) {
            parsed[k] = (v as SparqlBindingValue).value;
          }
          return parsed;
        });
      } catch (err) {
        lastError = new Error(`Query failed at ${baseUrl}`, { cause: err });
        continue;
      }

      yield* rows;
      return;
    }

    throw lastError ?? new Error('No nanopub query endpoints configured');
  }

  async *runQueryTemplate(
    queryId: string,
    params: Record<string, string> = {},
  ) {
    yield* this._search(queryId, params);
  }
}
