#!/usr/bin/env node
// Generates Herdsay images with Meta Muse Image (https://api.meta.ai/v1).
// Key: MODEL_API_KEY from the environment or herdsay/.env. It is never printed.
//
//   node scripts/gen-images.mjs                      # all images not yet generated
//   node scripts/gen-images.mjs bg-phone-standby     # only the named ones
//   node scripts/gen-images.mjs --force              # regenerate even if the file exists
//   node scripts/gen-images.mjs --concurrency=10     # parallel requests (default 8)
//
// About $0.01 per image (Meta's published price). Icons come on white.
// The final logo (public/images/logo.png) is made separately: logo-opt-1 recoloured
// with scripts/edit-image.mjs, then cut out to a transparent PNG.

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "public", "images");
const BASE = "https://api.meta.ai/v1";
const MODEL = "muse-image-1.0";

function loadKey() {
  if (process.env.MODEL_API_KEY) return process.env.MODEL_API_KEY.trim();
  const envFile = join(root, ".env");
  if (existsSync(envFile)) {
    // Windows PowerShell writes a UTF-8 BOM; strip it.
    const lines = readFileSync(envFile, "utf8").replace(/^﻿/, "").split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*MODEL_API_KEY\s*=\s*"?([^"#]+?)"?\s*$/);
      if (m) return m[1].trim();
    }
    // Also accept a bare Meta key on its own line (no NAME= prefix).
    const bare = lines.map((l) => l.trim()).find((l) => /^LLM[|_]/.test(l));
    if (bare) return bare;
  }
  return null;
}

// Shared look: clean, modern website/app hero photography (not painting).
const STYLE =
  "Professional editorial photograph for a modern app or website hero image, " +
  "shot on a full-frame camera, natural colour grading, clean minimal composition, " +
  "one clear subject, large areas of calm negative space for overlaid UI, soft depth of field, " +
  "authentic rural Telangana, India. Not a painting, not an illustration, not CGI. " +
  "No text, no letters, no words, no numbers, no signage, no logos, no watermark, no UI, no people's faces.";

// A few unmistakably Indian details, kept sparse so the frame stays clean.
const INDIA = "red-soil ground, a whitewashed wall with a terracotta-tiled roof, a white kolam pattern, a marigold garland";

// RULE: every image shows a cow, and every cow wears the Herdsay smart collar.
// Each cow has her own collar colour (it doubles as her colour in the UI):
//   Gauri = electric blue, Lakshmi = saffron orange, Nandini = magenta pink, Kamdhenu = teal.
const collar = (colour) =>
  `wearing a modern ${colour} smart collar: a ${colour} strap around the neck with a small ` +
  `rounded rectangular sensor pod under the throat and a softly glowing ${colour} status light, clearly visible`;
const COLLAR = collar("electric blue"); // Gauri, the hero of the demo
const HERD_COLLARS =
  "each cow wearing a smart collar in a different bright colour (electric blue, saffron orange, " +
  "magenta pink, teal), each with a small sensor pod and a softly glowing status light, clearly visible";

// Same collar, drawn for flat icons (brand blue).
const ICON_COW =
  "a friendly front-facing cow head with small horns and ears, wearing an electric blue smart collar " +
  "(blue strap with a small rounded sensor pod and a glowing blue light dot)";

