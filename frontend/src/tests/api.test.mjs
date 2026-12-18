import test from "node:test";
import assert from "node:assert/strict";

// Mock browser globals before importing api.ts
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
  clear: () => storage.clear(),
  key: () => null,
  length: 0
};

test("API client attaches auth token, handles errors, and connects all endpoints", async () => {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || "GET", headers: init.headers, body: init.body });

    if (String(url).endsWith("/documents/42/summarize")) {
      return new Response(
        JSON.stringify({
          document_id: 42,
          document_ids: [42],
          document_title: "report.pdf",
          executive_summary: "Executive overview.",
          key_findings: [],
          important_topics: [],
          important_dates: [],
          entities: [],
          conclusions: "Done.",
          citations: [],
          unsupported_claims: [],
          metadata: {
            model_name: "gemini-2.0-flash",
            style: "Executive",
            total_documents: 1,
            total_chunks: 4,
            chunks_processed: 4,
            total_pages: 2,
            batches_processed: 1,
            reduce_passes: 1,
            coverage_ratio: 1.0,
            quality_checks_passed: true,
            warnings: [],
            processing_time_ms: 120
          }
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    if (String(url).endsWith("/documents/search")) {
      return new Response(
        JSON.stringify({
          query: "SLA",
          total_hits: 1,
          reranked: false,
          results: [
            {
              document_id: 42,
              document_name: "report.pdf",
              chunk_id: "doc_42_chunk_0",
              page_number: 1,
              relevance_score: 0.87,
              content: "99.9% uptime SLA."
            }
          ]
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    if (String(url).endsWith("/documents/42/retry")) {
      return new Response(
        JSON.stringify({ error: "OCR is required for scanned page(s)" }),
        { status: 422, headers: { "content-type": "application/json" } }
      );
    }

    return new Response(JSON.stringify({ status: "healthy" }), {
      status: 200,
      headers: { "content-type": "application/json" }
    });
  };

  const { docApi, healthApi, getApiBaseUrl } = await import("../services/api.ts");

  assert.equal(getApiBaseUrl({ VITE_API_URL: "", PROD: true }), "/api/v1");
  assert.equal(getApiBaseUrl({ VITE_API_URL: "http://localhost:8000", PROD: true }), "/api/v1");
  assert.equal(getApiBaseUrl({ VITE_API_URL: "https://api.iris.example.com", PROD: true }), "https://api.iris.example.com/api/v1");

  globalThis.localStorage.setItem("documind_token", "jwt-abc");

  const summary = await docApi.summarize(42, "Executive");
  assert.equal(summary.document_id, 42);
  assert.equal(summary.metadata.chunks_processed, 4);

  const search = await docApi.search("SLA", [42]);
  assert.equal(search.total_hits, 1);
  assert.equal(search.results[0].relevance_score, 0.87);

  const health = await healthApi.check();
  assert.equal(health.status, "healthy");

  await assert.rejects(() => docApi.retry(42), /OCR is required/);

  // Verify Authorization Bearer header was sent
  assert.equal(calls[0].headers.get("Authorization"), "Bearer jwt-abc");
});
