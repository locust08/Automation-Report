import test from "node:test";
import assert from "node:assert/strict";
import { createAiSecretReader } from "./ai-secrets";

const env = { AI_DOPPLER_TOKEN: "dp.st.test", OPENAI_API_KEY: "env-key", DATAFORSEO_LOGIN: "env-login" };

test("Doppler values override environment values, using ai-backend/dev by default", async () => {
  const requests: Array<{ project: string; config: string; token: string }> = [];
  const read = createAiSecretReader({
    env,
    fetchSecrets: async ({ project, config, token }) => {
      requests.push({ project, config, token });
      return { OPENAI_API_KEY: "doppler-key", DATAFORSEO_LOGIN: "" };
    },
  });

  const secrets = await read();

  assert.equal(secrets.OPENAI_API_KEY, "doppler-key");
  assert.equal(secrets.DATAFORSEO_LOGIN, "env-login");
  assert.deepEqual(requests, [{ project: "ai-backend", config: "dev", token: "dp.st.test" }]);
});

test("without AI_DOPPLER_TOKEN it reads only the environment", async () => {
  const read = createAiSecretReader({
    env: { OPENAI_API_KEY: "env-key" },
    fetchSecrets: async () => assert.fail("Doppler must not be called"),
  });

  assert.equal((await read()).OPENAI_API_KEY, "env-key");
});

test("a Doppler read is reused for five minutes, then repeated", async () => {
  let time = 0;
  let reads = 0;
  const read = createAiSecretReader({
    env,
    now: () => time,
    fetchSecrets: async () => ({ OPENAI_API_KEY: `key-${++reads}` }),
  });

  assert.equal((await read()).OPENAI_API_KEY, "key-1");
  time = 5 * 60_000 - 1;
  assert.equal((await read()).OPENAI_API_KEY, "key-1");
  time = 5 * 60_000;
  assert.equal((await read()).OPENAI_API_KEY, "key-2");
});

test("a failed Doppler read falls back to the environment and is retried", async () => {
  let reads = 0;
  const read = createAiSecretReader({
    env,
    fetchSecrets: async () => {
      if (++reads === 1) throw new Error("Failed to read Doppler secrets (401)");
      return { OPENAI_API_KEY: "doppler-key" };
    },
  });

  assert.equal((await read()).OPENAI_API_KEY, "env-key");
  assert.equal((await read()).OPENAI_API_KEY, "doppler-key");
});
