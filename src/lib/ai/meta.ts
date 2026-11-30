// Meta Model API (OpenAI-compatible chat completions). Used to write the cow's brief
// before a call and to read the labourer's answers after it.
import { metaKey } from "./env";

const BASE = "https://api.meta.ai/v1";
const MODEL = "muse-spark-1.3";

export function metaConfigured() {
  return !!metaKey();
}

/** One JSON-only completion. Throws on any failure; callers fall back to templates. */
export async function metaJson<T>(system: string, user: string, timeoutMs = 40000): Promise<T> {
  const key = metaKey();
  if (!key) throw new Error("Meta API key not set");
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      response_format: { type: "json_object" },
      reasoning_effort: "low",
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Meta API ${res.status}: ${text.slice(0, 200)}`);
  const content = (JSON.parse(text) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? "";
  const json = content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1);
  return JSON.parse(json) as T;
}
