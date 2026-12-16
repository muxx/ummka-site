// Builds the localized pages and publishes the SVG mark.
// Запуск: node build.mjs
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { languages } from "./src/strings.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const assetUrl = (path) => `/${path}?v=${createHash("sha256").update(read(path)).digest("hex").slice(0, 12)}`;
const stylesheet = assetUrl("assets/site.css");
const script = assetUrl("assets/site.js");
const origin = "https://ummka.app";
const names = { en: "English", ru: "Русский", es: "Español" };
const locales = { en: "en_US", ru: "ru_RU", es: "es_ES" };

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function iconSprite() {
  const symbols = readdirSync(join(root, "src/icons"))
    .filter((file) => file.endsWith(".svg"))
    .sort()
    .map((file) => {
      const body = read(`src/icons/${file}`)
        .replace(/<svg[^>]*>/, "")
        .replace("</svg>", "")
        .replace(/<path stroke="none" d="M0 0h24v24H0z" fill="none"\s*\/>/, "")
        .replace(/\s+/g, " ")
        .trim();
      return `<symbol id="i-${file.replace(".svg", "")}" viewBox="0 0 24 24">${body}</symbol>`;
    });
  return `<svg class="sprite" aria-hidden="true">${symbols.join("")}</svg>`;
}

function inlineSvg(path, className, label) {
  const source = read(path);
  const viewBox = source.match(/viewBox="([^"]+)"/)[1];
  const body = source
    .replace(/<svg[^>]*>/, "")
    .replace("</svg>", "")
    .replace(/<title[^>]*>.*?<\/title>/s, "")
    .replace(/\sid="([^"]+)"/g, ' class="p-$1"')
    .replace(/\s+/g, " ")
    .trim();
  const a11y = label
    ? `role="img" aria-label="${escapeHtml(label)}"`
    : 'aria-hidden="true"';
  return `<svg class="${className}" viewBox="${viewBox}" ${a11y}>${body}</svg>`;
}

function lookup(strings, key) {
  const value = key.split(".").reduce((node, part) => node?.[part], strings);
  if (value === undefined) throw new Error(`Нет строки ${key}`);
  return value;
}

function list(items) {
  return items.map((item) => `<li>${escapeHtml(item)}</li>`).join("");
}

const inlineMd = (text) =>
  escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");

// Fixed example from the Ummka reader. The card, hero and source use the same labels.
function markdownExample(viewer, icon) {
  const { md } = viewer;
  const file = viewer.files.find((f) => f.kind === "md");
  const source = `flowchart LR
  A{${md.question}} -->|${md.yes}| B[${md.release}]
  A -->|${md.no}| C[${md.revise}]`;
  const document = [`# ${md.title}`, "", md.summary, "", "```mermaid", source, "```"].join("\n");
  const description = `${md.question} ${md.yes} → ${md.release}. ${md.no} → ${md.revise}.`;
  const diagram = `<svg class="release-flow" viewBox="0 0 324 162" role="img" aria-label="${escapeHtml(description)}"><use href="#release-flow"/></svg>`;
  const modes = (label) => `<span class="vw-modes">
    <button type="button" aria-pressed="true">${escapeHtml(label)}</button>
    <button type="button" aria-pressed="false">${escapeHtml(viewer.source)}</button>
  </span>`;
  const name = `<b>${escapeHtml(file.name)}</b>`;
  return {
    pane: `<div class="vw-head">${name}${modes(file.mode)}<span class="vw-actions" aria-hidden="true">${icon("download")}${icon("x")}</span></div>
      <div class="vw-doc">
        <div class="vw-paper vw-md" data-md-preview>
          <h4>${escapeHtml(md.title)}</h4><p>${inlineMd(md.summary)}</p>
          <button type="button" class="md-open" aria-label="${escapeHtml(md.open)}" aria-haspopup="dialog">${diagram}${icon("arrows-maximize")}</button>
        </div>
        <pre class="md-source" tabindex="0" aria-label="${escapeHtml(viewer.source)}" hidden>${escapeHtml(document)}</pre>
      </div>`,
    dialog: `<dialog class="md-reader" aria-label="${escapeHtml(md.diagram)}">
      <div class="vw-head">${name}${modes(md.diagram)}
        <button type="button" class="md-close" aria-label="${escapeHtml(md.close)}">${icon("x")}</button>
      </div>
      <div class="md-expanded" data-md-preview>${diagram}</div>
      <pre class="md-source" tabindex="0" aria-label="${escapeHtml(viewer.source)}" hidden>${escapeHtml(source)}</pre>
    </dialog>`,
  };
}

