# ummka-site

The https://ummka.app website. Static pages for GitHub Pages: English at the root, Russian in `/ru/`, Spanish in `/es/`. From the root, a browser set to Russian or Spanish is sent to its own version, and the choice made in the language switcher is remembered. To add a language, add a block to `src/strings.mjs` and an entry to the `languages` list.

- `src/page.html` is the page template
- `src/strings.mjs` holds the copy for every language and the sample conversation for the app window
- `assets/site.css` and `assets/site.js` hold the styling, the bear's entrance and the window scenario
- `src/motion/bear-walk.py` generates the walk and the sit from the outlines of the mark. The page loads `assets/img/bear-walk.webp`
- `src/icons/` contains Tabler icons (MIT) and a custom Linux penguin, `src/bear.svg` is the mark from `docs/logo`
- `assets/img/avatars/` contains the avatars for the sample conversation, in the Notionists style from DiceBear (CC0); the bot uses Bottts Neutral; the team icon `team.svg` was drawn for the site
- `assets/img/demo/` contains the photos for the sample conversation, from Unsplash via picsum.photos (id 1036, Wolfgang Lutz; id 866)

## Rebuild from a clean checkout

The full build runs on macOS. Install Node.js with npm, Homebrew, Krita in `/Applications/krita.app` and Xcode with Icon Composer. Select that Xcode with `xcode-select`. The current assets were built with Node 26.7, Python 3.12, Cairo 1.18.4, Krita 5.3.5 and Xcode 27.2.

```sh
brew install uv cairo
npm ci
npx --no-install playwright-core install --only-shell chromium
npm run build
```

All commands run from the repository root. npm and uv use the checked-in lockfiles. The build uses the photos, avatar SVGs, icon SVGs and WOFF2 fonts directly from this checkout.

| Command | Source | Output |
| --- | --- | --- |
| `npm run pages` | `src/page.html`, `src/strings.mjs`, `assets/site.css`, `assets/site.js`, SVG marks and icons | `index.html`, `ru/index.html`, `es/index.html` and `assets/img/ummka.svg` |
| `npm run icons` | `src/Ummka.icon` with its bear and sky layers | `assets/img/app-icon.png`, `apple-touch-icon.png` and `favicon.png` |
| `npm run bear` | `src/motion/bear-walk.py` and `src/bear.svg` | `assets/img/bear-walk.webp` and the editable `src/motion/build/bear-walk.kra` |
| `npm run previews` | The built pages, local fonts and demo assets | `assets/img/og-en.jpg`, `og-ru.jpg` and `og-es.jpg` at 1200 × 630 |

After editing the template, copy, CSS or JavaScript, run `npm run pages` and commit the generated HTML. The build adds a content hash to each CSS and JavaScript URL so browsers fetch changed files. To view the site, run `python3 -m http.server 4173` and open [localhost:4173](http://localhost:4173). Redraw the social previews after changing the headline or app window.

GitHub Pages serves the committed HTML and public assets. The editable Krita export, frame PNGs and exposure sheet are local build products. To keep the intermediate files, use `UMMKA_MOTION_TMP=src/motion/build/frames npm run bear`.
