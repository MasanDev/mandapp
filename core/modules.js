/* Mandapp modules: every part of the app (Shadow, Topic, Review, Words, the placement test, and later
   the teacher, idiom of the day …) registers itself here. The router, the tab bar and the home screen
   are built from this registry, so a new exercise is one new file in modules/ plus one <script> tag.
   See docs/MODULES.md for the full contract. */
(function () {
  "use strict";
  const list = [];
  const views = new Map();   // view id -> { module, title, tab, render, el, builtin }
  const M = {
    list,
    /* register({
         id: "idiom",                                   unique id
         tab: { label: "Idiom", icon: "成", order: 50 }, optional: own tab in the bottom bar
         views: [{ id: "idiom", title: "Idiom of the day", tab: "idiom", render(el, qs, ctx) {} }],
         home: { order: 20, render(el, ctx) {} },        optional: card on the Shadow start screen
         activities: [{ type: "idiom", label: "Learn an idiom", unit: "idioms" }],  counted per day, used by the weekly plan
         init(ctx) {}                                     optional: runs once when storage is ready
       }) */
    register(m) {
      if (!m || !m.id || list.some(x => x.id === m.id)) return;
      list.push(m);
      (m.views || []).forEach(v => views.set(v.id, Object.assign({ module: m, tab: v.tab || (m.tab ? m.id : null) }, v)));
      if (M._booted && m.init) Promise.resolve().then(() => m.init(M.ctx)).catch(e => console.warn(m.id, e));
      if (M._booted) M.buildTabs();
    },
    view: id => views.get(id),
    hasView: id => views.has(id),
    tabs() { return list.filter(m => m.tab).sort((a, b) => (a.tab.order || 0) - (b.tab.order || 0)); },
    homeCards() { return list.filter(m => m.home).sort((a, b) => (a.home.order || 0) - (b.home.order || 0)); },
    activityTypes() { return list.flatMap(m => (m.activities || []).map(a => Object.assign({ module: m.id }, a))); },
    // section element for a module view (created on first use for views that are not in index.html)
    section(id) {
      let el = document.getElementById("v-" + id);
      if (!el) { el = document.createElement("section"); el.className = "view"; el.id = "v-" + id; el.hidden = true; const host = document.querySelector(".app"); const banner = document.getElementById("banner"); (banner && banner.parentNode === host) ? host.append(el) : document.body.append(el); }
      return el;
    },
    buildTabs() {
      // line icons for the bottom bar (most users do not read Chinese, so no characters as icons); a module without one shows its tab.icon
      const P = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
      const TAB_ICONS = {
        hem: P('<path d="M3 11 12 4l9 7v9H3z"/><path d="M9 20v-6h6v6"/>'),
        skugga: P('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
        listen: P('<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>'),
        scenes: P('<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>'),
        ord: P('<rect x="4" y="5" width="13" height="15" rx="2"/><path d="M8 3h11a1 1 0 0 1 1 1v13"/>')
      };
      const bar = document.querySelector("nav.tabs .in"); if (!bar) return;
      bar.replaceChildren(...M.tabs().map(m => {
        const a = document.createElement("a"); a.href = "#" + (m.tab.view || m.id); a.dataset.v = m.id;
        const i = document.createElement("i"); const svg = TAB_ICONS[m.id]; if (svg) i.innerHTML = svg; else i.textContent = m.tab.icon || "·"; a.append(i, document.createTextNode(window.t ? t(m.tab.label) : m.tab.label));
        if (m.tab.badgeId) { const b = document.createElement("span"); b.className = "badge"; b.id = m.tab.badgeId; b.hidden = true; a.append(b); }
        return a;
      }));
      bar.parentNode.style.setProperty("--tabs", M.tabs().length);
    },
    async boot(ctx) {
      M.ctx = ctx; M._booted = true; M.buildTabs();
      for (const m of list) if (m.init) { try { await m.init(ctx); } catch (e) { console.warn("module init", m.id, e); } }
    }
  };

  /* ---------- activity log: what the learner did, per day (used for weekly goals) ---------- */
  const ACT_KEY = "mandapp-activity-v1";
  const A = {
    _cache: null,
    _load() { if (!this._cache) { try { this._cache = JSON.parse(localStorage.getItem(ACT_KEY) || "{}"); } catch { this._cache = {}; } } return this._cache; },
    day(t) { const d = new Date(t || Date.now()); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); },
    record(type, n) {
      const c = this._load(); const k = this.day(); c[k] = c[k] || {}; c[k][type] = (c[k][type] || 0) + (n == null ? 1 : n);
      const cut = Date.now() - 400 * 86400000; for (const d of Object.keys(c)) if (new Date(d).getTime() < cut) delete c[d];
      try { localStorage.setItem(ACT_KEY, JSON.stringify(c)); } catch { }
      window.dispatchEvent(new CustomEvent("activity", { detail: { type, n: n == null ? 1 : n } }));
    },
    // sum per type from date (inclusive, Date or ms) to now
    since(from) { const c = this._load(); const f = this.day(from); const out = {}; for (const [d, v] of Object.entries(c)) if (d >= f) for (const [k, n] of Object.entries(v)) out[k] = (out[k] || 0) + n; return out; },
    weekStart(t) { const d = new Date(t || Date.now()); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; },
    thisWeek() { return this.since(this.weekStart()); },
    all() { return this._load(); }
  };

  window.Mandapp = Object.assign(window.Mandapp || {}, { modules: M, activity: A });
})();
