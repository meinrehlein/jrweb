// Edit mode of the website: edit cards and the look directly on the page, save to GitHub (Netlify then builds).
// Loaded by BaseLayout only when localStorage "jr-edit" = "1" (switched on at /edit). It uses the GitHub login of
// the content manager (/admin, Decap CMS), which keeps its token in this browser — nothing else is needed.
import { marked } from "marked";
import YAML from "yaml";
import { siteCss, FONTS, type Settings } from "../lib/siteStyle";

const REPO = "meinrehlein/jrweb";
const BRANCH = "version9";
const SETTINGS = "src/data/settings.json";
const PROJECTS = "src/data/projects";
const UPLOADS = "public/images/uploads";

// ---------------------------------------------------------------- GitHub
function token(): string {
  for (const k of ["decap-cms-user", "netlify-cms-user"]) {
    try {
      const u = JSON.parse(localStorage.getItem(k) || "null");
      if (u && u.token) return u.token;
    } catch { /* not there */ }
  }
  return "";
}
const enc = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const dec = (b: string) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\n/g, "")), (c) => c.charCodeAt(0)));
const pathUrl = (p: string) => p.split("/").map(encodeURIComponent).join("/");

async function gh(path: string, init: RequestInit = {}) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
    ...init,
    headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token()}`, ...(init.headers || {}) },
    cache: "no-store",
  });
  if (r.status === 401) throw new Error("The GitHub login has expired: log in again at /admin.");
  if (!r.ok) {
    let msg = `${r.status}`;
    try { msg = (await r.json()).message || msg; } catch { /* no body */ }
    throw new Error(`GitHub: ${msg}`);
  }
  return r.status === 204 ? null : r.json();
}
async function getFile(path: string): Promise<{ sha: string; text: string } | null> {
  try {
    const j = await gh(`contents/${pathUrl(path)}?ref=${BRANCH}`);
    return { sha: j.sha, text: dec(j.content) };
  } catch (e) {
    if (String(e).includes("Not Found")) return null;
    throw e;
  }
}
async function putFile(path: string, content64: string, message: string, sha?: string) {
  return gh(`contents/${pathUrl(path)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, content: content64, branch: BRANCH, ...(sha ? { sha } : {}) }),
  });
}
async function deleteFile(path: string, sha: string, message: string) {
  return gh(`contents/${pathUrl(path)}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, sha, branch: BRANCH }),
  });
}

// ---------------------------------------------------------------- small DOM helper (text is always text, never HTML)
type Attrs = Record<string, any>;
function h(tag: string, attrs: Attrs = {}, ...kids: any[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== "string") (el as any)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

// ---------------------------------------------------------------- the panel
const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }
.fab { position: fixed; right: 16px; bottom: 16px; z-index: 2147483000; background: #111; color: #fff; border: 0;
  border-radius: 999px; padding: 10px 16px; font-weight: 600; cursor: pointer; box-shadow: 0 4px 16px rgba(0,0,0,.3); }
.panel { position: fixed; top: 0; right: 0; height: 100vh; width: min(420px, 100vw); z-index: 2147483001; background: #fafafa; color: #111;
  border-left: 1px solid #ccc; box-shadow: -6px 0 24px rgba(0,0,0,.15); display: flex; flex-direction: column; }
.head { display: flex; align-items: center; gap: 6px; padding: 10px 12px; border-bottom: 1px solid #ddd; background: #fff; }
.head b { flex: 1; font-size: 14px; }
.tabs { display: flex; border-bottom: 1px solid #ddd; background: #fff; }
.tabs button { flex: 1; border: 0; background: none; padding: 10px; cursor: pointer; border-bottom: 2px solid transparent; }
.tabs button.on { border-bottom-color: #ee2a2a; font-weight: 600; }
.body { flex: 1; overflow: auto; padding: 12px; }
.foot { padding: 10px 12px; border-top: 1px solid #ddd; background: #fff; display: grid; gap: 6px; }
.status { min-height: 1.2em; color: #555; white-space: pre-wrap; }
.status.bad { color: #c62828; } .status.good { color: #2e7d32; }
label { display: grid; gap: 3px; margin: 8px 0; color: #444; }
label.row { display: flex; align-items: center; gap: 8px; }
input[type=text], input[type=number], textarea, select { width: 100%; padding: 6px 8px; border: 1px solid #bbb; border-radius: 4px; background: #fff; color: #111; }
textarea { min-height: 140px; font-family: ui-monospace, Menlo, monospace; font-size: 12px; }
input[type=range] { width: 100%; }
.rng { display: grid; grid-template-columns: 1fr 64px; gap: 8px; align-items: center; }
.btn { border: 1px solid #bbb; background: #fff; color: #111; border-radius: 4px; padding: 7px 12px; cursor: pointer; }
.btn.primary { background: #111; color: #fff; border-color: #111; }
.btn.danger { color: #c62828; }
.btn:disabled { opacity: .5; cursor: default; }
.btns { display: flex; gap: 6px; flex-wrap: wrap; }
h4 { margin: 16px 0 4px; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: #777; }
.muted { color: #777; }
.img { display: grid; grid-template-columns: 56px 1fr auto; gap: 6px; align-items: center; margin: 4px 0; }
.img img { width: 56px; height: 56px; object-fit: cover; background: #ddd; }
.cols { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
a { color: #ee2a2a; }
`;

let settings: Settings | null = null;     // as edited (live on the page)
let savedSettings = "";                    // as on GitHub
let open = true;
let tab: "content" | "layout" | "grain" = "content";
let card: null | {
  path: string; sha?: string; doc: YAML.Document; data: Record<string, any>; body: string; el?: HTMLElement | null; dirty: boolean;
} = null;

const host = h("div", { id: "jr-editor" });
const root = host.attachShadow({ mode: "open" });
document.documentElement.append(host);   // outside <body>: survives the site's page changes
const pageStyle = h("style", {}, `html.jr-editing .project, html.jr-editing .contact-card { outline: 2px dashed #ee2a2a55; outline-offset: -2px; cursor: pointer; }
html.jr-editing .project.jr-sel { outline: 3px solid #ee2a2a; }`);
document.head.append(pageStyle);
let statusEl: HTMLElement;

function status(text: string, kind: "" | "good" | "bad" = "") {
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.className = "status " + kind;
}
async function busy<T>(what: string, fn: () => Promise<T>, done?: string): Promise<T | null> {
  status(what + "…");
  try { const r = await fn(); if (done) status(done, "good"); return r; }
  catch (e: any) { status(e.message || String(e), "bad"); return null; }
}

function applyLook() {
  if (!settings) return;
  const st = document.getElementById("site-settings");
  if (st) st.textContent = siteCss(settings);
  (window as any).__grain?.set({ ...settings.grain });
}

function render() {
  document.documentElement.classList.toggle("jr-editing", open && tab === "content");
  if (!open) {
    root.replaceChildren(h("style", {}, CSS), h("button", { class: "fab", onclick: () => { open = true; render(); } }, "✎ Edit"));
    return;
  }
  const body = h("div", { class: "body" });
  statusEl = h("div", { class: "status" });
  const tabs = h("div", { class: "tabs" }, ...([["content", "Content"], ["layout", "Layout"], ["grain", "Grain"]] as const).map(([k, l]) =>
    h("button", { class: tab === k ? "on" : "", onclick: () => { tab = k; render(); } }, l)));
  root.replaceChildren(h("style", {}, CSS), h("div", { class: "panel" },
    h("div", { class: "head" }, h("b", {}, "Edit the website"),
      h("button", { class: "btn", title: "Hide the panel", onclick: () => { open = false; render(); } }, "—"),
      h("button", { class: "btn", title: "Leave edit mode", onclick: leave }, "Exit")),
    tabs, body, h("div", { class: "foot" }, statusEl)));
  if (!token()) {
    body.append(h("p", {}, "Not logged in. Log in once with GitHub in the content manager, then come back:"),
      h("p", {}, h("a", { href: "/admin/", target: "_blank" }, "Open /admin and log in"), " — then reload this page."));
    return;
  }
  if (tab === "content") contentTab(body);
  else if (tab === "layout") layoutTab(body);
  else grainTab(body);
}

function leave() {
  if ((card?.dirty || (settings && JSON.stringify(settings) !== savedSettings)) && !confirm("Leave edit mode? Changes that are not saved are lost.")) return;
  localStorage.removeItem("jr-edit");
  location.reload();
}

// ---------------------------------------------------------------- Content: one card
const KINDS = ["text", "image", "video"];
const CATEGORY_OF_PAGE: Record<string, string> = { "/": "B", "/about/": "A", "/video-light-camera/": "C" };

function decapDate(d = new Date()) {  // the format the content manager writes: "Tuesday, 09/09/25, 22:46"
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.toLocaleDateString("en-GB", { weekday: "long" })}, ${p(d.getDate())}/${p(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function splitMd(text: string): { fm: string; body: string } {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  return m ? { fm: m[1], body: m[2] } : { fm: "", body: text };
}
async function openCard(path: string, el: HTMLElement | null) {
  if (card?.dirty && !confirm("The open card has changes that are not saved. Discard them?")) return;
  document.querySelectorAll(".project.jr-sel").forEach((x) => x.classList.remove("jr-sel"));
  el?.classList.add("jr-sel");
  tab = "content"; open = true; render();
  const f = await busy("Loading the card", () => getFile(path));
  if (!f) { status("This card's file is not on GitHub (yet).", "bad"); return; }
  const { fm, body } = splitMd(f.text);
  const doc = YAML.parseDocument(fm);
  card = { path, sha: f.sha, doc, data: (doc.toJS() || {}) as Record<string, any>, body, el, dirty: false };
  status("");
  render();
}
function newCard() {
  if (card?.dirty && !confirm("The open card has changes that are not saved. Discard them?")) return;
  const name = (prompt("Name of the new card (becomes its file name):", "new card") || "").trim();
  if (!name) return;
  const safe = name.replace(/[\\/:*?"<>|]/g, "-");
  const doc = new YAML.Document({});
  const data: Record<string, any> = { title: "", online: true, kind: "text", category: CATEGORY_OF_PAGE[location.pathname] || "B",
    order_projects: 0, order_about: 0, order_video: 0, order_secondary: 0, aspectRatio: "1 / 1.417", name: safe, created: decapDate() };
  card = { path: `${PROJECTS}/${safe}.md`, doc, data, body: "", el: null, dirty: true };
  render();
  status("New card — fill it in and press Save. It appears on the page after the next build.");
}
function preview() {
  if (!card?.el) return;
  const el = card.el, d = card.data;
  const t = el.querySelector(".titlebox p");
  if (t) t.textContent = d.title || d.name || "";
  const de = el.querySelector(".lang-de"), en = el.querySelector(".lang-en");
  if (de) de.innerHTML = marked.parse(card.body || "", { async: false }) as string;
  if (en) en.innerHTML = marked.parse(d.body_en || card.body || "", { async: false }) as string;
  if (d.images?.[0]?.src) el.style.setProperty("--image", `url('${String(d.images[0].src).replace(/'/g, "%27")}')`);
  if (d.aspectRatio) el.style.setProperty("--rect-aspect", String(d.aspectRatio));
}
function contentTab(body: HTMLElement) {
  if (!card) {
    body.append(h("p", {}, "Click a card on the page to edit it."),
      h("div", { class: "btns" }, h("button", { class: "btn", onclick: newCard }, "+ New card")),
      h("p", { class: "muted" }, "Everything else (all cards in a list, filters): ", h("a", { href: "/admin/", target: "_blank" }, "the content manager")));
    return;
  }
  const c = card, d = c.data;
  const touch = () => { c.dirty = true; preview(); };
  const text = (k: string, label: string) => h("label", {}, label, h("input", { type: "text", value: d[k] ?? "", oninput: (e: any) => { d[k] = e.target.value; touch(); } }));
  const num = (k: string, label: string) => h("label", {}, label, h("input", { type: "number", value: d[k] ?? 0, oninput: (e: any) => { d[k] = e.target.value === "" ? 0 : Number(e.target.value); touch(); } }));
  const sel = (k: string, label: string, opts: string[]) => h("label", {}, label, h("select", { onchange: (e: any) => { d[k] = e.target.value; touch(); } },
    opts.map((o) => h("option", { value: o, selected: String(d[k] ?? "") === o }, o))));
  const imgs = h("div");
  const drawImgs = () => {
    const list: any[] = Array.isArray(d.images) ? d.images : [];
    imgs.replaceChildren(...list.map((im, i) => h("div", { class: "img" }, h("img", { src: im.src, alt: "" }),
      h("input", { type: "text", value: im.alt || "", placeholder: "alt text", oninput: (e: any) => { im.alt = e.target.value; c.dirty = true; } }),
      h("button", { class: "btn danger", title: "Remove", onclick: () => { list.splice(i, 1); d.images = list; touch(); drawImgs(); } }, "✕"))),
      h("label", {}, "Add a picture (it is uploaded right away)", h("input", { type: "file", accept: "image/*", onchange: async (e: any) => {
        const file: File | undefined = e.target.files?.[0];
        if (!file) return;
        const name = `${Date.now()}-${file.name.replace(/[^A-Za-z0-9._-]+/g, "-")}`;
        const b64 = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.readAsDataURL(file); });
        const ok = await busy("Uploading the picture", () => putFile(`${UPLOADS}/${name}`, b64, `Upload ${name} (website editor)`), "Picture uploaded — press Save to keep it in the card.");
        if (ok) { list.push({ src: `/images/uploads/${name}`, alt: "" }); d.images = list; touch(); drawImgs(); }
      } })));
  };
  drawImgs();
  body.append(
    h("div", { class: "muted" }, c.path.replace(PROJECTS + "/", "")),
    h("label", { class: "row" }, h("input", { type: "checkbox", checked: d.online !== false, onchange: (e: any) => { d.online = e.target.checked; touch(); } }), "online (shown on the site)"),
    text("title", "Title"),
    h("div", { class: "cols" }, sel("kind", "Kind", KINDS), sel("category", "Category (A about, B projects, C video)", ["A", "B", "C"])),
    h("label", {}, "Text (DE, Markdown)", h("textarea", { oninput: (e: any) => { c.body = e.target.value; touch(); } }, c.body)),
    h("label", {}, "Text (EN, Markdown — empty = the German text)", h("textarea", { oninput: (e: any) => { d.body_en = e.target.value; touch(); } }, d.body_en || "")),
    h("h4", {}, "Pictures"), imgs,
    h("h4", {}, "Video"),
    h("div", { class: "cols" }, text("video", "Mux playback ID or URL"), num("startTime", "Poster at second")),
    h("h4", {}, "Order and shape"),
    h("div", { class: "cols" }, num("order_projects", "Order (projects)"), num("order_about", "Order (about)"),
      num("order_video", "Order (video)"), num("order_secondary", "Order (secondary)")),
    text("aspectRatio", "Aspect ratio (e.g. 1 / 1.417)"),
    h("div", { class: "btns", style: "margin-top:12px" },
      h("button", { class: "btn primary", onclick: saveCard }, "Save card"),
      h("button", { class: "btn", onclick: () => { if (!c.dirty || confirm("Discard the changes?")) { card = null; location.reload(); } } }, "Discard"),
      c.sha ? h("button", { class: "btn danger", onclick: deleteCard }, "Delete card") : null,
      h("button", { class: "btn", onclick: () => { if (!c.dirty || confirm("Discard the changes?")) { card = null; render(); } } }, "Close")));
}
async function saveCard() {
  if (!card) return;
  const c = card, d = c.data;
  d.updated = decapDate();
  for (const [k, v] of Object.entries(d)) {
    if (k === "body") continue;
    if ((v === "" || v == null) && !["title"].includes(k)) c.doc.delete(k);
    else c.doc.set(k, v);
  }
  if (!d.body_en) c.doc.delete("body_en");
  const md = c.body ? "\n" + c.body.replace(/^\n+/, "").replace(/\n*$/, "\n") : "";
  const text = `---\n${c.doc.toString().trimEnd()}\n---\n${md}`;
  const r: any = await busy("Saving the card", () => putFile(c.path, enc(text), `${c.sha ? "Edit" : "New"} ${c.path.split("/").pop()} (website editor)`, c.sha),
    "Saved. The site shows it after the next build (about 1–2 minutes).");
  if (r) { c.sha = r.content?.sha; c.dirty = false; }
}
async function deleteCard() {
  if (!card?.sha) return;
  if (!confirm(`Delete the card “${card.data.title || card.data.name || card.path}” for good? (Unticking “online” only hides it.)`)) return;
  const r = await busy("Deleting", () => deleteFile(card!.path, card!.sha!, `Delete ${card!.path.split("/").pop()} (website editor)`), "Deleted — gone after the next build.");
  if (r !== null) { card.el?.remove(); card = null; render(); }
}

// ---------------------------------------------------------------- Layout and Grain
async function loadSettings() {
  if (settings) return;
  const f = await busy("Loading the settings", () => getFile(SETTINGS));
  if (!f) return;
  settings = JSON.parse(f.text);
  savedSettings = JSON.stringify(settings);
  status("");
}
function range(obj: any, k: string, label: string, min: number, max: number, step: number, unit = "") {
  const out = h("span", {}, `${obj[k]}${unit}`);
  return h("label", {}, label, h("div", { class: "rng" },
    h("input", { type: "range", min, max, step, value: obj[k], oninput: (e: any) => { obj[k] = Number(e.target.value); out.textContent = `${obj[k]}${unit}`; applyLook(); } }), out));
}
function check(obj: any, k: string, label: string) {
  return h("label", { class: "row" }, h("input", { type: "checkbox", checked: !!obj[k], onchange: (e: any) => { obj[k] = e.target.checked; applyLook(); } }), label);
}
function choice(obj: any, k: string, label: string, opts: string[]) {
  return h("label", {}, label, h("select", { onchange: (e: any) => { obj[k] = e.target.value; applyLook(); } }, opts.map((o) => h("option", { value: o, selected: obj[k] === o }, o))));
}
function color(obj: any, k: string, label: string) {
  return h("label", { class: "row" }, h("input", { type: "color", value: obj[k], oninput: (e: any) => { obj[k] = e.target.value; applyLook(); } }), label);
}
function settingsButtons() {
  return h("div", { class: "btns", style: "margin-top:14px" },
    h("button", { class: "btn primary", onclick: saveSettings }, "Save look"),
    h("button", { class: "btn", onclick: () => { settings = JSON.parse(savedSettings); applyLook(); render(); status("Back to the saved look."); } }, "Undo changes"));
}
async function saveSettings() {
  if (!settings) return;
  const f = await busy("Saving", () => getFile(SETTINGS));
  const r = await busy("Saving", () => putFile(SETTINGS, enc(JSON.stringify(settings, null, 2) + "\n"), "Layout / grain settings (website editor)", f?.sha),
    "Saved. Visitors see it after the next build (about 1–2 minutes).");
  if (r) savedSettings = JSON.stringify(settings);
}
function layoutTab(body: HTMLElement) {
  if (!settings) { loadSettings().then(render); return; }
  const l = settings.layout, cl = settings.colors.light, cd = settings.colors.dark;
  body.append(
    h("p", { class: "muted" }, "Changes show at once on this page (move around the site to see other pages). Save to publish."),
    h("h4", {}, "Page"),
    range(l, "marginDesktop", "Side margins (computer)", 0, 30, 0.5, " vw"),
    range(l, "marginMobile", "Side margins (phone)", 0, 15, 0.5, " vw"),
    range(l, "fontSize", "Text size (computer)", 10, 24, 0.5, " px"),
    range(l, "fontSizeMobile", "Text size (phone)", 2, 6, 0.1, " vw"),
    choice(l, "fontFamily", "Font", FONTS),
    h("h4", {}, "Cards"),
    range(l, "cardWidth", "Card width", 12, 50, 0.1, " rem"),
    range(l, "cardGap", "Space between cards", 0, 8, 0.25, " rem"),
    range(l, "gridTop", "Space above the cards", 0, 15, 0.5, " rem"),
    range(l, "cardBorder", "Border", 0, 6, 1, " px"),
    range(l, "cardRadius", "Rounded corners", 0, 40, 1, " px"),
    check(l, "cardShadow", "Shadow"),
    choice(l, "cardBackground", "Card background (solid, or the grain shows through)", ["solid", "transparent"]),
    h("h4", {}, "Text in cards"),
    choice(l, "textAlign", "Alignment", ["justify", "left", "center"]),
    range(l, "textPadding", "Inner margin", 0, 6, 0.25, " rem"),
    range(l, "lineHeight", "Line height", 0.9, 2, 0.05),
    h("h4", {}, "Colors — light"),
    color(cl, "text", "Text"), color(cl, "textAlt", "Text, quiet"), color(cl, "bg", "Background"), color(cl, "border", "Borders"),
    color(cl, "link", "Links"), color(cl, "linkHover", "Links, pointed at"),
    h("h4", {}, "Colors — dark (the ● / 🔅 switch)"),
    color(cd, "text", "Text"), color(cd, "textAlt", "Text, quiet"), color(cd, "bg", "Background"), color(cd, "border", "Borders"),
    color(cd, "link", "Links"), color(cd, "linkHover", "Links, pointed at"),
    settingsButtons());
}
function grainTab(body: HTMLElement) {
  if (!settings) { loadSettings().then(render); return; }
  const g = settings.grain;
  body.append(
    h("p", { class: "muted" }, "The grain background of the whole site. It only changes while the mouse moves."),
    check(g, "enabled", "Grain background on"),
    check(g, "visitorToggle", "Visitors can switch it off (button next to the theme switch)"),
    choice(g, "mode", "Kind: static = pure grain · drift = soft clouds · scrub = follows the mouse position · smoke = marbled", ["static", "drift", "scrub", "smoke"]),
    range(g, "grain", "Grain size", 1, 6, 0.25, " px"),
    range(g, "speed", "How much it changes with movement", 0, 5, 0.1, "×"),
    h("h4", {}, "Light theme"),
    range(g.light, "base", "Brightness", 0, 1, 0.01),
    range(g.light, "amp", "Strength", 0, 0.6, 0.01),
    h("h4", {}, "Dark theme"),
    range(g.dark, "base", "Brightness", 0, 1, 0.01),
    range(g.dark, "amp", "Strength", 0, 0.6, 0.01),
    h("p", { class: "muted" }, "Cards with a solid background cover the grain: Layout → Card background."),
    settingsButtons());
}

// ---------------------------------------------------------------- pick cards on the page
document.addEventListener("click", (e) => {
  if (!open || tab !== "content") return;
  const t = e.target as HTMLElement;
  if (t.closest("#jr-editor")) return;
  const el = t.closest(".project[data-file]") as HTMLElement | null;
  if (!el) return;
  e.preventDefault();
  e.stopPropagation();
  const file = el.dataset.file || "";
  openCard(file.replace(/^\.?\//, ""), el);
}, true);
document.addEventListener("astro:after-swap", () => { applyLook(); card = card && card.dirty ? card : null; render(); });
window.addEventListener("beforeunload", (e) => {
  if (card?.dirty || (settings && JSON.stringify(settings) !== savedSettings)) { e.preventDefault(); (e as any).returnValue = ""; }
});
render();
