// Wispr Flow REST transcription.
// Docs: https://api-docs.wisprflow.ai/rest_api_transcribe.md
//   POST https://platform-api.wisprflow.ai/api/v1/dash/api
//   Authorization: Bearer <API key>        (server-side key; never sent to the browser)
//   Body: { audio: <base64 16 kHz WAV>, language: ["hi"], context: {...} }
//   200:  { id, text, detected_language, total_time, generated_tokens }
//   Errors: { detail: string } with 400 / 401 / 413 / 500. Max 25 MB or 6 min per request.
// Hindi ("hi") is passed as an ISO 639-1 code; the docs say "100+ languages" but do not
// list them, so verify Hindi with one real call before the demo.

const ENDPOINT = "https://platform-api.wisprflow.ai/api/v1/dash/api";

export type SttResult = { text: string; provider: "wispr"; ms: number; detectedLanguage?: string };

export function wisprConfigured(): boolean {
  return Boolean(process.env.WISPR_API_KEY && !process.env.WISPR_API_KEY.startsWith("your-"));
}

export async function transcribeWispr(audioBase64: string, language = "hi"): Promise<SttResult> {
  const key = process.env.WISPR_API_KEY;
  if (!key || !wisprConfigured()) throw new Error("WISPR_API_KEY not set");
  const t0 = Date.now();
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      audio: audioBase64,
      language: [language],
      context: {
        app: { name: "Herdsay", type: "other" },
        // Words the labourer is likely to say; helps recognition of short answers.
        // yes / no / don't know in the languages labourers answer in
        dictionary_context: ["haan", "nahi", "pata nahi", "yes", "no", "avunu", "ledu", "teliyadu", "hyan", "na", "jani na", "illa", "aama", "howdu"],
      },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    let detail = `${res.status}`;
    try {
      const j = (await res.json()) as { detail?: string };
      if (j.detail) detail = `${res.status} ${j.detail}`;
    } catch {
      /* ignore */
    }
    throw new Error(`Wispr Flow error: ${detail}`);
  }
  const j = (await res.json()) as { text?: string; detected_language?: string };
  return { text: (j.text ?? "").trim(), provider: "wispr", ms: Date.now() - t0, detectedLanguage: j.detected_language };
}
