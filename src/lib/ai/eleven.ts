// ElevenLabs Agent: the cow's live voice on the labourer's phone.
// One agent ("Herdsay cow") is found by name or created on first use; each call
// overrides its prompt, first message and language with the brief Meta wrote.
import { elevenAgentId, elevenKey, elevenVoiceId } from "./env";

const API = "https://api.elevenlabs.io/v1";
const AGENT_NAME = "Herdsay cow";

export function elevenConfigured() {
  return !!elevenKey();
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = elevenKey();
  if (!key) throw new Error("ELEVENLABS_API_KEY not set");
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "xi-api-key": key, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

let cachedAgent: string | null = null;

function agentBody(withEndCall: boolean) {
  const voice = elevenVoiceId() ?? "f1abxvIEijusskcPWE5x"; // "Monika Sogam", young Indian female voice (in this account)
  return {
    name: AGENT_NAME,
    conversation_config: {
      agent: {
        first_message: "",
        language: "en",
        prompt: {
          prompt: "You are a cow calling the labourer who looks after you. Each call gives you the details.",
          llm: "gemini-2.5-flash",
          ...(withEndCall
            ? { built_in_tools: { end_call: { name: "end_call", description: "End the call after you have said goodbye.", params: { system_tool_type: "end_call" } } } }
            : {}),
        },
      },
      tts: { model_id: "eleven_v4_turbo", ...(voice ? { voice_id: voice } : {}) },
    },
    platform_settings: {
      overrides: {
        conversation_config_override: {
          agent: { first_message: true, language: true, prompt: { prompt: true } },
          tts: { voice_id: true },
        },
      },
    },
  };
}

export async function ensureAgent(): Promise<string> {
  const fixed = elevenAgentId();
  if (fixed) return fixed;
  if (cachedAgent) return cachedAgent;
  const list = await api<{ agents?: { agent_id: string; name: string }[] }>(`/convai/agents?search=${encodeURIComponent(AGENT_NAME)}&page_size=30`);
  const found = list.agents?.find((a) => a.name === AGENT_NAME);
  if (found) return (cachedAgent = found.agent_id);
  let created: { agent_id: string };
  try {
    created = await api("/convai/agents/create", { method: "POST", body: JSON.stringify(agentBody(true)) });
  } catch {
    // older accounts may reject the built-in end_call tool shape; the red button still ends the call
    created = await api("/convai/agents/create", { method: "POST", body: JSON.stringify(agentBody(false)) });
  }
  return (cachedAgent = created.agent_id);
}

export async function signedUrl(agentId: string): Promise<string> {
  const r = await api<{ signed_url: string }>(`/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`);
  return r.signed_url;
}

export type ElevenTranscript = { role: "user" | "agent"; message?: string | null; time_in_call_secs?: number }[];

/** The finished conversation's transcript, waiting briefly while ElevenLabs processes it. */
export async function conversationTranscript(conversationId: string): Promise<ElevenTranscript | null> {
  for (let i = 0; i < 6; i++) {
    try {
      const c = await api<{ status?: string; transcript?: ElevenTranscript }>(`/convai/conversations/${encodeURIComponent(conversationId)}`);
      if (c.transcript?.length && (c.status === "done" || c.status === "processing" || i >= 2)) return c.transcript;
    } catch {
      /* not ready yet */
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}
