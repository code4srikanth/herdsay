// Server-side keys. Read from the environment first, then from herdsay/.env
// (the standalone server does not load .env on its own). Keys never leave the server.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

let fileLines: string[] | null = null;

function envFileLines(): string[] {
  if (fileLines) return fileLines;
  fileLines = [];
  // the standalone server runs inside .next/standalone, which holds a stale copy of .env
  // from build time — skip it and read the project's own .env
  for (const dir of [process.cwd(), join(process.cwd(), ".."), join(process.cwd(), "..", "..")]) {
    if (/[\\/]\.next([\\/]|$)/.test(dir)) continue;
    const p = join(dir, ".env");
    if (existsSync(p)) {
      fileLines = readFileSync(p, "utf8").replace(/^﻿/, "").split(/\r?\n/);
      break;
    }
  }
  return fileLines;
}

function fromFile(name: string): string | null {
  for (const line of envFileLines()) {
    const m = line.match(new RegExp(`^\\s*${name}\\s*=\\s*"?([^"#\\s]+)"?\\s*$`));
    if (m) return m[1];
  }
  return null;
}

const real = (v?: string | null) => (v && !v.startsWith("your-") ? v.trim() : null);

/** Meta API key: META_API_KEY / MODEL_API_KEY, or a bare `LLM|…` key on its own line in .env. */
export function metaKey(): string | null {
  return (
    real(process.env.META_API_KEY) ??
    real(process.env.MODEL_API_KEY) ??
    real(fromFile("META_API_KEY")) ??
    real(fromFile("MODEL_API_KEY")) ??
    envFileLines().map((l) => l.trim()).find((l) => /^LLM[|_]/.test(l)) ??
    null
  );
}

export function elevenKey(): string | null {
  return real(process.env.ELEVENLABS_API_KEY) ?? real(fromFile("ELEVENLABS_API_KEY"));
}

export function elevenAgentId(): string | null {
  return real(process.env.ELEVENLABS_AGENT_ID) ?? real(fromFile("ELEVENLABS_AGENT_ID"));
}

export function elevenVoiceId(): string | null {
  return real(process.env.ELEVENLABS_VOICE_ID) ?? real(fromFile("ELEVENLABS_VOICE_ID"));
}
