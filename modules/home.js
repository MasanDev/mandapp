/* Customize Home (Mattias 2026-12-05): which cards the Home screen shows and in what order, how the category bars
   open, what a bar shows, and which exercises are in the weekly plan.
   Settings live in localStorage "mandapp-home-v1" (synced with the account like other mandapp- keys):
     { order: [module ids], hidden: [module ids], open: "closed"|"last"|"all", show: "count"|"time", off: [activity types] }
   Mandapp.home.get() returns the settings with defaults filled in; Mandapp.home.cards(list) orders and filters the
   modules' home cards. The view is #home-edit (linked at the bottom of Home). A module's home card can declare a label
   ({ home: { label: "Idiom of the day", … } }) for this list. */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  const KEY = "mandapp-home-v1";
  // Grammar this week now sits inside the Words bar, and Progress is a link next to "This week"
  const DEFAULTS = { order: [], hidden: ["grammar", "progress-link"], open: "last", show: "count", off: [] };
  const LABELS = { teacher: "Teacher note", placement: "Placement test", interests: "Interest suggestions", week: "This week", scenes: "Your scene", grammar: "Grammar this week", idiom: "Idiom of the day", "progress-link": "Progress" };
  let ctx = null;

  function get() {
    let s = null; try { s = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { }
    return Object.assign({}, DEFAULTS, s || {});
  }
  function set(patch) {
    const s = Object.assign(get(), patch);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { }
    window.dispatchEvent(new Event("mandapp-saved"));
    return s;
  }
  // all home cards in the learner's order (cards not in the saved order keep their module order, after the saved ones' neighbours)
  function ordered(list) {
    const s = get(); const pos = id => { const i = s.order.indexOf(id); return i < 0 ? null : i; };
    const known = list.filter(m => pos(m.id) != null).sort((a, b) => pos(a.id) - pos(b.id));
    const out = known.slice();
    // a new card (not yet in the saved order) goes in front of the first saved card that comes after it by default order
    list.filter(m => pos(m.id) == null).forEach(m => {
      const i = out.findIndex(x => (x.home.order || 0) > (m.home.order || 0) && known.includes(x));
      i < 0 ? out.push(m) : out.splice(i, 0, m);
    });
    return out;
  }
  const cards = list => { const hid = new Set(get().hidden); return ordered(list).filter(m => !hid.has(m.id)); };
  const label = m => t((m.home && m.home.label) || LABELS[m.id] || m.id);

  function view(el, qs, c) {
    ctx = c || ctx; const h = ctx.h; el.classList.add("stack");
    const s = get(); const list = ordered(Mandapp.modules.homeCards());
    const rerender = () => view(el, qs, c);
    const move = (i, d) => { const ids = list.map(m => m.id); const j = i + d; if (j < 0 || j >= ids.length) return; [ids[i], ids[j]] = [ids[j], ids[i]]; set({ order: ids }); rerender(); };
    const seg = (key, opts) => h("div", { class: "hcseg", role: "group" }, opts.map(([v, n]) => h("button", { type: "button", class: "chip" + (s[key] === v ? " on" : ""), "aria-pressed": String(s[key] === v),
      onclick: () => { set({ [key]: v }); if (key === "open" && Mandapp.week) Mandapp.week.reopen(); rerender(); } }, t(n))));
    const types = Mandapp.modules.activityTypes().filter(a => a.perMin || a.perDay);
    const off = new Set(s.off);
    const groups = Mandapp.week ? Mandapp.week.groups() : [];
    el.replaceChildren(
      h("div", { class: "row", style: "justify-content:space-between;align-items:center" }, h("a", { href: "#hem", class: "small" }, "‹ " + t("Home")),
        h("a", { class: "btn primary", href: "#hem", style: "text-decoration:none" }, t("Done"))),
      h("div", { class: "stack", style: "gap:6px" }, h("span", { class: "lbl" }, t("On your Home screen")), h("div", { class: "note" }, t("Turn cards on or off and move them up or down.")),
        h("div", { class: "hlist" }, list.map((m, i) => { const on = !s.hidden.includes(m.id);
          return h("div", { class: "hrow" },
            h("label", { style: "display:flex;gap:10px;align-items:center;flex:1;min-width:0" }, h("input", { type: "checkbox", checked: on || null, onchange: e => { set({ hidden: e.target.checked ? s.hidden.filter(x => x !== m.id) : s.hidden.concat(m.id) }); rerender(); } }), h("span", { class: on ? "" : "muted" }, label(m))),
            h("button", { class: "ib", type: "button", "aria-label": t("Move {x} up", { x: label(m) }), disabled: i === 0 || null, onclick: () => move(i, -1) }, "↑"),
            h("button", { class: "ib", type: "button", "aria-label": t("Move {x} down", { x: label(m) }), disabled: i === list.length - 1 || null, onclick: () => move(i, 1) }, "↓")); }))),
      h("div", { class: "stack", style: "gap:6px" }, h("span", { class: "lbl" }, t("When I open the app, the bars are")),
        seg("open", [["closed", "Closed"], ["last", "As I left them"], ["all", "All open"]]),
        h("span", { class: "lbl", style: "margin-top:8px" }, t("Each bar shows")),
        seg("show", [["count", "Done / total"], ["time", "Minutes left"]])),
      h("div", { class: "stack", style: "gap:6px" }, h("span", { class: "lbl" }, t("In my weekly plan")),
        h("div", { class: "note" }, t("Unticked exercises get no weekly target, and their time goes to the rest. Changing this makes a new plan for this week.")),
        h("div", { class: "card stack", style: "gap:10px" }, groups.map(G => {
          const its = types.filter(a => Mandapp.week.groupOf(a) === G.id); if (!its.length) return null;
          return h("div", { class: "stack", style: "gap:6px" }, h("b", null, t(G.label)),
            h("div", { class: "row", style: "flex-wrap:wrap;gap:6px" }, its.map(a => { const on = !off.has(a.type);
              return h("button", { type: "button", class: "chip" + (on ? " on" : ""), "aria-pressed": String(on), onclick: () => {
                const next = on ? s.off.concat(a.type) : s.off.filter(x => x !== a.type);
                if (types.every(x => next.includes(x.type))) { ctx.toast && ctx.toast(t("Keep at least one exercise")); return; }
                set({ off: next }); if (Mandapp.week) Mandapp.week.reset(); rerender(); } }, (on ? "✓ " : "") + t(a.label)); })));
        }))),
      h("button", { class: "btn ghost", type: "button", style: "align-self:center", onclick: () => { const had = get().off.length; try { localStorage.removeItem(KEY); } catch { } window.dispatchEvent(new Event("mandapp-saved")); if (had && Mandapp.week) Mandapp.week.reset(); if (Mandapp.week) Mandapp.week.reopen(); rerender(); } }, t("Reset to default")));
  }

  // link at the bottom of Home
  function homeLink(el, c) {
    el.append(c.h("a", { class: "btn ghost hcedit", href: "#home-edit" }, t("Customize Home")));
  }

  Mandapp.modules.register({
    id: "home-edit",
    views: [{ id: "home-edit", title: "Customize Home", tab: "hem", render: view }],
    init(c) { ctx = c; }
  });
  Mandapp.home = { get, set, cards, ordered, homeLink };

  const css = document.createElement("style");
  css.textContent = ".hbar{background:var(--surface);border:1px solid var(--line);border-radius:18px;overflow:hidden}"
    + ".hbhead{all:unset;box-sizing:border-box;width:100%;display:flex;gap:12px;align-items:center;padding:14px;cursor:pointer;min-height:64px}"
    + ".hbhead:focus-visible{outline:2px solid var(--accent);outline-offset:-2px;border-radius:18px}"
    + ".hbicon{width:40px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;flex:none;background:var(--sunk);color:var(--fg)}.hbicon svg{width:22px;height:22px}"
    + ".hbicon.g-skugga{background:var(--accent-soft);color:var(--accent)}.hbicon.g-listen{background:var(--seal-soft);color:var(--seal)}.hbicon.g-scenes{background:rgba(46,125,79,.14);color:#2E7D4F}.hbicon.g-ord{background:rgba(176,128,30,.16);color:#8A6212}"
    + ".hbmain{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}.hbtop{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.hbtop b{font-size:1rem}"
    + ".hbtop .cnt,.hbrowtop .cnt{font-size:.75rem;color:var(--muted);white-space:nowrap}"
    + ".hbmeter{display:block;height:6px;border-radius:3px;background:var(--sunk);overflow:hidden}.hbmeter.sm{height:4px}.hbmeter i{display:block;height:100%;background:var(--seal);border-radius:3px}.hbmeter i.ok{background:var(--ok,#2a8a4a)}"
    + ".hbmeter.sm i{background:var(--accent)}.hbmeter.sm i.ok{background:var(--ok,#2a8a4a)}"
    + ".hbchev{color:var(--muted);font-size:1.2rem;transition:transform .2s}.hbhead[aria-expanded=true] .hbchev{transform:rotate(90deg)}"
    + ".hbbody{border-top:1px solid var(--line);padding:4px 14px 12px 66px;display:flex;flex-direction:column}.hbbody[hidden]{display:none}"
    + ".hbrow{display:flex;flex-direction:column;gap:5px;padding:9px 0;border-bottom:1px solid var(--line);text-decoration:none;color:var(--fg)}"
    + ".hbrowtop{display:flex;justify-content:space-between;gap:8px;font-size:.92rem}"
    + ".hbgram{display:flex;flex-direction:column;gap:6px;padding-top:10px}.hbopen{padding-top:10px;align-self:flex-start}"
    + ".hcseg{display:flex;flex-wrap:wrap;gap:6px}.hcseg .chip{padding:8px 14px;min-height:36px}.hcedit{align-self:center;text-decoration:none}"
    + "@media (max-width:380px){.hbbody{padding-left:14px}}";
  document.head.append(css);

  I18N.add("zh", {
    "Customize Home": "自定义首页", "On your Home screen": "首页显示", "Turn cards on or off and move them up or down.": "打开或关闭卡片，并上下移动。",
    "When I open the app, the bars are": "打开应用时，分类栏", "Closed": "收起", "As I left them": "保持上次的样子", "All open": "全部展开",
    "Each bar shows": "每个分类栏显示", "Done / total": "完成 / 总数", "Minutes left": "剩余分钟", "In my weekly plan": "我的每周计划",
    "Unticked exercises get no weekly target, and their time goes to the rest. Changing this makes a new plan for this week.": "未勾选的练习没有每周目标，它们的时间分给其他练习。修改后会重新生成本周计划。",
    "Keep at least one exercise": "至少保留一个练习", "Reset to default": "恢复默认", "Move {x} up": "上移{x}", "Move {x} down": "下移{x}",
    "Teacher note": "老师留言", "Placement test": "分级测试", "Interest suggestions": "兴趣建议", "Your scene": "你的场景", "Idiom of the day": "每日成语"
  });
})();
