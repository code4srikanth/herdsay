import { describe, expect, it } from "vitest";
import { parseAnswer } from "../src/lib/conversation/parser";
import { start, turn, type ConvState } from "../src/lib/conversation/engine";
import { buildSummary } from "../src/lib/i18n/summaries";

describe("yes/no parser", () => {
  const cases: [string, string][] = [
    // the three bugs in the original spec
    ["nahi hai", "no"],
    ["ji nahi", "no"],
    ["pata nahi", "unknown"],
    ["नहीं है", "no"],
    ["जी नहीं", "no"],
    ["पता नहीं", "unknown"],
    // yes
    ["haan", "yes"],
    ["haan ji", "yes"],
    ["हाँ", "yes"],
    ["हां जी", "yes"],
    ["हाँ।", "yes"],
    ["जी", "yes"],
    ["haan na", "yes"],
    ["bilkul", "yes"],
    ["dikh raha hai", "yes"],
    ["हां दिख रहा है", "yes"],
    ["उठ बैठ रही है", "yes"],
    ["ho gaya", "yes"],
    // no
    ["nahi", "no"],
    ["नहीं", "no"],
    ["na", "no"],
    ["ना", "no"],
    ["nahi dikh raha", "no"],
    ["नहीं दिख रहा", "no"],
    ["abhi nahi hua", "no"],
    ["नहीं जी", "no"],
    // don't know
    ["maloom nahi", "unknown"],
    ["नहीं पता", "unknown"],
    ["मालूम नहीं", "unknown"],
    ["dekha nahi", "unknown"],
    ["shayad", "unknown"],
    ["jani na", "unknown"],
    ["शायद हां", "unknown"],
    // noise
    ["", "unclear"],
    ["hello", "unclear"],
    ["गौरी", "unclear"],
  ];
  it.each(cases)("%s → %s", (input, expected) => {
    expect(parseAnswer(input).result).toBe(expected);
  });
});

describe("calving conversation", () => {
  const ctx = { labourerName: "Ramu", cowName: "Gauri" };
  const say = (s: ConvState, text: string, source: "voice" | "button" = "voice") => turn(s, { text, source });

  it("opens in Hindi as Gauri and asks Q1", () => {
    const r = start(ctx);
    expect(r.say[0].hi).toContain("रामू, मैं गौरी बोल रही हूँ");
    expect(r.say[0].roman).toContain("Ramu, main Gauri bol rahi hoon");
    expect(r.say[1].roman).toMatch(/uth-baith/);
    expect(r.state.step).toBe("q1");
  });

  it("water bag yes → asks Q3; full path ends with closing", () => {
    let r = start(ctx);
    r = say(r.state, "हां");
    expect(r.state.step).toBe("q2");
    r = say(r.state, "हां दिख रही है");
    expect(r.state.step).toBe("q3");
    r = say(r.state, "नहीं");
    expect(r.state.step).toBe("q4");
    r = say(r.state, "नहीं दिख रहा");
    expect(r.done).toBe(true);
    expect(r.state.answers).toEqual({ q1: "yes", q2: "yes", q3: "no", q4: "no" });
    expect(r.say[0].roman).toMatch(/mat kheenchna/);
  });

  it("water bag no → skips Q3", () => {
    let r = start(ctx);
    r = say(r.state, "haan");
    r = say(r.state, "nahi hai");
    expect(r.state.step).toBe("q4");
    expect(r.state.answers.q3).toBe("not_asked");
  });

  it("'pata nahi' is never stored as no — escalates to the vet", () => {
    let r = start(ctx);
    r = say(r.state, "haan");
    r = say(r.state, "pata nahi");
    expect(r.done).toBe(true);
    expect(r.state.answers.q2).toBe("unknown");
    expect(r.state.outcome).toBe("escalated_unknown");
    expect(r.say.at(-1)?.roman).toMatch(/doctor sahab/);
  });

  it("unclear → simpler question twice, then buttons", () => {
    let r = start(ctx);
    r = say(r.state, "hello");
    expect(r.state.retries).toBe(1);
    expect(r.say[0].roman).toMatch(/Haan ya nahi bolo/);
    r = say(r.state, "kuch bhi");
    expect(r.state.retries).toBe(2);
    expect(r.state.buttonsOnly).toBe(false);
    r = say(r.state, "abc");
    expect(r.state.buttonsOnly).toBe(true);
    expect(r.say[0].roman).toMatch(/button/);
    r = say(r.state, "yes", "button");
    expect(r.state.step).toBe("q2");
    expect(r.state.buttonsOnly).toBe(false);
  });

  it("builds Telugu and English vet summaries", () => {
    const input = { cowName: "Gauri", breed: "HF cross", labourerName: "Ramu", answers: { q1: "yes", q2: "yes", q3: "no", q4: "no" } as const, outcome: "completed" as const };
    const te = buildSummary(input, "te");
    const en = buildSummary(input, "en");
    expect(te).toContain("ప్రసవ సమస్య");
    expect(te).toContain("అవును");
    expect(te).toContain("వెంటనే");
    expect(en).toContain("Water bag visible: Yes");
    expect(en).toContain("Visit immediately");
  });
});

describe("parser: any language", () => {
  const cases: [string, string][] = [
    ["yes", "yes"], ["no", "no"], ["I don't know", "unknown"],
    ["అవును", "yes"], ["లేదు", "no"], ["తెలియదు", "unknown"],
    ["হ্যাঁ", "yes"], ["না", "no"], ["জানি না", "unknown"],
    ["ହଁ", "yes"], ["ନାହିଁ", "no"],
    ["ஆமாம்", "yes"], ["இல்லை", "no"], ["தெரியாது", "unknown"],
    ["ಹೌದು", "yes"], ["ಇಲ್ಲ", "no"],
    ["होय", "yes"], ["नाही", "no"], ["માહિત", "unclear"],
    ["હા", "yes"], ["ના", "no"],
    ["ਹਾਂ", "yes"], ["ਨਹੀਂ", "no"],
    ["അതെ", "yes"], ["ഇല്ല", "no"], ["അറിയില്ല", "unknown"],
  ];
  for (const [text, want] of cases) it(`${text} → ${want}`, () => expect(parseAnswer(text).result).toBe(want));
});
