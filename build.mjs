// Собирает index.html и ru/index.html из src/page.html и src/strings.mjs.
// Запуск: node build.mjs
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { en, ru } from "./src/strings.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const origin = "https://ummka.app";

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function iconSprite() {
  const symbols = readdirSync(join(root, "src/icons"))
    .filter((file) => file.endsWith(".svg"))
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

function render(strings) {
  const partials = {
    sprite: iconSprite(),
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
    demoData: JSON.stringify(strings.demo).replace(/</g, "\\u003c"),
    canonical: origin + strings.path,
    otherPath: strings.lang === "ru" ? "/" : "/ru/",
    otherLangCode: strings.lang === "ru" ? "en" : "ru",
    assets: "/assets",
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

writeFileSync(join(root, "index.html"), render(en));
mkdirSync(join(root, "ru"), { recursive: true });
writeFileSync(join(root, "ru/index.html"), render(ru));
console.log("index.html, ru/index.html");
