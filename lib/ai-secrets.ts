import { dopplerGetSecrets } from "./doppler";

// AI provider credentials come from their own Doppler project through AI_DOPPLER_TOKEN.
// DOPPLER_TOKEN is not reused because TikTok authorization depends on it.
const AI_SECRET_NAMES = [
  "OPENAI_API_KEY",
  "DATAFORSEO_LOGIN",
  "DATAFORSEO_USER",
  "DATAFORSEO_USERNAME",
  "DATAFORSEO_PASSWORD",
  "DATAFORSEO_API_PASSWORD",
] as const;

const CACHE_MS = 5 * 60_000;

type AiSecrets = Record<string, string | undefined>;

export function createAiSecretReader({
  env = process.env,
  now = Date.now,
  fetchSecrets = dopplerGetSecrets,
}: {
  env?: AiSecrets;
  now?: () => number;
  fetchSecrets?: (params: {
    names: string[];
    project: string;
    config: string;
    token: string;
  }) => Promise<AiSecrets>;
} = {}) {
  let cache: { expiresAt: number; values: Promise<AiSecrets> } | undefined;

  return async function readAiSecrets(): Promise<AiSecrets> {
    const fromEnv: AiSecrets = Object.fromEntries(AI_SECRET_NAMES.map((name) => [name, env[name]]));
    const token = env.AI_DOPPLER_TOKEN?.trim();
    if (!token) return fromEnv;

    if (!cache || now() >= cache.expiresAt) {
      cache = {
        expiresAt: now() + CACHE_MS,
        values: fetchSecrets({
          names: [...AI_SECRET_NAMES],
          project: env.AI_DOPPLER_PROJECT?.trim() || "ai-backend",
          config: env.AI_DOPPLER_CONFIG?.trim() || "dev",
          token,
        }),
      };
    }

    try {
      const fromDoppler = await cache.values;
      return { ...fromEnv, ...Object.fromEntries(Object.entries(fromDoppler).filter(([, value]) => value)) };
    } catch (error) {
      cache = undefined;
      console.warn(
        `[ai-secrets] Doppler read failed, using environment values: ${error instanceof Error ? error.message : "unknown error"}`,
      );
      return fromEnv;
    }
  };
}

export const readAiSecrets = createAiSecretReader();
