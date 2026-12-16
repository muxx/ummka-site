(() => {
  const root = document.documentElement;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const store = (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
  };

  /* Загрузки */
  function downloadPlatform() {
    const ua = navigator.userAgent;
    if (/\bAndroid\b/i.test(ua)) return "android";
    if (/\bLinux x86_64\b/.test(ua) && !/\bCrOS\b/.test(ua)) return "linux";
    if (/Macintosh/.test(ua) && navigator.maxTouchPoints < 2) return "mac";
    return null;
  }

  const picker = $(".platform-picker");
  const platforms = $("#platforms");
  const platform = downloadPlatform();
  if (platform) {
    const primary = $(`.download [data-download="${platform}"]`);
    if (platform !== "mac") {
      primary.parentElement.prepend(primary);
      primary.classList.replace("ghost", "primary");
      $('.download [data-download="mac"]').classList.replace("primary", "ghost");
    }
    const heroButton = primary.cloneNode(true);
    heroButton.tabIndex = 0;
    $("small", heroButton).remove();
    picker.before(heroButton);
    picker.classList.replace("primary", "ghost");
    $("span", picker).textContent = picker.dataset.other;
    picker.setAttribute("aria-label", picker.dataset.other);
    picker.title = picker.dataset.other;

    const current = $$(`[data-platform="${platform}"]`, platforms);
    if (platform === "linux") {
      const formats = $("#linux-formats");
      primary.after(formats);
      const heroFormats = formats.cloneNode(false);
      heroFormats.id = "hero-linux-formats";
      heroFormats.append(...current);
      heroButton.setAttribute("popovertarget", heroFormats.id);
      heroButton.after(heroFormats);
    } else {
      current[0].remove();
    }
  }

  for (const trigger of $$(".cta [popovertarget]")) {
    const menu = trigger.popoverTargetElement;
    if (!menu) continue;
    $("a", menu).autofocus = true;

    function placeMenu() {
      const button = trigger.getBoundingClientRect();
      const width = Math.min(innerWidth - 32, Math.max(260, button.width));
      const below = innerHeight - button.bottom - 16;
      const above = button.top - 16;
      menu.style.width = width + "px";
      menu.style.left = Math.max(16, Math.min(button.right - width, innerWidth - width - 16)) + "px";
      const up = below < menu.scrollHeight + 2 && above > below;
      menu.style.maxHeight = Math.max(0, up ? above : below) + "px";
      menu.style.top = (up ? button.top - 8 - menu.offsetHeight : button.bottom + 8) + "px";
    }
    menu.addEventListener("toggle", () => {
      if (menu.matches(":popover-open")) {
        placeMenu();
        window.addEventListener("resize", placeMenu);
        window.addEventListener("scroll", placeMenu);
      } else {
        window.removeEventListener("resize", placeMenu);
        window.removeEventListener("scroll", placeMenu);
      }
    });
    menu.addEventListener("click", (event) => {
      if (event.target.closest("a")) menu.hidePopover();
    });
    document.addEventListener("focusin", (event) => {
      if (event.target !== trigger && !menu.contains(event.target) && menu.matches(":popover-open"))
        menu.hidePopover();
    });
  }

  /* Тема и язык */
  function setTheme(theme, save) {
    root.classList.add("theme-switching");
    root.dataset.theme = theme;
    void root.offsetWidth;
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
    if (save) {
      root.dataset.themeChoice = theme;
      store("ummka-theme", theme);
    }
    for (const button of $$("[data-theme-set]")) {
      button.setAttribute("aria-pressed", String(button.dataset.themeSet === theme));
    }
    $('meta[name="theme-color"]').content = theme === "dark" ? "#0b1422" : "#f1f4f8";
  }
  const toggleTheme = () => setTheme(root.dataset.theme === "dark" ? "light" : "dark", true);
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  const applyPreferredTheme = () => setTheme(root.dataset.themeChoice || (systemTheme.matches ? "dark" : "light"), false);
  applyPreferredTheme();
  systemTheme.addEventListener("change", () => {
    if (!root.dataset.themeChoice) applyPreferredTheme();
  });
  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-theme-toggle], [data-theme-set], [data-set-lang]");
    if (!target) return;
    if (target.dataset.setLang) store("ummka-lang", target.dataset.setLang);
    else if (target.dataset.themeSet) setTheme(target.dataset.themeSet, true);
    else toggleTheme();
  });

  /* Появление разделов при прокрутке */
  const revealed = $$(".sec-head, .cell, .fgroup, .download-row, .scope");
  if (!reduce && "IntersectionObserver" in window) {
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("seen");
          seen.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    revealed.forEach((element, index) => {
      element.classList.add("reveal");
      element.style.setProperty("--rd", `${(index % 3) * 70}ms`);
      seen.observe(element);
    });
  }

  /* Просмотрщик вложений: четыре формата по очереди или по нажатию */
  const viewer = $("[data-viewer]");
  if (viewer) {
    const viewerTabs = $$("[data-viewer-tab]", viewer);
    const panes = $$("[data-viewer-pane]", viewer);
    let current = panes.findIndex((pane) => pane.classList.contains("on"));
    const show = (index) => {
      current = index;
      viewerTabs.forEach((tab, i) => tab.setAttribute("aria-pressed", String(i === index)));
      panes.forEach((pane, i) => pane.classList.toggle("on", i === index));
    };
    viewerTabs.forEach((tab, i) => tab.addEventListener("click", () => show(i)));

    // Start on Markdown. Once the visitor takes over, never advance under their pointer or focus.
    if (!reduce) {
      let timer;
      const observer = new IntersectionObserver(([entry]) => {
        clearInterval(timer);
        if (entry.isIntersecting) {
          timer = setInterval(() => {
            if (!document.hidden && !viewer.matches(":hover")) show((current + 1) % panes.length);
          }, 3200);
        }
      });
      observer.observe(viewer);
      const stop = () => {
        observer.disconnect();
        clearInterval(timer);
      };
      viewer.addEventListener("focusin", stop, { once: true });
      viewer.addEventListener("pointerdown", stop, { once: true });
    }

    function bindSource(container) {
      const [preview, source] = $$(".vw-modes button", container);
      const page = $("[data-md-preview]", container);
      const code = $(".md-source", container);
      const select = (raw) => {
        preview.setAttribute("aria-pressed", String(!raw));
        source.setAttribute("aria-pressed", String(raw));
        page.hidden = raw;
        code.hidden = !raw;
      };
      preview.addEventListener("click", () => select(false));
      source.addEventListener("click", () => select(true));
      return select;
    }
    bindSource($(".vw-pane.vw-md", viewer));
    const reader = $(".md-reader", viewer);
    const selectMode = bindSource(reader);
    const opener = $(".md-open", viewer);
    opener.addEventListener("click", () => {
      selectMode(false);
      reader.showModal();
    });
    $(".md-close", reader).addEventListener("click", () => reader.close());
    reader.addEventListener("click", (event) => {
      if (event.target === reader) reader.close();
    });
    reader.addEventListener("close", () => opener.focus({ preventScroll: true }));
  }

  /* Окно приложения */
  const stage = $("[data-stage]");
  const win = $("[data-win]");
  const D = JSON.parse($("#demo-data").textContent);
  const { ui: U, text: T, people: P, channels: C } = D;
  const ic = (name, cls = "") => `<svg class="ic ${cls}"><use href="#i-${name}"/></svg>`;
  const person = (who) => (who === "me" ? D.me : P[who]);
  const faces = { v: "vera", g: "gleb", d: "daria", e: "egor", b: "builder", me: "anna" };
  const face = (who) => {
    if (faces[who]) return `<img src="/assets/img/avatars/${faces[who]}.svg" alt="">`;
    return person(who).ini;
  };
  const rxHtml = (list = []) =>
    list.map(([emoji, count, own]) => `<span class="${own ? "own" : ""}">${emoji} ${count}</span>`).join("") +
    (list.length ? `<span class="add">${ic("mood-plus")}</span>` : "");
  const plural = (n) => {
    if (root.lang !== "ru") return U.replies[n === 1 ? 0 : 1];
    const d = n % 10;
    const h = n % 100;
    if (d === 1 && h !== 11) return U.replies[0];
    return d >= 2 && d <= 4 && (h < 12 || h > 14) ? U.replies[1] : U.replies[2];
  };

  let scale = 1;
  let compact = false;
  function fit() {
    const width = stage.clientWidth;
    compact = width < 700;
    scale = width / (compact ? 400 : 1180);
    stage.classList.toggle("compact", compact);
    win.classList.toggle("compact", compact);
    win.style.setProperty("--s", scale);
  }

  const composer = (placeholder) => `
    <div class="w-draft">
      <div class="w-comp" data-comp>
        <div class="w-input ph" data-input data-ph="${placeholder}">${placeholder}</div>
        <div class="w-comp-tools"><span>${ic("typography")}</span><span>${ic("paperclip")}</span><span>${ic("mood-smile")}</span><span class="txt">${ic("eye")}${U.preview}</span>
          <div class="w-send" data-send>${ic("send-2")}</div></div>
      </div>
      <div class="w-typing" data-typing></div>
    </div>`;

  function messageHtml(m, cls = "") {
    const who = person(m.who);
    const rep = m.rep
      ? `<div><span class="rep" data-rep><i>${m.rep.who.map((w) => `<u>${face(w)}</u>`).join("")}</i><b>${m.rep.n} ${plural(m.rep.n)}</b><time>${m.rep.time}</time>${ic("chevron-right")}</span></div>`
      : "";
    return `<div class="m ${cls}" data-id="${m.id}">
      <div class="av">${face(m.who)}</div>
      <div><div class="mh"><b>${who.name}</b>${who.bot ? `<span class="bot">${U.bot}</span>` : ""}<time>${m.time}</time></div>
      ${m.html ? `<div class="mt">${m.html}</div>` : ""}${m.extra || ""}
      ${m.card ? `<div class="card"><b>${m.card[0]}</b>${m.card[1]}</div>` : ""}
      <div class="rx" data-rx>${rxHtml(m.rx)}</div>${rep}</div>
      <div class="tools"><span>${ic("message-circle")}</span><span data-tool-react>${ic("mood-smile")}</span><span>${ic("bookmark")}</span><span>${ic("link")}</span><span>${ic("dots")}</span></div>
    </div>`;
  }

  const base = () => ({
    chan: "rel",
    unread: new Set(),
    badges: {},
    drafts: {},
    threads: 0,
    feeds: {
      rel: [
        { id: "m0", who: "g", time: "8:52", html: T.m0 },
        { id: "m1", who: "d", time: "9:05", html: T.m1, rx: [["👀", 2]], rep: { n: 2, who: ["v", "e"], time: "9:41" } },
        { id: "m2", who: "e", time: "12:30", html: T.m2, extra: `<div class="imgs"><img src="/assets/img/demo/camp.jpg" alt="" data-photo="0"><img src="/assets/img/demo/peak.jpg" alt="" data-photo="1"></div>` },
        { id: "m3", who: "v", time: "15:40", html: T.m3, rx: [["🎉", 4], ["✅", 2]] },
      ],
      des: [
        { id: "d1", who: "d", time: "11:02", html: T.d1, rx: [["🔥", 3]] },
        { sep: U.newMessages },
        { id: "d2", who: "e", time: "15:48", html: `${T.d2} <a data-link>${T.d2link}</a>`, extra: `<div class="qcard"><div><img src="/assets/img/avatars/daria.svg" alt="">${P.d.name}<time>9:05</time></div><span>${T.m1.replace(/<\/?b>/g, "")}</span><small>${T.scope}</small></div>` },
        { id: "d3", who: "v", time: "15:51", html: T.d3 },
      ],
    },
    thread: [
      { id: "t1", who: "v", time: "9:20", html: T.t1 },
      { id: "t2", who: "e", time: "9:41", html: T.t2, rx: [["👍", 2]] },
    ],
  });
  let st = base();

  function build() {
    win.innerHTML = `
      <div class="w-top">
        <div class="w-lights"><i></i><i></i><i></i></div>
        <div class="w-brand"></div>
        <div class="w-search" data-search>${ic("search")}<span data-search-text>${U.search}</span></div>
        <div class="w-top-tools">
          <button type="button" tabindex="-1">${ic("at")}</button>
          <button type="button" tabindex="-1">${ic("bookmark")}</button>
          <button type="button" tabindex="-1" data-theme-toggle title="${U.appearance}">${ic("settings")}</button>
          <div class="w-me">${face("me")}</div>
        </div>
      </div>
      <div class="w-body">
        <aside class="w-side" data-side></aside>
        <section class="w-main">
          <header class="w-head" data-head></header>
          <div class="w-feed" data-feed><div class="w-feed-in"></div></div>
          ${composer("")}
        </section>
        <aside class="w-pane" data-pane></aside>
        <div class="w-dim"></div>
        <div class="w-switch" data-switch></div>
      </div>
      <div class="w-view" data-view inert></div>
      <div class="w-cur" data-cur><svg viewBox="0 0 24 24"><path d="M5 3v15.6l4.1-3.9 2.9 6.4 2.5-1.1-2.9-6.3h5.8z" fill="#fff" stroke="#061839" stroke-width="1.4" stroke-linejoin="round"/></svg></div>`;
  }

  const el = {
    get side() { return $("[data-side]", win); },
    get head() { return $("[data-head]", win); },
    get feed() { return $("[data-feed] .w-feed-in", win); },
    get typing() { return $(".w-main [data-typing]", win); },
    get comp() { return $(".w-main [data-comp]", win); },
    get pane() { return $("[data-pane]", win); },
    get switcher() { return $("[data-switch]", win); },
    get cur() { return $("[data-cur]", win); },
    get search() { return $("[data-search]", win); },
    get view() { return $("[data-view]", win); },
  };

  function renderSide() {
    const row = (id, icon) => {
      const cls = [st.chan === id ? "sel" : "", st.unread.has(id) ? "unread" : ""].join(" ");
      const tail = st.drafts[id] && st.chan !== id ? ic("edit", "pen") : st.unread.has(id) ? '<i class="dot"></i>' : "";
      return `<div class="w-row ${cls}" data-chan="${id}">${ic(icon)}<span>${C[id].name}</span>${tail}</div>`;
    };
    const dm = (id) => {
      const badge = st.badges[id] ? `<i class="badge">${st.badges[id]}</i>` : "";
      return `<div class="w-row ${badge ? "unread" : ""}"><i class="mini">${faces[id] ? face(id) : P[id].ini[0]}</i><span>${P[id].name}</span>${badge}</div>`;
    };
    const cap = (label) => `<div class="w-cap">${ic("chevron-down")}<span>${label}</span>${ic("dots")}</div>`;
    const draftCount = Object.keys(st.drafts).length;
    el.side.innerHTML = `
      <div class="w-team"><i><img src="/assets/img/avatars/team.svg" alt=""></i><span>${D.team}</span>${ic("chevron-down")}</div>
      <div class="w-find" data-find>${ic("search")}<span>${U.find}</span><kbd>⌘K</kbd></div>
      <div class="w-cats">
      <div class="w-row nav">${ic("messages")}<span>${U.threads}</span>${st.threads ? `<i class="badge">${st.threads}</i>` : ""}</div>
      ${draftCount ? `<div class="w-row nav">${ic("edit")}<span>${U.drafts}</span><i class="badge">${draftCount}</i></div>` : ""}
      ${cap(U.favorites)}${row("rel", "hash")}
      ${cap(U.channels)}${row("gen", "hash")}${row("ann", "hash")}${row("mob", "hash")}${row("des", "hash")}${row("duty", "lock")}
      ${cap(U.dms)}${["v", "g", "d", "e", "b"].map(dm).join("")}
      </div>`;
  }

  function setInput(comp, text) {
    const input = $("[data-input]", comp);
    input.classList.toggle("ph", !text);
    input.textContent = text || input.dataset.ph;
    $("[data-send]", comp).classList.toggle("ready", Boolean(text));
  }

  function showChannel(id, { swap = false, target } = {}) {
    st.chan = id;
    st.unread.delete(id);
    el.head.innerHTML = `
      <div class="w-title"><b>${ic("hash")}${C[id].name}${ic("chevron-down", "chev")}${ic("star", id === "rel" ? "star fav" : "star")}</b><small>${C[id].topic}</small></div>
      <span class="w-act wide">${ic("users")}6</span><span class="w-act">${ic("search")}</span><span class="w-act">${ic("info-circle")}</span>`;
    el.feed.innerHTML =
      `<div class="day"><span>${U.today}</span></div>` +
      st.feeds[id].map((m) => (m.sep ? `<div class="sep">${m.sep}</div>` : messageHtml(m))).join("");
    $("[data-input]", el.comp).dataset.ph = `${U.writeTo}${C[id].name}…`;
    setInput(el.comp, st.drafts[id] || "");
    el.comp.classList.toggle("focus", Boolean(st.drafts[id]));
    el.typing.classList.remove("on");
    if (swap) {
      const feed = el.feed.parentElement;
      feed.classList.remove("swap");
      void feed.offsetWidth;
      feed.classList.add("swap");
    }
    const box = el.feed.parentElement;
    const found = target && $(`[data-id="${target}"]`, el.feed);
    if (found) {
      // Цель ссылки выводится в видимую часть ленты.
      box.scrollTop = Math.max(0, found.offsetTop - (box.clientHeight - found.offsetHeight) / 2);
      mark(found);
    } else {
      box.scrollTop = box.scrollHeight;
    }
    renderSide();
  }

  function mark(node) {
    if (!node) return;
    node.classList.add("target");
    setTimeout(() => node.classList.add("fade"), 1100);
    setTimeout(() => node.classList.remove("target", "fade"), 2100);
  }

  function push(container, m, flip) {
    const before = container.offsetHeight;
    container.insertAdjacentHTML("beforeend", messageHtml(m, "in"));
    if (flip) container.parentElement.scrollTop = container.parentElement.scrollHeight;
    if (flip && !reduce) {
      const delta = container.offsetHeight - before;
      container.animate([{ transform: `translateY(${delta}px)` }, { transform: "none" }], {
        duration: 300,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
      });
    }
    return container.lastElementChild;
  }

  function react(node, list) {
    $("[data-rx]", node).innerHTML = rxHtml(list);
    const box = el.feed.parentElement;
    box.scrollTop = box.scrollHeight;
  }

  function showTyping(target, who) {
    if (who) target.textContent = `${P[who].name} ${U.typing}…`;
    target.classList.toggle("on", Boolean(who));
  }

  function openThread() {
    const rootMsg = st.feeds.rel.find((m) => m.id === "m1");
    el.pane.innerHTML = `
      <div class="w-pane-in">
        <header class="w-head">
          <div class="w-title"><b>${ic("messages")}${U.thread}</b><small># ${C.rel.name}</small></div>
          <span class="w-act on">${ic("bell-filled", "fill")}</span><span class="w-act">${ic("dots")}</span><span class="w-act">${ic("arrows-maximize")}</span><span class="w-act" data-close>${ic("x")}</span>
        </header>
        <div class="w-feed"><div class="w-feed-in" data-thread>
          ${messageHtml({ ...rootMsg, rep: null }, "root")}
          <div class="count" data-count></div>
          ${st.thread.map((m) => messageHtml(m)).join("")}
        </div></div>
        ${composer(U.replyIn)}
      </div>`;
    countReplies();
    win.classList.add("pane-open");
  }

  function countReplies() {
    const n = st.thread.length;
    const label = `${n} ${plural(n)}`;
    const count = $("[data-count]", el.pane);
    if (count) count.textContent = label;
    const rep = $('[data-id="m1"] [data-rep] b', el.feed);
    if (rep) rep.textContent = label;
    st.feeds.rel.find((m) => m.id === "m1").rep.n = n;
  }

  function openResults() {
    const result = (who, where, time, html) => `
      <div class="res" data-res><small>${where} · ${time}</small>
        <div class="m"><div class="av">${face(who)}</div><div><div class="mh"><b>${P[who].name}</b></div><div class="mt">${html}</div></div></div></div>`;
    el.pane.innerHTML = `
      <div class="w-pane-in results">
        <header class="w-head">
          <div class="w-title"><b>${ic("search")}${U.results}</b><small>${U.found}</small></div>
          <span class="w-act" data-close>${ic("x")}</span>
        </header>
        <div class="w-feed"><div>
          ${result("e", `# ${C.des.name}`, "15:48", T.r3)}
          ${result("e", `# ${C.rel.name}`, "9:41", T.r2)}
          ${result("v", `# ${C.rel.name}`, "9:20", T.r1)}
        </div></div>
      </div>`;
    win.classList.add("pane-open");
  }

  const closePane = () => win.classList.remove("pane-open");

  /* Просмотрщик вложений поверх окна: галерея, таблица, документ и PDF */
  const V = D.viewer;
  const fileOf = (kind) => V.files.find((file) => file.kind === kind);
  const photos = () => [
    ["/assets/img/demo/camp-wide.jpg", fileOf("img").name],
    ["/assets/img/demo/peak.jpg", fileOf("img").second],
  ];
  const tableHtml = ([head, ...rows]) =>
    `<table><thead><tr>${head.map((cell) => `<th>${cell}</th>`).join("")}</tr></thead><tbody>${rows
      .map((cells) => `<tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;
  function openView(kind, index = 0, expanded = false) {
    const file = fileOf(kind);
    const actions = `<span class="wv-actions"><i>${ic("download")}</i><i data-view-close>${ic("x")}</i></span>`;
    const modes = `<span class="wv-modes"><i class="on">${expanded ? V.md.diagram : file.mode}</i><i>${V.source}</i></span>`;
    let html;
    if (kind === "img") {
      const [src, name] = photos()[index];
      html = `<div class="wv-head"><b>${name}</b><span class="wv-count">${index + 1} / 2</span>${actions}</div>
        <div class="wv-stage"><img src="${src}" alt=""><i class="wv-step ${index ? "previous" : "next"}" data-view-step>${ic(index ? "chevron-left" : "chevron-right")}</i></div>`;
    } else if (kind === "pdf") {
      html = `<div class="wv-head"><b>${file.name}</b><span></span>${actions}</div>
        <div class="wv-meta">${V.pdf.meta}</div>
        <div class="wv-bar">${ic("chevron-left")}<span>${V.pdf.page}</span>${ic("chevron-right")}<span class="wv-zoom">${ic("minus")}100 %${ic("plus")}</span></div>
        <div class="wv-doc"><div class="wv-page"><h4>${V.pdf.title}</h4>${tableHtml(V.pdf.table)}</div></div>`;
    } else if (expanded) {
      html = `<div class="wv-head"><b>${file.name}</b>${modes}<span class="wv-actions"><i data-view-close>${ic("x")}</i></span></div>
        <div class="wv-expanded">${$(".md-expanded", viewer).innerHTML}</div>`;
    } else {
      // The scripted window reuses the card artwork, independent of the selected card mode.
      const body = kind === "csv" ? tableHtml(V.table) : $(".vw-paper.vw-md", viewer).innerHTML;
      html = `<div class="wv-head"><b>${file.name}</b>${modes}${actions}</div><div class="wv-doc"><div class="wv-paper wv-${kind}">${body}</div></div>`;
    }
    el.view.className = `w-view on ${kind === "img" ? "gallery" : "doc"}`;
    el.view.innerHTML = html;
  }
  const closeView = () => el.view.classList.remove("on");
  const filesHtml = () =>
    `<div class="files">${["csv", "md", "pdf"]
      .map((kind) => `<div class="file" data-file="${kind}">${ic("file-text")}<span><b>${fileOf(kind).name}</b><small>${fileOf(kind).size}</small></span>${ic("download")}</div>`)
      .join("")}</div>`;

  function renderSwitch(query) {
    const all = [
      ["hash", C.des.name],
      ["hash", C.rel.name],
      ["hash", C.gen.name],
      ["at", P.d.name],
      ["hash", C.mob.name],
    ];
    const q = query.toLowerCase();
    const rows = all.filter(([, name]) => name.toLowerCase().includes(q)).slice(0, 5);
    el.switcher.innerHTML = `
      <div class="w-switch-in">${ic("search")}<span class="${query ? "" : "ph"}">${query || U.switchHint}</span></div>
      <ul>${rows
        .map(([icon, name], index) => {
          const at = name.toLowerCase().indexOf(q);
          const label = q ? `${name.slice(0, at)}<em>${name.slice(at, at + q.length)}</em>${name.slice(at + q.length)}` : name;
          return `<li class="${index === 0 ? "act" : ""}">${ic(icon)}<span>${label}</span><kbd>${U.enter}</kbd></li>`;
        })
        .join("")}</ul>`;
  }

  /* Сценарий: отменяемые паузы, курсор, набор текста */
  const CANCEL = Symbol("cancel");
  let run = 0;
  let visible = true;
  const paused = () => !visible || document.hidden;
  const wait = (ms) =>
    new Promise((resolve, reject) => {
      const id = run;
      let left = ms;
      let last = performance.now();
      const tick = () => {
        if (id !== run) return reject(CANCEL);
        const now = performance.now();
        if (!paused()) left -= now - last;
        last = now;
        if (left <= 0) resolve();
        else setTimeout(tick, Math.min(Math.max(left, 16), 120));
      };
      tick();
    });

  async function moveTo(target, fx = 0.5, fy = 0.5, duration = 650) {
    if (compact || !target) return wait(260);
    const frame = win.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    const x = (box.left - frame.left + box.width * fx) / scale - 4.5;
    const y = (box.top - frame.top + box.height * fy) / scale - 3;
    const cur = el.cur;
    cur.style.setProperty("--d", `${duration}ms`);
    cur.style.setProperty("--x", `${x}px`);
    cur.style.setProperty("--y", `${y}px`);
    cur.classList.add("on");
    await wait(duration + 60);
  }

  async function click(target, fx, fy) {
    await moveTo(target, fx, fy);
    el.cur.classList.add("down");
    target?.classList.add("press");
    await wait(150);
    el.cur.classList.remove("down");
    target?.classList.remove("press");
  }

  async function type(setText, text, from = "") {
    let value = from;
    for (const char of text) {
      value += char;
      setText(value);
      await wait(char === " " ? 70 : 34 + Math.random() * 46);
    }
  }

  function reset() {
    st = base();
    closePane();
    closeView();
    win.classList.remove("switching");
    el.search.classList.remove("focus");
    $("[data-search-text]", win).textContent = U.search;
    showChannel("rel");
    el.cur.classList.remove("on", "down");
  }

  const scenes = {
    async messages() {
      await wait(900);
      showTyping(el.typing, "g");
      await wait(1700);
      showTyping(el.typing, null);
      const m4 = push(el.feed, { id: "m4", who: "g", time: "15:44", html: `${T.m4} <span class="sel" data-sel>${T.m4q}</span><span class="selrep" data-selrep>${ic("reply")}${U.reply}</span>` }, true);
      await wait(700);
      st.unread.add("des");
      renderSide();
      await moveTo($(".mt", m4), 0.3, 0.5);
      m4.classList.add("hov");
      await wait(300);
      await click($("[data-tool-react]", m4));
      react(m4, [["👍", 1, true]]);
      await wait(500);
      st.badges.e = 1;
      renderSide();
      react(m4, [["👍", 3, true], ["🚀", 1]]);
      await wait(400);
      m4.classList.remove("hov");
      const picked = $("[data-sel]", m4);
      await moveTo(picked, 0, 0.55, 450);
      el.cur.classList.add("down");
      picked.classList.add("on");
      await moveTo(picked, 1, 0.55, 500);
      el.cur.classList.remove("down");
      const pop = $("[data-selrep]", m4);
      pop.classList.add("on");
      await wait(500);
      await click(pop);
      pop.classList.remove("on");
      picked.classList.remove("on");
      el.comp.classList.add("focus");
      const quoted = `> ${T.m4q}\n`;
      setInput(el.comp, quoted);
      await wait(350);
      await type((value) => setInput(el.comp, value), T.mine, quoted);
      await wait(300);
      await click($("[data-send]", el.comp));
      setInput(el.comp, "");
      push(el.feed, { id: "mine", who: "me", time: "15:46", html: `<blockquote>${T.m4q}</blockquote>${T.mine}` }, true);
      await wait(1500);
      el.comp.classList.remove("focus");
      push(el.feed, { id: "card", who: "b", time: "16:00", card: [T.cardTitle, T.cardText] }, true);
      st.threads = 1;
      renderSide();
      await wait(2600);
    },

    async threads() {
      await wait(700);
      await click($('[data-id="m1"] [data-rep]', el.feed));
      openThread();
      const thread = () => $("[data-thread]", el.pane);
      const toLatest = () => {
        const box = thread().parentElement;
        box.scrollTo({ top: box.scrollHeight, behavior: reduce ? "auto" : "smooth" });
      };
      const paneTyping = () => $("[data-typing]", el.pane);
      const paneComp = () => $("[data-comp]", el.pane);
      await wait(1100);
      showTyping(paneTyping(), "v");
      await wait(1600);
      showTyping(paneTyping(), null);
      st.thread.push({ id: "t3", who: "v", time: "15:42", html: T.t3 });
      push(thread(), st.thread.at(-1));
      countReplies();
      toLatest();
      await wait(800);
      await click(paneComp(), 0.3, 0.3);
      paneComp().classList.add("focus");
      setInput(paneComp(), "");
      await type((value) => setInput(paneComp(), value), T.tMine);
      await wait(250);
      await click($("[data-send]", paneComp()));
      setInput(paneComp(), "");
      st.thread.push({ id: "t4", who: "me", time: "15:43", html: T.tMine });
      push(thread(), st.thread.at(-1));
      countReplies();
      toLatest();
      await wait(1500);
      await click($("[data-close]", el.pane));
      closePane();
      mark($('[data-id="m1"]', el.feed));
      await wait(2400);
    },

    async files() {
      st.feeds.rel = st.feeds.rel.filter((m) => m.id !== "m1");
      showChannel("rel");
      await wait(900);
      await click($('[data-photo="0"]', el.feed), 0.5, 0.55);
      openView("img", 0);
      await wait(1700);
      await click($("[data-view-step]", el.view));
      openView("img", 1);
      await wait(1700);
      await click($("[data-view-close]", el.view));
      closeView();
      await wait(500);
      showTyping(el.typing, "d");
      await wait(1100);
      showTyping(el.typing, null);
      const post = push(el.feed, { id: "mf", who: "d", time: "15:42", html: T.filesMsg, extra: filesHtml() }, true);
      await wait(900);
      for (const kind of ["csv", "md", "pdf"]) {
        await click($(`[data-file="${kind}"]`, post), 0.35, 0.5);
        openView(kind);
        await wait(kind === "md" ? 1700 : 2300);
        if (kind === "md") {
          await click($(".md-open", el.view));
          openView("md", 0, true);
          await wait(2200);
          await click($("[data-view-close]", el.view));
          openView("md");
          await wait(600);
        }
        await click($("[data-view-close]", el.view));
        closeView();
        await wait(450);
      }
      await wait(700);
    },

    async switch() {
      st.unread.add("des");
      renderSide();
      await wait(600);
      await click(el.comp, 0.3, 0.3);
      el.comp.classList.add("focus");
      setInput(el.comp, "");
      await type((value) => setInput(el.comp, value), T.draft);
      st.drafts.rel = T.draft;
      await wait(500);
      await click($("[data-find]", win));
      renderSwitch("");
      win.classList.add("switching");
      await wait(600);
      await type(renderSwitch, T.query);
      await wait(700);
      $("li.act", el.switcher)?.classList.add("press");
      await wait(160);
      win.classList.remove("switching");
      showChannel("des", { swap: true });
      await wait(1900);
      const link = $("[data-link]", el.feed);
      await click(link);
      showChannel("rel", { swap: true, target: "m1" });
      await wait(900);
      await type((value) => setInput(el.comp, value), T.draftRest, T.draft);
      await wait(2200);
    },

    async search() {
      await wait(600);
      await click(el.search, 0.2, 0.5);
      el.search.classList.add("focus");
      const text = $("[data-search-text]", win);
      text.textContent = "";
      await type((value) => (text.textContent = value), T.searchQuery);
      await wait(450);
      openResults();
      await wait(1500);
      const first = $("[data-res]", el.pane);
      await click(first, 0.5, 0.6);
      first.classList.add("open");
      if (compact) closePane();
      showChannel("des", { swap: true, target: "d2" });
      await wait(3000);
      await click($("[data-close]", el.pane));
      closePane();
      el.search.classList.remove("focus");
      text.textContent = U.search;
      await wait(700);
    },
  };

  const order = Object.keys(scenes);
  const tabs = $$("[data-scene]");
  async function play(from, loop = true) {
    const id = ++run;
    let index = order.indexOf(from);
    try {
      do {
        const name = order[index % order.length];
        for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.scene === name));
        reset();
        await scenes[name]();
        index += 1;
      } while (loop && id === run);
    } catch (error) {
      if (error !== CANCEL) throw error;
    }
  }
  for (const tab of tabs) {
    tab.addEventListener("click", () => play(tab.dataset.scene, !reduce));
  }

  /* Медвежонок: покадровый выход и посадка (src/motion/bear-walk.py). Последний кадр совпадает
     со знаком, поэтому в конце ролик подменяется векторным знаком без скачка. */
  const bear = $("[data-bear]");
  const WALK = { src: "/assets/img/bear-walk.webp", sit: 3350, total: 4417 };

  function bearEnters(onSit) {
    const move = $(".bear-move", bear);
    const settled = () => {
      bear.classList.add("go", "sat");
      bear.classList.remove("walking");
      setTimeout(blinkLoop, 600);
    };
    const film = new Image();
    film.className = "bear-walk";
    film.alt = "";
    // Ролик проигрывается один раз, и браузер запоминает, что он уже доигран: при обновлении
    // страницы тот же адрес показал бы сразу последний кадр. Свежий blob-адрес запускает его заново,
    // а сам файл при этом берётся из обычного кэша.
    fetch(WALK.src)
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error("no film"))))
      .then((blob) => {
        film.src = URL.createObjectURL(blob);
        return film.decode();
      })
      .then(() => {
        const box = bear.getBoundingClientRect();
        move.prepend(film);
        bear.classList.add("go", "walking");
        if (box.left - box.width * 0.83 > 0) film.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320 });
        setTimeout(onSit, WALK.sit);
        setTimeout(() => {
          settled();
          film.remove();
          URL.revokeObjectURL(film.src);
        }, WALK.total + 140);
      })
      .catch(() => {
        settled();
        onSit();
      });
  }

  function blinkLoop() {
    const blink = () => {
      bear.classList.remove("blink");
      void bear.offsetWidth;
      bear.classList.add("blink");
      setTimeout(blink, 3200 + Math.random() * 3800);
    };
    blink();
  }

  function start() {
    build();
    fit();
    new ResizeObserver(fit).observe(stage);
    reset();
    new IntersectionObserver(([entry]) => (visible = entry.isIntersecting), { threshold: 0.15 }).observe(stage);

    if (reduce) {
      bear.classList.add("go", "sat");
      stage.classList.add("on");
      tabs[0].setAttribute("aria-pressed", "true");
      return;
    }
    bearEnters(() => {
      stage.classList.add("on");
      setTimeout(() => run === 0 && play("messages"), 1100);
    });
  }

  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
})();