const ASSETS = [
  {
    name: "bg-phone-standby",
    orientation: "vertical 9:16 portrait",
    size: "1024x1536",
    prompt: `Blue-hour photograph of a quiet Indian village lane: ${INDIA}, a single oil lamp glowing in a doorway, palmyra palms silhouetted against a deep indigo-to-saffron sky. A calm cow ${COLLAR}, its blue collar light glowing softly, stands beside the doorway in the upper half. The lower half is dark and smooth, almost empty, for a large round button and white text.`,
  },
  {
    name: "bg-phone-ringing",
    orientation: "vertical 9:16 portrait",
    size: "1024x1536",
    prompt: `Golden-hour photograph inside an open Indian village cattle shed with wooden posts and a tiled roof, warm sunlight streaming in, dust in the light. A cow ${COLLAR} stands softly out of focus to one side. A soft bright glow in the centre of the frame where a circular photo will sit; centre kept clear.`,
  },
  {
    name: "bg-phone-call",
    orientation: "vertical 9:16 portrait",
    size: "1024x1536",
    prompt: `Softly out-of-focus photograph of a sunlit Indian cattle shed: in the bottom third a cow lying on straw ${COLLAR}, a brass pot nearby, creamy bokeh. The top two-thirds is nearly a plain bright cream gradient, extremely low contrast, so chat bubbles on top stay readable.`,
  },
  {
    name: "bg-call-ended",
    orientation: "vertical 9:16 portrait",
    size: "1024x1536",
    prompt: `Sunrise photograph of a mother cow ${COLLAR}, with her newborn calf beside her in green paddy fields at the edge of an Indian village, palmyra palms in the far background, soft gold light and morning mist. Subject in the bottom third; the top two-thirds is clean open sky for overlay text.`,
  },
  {
    name: "bg-dashboard",
    orientation: "wide 16:9 landscape",
    size: "1536x1024",
    prompt: `Wide minimal landscape photograph of an Indian village dairy farm at early morning: red-soil path, a tiled-roof cattle shed, palmyra palms, light mist. In the lower right, a few cows grazing, ${HERD_COLLARS}. Bright, airy, high-key, low contrast, pale cream sky filling most of the frame so dashboard cards on top stay readable.`,
  },
  {
    name: "bg-dashboard-header",
    orientation: "ultra-wide 21:9 panoramic banner",
    size: "1536x1024",
    prompt: `Panoramic banner photograph of Indian farmland at golden hour: green fields, palmyra palms, a small tiled-roof farmhouse. A row of cows walking along a red-soil path in the middle distance, ${HERD_COLLARS}. Clean horizon line, large calm sky, warm natural tones.`,
  },
  {
    name: "empty-all-calm",
    orientation: "4:3 landscape",
    size: "1536x1024",
    prompt: `Calm photograph of four cows resting in the shade of a large tree in a clean Indian farm courtyard with red soil and a whitewashed wall, ${HERD_COLLARS}. Soft afternoon light, peaceful, lots of empty space.`,
  },

  // --- Cow portraits: identical framing; breed and collar colour change ---
  ...[
    ["cow-gauri", "black and white Holstein-Friesian cross dairy cow", "electric blue"],
    ["cow-lakshmi", "Gir cow with a red-speckled coat, domed forehead, long curled-back horns and long drooping ears", "saffron orange"],
    ["cow-nandini", "Sahiwal cow with a reddish-brown coat, loose skin and small horns", "magenta pink"],
    ["cow-kamdhenu", "Murrah water buffalo, jet black with tightly curled horns", "teal"],
  ].map(([name, breed, colour]) => ({
    name,
    orientation: "square 1:1",
    size: "1024x1024",
    style: "photo",
    prompt: `Portrait photograph of a ${breed}, head and upper body, facing the camera, gentle eyes, ${collar(colour)}, plus a thin marigold garland, in a clean Indian village cattle shed, warm soft natural light, shallow depth of field, blurred cream background, subject centred so it crops cleanly to a circle.`,
  })),

  // --- Logo options (option 1 was chosen; kept for reference/regeneration) ---
  ...[
    ["logo-opt-1-photo-studio", "Photorealistic studio portrait of a majestic Indian Gir cow head, front-facing, curved horns, wearing the smart collar with a glowing light. Dramatic cinematic rim light on a deep forest-green gradient background, centred, framed like a premium app icon with a rounded-square edge."],
    ["logo-opt-2-3d-glossy", "Premium 3D rendered app icon in the style of Apple's iOS icons: a sleek, stylised cow head with smooth horns, made of soft matte cream material, wearing a glossy charcoal smart collar with a glowing light, three saffron sound waves floating beside it. Rounded-square deep green glass tile, soft studio lighting, subtle reflections."],
    ["logo-opt-3-gold-line", "Luxury minimal brand mark: an elegant continuous gold line-art cow head with curved horns and a thin collar with a single glowing dot, on a deep forest-green background. Premium, refined, like a high-end agritech or private-bank logo."],
    ["logo-opt-4-dramatic", "Dramatic photoreal close-up of an Indian cow's face half-lit in darkness, one gentle eye catching the light, the smart collar's light glowing below. Moody, cinematic, deep shadows, framed as a circular emblem on near-black green."],
    ["logo-opt-5-low-poly", "Faceted low-poly 3D cow head with curved horns, front-facing, shaded in a forest-green to saffron gradient, wearing a smart collar with a glowing light. Clean geometric crystal-like facets on a dark background, modern tech logo."],
    ["logo-opt-6-emblem", "Realistic engraved emblem: a detailed Indian cow head with curved horns inside a circular badge ring, sound waves radiating from the badge, the collar pod glowing. Brushed metal and enamel in forest green and saffron, premium 3D render."],
    ["logo-opt-7-neon", "Sleek modern tech logo: a cow head outline drawn in glowing saffron and green neon light tubes, with a glowing collar and sound waves, on a dark charcoal-green background, soft glow, futuristic but warm."],
    ["logo-opt-8-clay-3d", "Cute but premium 3D clay-render character icon: a friendly Indian cow head with small curved horns, soft cream and tan colours, wearing a charcoal smart collar with a glowing light, smiling slightly, soft studio lighting, on a rounded-square forest-green tile, Pixar-quality render."],
  ].map(([name, prompt]) => ({
    name,
    orientation: "square 1:1",
    size: "1024x1024",
    style: "logo",
    prompt,
  })),

  // --- Icon set: every icon is the collared cow head + one large symbol badge ---
  ...[
    ["ic-yes", "a large green checkmark badge at the bottom right"],
    ["ic-no", "a large brick-red circular badge at the bottom right containing a bold white diagonal X (a multiplication sign, rotated 45 degrees, NOT a plus sign and NOT a medical cross)"],
    ["ic-dont-know", "a large amber question-mark badge at the bottom right"],
    ["ic-urgent", "a red alert pulse ring around it and a red exclamation badge"],
    ["ic-watch", "a large amber eye badge at the bottom right"],
    ["ic-normal", "a large green heart badge at the bottom right"],
    ["ic-check-collar", "the collar pod highlighted in grey with a grey warning badge"],
    ["ic-collar", "the collar pod emitting small blue signal waves"],
    ["ic-calving", "a small calf head beside it"],
    ["ic-vet", "a stethoscope draped around the neck above the collar"],
    ["ic-labourer", "a simple faceless person silhouette in a gamchha headcloth standing beside it, holding a phone"],
    ["ic-phone-call", "a ringing phone handset badge with sound waves"],
    ["ic-language", "two small overlapping speech bubbles badge at the bottom right, on a plain white background with no frame and no border"],
    ["ic-first-aid", "a first-aid cross badge at the bottom right"],
    ["ic-battery-low", "a low-battery badge in red on the collar pod"],
    ["ic-mic", "a microphone badge with sound waves"],
  ].map(([name, extra]) => ({
    name,
    orientation: "square 1:1",
    size: "1024x1024",
    style: "flat",
    prompt: `Icon: ${ICON_COW}, with ${extra}. The badge/symbol must be big and instantly readable at 48 px. Thick rounded shapes, earthy palette (forest green, saffron, brick red, cream, charcoal) plus the electric blue collar, consistent icon-set style, centred with generous padding, plain pure white background.`,
  })),
];

