#!/usr/bin/env node
// Edit an existing image with Meta Muse Image (POST /v1/images/edits).
//   node scripts/edit-image.mjs <input> <output> "<instruction>"
// Key: MODEL_API_KEY from the environment or herdsay/.env (never printed).

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadKey() {
  if (process.env.MODEL_API_KEY) return process.env.MODEL_API_KEY.trim();
  const envFile = join(root, ".env");
  if (!existsSync(envFile)) return null;
  const lines = readFileSync(envFile, "utf8").replace(/^﻿/, "").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*MODEL_API_KEY\s*=\s*"?([^"#]+?)"?\s*$/);
    if (m) return m[1].trim();
  }
  return lines.map((l) => l.trim()).find((l) => /^LLM[|_]/.test(l)) ?? null;
}

const [input, output, instruction] = process.argv.slice(2);
if (!input || !output || !instruction) {
  console.error('usage: node scripts/edit-image.mjs <input> <output> "<instruction>"');
  process.exit(1);
}
const key = loadKey();
if (!key) {
  console.error("MODEL_API_KEY is not set.");
  process.exit(1);
}

const mime = input.endsWith(".png") ? "image/png" : input.endsWith(".jpg") ? "image/jpeg" : "image/webp";
const form = new FormData();
form.append("model", "muse-image-1.0");
form.append("prompt", instruction);
form.append("n", "1");
form.append("image", new Blob([readFileSync(input)], { type: mime }), basename(input));

const t = Date.now();
const res = await fetch("https://api.meta.ai/v1/images/edits", {
  method: "POST",
  headers: { Authorization: `Bearer ${key}` },
  body: form,
});
const text = await res.text();
if (!res.ok) {
  console.error(`HTTP ${res.status}: ${text.slice(0, 400)}`);
  process.exit(1);
}
const item = JSON.parse(text).data?.[0];
const buf = item?.b64_json
  ? Buffer.from(item.b64_json, "base64")
  : item?.url
    ? Buffer.from(await (await fetch(item.url)).arrayBuffer())
    : null;
if (!buf) {
  console.error(`No image in response: ${text.slice(0, 300)}`);
  process.exit(1);
}
writeFileSync(output, buf);
console.log(`ok    ${output}  ${(buf.length / 1024).toFixed(0)} KB  ${((Date.now() - t) / 1000).toFixed(1)}s`);
