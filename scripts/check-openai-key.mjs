// Reports whether OPENAI_API_KEY in the current environment works. Never prints the key.
const key = process.env.OPENAI_API_KEY?.trim();
console.log(`Doppler project: ${process.env.DOPPLER_PROJECT ?? "unknown"}`);
console.log(`Doppler config: ${process.env.DOPPLER_CONFIG ?? "unknown"}`);

if (!key) {
  console.log("OPENAI_API_KEY: not set in this config");
  process.exitCode = 1;
} else {
  const response = await fetch("https://api.openai.com/v1/models", {
    headers: { Authorization: `Bearer ${key}` },
  });
  console.log(`OPENAI_API_KEY: ends ${key.slice(-4)}, OpenAI status ${response.status}`);
  process.exitCode = response.ok ? 0 : 1;
}
