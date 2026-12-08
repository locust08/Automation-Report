import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../../app/api/reporting/advanced/route";

test("regenerate answers with the finished report and puts no time limit on AI calls", async (t) => {
  const aiSignals: Array<AbortSignal | null | undefined> = [];
  process.env.OPENAI_API_KEY = "test-key";
  delete process.env.ADVANCED_REPORT_AI_TIMEOUT_MS;
  delete process.env.AI_DOPPLER_TOKEN;
  delete process.env.ADVANCED_REPORT_CACHE_WORKER_URL;
  // Every outside service is unreachable; the report still completes with warnings.
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).startsWith("https://api.openai.com/")) aiSignals.push(init?.signal);
    throw new Error("offline");
  });

  const response = await POST(
    new Request("http://localhost/api/reporting/advanced?regenerate=1", {
      method: "POST",
      body: JSON.stringify({ accountId: "131078749940938", reportMode: "advanced", reportType: "advanced" }),
    }),
  );
  const body = await response.json();

  assert.equal(body.status, "ready");
  assert.ok(body.payload.metadata.generatedAt);
  assert.ok(aiSignals.length > 0);
  assert.deepEqual(aiSignals.filter(Boolean), []);
});
