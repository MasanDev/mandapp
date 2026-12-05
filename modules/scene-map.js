/* Map: your scenes as a journey, opened with the round 图 button next to 我 at the top right, shown only on the Scenes pages (not a tab). Handled scenes, the one you are in the middle of, and suggested next stops are drawn as
   places along a winding road. Tap a place to open the scene, or a suggestion to start building it. Reads the scenes
   from modules/scenes.js (Mandapp.scenes); stores nothing of its own. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  // one character per suggested situation, drawn in the circle (same order as IDEAS in scenes.js)
  const IDEA_GLYPH = { "Order food in a restaurant": "饭", "Take a taxi": "车", "Play a game of mahjong": "麻", "Shop at a market and bargain": "市", "Check in at a hotel": "店", "Introduce yourself at a dinner": "宴", "See a doctor": "医", "Buy a train ticket": "票", "Sing at KTV": "歌", "Ask for directions": "路",
    "Watch a football match with fans": "球", "Talk about a game with colleagues": "赛", "Meet a new client": "客", "Negotiate a price with a supplier": "价", "Fix your phone at a repair shop": "修",
    "Set up WeChat Pay": "付", "Go to a concert": "乐", "Buy tickets at the cinema": "影", "Find a book in a bookshop": "书", "Rent an apartment": "租", "Join a gym": "健", "Go hiking with friends": "山",
    "Take your pet to the vet": "宠", "Visit a tea house": "茶", "Celebrate Spring Festival with a family": "春", "Open a bank account": "银", "Ask a classmate for help with homework": "学", "Chat at a party": "聊" };
  const SUGGEST = 3, GAP = 112, TOP = 56;
  const XS = [28, 72, 50, 24, 70, 46];   // horizontal position (%) of each stop, so the road winds

  function glyph(s) { const m = String(s.zh || "").match(/[㐀-鿿]/g); return m ? (m.find(c => !"在去的一个了".includes(c)) || m[0]) : "场"; }

  async function render(el, qs, c) {
    const h = c.h; el.classList.add("stack");
    const S = Mandapp.scenes ? await Mandapp.scenes.list() : [];
    const done = S.filter(s => s.status === "done").sort((a, b) => String(a.doneDate || a.created).localeCompare(String(b.doneDate || b.created)));
    const active = S.filter(s => s.status !== "done").sort((a, b) => String(a.created).localeCompare(String(b.created)));
    const ideas = (Mandapp.scenes ? Mandapp.scenes.ideas() : []).filter(x => !S.some(s => s.situation === x || s.situation === t(x))).slice(0, SUGGEST);
    const stops = [].concat(
      done.map(s => ({ kind: "done", g: glyph(s), label: s.title, zh: s.zh, href: "#scene?q=" + s.id })),
      active.map(s => ({ kind: "cur", g: glyph(s), label: s.title, zh: s.zh, sub: t("{a} of {b} steps", { a: Mandapp.scenes.stepsDone(s), b: Mandapp.scenes.steps }), href: "#scene?q=" + s.id })),
      ideas.map(x => ({ kind: "idea", g: IDEA_GLYPH[x] || "？", label: t(x), href: "#scenes?new=" + encodeURIComponent(t(x)) })));
    const next = active[0];

    el.replaceChildren(
      h("div", { class: "row", style: "justify-content:space-between;align-items:baseline" },
        h("b", null, t("{n} places handled", { n: done.length })),
        h("a", { class: "chip", href: "#scenes", style: "text-decoration:none" }, t("All scenes") + " ›")),
      next ? h("a", { class: "card scrow", href: "#scene?q=" + next.id, style: "background:var(--accent-soft);border-color:transparent" },
        h("div", { style: "flex:1;min-width:0" }, h("div", { class: "lbl" }, t("Continue")), h("b", { "data-noi18n": "" }, next.title), " ", h("span", { class: "zh muted", "data-noi18n": "" }, next.zh)),
        h("span", { class: "btn primary" }, t("Go"))) : null,
      road(h, stops),
      h("div", { class: "note" }, t("Dashed places are suggestions. Tap one to build it as a scene, or ask your teacher for a place you are actually going to.")));
  }

  function road(h, stops) {
    const H = TOP * 2 + Math.max(0, stops.length - 1) * GAP;
    const box = h("div", { class: "smap", style: "height:" + H + "px" });
    if (!stops.length) { box.style.height = "auto"; box.append(h("div", { class: "note", style: "padding:18px" }, t("No places yet. Start a scene and it shows up here."))); return box; }
    // the road: a smooth curve through every stop (viewBox 0–100 wide, real pixels tall)
    const pts = stops.map((s, i) => [XS[i % XS.length], TOP + i * GAP]);
    let d = "M" + pts[0][0] + " " + pts[0][1];
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; const my = (y0 + y1) / 2; d += " C" + x0 + " " + my + " " + x1 + " " + my + " " + x1 + " " + y1; }
    const lastReached = stops.reduce((n, s, i) => s.kind === "idea" ? n : i, -1);
    const ns = "http://www.w3.org/2000/svg"; const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 100 " + H); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("aria-hidden", "true");
    const path = (stroke, w, dash, dd) => { const p = document.createElementNS(ns, "path"); p.setAttribute("d", dd || d); p.setAttribute("fill", "none"); p.setAttribute("stroke", stroke); p.setAttribute("stroke-width", w); p.setAttribute("stroke-linecap", "round"); p.setAttribute("vector-effect", "non-scaling-stroke"); if (dash) p.setAttribute("stroke-dasharray", dash); svg.append(p); };
    path("var(--line)", 10);
    if (lastReached > 0) { let dd = "M" + pts[0][0] + " " + pts[0][1]; for (let i = 1; i <= lastReached; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; const my = (y0 + y1) / 2; dd += " C" + x0 + " " + my + " " + x1 + " " + my + " " + x1 + " " + y1; } path("var(--good)", 3, "1 9", dd); }
    box.append(svg);
    stops.forEach((s, i) => {
      const [x, y] = pts[i]; const right = x < 50;
      box.append(h("a", { class: "snode sn-" + s.kind + (right ? "" : " left"), href: s.href, style: "left:" + x + "%;top:" + y + "px" },
        h("b", { "data-noi18n": "" }, s.g),
        h("span", { class: "slbl" }, h("span", { "data-noi18n": "" }, s.label), s.zh ? h("small", { class: "zh", "data-noi18n": "" }, s.zh) : null,
          s.sub ? h("small", null, s.sub) : s.kind === "idea" ? h("small", null, t("Suggestion")) : s.kind === "done" ? h("small", null, "✓ " + t("Handled")) : null)));
    });
    return box;
  }

  Mandapp.modules.register({
    id: "map",
    views: [{ id: "karta", title: "Map", tab: "scenes", render }],
    init() { addButton(); }
  });

  // the 图 button beside 我 in the header; filled while the map is open
  function addButton() {
    const me = document.getElementById("btnSettings"); if (!me || document.getElementById("btnMap")) return;
    const wrap = document.createElement("div"); wrap.className = "topbtns"; me.replaceWith(wrap);
    const a = document.createElement("a"); a.id = "btnMap"; a.className = "me"; a.href = "#karta"; a.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/></svg>'; a.setAttribute("aria-label", t("Map"));
    wrap.append(a, me);
    // only on the Scenes pages (scene list, a scene, the map), not on every tab (Mattias, tester feedback mandapp-tester#7)
    const sync = () => { const v = location.hash.slice(1).split("?")[0]; a.hidden = !["scenes", "scene", "karta"].includes(v); a.classList.toggle("on", v === "karta"); a.setAttribute("aria-label", t("Map")); };
    window.addEventListener("hashchange", sync); window.addEventListener("langchange", sync); sync();
  }

  I18N.add("zh", {
    "Map": "地图", "{n} places handled": "已搞定 {n} 个地方", "All scenes": "所有场景", "Continue": "继续", "Go": "去",
    "Suggestion": "建议", "Handled": "已搞定",
    "Dashed places are suggestions. Tap one to build it as a scene, or ask your teacher for a place you are actually going to.": "虚线的地方是建议。点一下就能生成这个场景，也可以让老师为你真的要去的地方做一个。",
    "No places yet. Start a scene and it shows up here.": "还没有地方。开始一个场景，它就会出现在这里。"
  });

  const css = document.createElement("style");
  css.textContent = ".topbtns{display:flex;gap:8px;flex:none}a.me{text-decoration:none}a.me.on{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}"
    + ".smap{position:relative;background:var(--surface);border:1px solid var(--line);border-radius:16px;overflow:hidden}"
    + ".smap svg{position:absolute;inset:0;width:100%;height:100%}"
    + ".snode{position:absolute;transform:translate(-22px,-22px);display:flex;align-items:center;gap:8px;text-decoration:none;color:var(--fg)}"
    + ".snode.left{flex-direction:row-reverse;transform:translate(calc(-100% + 22px),-22px);text-align:right}"
    + ".snode b{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font-family:var(--han);font-size:1.25rem;background:var(--good-soft);color:var(--good);border:2px solid var(--good)}"
    + ".snode.sn-cur b{background:var(--accent);color:var(--on-accent);border-color:var(--accent);box-shadow:0 0 0 6px var(--accent-soft)}"
    + ".snode.sn-idea b{background:var(--surface);color:var(--muted);border:2px dashed var(--muted)}"
    + ".snode .slbl{display:flex;flex-direction:column;line-height:1.25;font-weight:600;font-size:.88rem;width:9.5rem;background:var(--surface);border-radius:8px;padding:2px 4px}"
    + ".snode .slbl small{font-weight:400;color:var(--muted);font-size:.75rem}"
    + ".snode.sn-idea .slbl{color:var(--muted)}";
  document.head.append(css);
})();
