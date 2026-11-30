import { prisma } from "./db";
import { LANGUAGE_NAMES } from "./herd";
import { CALL_LANGUAGES, scriptFor } from "./conversation/engine";
import { collarLabel, DEFAULT_FARM } from "./seed";
import { wisprConfigured } from "./adapters/stt/wispr";

export function modeInfo() {
  const wispr = wisprConfigured();
  return {
    stt: wispr ? "wispr" : "browser",
    mode: wispr ? "live" : "offline",
    label: wispr ? "Live voice · Wispr Flow" : "Offline demo mode",
    note: wispr ? null : "WISPR_API_KEY not set — using the browser's built-in Hindi speech recognition",
  } as const;
}

export async function dashboardState(farmId = DEFAULT_FARM) {
  const now = new Date();
  const [farm, vet, cows, alerts, labourers] = await Promise.all([
    prisma.farm.findUniqueOrThrow({ where: { id: farmId } }),
    prisma.vet.findFirstOrThrow({ where: { farmId } }),
    prisma.cow.findMany({
      where: { farmId },
      orderBy: { collarId: "asc" },
      include: {
        labourer: true,
        history: { where: { confirmedByVet: true }, orderBy: { date: "desc" } },
        alerts: { where: { resolvedAt: null }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
    prisma.alert.findMany({
      where: { cow: { farmId } },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        cow: { include: { labourer: true } },
        calls: { orderBy: { createdAt: "desc" }, include: { turns: { orderBy: { createdAt: "asc" } } } },
      },
    }),
    prisma.labourer.findMany({ where: { farmId }, orderBy: { name: "asc" } }),
  ]);

  return {
    now: now.toISOString(),
    farm: { id: farm.id, name: farm.name, village: farm.village, district: farm.district, state: farm.state },
    vet: { id: vet.id, name: vet.name, language: vet.language, languageName: LANGUAGE_NAMES[vet.language] },
    mode: modeInfo(),
    vetLanguages: CALL_LANGUAGES.map((code) => ({ code, ...(LANGUAGE_NAMES[code] ?? { native: "English", en: "English" }) })),
    languages: Object.entries(LANGUAGE_NAMES).map(([code, n]) => ({ code, ...n, voice: !!scriptFor(code) })),
    labourers: labourers.map((l) => ({ id: l.id, name: l.name, nameLocal: l.nameLocal, language: l.language, languageName: LANGUAGE_NAMES[l.language], homeState: l.homeState, voice: !!scriptFor(l.language) })),
    cows: cows.map((c) => {
      const calving = c.history.find((h) => h.type === "EXPECTED_CALVING");
      const minsAgo = c.lastSeenAt ? Math.round((now.getTime() - c.lastSeenAt.getTime()) / 60000) : null;
      return {
        id: c.id,
        name: c.name,
        breed: c.breed,
        ageYears: c.ageYears,
        parity: c.parity,
        collarId: c.collarId,
        collarLabel: collarLabel(c.collarId),
        colour: c.colour,
        photoUrl: c.photoUrl,
        nameLocal: c.nameLocal,
        status: c.status,
        lastSeenMinsAgo: minsAgo,
        collar: minsAgo === null ? "offline" : minsAgo <= 3 ? "connected" : minsAgo <= 15 ? "late" : "offline",
        calvingDueDays: calving ? Math.round((calving.date.getTime() - now.getTime()) / 86400000) : null,
        history: c.history.map((h) => ({ type: h.type, date: h.date.toISOString(), details: h.details })),
        confidence: c.alerts[0]?.confidence ?? null,
        labourer: {
          id: c.labourer.id,
          name: c.labourer.name,
          nameLocal: c.labourer.nameLocal,
          voice: !!scriptFor(c.labourer.language),
          language: c.labourer.language,
          languageName: LANGUAGE_NAMES[c.labourer.language],
          homeState: c.labourer.homeState,
        },
      };
    }),
    alerts: alerts.map((a) => ({
      id: a.id,
      cowId: a.cowId,
      cowName: a.cow.name,
      cowColour: a.cow.colour,
      cowPhoto: a.cow.photoUrl,
      cowLocal: a.cow.nameLocal,
      labourerLanguage: a.cow.labourer.language,
      labourerLanguageName: LANGUAGE_NAMES[a.cow.labourer.language],
      tier: a.tier,
      type: a.type,
      reasons: a.reasons as string[],
      confidence: a.confidence,
      createdAt: a.createdAt.toISOString(),
      resolvedAt: a.resolvedAt?.toISOString() ?? null,
      labourerName: a.cow.labourer.name,
      calls: a.calls.map((c) => ({
        id: c.id,
        status: c.status,
        language: c.language,
        summaryVetLang: c.summaryVetLang,
        summaryEn: c.summaryEn,
        createdAt: c.createdAt.toISOString(),
        endedAt: c.endedAt?.toISOString() ?? null,
        initiatedBy: c.initiatedBy,
        turns: c.turns.map((t) => ({
          speaker: t.speaker,
          text: t.text,
          textRoman: t.textRoman,
          textEn: t.textEn,
          parsed: t.parsed,
          sttProvider: t.sttProvider,
        })),
      })),
    })),
  };
}

export type DashboardState = Awaited<ReturnType<typeof dashboardState>>;