const STYLES = {
  hero: STYLE,
  logo: "High-end brand identity, award-winning logo design, crisp, centred, high detail, readable at small sizes. The animal is unmistakably a cow (not a bull, buffalo, goat or deer). No text, no letters, no words, no numbers, no watermark.",
  photo: "Photorealistic, natural colours. No text, no letters, no words, no numbers, no logos, no watermark.",
  flat: "Modern app UI icon in the style of a premium SaaS or iOS icon set: clean vector shapes, subtle soft gradient, gentle drop shadow, crisp edges, generous padding. Not a painting, not hand-drawn. No text, no letters, no words, no numbers, no watermark.",
};

function extFor(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8) return "jpg";
  if (buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP") return "webp";
  return "bin";
}

async function generate(key, asset, withSize = true) {
  const body = {
    model: MODEL,
    prompt: `${asset.prompt} Composition: ${asset.orientation}. ${STYLES[asset.style ?? "hero"]}`,
    n: 1,
    ...(withSize ? { size: asset.size } : {}),
  };
  const res = await fetch(`${BASE}/images/generations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    // Meta only documents `size` for edits; retry once without it if rejected.
    if (withSize && res.status === 400 && /size/i.test(text)) return generate(key, asset, false);
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`);
  }
  const json = JSON.parse(text);
  const item = json.data?.[0];
  if (item?.b64_json) return Buffer.from(item.b64_json, "base64");
  if (item?.url) return Buffer.from(await (await fetch(item.url)).arrayBuffer());
  throw new Error(`No image in response: ${text.slice(0, 300)}`);
}

async function main() {
  const key = loadKey();
  if (!key) {
    console.error("MODEL_API_KEY is not set. Add `MODEL_API_KEY=...` to herdsay/.env or the environment.");
    process.exit(1);
  }
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const only = args.filter((a) => !a.startsWith("--"));
  mkdirSync(outDir, { recursive: true });
  const existing = readdirSync(outDir);
  const concArg = args.find((a) => a.startsWith("--concurrency="));
  const concurrency = Math.max(1, Number(concArg?.split("=")[1]) || 8);

  const queue = ASSETS.filter((asset) => {
    if (only.length && !only.includes(asset.name)) return false;
    if (!force && existing.some((f) => f.startsWith(asset.name + "."))) {
      console.log(`skip  ${asset.name} (exists)`);
      return false;
    }
    return true;
  });
  console.log(`generating ${queue.length} image(s), ${concurrency} at a time`);

  let failed = 0;
  async function one(asset) {
    const t = Date.now();
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const buf = await generate(key, asset);
        const file = `${asset.name}.${extFor(buf)}`;
        writeFileSync(join(outDir, file), buf);
        console.log(`ok    ${file}  ${(buf.length / 1024).toFixed(0)} KB  ${((Date.now() - t) / 1000).toFixed(1)}s`);
        return;
      } catch (e) {
        // Back off and retry on rate limits / server errors.
        const retryable = /HTTP (429|5\d\d)|fetch failed|ECONNRESET/i.test(e.message);
        if (retryable && attempt < 4) {
          await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
          continue;
        }
        failed++;
        console.error(`FAIL  ${asset.name}: ${e.message}`);
        return;
      }
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length) await one(queue.shift());
  });
  await Promise.all(workers);
  process.exit(failed ? 1 : 0);
}

main();
