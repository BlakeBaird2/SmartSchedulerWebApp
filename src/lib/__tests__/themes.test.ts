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

test("Rosewater is the default: soft pastels, with the slate tasks colour the one that stands out", () => {
  assert.equal(DEFAULT_THEME, "rosewater");
  assert.equal(THEMES[0].id, "rosewater");
  assert.deepEqual(THEMES[0].colors, { school: "#d88c9a", work: "#edcb96", personal: "#abdafc", tasks: "#607196" });
  for (const c of ["#d88c9a", "#edcb96", "#abdafc"]) assert.equal(inkFor(c), DARK_INK, `${c}: pastels take dark text`);
  assert.equal(inkFor("#607196"), LIGHT_INK);
  assert.ok(THEMES.some((th) => th.id === "softclassic"), "Classic made soft stays as a theme");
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
  const rose = themeVars({ theme: DEFAULT_THEME, custom: null, calendars: {}, planned: "soft" });
  assert.equal(rose["--ss-personal"], "#abdafc");
  assert.equal(rose["--ss-personal-ink"], DARK_INK);
});

test("a theme of your own is used when picked, and kept when another is", () => {
  const custom = { school: "#111111", work: "#222222", personal: "#333333", tasks: "#444444" };
  assert.equal(themeColors({ theme: CUSTOM_THEME, custom, calendars: {}, planned: "soft" }).work, "#222222");
  assert.equal(themeColors({ theme: "tropical", custom, calendars: {}, planned: "soft" }).work, THEMES.find((t) => t.id === "tropical")!.colors.work);
});

test("a setup saved with an earlier default opens in Rosewater; Classic picked now stays Classic", () => {
  assert.equal(sanitizeColorPrefs({ theme: "classic" }).theme, "rosewater");
  assert.equal(sanitizeColorPrefs({ theme: "calm" }).theme, "rosewater");
  assert.equal(sanitizeColorPrefs({ theme: "softclassic" }).theme, "softclassic");
  assert.equal(sanitizeColorPrefs({ theme: CLASSIC_THEME }).theme, CLASSIC_THEME);
  assert.equal(sanitizeColorPrefs({ theme: "coastal" }).theme, "coastal");
});

test("odd stored choices fall back safely", () => {
  assert.deepEqual(sanitizeColorPrefs(null), { theme: "rosewater", custom: null, calendars: {}, planned: "soft" });
  assert.equal(sanitizeColorPrefs({ planned: "outline" }).planned, "outline");
  assert.equal(sanitizeColorPrefs({ planned: "sparkly" }).planned, "soft", "an unknown style falls back to the default");
  assert.equal(sanitizeColorPrefs({ theme: "nope" }).theme, "rosewater");
  assert.equal(sanitizeColorPrefs({ theme: CUSTOM_THEME }).theme, "rosewater", "custom without colours");
  const ok = sanitizeColorPrefs({ theme: CUSTOM_THEME, custom: { school: "#AABBCC", work: "#000000", personal: "#ffffff", tasks: "#123456" }, calendars: { a: "#FF0000", b: "red" } });
  assert.equal(ok.theme, CUSTOM_THEME);
  assert.equal(ok.custom?.school, "#aabbcc");
  assert.deepEqual(ok.calendars, { a: "#ff0000" });
});
