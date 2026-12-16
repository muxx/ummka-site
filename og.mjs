// Capture the built app demo for each language at 1200 × 630.
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { languages } from "./src/strings.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const { chromium } = await import(
  process.env.PLAYWRIGHT_CORE ? pathToFileURL(process.env.PLAYWRIGHT_CORE).href : "playwright-core"
);

const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
const server = createServer((request, response) => {
  let path = join(root, normalize(decodeURIComponent(new URL(request.url, "http://x").pathname)));
  if (existsSync(path) && statSync(path).isDirectory()) path = join(path, "index.html");
  if (!path.startsWith(root) || !existsSync(path)) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" }).end(readFileSync(path));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const inline = (path) => readFileSync(join(root, path), "utf8").replace(/<title[^>]*>.*?<\/title>/s, "");
const bear = inline("src/bear.svg");
const wordmark = inline("src/wordmark.svg");

const browser = await chromium.launch();
for (const strings of languages) {
  const lang = strings.lang;
  // 1. Окно приложения в тёмной теме, в исходном состоянии переписки.
  const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, deviceScaleFactor: 2, reducedMotion: "reduce", locale: { en: "en-US", ru: "ru-RU", es: "es-ES" }[lang] });
  const page = await context.newPage();
  await page.addInitScript((code) => {
    localStorage.setItem("ummka-theme", "dark");
    localStorage.setItem("ummka-lang", code);
  }, lang);
  await page.goto(origin + strings.path);
  await page.addStyleTag({ content: ".hero .wrap{width:1370px!important}" });
  await page.waitForSelector(".stage.on .w-feed .m");
  const win = page.locator("[data-win]");
  await win.evaluate(async (el) => {
    await document.fonts.ready;
    await Promise.all([...el.querySelectorAll("img")].map((image) => image.decode()));
  });
  const shot = (await win.screenshot({ type: "png", animations: "disabled" })).toString("base64");

  // 2. Композиция превью.
  await page.setViewportSize({ width: 1200, height: 630 });
  await page.setContent(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
    <link rel="stylesheet" href="${origin}/assets/site.css">
    <style>
      html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #0b1422; color: #eef2f6; }
      .glow { position: absolute; inset: 0; background:
        radial-gradient(60% 70% at 86% 0%, #3fa98a66, transparent 70%),
        radial-gradient(46% 60% at 8% 0%, #2f5f9c80, transparent 72%); }
      .brand { position: absolute; left: 64px; top: 52px; display: flex; align-items: flex-end; gap: 14px; }
      /* Нижнее поле знака 3,15 px плюс 7% высоты надписи, как в шапке сайта. */
      .brand .mark { width: 58px; height: 58px; transform: translateY(5.67px); }
      .brand .word { height: 36px; width: auto; color: #eef2f6; }
      .copy { position: absolute; left: 64px; top: 168px; width: 500px; }
      h1 { margin: 0; font: 600 58px/1.06 "Geologica", sans-serif; letter-spacing: -0.025em; }
      p { margin: 24px 0 0; width: 470px; font: 400 25px/1.4 "Golos Text", sans-serif; color: #a3b2c4; }
      .win { position: absolute; left: 610px; top: 118px; width: 1040px; border-radius: 14px; box-shadow: 0 40px 90px -20px #000000cc, 0 0 0 1px #ffffff1f; opacity: 1 !important; translate: none !important; transform: none !important; height: auto; }
    </style></head><body>
      <div class="glow"></div>
      <div class="brand"><span class="mark">${bear.replace("<svg", '<svg width="58" height="58"')}</span>${wordmark.replace("<svg", '<svg class="word"')}</div>
      <div class="copy"><h1>${strings.hero.title}</h1><p>${strings.hero.sub}</p></div>
      <img class="win" src="data:image/png;base64,${shot}" alt="">
    </body></html>`);
  await page.evaluate(() => Promise.all([document.fonts.ready, document.querySelector("img.win").decode()]));
  await page.screenshot({ path: join(root, `assets/img/og-${lang}.jpg`), type: "jpeg", quality: 90, scale: "css" });
  await context.close();
  console.log(`assets/img/og-${lang}.jpg`);
}
await browser.close();
server.close();