// Мини-копия просмотрщика вложений Ummka: галерея, таблица, документ и PDF.
function viewerArt(viewer) {
  const icon = (name) => `<svg class="ic"><use href="#i-${name}"/></svg>`;
  const example = markdownExample(viewer, icon);
  const row = (cells, tag) => `<tr>${cells.map((cell) => `<${tag}>${escapeHtml(cell)}</${tag}>`).join("")}</tr>`;
  const table = ([head, ...rows]) =>
    `<table><thead>${row(head, "th")}</thead><tbody>${rows.map((cells) => row(cells, "td")).join("")}</tbody></table>`;
  const actions = `<span class="vw-actions">${icon("download")}${icon("x")}</span>`;
  const modes = (file) =>
    `<span class="vw-modes"><i class="on">${escapeHtml(file.mode)}</i><i>${escapeHtml(viewer.source)}</i></span>`;
  const bodies = {
    img: (file) =>
      `<div class="vw-head">${`<b>${escapeHtml(file.name)}</b>`}${actions}</div><div class="vw-stage"><img src="/assets/img/demo/camp-wide.jpg" alt="" loading="lazy"></div>`,
    csv: (file) =>
      `<div class="vw-head"><b>${escapeHtml(file.name)}</b>${modes(file)}${actions}</div><div class="vw-doc"><div class="vw-paper">${table(viewer.table)}</div></div>`,
    md: () => example.pane,
    pdf: (file) =>
      `<div class="vw-head"><b>${escapeHtml(file.name)}</b>${actions}</div><div class="vw-meta">${escapeHtml(viewer.pdf.meta)}</div><div class="vw-bar">${icon("chevron-left")}<span>${escapeHtml(viewer.pdf.page)}</span>${icon("chevron-right")}<span class="vw-zoom">${icon("minus")}100 %${icon("plus")}</span></div><div class="vw-doc vw-pages"><div class="vw-page"><h4>${escapeHtml(viewer.pdf.title)}</h4>${table(viewer.pdf.table)}</div></div>`,
  };
  const tabs = viewer.files
    .map((file, index) => `<button type="button" data-viewer-tab="${index}" aria-pressed="${file.kind === "md"}">${escapeHtml(file.tab)}</button>`)
    .join("");
  const panes = viewer.files
    .map(
      (file, index) =>
        `<div class="vw-pane vw-${file.kind}${file.kind === "md" ? " on" : ""}" data-viewer-pane="${index}">${bodies[file.kind](file)}</div>`,
    )
    .join("");
  return `<div class="viewer-art" data-viewer><div class="vw-tabs">${tabs}</div><div class="vw-win">${panes}</div>${example.dialog}</div>`;
}

function render(strings) {
  const partials = {
    sprite: iconSprite(),
    linuxOptions: [
      ["DEB", strings.links.linuxDeb, strings.download.debNote],
      ["AppImage", strings.links.linuxAppImage, strings.download.appImageNote],
    ]
      .map(
        ([format, href, note]) =>
          `<li data-platform="linux"><a tabindex="0" href="${escapeHtml(href)}"><svg class="ic" aria-hidden="true"><use href="#i-brand-linux"/></svg><span>Linux · ${format}<small>x86-64 · ${escapeHtml(note)}</small></span></a></li>`,
      )
      .join(""),
    bear: inlineSvg("src/bear.svg", "bear-svg", strings.hero.bearAlt),
    bearSmall: inlineSvg("src/bear-small.svg", "brand-bear"),
    wordmark: inlineSvg("src/wordmark.svg", "brand-word", "Ummka"),
    featureGroups: strings.features.groups
      .map(
        (group) =>
          `<div class="fgroup"><h3>${escapeHtml(group.title)}</h3><ul>${list(group.items)}</ul></div>`,
      )
      .join(""),
    draftRows: strings.why.place.rows
      .map(
        ([where, text], index) =>
          `<li><svg class="ic"><use href="#i-${index === 2 ? "at" : "hash"}"/></svg><b>${escapeHtml(where)}</b><span>${escapeHtml(text)}</span><svg class="ic pen"><use href="#i-edit"/></svg></li>`,
      )
      .join(""),
    themeRoles: strings.why.themes.roles
      .map(
        (role, index) =>
          `<li><i class="sw sw${index + 1}"></i>${escapeHtml(role)}</li>`,
      )
      .join(""),
    viewerArt: viewerArt(strings.why.viewer),
    demoData: JSON.stringify({ ...strings.demo, viewer: strings.why.viewer }).replace(/</g, "\\u003c"),
    canonical: origin + strings.path,
    langLinks: languages
      .filter((other) => other !== strings)
      .map(
        (other) =>
          `<a class="nav-lang" href="${other.path}" data-set-lang="${other.lang}" lang="${other.lang}" hreflang="${other.lang}" aria-label="${names[other.lang]}">${other.lang.toUpperCase()}</a>`,
      )
      .join(""),
    hreflangs: languages
      .map((other) => `<link rel="alternate" hreflang="${other.lang}" href="${origin}${other.path}">`)
      .join("\n  "),
    ogLocaleAlternates: languages
      .filter((other) => other !== strings)
      .map((other) => `<meta property="og:locale:alternate" content="${locales[other.lang]}">`)
      .join("\n  "),
    langPaths: JSON.stringify(Object.fromEntries(languages.map((other) => [other.lang, other.path]))),
    assets: "/assets",
    stylesheet,
    script,
    ogImage: `${origin}/assets/img/og-${strings.lang}.jpg`,
    ogLocale: locales[strings.lang],
    fontSubset: strings.lang === "ru" ? "cyrillic" : "latin",
  };
  return read("src/page.html").replace(
    /\{\{(\{?)([\w.]+)\}?\}\}/g,
    (_, raw, key) => {
      if (key in partials) return partials[key];
      const value = lookup(strings, key);
      return raw ? value : escapeHtml(value);
    },
  );
}

copyFileSync(join(root, "src/bear.svg"), join(root, "assets/img/ummka.svg"));
for (const strings of languages) {
  const file = join(root, strings.path, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, render(strings));
}
console.log(languages.map((strings) => join(strings.path, "index.html").slice(1)).join(", "));
