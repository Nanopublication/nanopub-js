import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NanopubClient } from "../src/client";

describe("NanopubClient (unit)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("querySparql returns parsed SPARQL results", async () => {
    const sparqlResponse = {
      head: { vars: ["s", "p", "o"] },
      results: {
        bindings: [
          {
            s: { type: "uri", value: "s" },
            p: { type: "uri", value: "p" },
            o: { type: "literal", value: "o" },
          },
        ],
      },
    };

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => sparqlResponse,
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const results = await client.querySparql("SELECT * WHERE {?s ?p ?o}");
    expect(results[0]).toEqual({ s: "s", p: "p", o: "o" });
  });

  it("querySparql throws the endpoint's message on a malformed query", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      text: async () => 'MALFORMED QUERY: Encountered "<EOF>" at line 1, column 17.\nWas expecting one of:',
    });

    const client = new NanopubClient({ endpoints: ["https://a.org/", "https://b.org/"] });

    await expect(client.querySparql("SELECT ?s WHERE {")).rejects.toThrow(
      'SPARQL query rejected: MALFORMED QUERY: Encountered "<EOF>" at line 1, column 17.'
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("querySparql tries the next endpoint on a 404", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 404, statusText: "Not Found" })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ head: { vars: [] }, results: { bindings: [] } }) });

    const client = new NanopubClient({ endpoints: ["https://a.org/", "https://b.org/"] });

    await expect(client.querySparql("SELECT * WHERE {?s ?p ?o}")).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("querySparql throws on 500", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Server Error",
    });

    const client = new NanopubClient();
    await expect(client.querySparql("SELECT * WHERE {?s ?p ?o}")).rejects.toThrow(
      /SPARQL query failed/
    );
  });

  it("fetchNanopub returns JSON-LD array when format='jsonld'", async () => {
    const jsonldData = [
      { "@id": "https://mock.org/np1", "@graph": [{ "@id": "http://example.org/s" }] },
    ];
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => jsonldData,
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const np = await client.fetchNanopub("https://mock.org/np1", "jsonld");

    expect(Array.isArray(np)).toBe(true);
    expect(np).toEqual(jsonldData);
  });

  it("fetchNanopub returns string when format='trig' (type narrowing)", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, text: async () => "trig content" });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const np = await client.fetchNanopub("https://mock.org/np1", "trig");

    // TypeScript should narrow this to string at compile time
    expect(typeof np).toBe("string");
  });

  it("fetchNanopub defaults to trig (string return)", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, text: async () => "trig content" });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const np = await client.fetchNanopub("https://mock.org/np1");

    expect(typeof np).toBe("string");
  });

  it("fetchNanopub returns raw TRiG text when format='trig' (default)", async () => {
    const trigData = `
      <s#assertion> {
        <s> <p> "o" .
      }
      <s#provenance> {
        <s> <p> "o" .
      }
      <s#pubinfo> {
        <s> <p> "o" .
      }
    `;
    fetchMock.mockResolvedValueOnce({
      ok: true,
      text: async () => trigData,
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const np = await client.fetchNanopub("https://mock.org/np1");

    expect(np).toBe(trigData);
    expect(typeof np).toBe("string");
  });

  it("fetchNanopub throws on non-OK response", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: "Not Found",
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });

    await expect(client.fetchNanopub("https://mock.org/np404")).rejects.toThrow(
      /Failed to fetch nanopub/
    );
  });

  it("fetchNanopub sends correct Accept header", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      text: async () => "trig",
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    await client.fetchNanopub("https://mock.org/np1", "trig");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://mock.org/np1",
      expect.objectContaining({
        headers: { Accept: "application/trig" },
      })
    );
  });

  it('throws on unsupported format', async () => {
    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    await expect(
      // @ts-expect-error testing invalid format
      client.fetchNanopub('https://example.com/nanopub', 'gibberish')
    ).rejects.toThrow('Unsupported format');
  });

  it("findNanopubsWithText yields search results", async () => {
    const fakeResponse = {
      results: {
        bindings: [{ np: { value: "np1" }, created: { value: "2025-01-01" } }],
      },
    };
    fetchMock.mockResolvedValue({ ok: true, json: async () => fakeResponse });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const results: Record<string, string>[] = [];
    for await (const r of client.findNanopubsWithText("test")) results.push(r);
    expect(results.length).toBe(1);
    expect(results[0].np).toBe("np1");
  });

  it("findNanopubsWithText hits the valid-only endpoint by default", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ results: { bindings: [] } }),
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    for await (const _ of client.findNanopubsWithText("test")) { /* drain */ }

    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain("/fulltext-search-on-labels");
    expect(url).not.toContain("/fulltext-search-on-labels-all");
  });

  it("findNanopubsWithText hits the include-all endpoint when filterRetracted=false", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ results: { bindings: [] } }),
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    for await (const _ of client.findNanopubsWithText("test", undefined, false)) { /* drain */ }

    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain("/fulltext-search-on-labels-all");
  });

  it("findNanopubsWithPattern yields search results", async () => {
    const fakeResponse = { results: { bindings: [{ np: { value: "np2" } }] } };
    fetchMock.mockResolvedValue({ ok: true, json: async () => fakeResponse });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const results: Record<string, string>[] = [];
    for await (const r of client.findNanopubsWithPattern("s", "p", "o"))
      results.push(r);
    expect(results.length).toBe(1);
    expect(results[0].np).toBe("np2");
  });

  it("findThings yields search results", async () => {
    const fakeResponse = {
      results: { bindings: [{ thing: { value: "thing1" } }] },
    };
    fetchMock.mockResolvedValue({ ok: true, json: async () => fakeResponse });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const results: Record<string, string>[] = [];
    for await (const r of client.findThings("type1")) results.push(r);
    expect(results.length).toBe(1);
    expect(results[0].thing).toBe("thing1");
  });

  it("findRetractionsOf returns retraction URIs", async () => {
    const fakeResponse = { results: { bindings: [{ np: { value: "np3" } }] } };
    fetchMock.mockResolvedValue({ ok: true, json: async () => fakeResponse });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const retractions = await client.findRetractionsOf("uri1");
    expect(retractions).toContain("np3");
  });

  it("_search yields nothing on empty bindings", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ results: { bindings: [] } }),
    });
  
    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
  
    const results: Record<string, string>[] = [];
    for await (const r of client.findThings("type")) results.push(r);
  
    expect(results).toEqual([]);
  });

  it("_search throws when every endpoint is unreachable", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });

    await expect(async () => {
      for await (const _ of client.findThings("type")) { /* drain */ }
    }).rejects.toThrow(/Query failed/);
  });

  it("_search tries the next endpoint and yields rows only once", async () => {
    fetchMock
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          results: { bindings: [{ thing: { value: "https://example.org/a" } }] },
        }),
      });

    const client = new NanopubClient({
      endpoints: ["https://down.example/", "https://up.example/", "https://spare.example/"],
    });

    const results: Record<string, string>[] = [];
    for await (const r of client.findThings("type")) results.push(r);

    expect(results).toEqual([{ thing: "https://example.org/a" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("_search moves on when an endpoint times out", async () => {
    fetchMock
      .mockRejectedValueOnce(
        Object.assign(new Error("timed out"), { name: "TimeoutError" }),
      )
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          results: { bindings: [{ thing: { value: "https://example.org/a" } }] },
        }),
      });

    const client = new NanopubClient({
      endpoints: ["https://hangs.example/", "https://up.example/"],
    });

    const results: Record<string, string>[] = [];
    for await (const r of client.findThings("type")) results.push(r);

    expect(results).toEqual([{ thing: "https://example.org/a" }]);
  });

  it("_search throws the endpoint's message on a 400", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      text: async () => "Missing parameter: type\nmore detail",
    });

    const client = new NanopubClient({ endpoints: ["https://a.org/", "https://b.org/"] });
    const run = async () => {
      for await (const _ of client.findThings("type")) { /* drain */ }
    };

    await expect(run()).rejects.toThrow("Query rejected: Missing parameter: type");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("_search tries the next endpoint on a 404", async () => {
    fetchMock
      .mockResolvedValueOnce({ ok: false, status: 404, statusText: "Not Found" })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          results: { bindings: [{ thing: { value: "https://example.org/a" } }] },
        }),
      });

    const client = new NanopubClient({ endpoints: ["https://a.org/", "https://b.org/"] });
    const results: Record<string, string>[] = [];
    for await (const r of client.findThings("type")) results.push(r);

    expect(results).toEqual([{ thing: "https://example.org/a" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("querySparql passes an abort signal to fetch", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ head: { vars: [] }, results: { bindings: [] } }),
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    await client.querySparql("SELECT * WHERE {?s ?p ?o}");

    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("_search passes an abort signal to fetch", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ results: { bindings: [] } }),
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    for await (const _ of client.findThings("type")) { /* drain */ }

    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it("refreshEndpoints keeps only the query services", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        results: {
          bindings: [
            {
              service: { value: "https://query.a.org/" },
              serviceType: {
                value: "https://w3id.org/np/o/service/terms/nanopub-query-1.1",
              },
            },
            {
              service: { value: "https://registry.a.org/" },
              serviceType: {
                value: "https://w3id.org/np/o/service/terms/nanopub-registry-1.0",
              },
            },
          ],
        },
      }),
    });

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const endpoints = await client.refreshEndpoints();

    expect(endpoints).toEqual(["https://query.a.org/"]);
    expect(client.endpoints).toEqual(["https://query.a.org/"]);
  });

  it("refreshEndpoints keeps the bootstrap endpoints when discovery fails", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));

    const client = new NanopubClient({ endpoints: ["https://mock.org/"] });
    const endpoints = await client.refreshEndpoints();

    expect(endpoints).toEqual(["https://mock.org/"]);
  });

});
