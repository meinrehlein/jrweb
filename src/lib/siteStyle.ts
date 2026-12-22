// The site's look from src/data/settings.json → CSS. Used by BaseLayout (at build time) and by the editor
// (live while adjusting). Every value is clamped / checked: the settings come from a file anyone with the
// editor can change, and end up inside a <style> element.

export type Colors = { text: string; textAlt: string; bg: string; border: string; link: string; linkHover: string };
export type Settings = {
  layout: {
    marginDesktop: number; marginMobile: number; fontSize: number; fontSizeMobile: number; fontFamily: string;
    cardWidth: number; cardGap: number; gridTop: number; cardBorder: number; cardRadius: number; cardShadow: boolean;
    cardBackground: "solid" | "transparent"; textAlign: "justify" | "left" | "center"; textPadding: number; lineHeight: number;
  };
  colors: { light: Colors; dark: Colors };
  grain: {
    enabled: boolean; visitorToggle: boolean; mode: "static" | "drift" | "scrub" | "smoke"; grain: number; speed: number;
    light: { base: number; amp: number }; dark: { base: number; amp: number };
  };
};

export const FONTS = ["PT Sans", "Open Sans", "system-ui", "Helvetica Neue", "Georgia", "Times New Roman", "Courier New"];

const n = (v: unknown, lo: number, hi: number, d: number) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};
const col = (v: unknown, d: string) => (typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : d);
const font = (v: unknown) => (typeof v === "string" && FONTS.includes(v) ? v : "PT Sans");

function colors(c: Partial<Colors> | undefined, d: Colors): string {
  const x = { ...d, ...(c || {}) };
  return `--color-text:${col(x.text, d.text)};--color-text-alt:${col(x.textAlt, d.textAlt)};--color-bg:${col(x.bg, d.bg)};` +
    `--border-color:${col(x.border, d.border)};--color-link:${col(x.link, d.link)};--color-link-hover:${col(x.linkHover, d.linkHover)};`;
}

export function siteCss(s: Settings): string {
  const l = s.layout || ({} as Settings["layout"]);
  const light = { text: "#000000", textAlt: "#6a6a6a", bg: "#ffffff", border: "#000000", link: "#000000", linkHover: "#ee2a2a" };
  const dark = { text: "#ffffff", textAlt: "#999999", bg: "#000000", border: "#ffffff", link: "#ffffff", linkHover: "#ee2a2a" };
  const align = ["justify", "left", "center"].includes(l.textAlign) ? l.textAlign : "justify";
  return (
    `html:root{${colors(s.colors?.light, light)}` +
    `font-size:${n(l.fontSize, 8, 32, 14)}px;margin:0 ${n(l.marginDesktop, 0, 30, 10)}vw;` +
    `--font-family:'${font(l.fontFamily)}',sans-serif;--rect-width:${n(l.cardWidth, 10, 60, 26.1)}rem;` +
    `--card-gap:${n(l.cardGap, 0, 10, 1)}rem;--grid-top:${n(l.gridTop, 0, 20, 5)}rem;--card-border:${n(l.cardBorder, 0, 10, 1)}px;` +
    `--card-radius:${n(l.cardRadius, 0, 60, 0)}px;--card-shadow:${l.cardShadow === false ? "none" : "0 4px 16px rgba(61,61,61,.2)"};` +
    `--card-bg:${l.cardBackground === "transparent" ? "transparent" : "var(--color-bg)"};--text-align:${align};` +
    `--text-pad:${n(l.textPadding, 0, 8, 2)}rem;--text-line:${n(l.lineHeight, 0.8, 2.5, 1.2)};}` +
    `html:root[data-theme='dark']{${colors(s.colors?.dark, dark)}}` +
    `@media screen and (max-width:50em){html:root{margin:0 ${n(l.marginMobile, 0, 20, 2)}vw;font-size:${n(l.fontSizeMobile, 1, 8, 3.1)}vw;}}`
  );
}

// what the grain script needs (window.__SITE_GRAIN)
export function grainConfig(s: Settings) {
  const g = s.grain || ({} as Settings["grain"]);
  return {
    enabled: g.enabled !== false, visitorToggle: g.visitorToggle !== false,
    mode: ["static", "drift", "scrub", "smoke"].includes(g.mode) ? g.mode : "static",
    grain: n(g.grain, 1, 6, 1.5), speed: n(g.speed, 0, 5, 1),
    light: { base: n(g.light?.base, 0, 1, 0.9), amp: n(g.light?.amp, 0, 1, 0.14) },
    dark: { base: n(g.dark?.base, 0, 1, 0.11), amp: n(g.dark?.amp, 0, 1, 0.2) },
  };
}
