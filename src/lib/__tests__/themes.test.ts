import assert from "node:assert/strict";
import test from "node:test";
import { CLASSIC_THEME, colorDistance, contrast, CUSTOM_THEME, DARK_INK, deepShare, DEFAULT_THEME, inkFor, LIGHT_INK, mixColors, readable, sanitizeColorPrefs, THEME_ROLES, THEMES, themeColors, themeVars } from "../themes";

test("there are 7 to 12 themes, each with a unique id", () => {
  assert.ok(THEMES.length >= 7 && THEMES.length <= 12, String(THEMES.length));
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
});

for (const t of THEMES.filter((t) => t.id !== CLASSIC_THEME)) {
  test(`${t.name}: text on every colour is easy to read`, () => {
    for (const role of THEME_ROLES) assert.ok(readable(t.colors[role]), `${role} ${t.colors[role]}: ${contrast(t.colors[role], inkFor(t.colors[role])).toFixed(2)}`);
  });
  test(`${t.name}: its four colours are easy to tell apart`, () => {
    for (let i = 0; i < THEME_ROLES.length; i++)
      for (let j = i + 1; j < THEME_ROLES.length; j++) {
        const [a, b] = [t.colors[THEME_ROLES[i]], t.colors[THEME_ROLES[j]]];
        assert.ok(colorDistance(a, b) >= 0.11, `${THEME_ROLES[i]} vs ${THEME_ROLES[j]}: ${colorDistance(a, b).toFixed(3)}`);
      }
  });
  test(`${t.name}: text in a deep shade of each colour is easy to read on its light tint`, () => {
    for (const role of THEME_ROLES) {
      const c = t.colors[role];
      const ratio = contrast(mixColors(c, "#20201f", deepShare(c)), mixColors(c, "#ffffff", 0.3));
      assert.ok(ratio >= 4.5, `${role} ${c}: ${ratio.toFixed(2)}`);
    }
  });
}

test("Calm is the default: Classic's colours made soft, with the indigo tasks colour the one that stands out", () => {
  assert.equal(DEFAULT_THEME, "calm");
  assert.equal(THEMES[0].id, "calm");
  assert.deepEqual(THEMES[0].colors, { school: "#ef8b5f", work: "#60b3ec", personal: "#6cc594", tasks: "#606ea3" });
  for (const c of ["#ef8b5f", "#60b3ec", "#6cc594"]) assert.equal(inkFor(c), DARK_INK, `${c}: soft colours take dark text`);
  assert.equal(inkFor("#606ea3"), LIGHT_INK);
  assert.ok(THEMES.some((th) => th.id === "rosewater"), "the rose pastels stay as a theme");
});

test("a deep shade keeps most of a mid colour, and mixes more ink into a pale one", () => {
  assert.equal(deepShare("#264653"), 0.72, "a dark colour keeps the usual 72%");
  assert.ok(deepShare("#abdafc") < 0.5, String(deepShare("#abdafc")));
  assert.equal(mixColors("#ff0000", "#0000ff", 1), "#ff0000");
  assert.equal(mixColors("#ff0000", "#0000ff", 0), "#0000ff");
});

test("text goes dark on light colours and white on dark ones", () => {
  assert.equal(inkFor("#fde68a"), DARK_INK);
  assert.equal(inkFor("#1f5fae"), LIGHT_INK);
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
});

test("Classic leaves the stylesheet's colours alone; other themes set them", () => {
  assert.deepEqual(themeVars({ theme: CLASSIC_THEME, custom: null, calendars: {}, planned: "soft" }), {});
  const vars = themeVars({ theme: "sherbet", custom: null, calendars: {}, planned: "soft" });
  assert.equal(vars["--ss-school"], "#ff70a6");
  assert.equal(vars["--ss-school-ink"], DARK_INK);
  assert.equal(vars["--ss-planned"], "#ff9770");
  assert.match(vars["--ss-planned-deep"], /^color-mix\(in oklab, #ff9770 \d+%, var\(--ss-ink\)\)$/);
  const calm = themeVars({ theme: DEFAULT_THEME, custom: null, calendars: {}, planned: "soft" });
  assert.equal(calm["--ss-personal"], "#6cc594");
  assert.equal(calm["--ss-personal-ink"], DARK_INK);
});

test("a theme of your own is used when picked, and kept when another is", () => {
  const custom = { school: "#111111", work: "#222222", personal: "#333333", tasks: "#444444" };
  assert.equal(themeColors({ theme: CUSTOM_THEME, custom, calendars: {}, planned: "soft" }).work, "#222222");
  assert.equal(themeColors({ theme: "tropical", custom, calendars: {}, planned: "soft" }).work, THEMES.find((t) => t.id === "tropical")!.colors.work);
});

test("a setup saved with the old default opens in Calm; Classic picked now stays Classic", () => {
  assert.equal(sanitizeColorPrefs({ theme: "classic" }).theme, "calm");
  assert.equal(sanitizeColorPrefs({ theme: CLASSIC_THEME }).theme, CLASSIC_THEME);
  assert.equal(sanitizeColorPrefs({ theme: "coastal" }).theme, "coastal");
});

test("odd stored choices fall back safely", () => {
  assert.deepEqual(sanitizeColorPrefs(null), { theme: "calm", custom: null, calendars: {}, planned: "soft" });
  assert.equal(sanitizeColorPrefs({ planned: "outline" }).planned, "outline");
  assert.equal(sanitizeColorPrefs({ planned: "sparkly" }).planned, "soft", "an unknown style falls back to the default");
  assert.equal(sanitizeColorPrefs({ theme: "nope" }).theme, "calm");
  assert.equal(sanitizeColorPrefs({ theme: CUSTOM_THEME }).theme, "calm", "custom without colours");
  const ok = sanitizeColorPrefs({ theme: CUSTOM_THEME, custom: { school: "#AABBCC", work: "#000000", personal: "#ffffff", tasks: "#123456" }, calendars: { a: "#FF0000", b: "red" } });
  assert.equal(ok.theme, CUSTOM_THEME);
  assert.equal(ok.custom?.school, "#aabbcc");
  assert.deepEqual(ok.calendars, { a: "#ff0000" });
});
