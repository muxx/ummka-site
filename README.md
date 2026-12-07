# ummka-site

Сайт https://ummka.app. Статические страницы для GitHub Pages: английская в корне, русская в `/ru/`. С корня русскоязычный браузер попадает на `/ru/`, выбор в переключателе языка запоминается.

- `src/page.html` — шаблон страницы
- `src/strings.mjs` — тексты обоих языков и учебная переписка для окна
- `assets/site.css`, `assets/site.js` — оформление, выход медвежонка и сценарий окна
- `src/icons/` — иконки Tabler (MIT), `src/bear.svg` — знак из `docs/logo`
- `assets/img/avatars/` — аватары учебной переписки, стиль Notionists из DiceBear (CC0)

После правок шаблона или текстов пересоберите страницы:

```sh
node build.mjs
python3 -m http.server 4173   # просмотр на http://localhost:4173
```

`index.html` и `ru/index.html` собраны скриптом, руками их не правим.
