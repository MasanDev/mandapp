/* Sync of the learner's own data to the account (Supabase table user_data, supabase/migrations/20261205170000_user_sync.sql).
   Only active when core/config.js names a backend and the learner is signed in; the personal copy without a backend works
   exactly as before.

   What is synced, one document per row:
     w:<id>              a word in the word bank with its review card (FSRS). Newest edit wins (w.updated).
     profile             the profile (level, placement, goals, week…), without the free-text interests (stays on the device).
     log:<day>:<device>  one day of the review log. Each device writes its own row with everything it knows for that day;
                         reading merges all rows (entries are only ever added), so two devices never overwrite each other.
     act:<device>        this device's own activity counters (week goals). The app shows the sum over all devices.
     si:<id>             a phrase in the Shadow library: own phrases and sentences the learner has met (not the starter
                         phrases, not unseen sentences, never the audio).
     sk:<name>           Shadow/Listen stores: lsrs (Listen first schedule), listen (ear stats), shhist, pfocus.
     kv:<name>           exercise stores: grammar, scenes, stories, rewrite, fluency.
     ls:<name>           settings in localStorage (theme, pinyin, first language, teacher notes and chat, idioms, …).
   Never synced: API keys and tokens, the sign-in session, recordings and other audio, cached voices, the dictionary, the
   sentence bank, UI state of one device (open tab, selected phrase).

   How: the app is read as a set of documents and each is hashed. A document whose hash differs from the last synced one
   has changed here and is pushed; a document that is gone is pushed as deleted. sync_push keeps the newest version per
   document (by the time the change was made). sync_pull returns what other devices changed since the last pull.
   When both sides changed the same document, the newer change wins.

   When: a pull before the app reads its storage (initStorage and skugga.js wait for Mandapp.sync.ready, at most a few
   seconds), right after signing in, and when the app comes back to the foreground. A push a few seconds after changes,
   every minute while open, when the app goes to the background and before signing out. If a pull brings changes to data
   that a running exercise holds in memory, the page reloads once (only when coming back to the app or after signing in).

   Mandapp.sync: enabled, ready (promise), attach(hooks), now({ pull }), flush(), status(), lastSync(). */
(function () {
  "use strict";
  const A = () => window.Mandapp && Mandapp.account;
  const enabled = !!(A() && A().enabled);
  const C = window.MANDAPP_CONFIG || {};
  const URL0 = String(C.supabaseUrl || "").replace(/\/+$/, ""), ANON = C.supabaseAnonKey || "";
  const META_KEY = "sync-meta-v1";
  const STARTUP_WAIT = 4000, BATCH_ROWS = 300, BATCH_BYTES = 1500000, MAX_DOC = 800000;
  const SK_KEYS = ["lsrs", "listen", "shhist", "pfocus"];
  const KV_KEYS = ["grammar-v1", "scenes-v1", "stories-v1", "write-v1", "fluency-v1"];
  const LS_PREFIX = /^(mandapp-|shadow-|ls-|story-|fluency-|studio-|practice-|scenes-|grammar-)/;
  // secrets, the session, per-device state, caches and migration flags stay on the device
  const LS_SECRET = /(key|token|secret|password|session|cred)/i;
  const LS_SKIP = new Set(["mandapp-activity-v1", "mandapp-local-v1", "mandapp-signin-email", "mandapp-dev", "mandapp-calls", "mandapp-no-analytics",
    "mandapp-azure-region", "mandapp-azure-voices", "mandapp-qwen-region", "mandapp-qwen-workspace", "mandapp-qwen-voice-model", "mandapp-text-provider",
    "mandapp-voice-provider", "mandapp-model-base", "mandapp-cleaned", "mandapp-to-studio", "mandapp-studio-import", "mandapp-testinspelningar",
    "studio-gh-repo", "studio-cur", "studio-syl", "studio-acc", "shadow-tab2", "practice-seg", "mandapp-sync-log"]);
  const lsSynced = k => LS_PREFIX.test(k) && !LS_SECRET.test(k) && !LS_SKIP.has(k) && !/^mandapp-(fb-|tester-|sync-)/.test(k);

  /* ---------- small helpers ---------- */
  function hash(s) {   // cyrb53: fast 53-bit string hash, plus the length
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + "." + s.length.toString(36);
  }
  const isBin = v => (typeof Blob !== "undefined" && v instanceof Blob) || v instanceof ArrayBuffer || ArrayBuffer.isView(v);
  // JSON without audio (Blob/ArrayBuffer properties are left out)
  const json = v => JSON.stringify(v, (k, x) => (isBin(x) ? undefined : x));
  // put the device's own audio back into a document that came from the server (which never has audio)
  function keepBin(remote, local) {
    if (!remote || !local || typeof remote !== "object" || typeof local !== "object") return remote;
    for (const k of Object.keys(local)) {
      const lv = local[k];
      if (isBin(lv)) { if (remote[k] == null) remote[k] = lv; }
      else if (lv && typeof lv === "object" && remote[k] && typeof remote[k] === "object") keepBin(remote[k], lv);
    }
    return remote;
  }
  const day = () => new Date().toISOString().slice(0, 10);

  /* ---------- IndexedDB: the app's two databases (same schema as index.html and skugga.js) ---------- */
  const dbs = {};
  function openDb(name) {
    if (dbs[name]) return dbs[name];
    return dbs[name] = new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (name === "mandapp-studio") { d.createObjectStore("items", { keyPath: "id" }); const a = d.createObjectStore("attempts", { keyPath: "id" }); a.createIndex("item", "itemId"); d.createObjectStore("kv"); }
        else d.createObjectStore("kv");
      };
      r.onsuccess = () => res(r.result); r.onerror = () => { dbs[name] = null; rej(r.error); };
    });
  }
  async function idb(name, store, mode, fn) {
    const d = await openDb(name);
    return new Promise((res, rej) => { const t = d.transaction(store, mode); const s = t.objectStore(store); const out = fn(s); t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out); t.onerror = () => rej(t.error); });
  }
  const mainGet = k => idb("mandapp", "kv", "readonly", s => s.get(k));
  const mainSet = (k, v) => idb("mandapp", "kv", "readwrite", s => s.put(v, k));
  const stGet = (store, k) => idb("mandapp-studio", store, "readonly", s => s.get(k));
  const stAll = store => idb("mandapp-studio", store, "readonly", s => s.getAll());
  const stPut = (store, v, k) => idb("mandapp-studio", store, "readwrite", s => (k === undefined ? s.put(v) : s.put(v, k)));
  const stDel = (store, k) => idb("mandapp-studio", store, "readwrite", s => s.delete(k));
  const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } };

  /* ---------- the main store (words, profile, log): live in the app once it has started, else the raw IndexedDB copy ---------- */
  let hooks = null, attachRes; const attached = new Promise(r => { attachRes = r; });
  async function mainData() {
    if (hooks) return hooks.main();
    const o = (await mainGet("data-v1")) || {};
    return { words: new Map(Object.entries(o.words || {})), profile: o.profile || null, logs: o.log || {} };
  }
  async function mainApply(ch) {
    if (hooks) return hooks.applyMain(ch);
    const o = (await mainGet("data-v1")) || {};
    o.words = o.words || {}; o.log = o.log || {};
    for (const [id, w] of Object.entries(ch.words || {})) { if (w) o.words[id] = w; else delete o.words[id]; }
    if (ch.profile) o.profile = ch.profile;
    Object.assign(o.log, ch.logs || {});
    await mainSet("data-v1", o);
  }

  /* ---------- meta: what was last synced ---------- */
  let META = null;
  const freshMeta = user => ({ user, device: "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), rev: 0, hashes: {}, ts: {}, actOthers: {}, at: 0 });
  async function loadMeta() { if (!META) { try { META = (await mainGet(META_KEY)) || null; } catch { META = null; } } return META; }
  const saveMeta = () => mainSet(META_KEY, META).catch(e => console.warn("sync meta", e));

  /* ---------- reading the app as documents ---------- */
  const isOwnDevKey = k => /^(log:[^:]+|act):/.test(k);   // per-device keys
  const devOf = k => k.slice(k.lastIndexOf(":") + 1);
  function addDoc(m, key, value, ts) {
    const s = json(value); if (s === undefined) return;
    if (s.length > MAX_DOC) { console.warn("sync: skipped (too large)", key, s.length); return; }
    m.set(key, { v: JSON.parse(s), s, h: hash(s), ts: ts || 0 });
  }
  function sumAct(list) {
    const out = {};
    for (const a of list) for (const [d, v] of Object.entries(a || {})) { out[d] = out[d] || {}; for (const [k, n] of Object.entries(v || {})) out[d][k] = (out[d][k] || 0) + (+n || 0); }
    return out;
  }
  function ownAct(local) {   // this device's counters = what is shown − what other devices contributed
    const others = sumAct(Object.values(META.actOthers || {})), own = {};
    for (const [d, v] of Object.entries(local || {})) for (const [k, n] of Object.entries(v || {})) {
      const x = Math.max(0, (+n || 0) - ((others[d] && others[d][k]) || 0)); if (x) { own[d] = own[d] || {}; own[d][k] = Math.round(x * 1000) / 1000; }
    }
    return own;
  }
  const actLocal = () => { try { return JSON.parse(lsGet("mandapp-activity-v1") || "{}"); } catch { return {}; } };
  async function snapshot() {
    const m = new Map(), dev = META.device;
    const main = await mainData();
    for (const [id, w] of main.words) if (w && w.hanzi) addDoc(m, "w:" + id, w, w.updated || w.added || 0);
    if (main.profile) { const p = Object.assign({}, main.profile); delete p.interests; addDoc(m, "profile", p); }
    for (const [d, doc] of Object.entries(main.logs || {})) if (doc && (doc.entries || []).length) addDoc(m, "log:" + d + ":" + dev, { entries: doc.entries });
    const act = ownAct(actLocal()); if (Object.keys(act).length) addDoc(m, "act:" + dev, act);
    try {
      for (const it of await stAll("items")) {
        if (!it || !it.id || it.source === "start" || (it.source === "bank" && !it.seen)) continue;
        addDoc(m, "si:" + it.id, it);   // items have no edit time: the time the change is noticed counts
      }
      for (const k of SK_KEYS) { const v = await stGet("kv", k); if (v != null) addDoc(m, "sk:" + k, v); }
    } catch (e) { console.warn("sync: studio", e); }
    for (const k of KV_KEYS) { try { const v = await mainGet(k); if (v != null) addDoc(m, "kv:" + k, v); } catch { } }
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && lsSynced(k)) addDoc(m, "ls:" + k, localStorage.getItem(k)); } } catch { }
    return m;
  }

  /* ---------- server calls (PostgREST RPC with the learner's token) ---------- */
  async function rpc(name, args, keepalive) {
    const tok = await A().token(); if (!tok) throw { code: "signin" };
    let r; try {
      r = await fetch(URL0 + "/rest/v1/rpc/" + name, { method: "POST", keepalive: !!keepalive, headers: { apikey: ANON, authorization: "Bearer " + tok, "content-type": "application/json" }, body: JSON.stringify(args) });
    } catch { throw { code: "network" }; }
    if (!r.ok) { let j = null; try { j = await r.json(); } catch { } throw { code: r.status === 401 ? "signin" : "server", status: r.status, detail: (j && (j.message || j.hint)) || "" }; }
    return r.json();
  }

  /* ---------- a user change on this browser: the previous learner's data leaves the device (it is on their account) ---------- */
  async function clearLearner() {
    await mainSet("data-v1", {}).catch(() => { });
    for (const k of KV_KEYS) await idb("mandapp", "kv", "readwrite", s => s.delete(k)).catch(() => { });
    try {
      const items = await stAll("items"); for (const it of items) if (it.source !== "bank" || it.seen) { if (it.source === "bank") { delete it.seen; await stPut("items", it); } else await stDel("items", it.id); }
      await idb("mandapp-studio", "attempts", "readwrite", s => s.clear());
      for (const k of SK_KEYS.concat(["tests"])) await stDel("kv", k);
    } catch { }
    const del = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && (lsSynced(k) || k === "mandapp-activity-v1")) del.push(k); } } catch { }
    del.forEach(k => lsSet(k, null));
  }

  /* ---------- one sync round ---------- */
  let chain = Promise.resolve(), state = "idle", lastErr = null, readyDone = false, booted = false;
  function run(opts) { const p = chain.then(() => round(opts || {})); chain = p.catch(() => { }); return p; }
  async function round(opts) {
    if (!enabled || !A().signedIn()) return { skipped: true };
    const uid = A().userId(); if (!uid) return { skipped: true };
    state = "syncing"; lastErr = null;
    try {
      await loadMeta();
      let first = false;
      if (!META || META.user !== uid) {
        if (META && META.user) await clearLearner();
        META = freshMeta(uid); first = true; await saveMeta();
      }
      let snap = await snapshot();
      const out = { pulled: 0, pushed: 0, reload: false };
      if (opts.pull !== false || first) {
        const ch = { words: {}, profile: null, logs: {}, items: {}, sk: {}, kv: {}, ls: {}, act: false };
        const logAdd = {}, ownBefore = ownAct(actLocal());   // this device's own counters, before other devices' change
        let more = true, guard = 0;
        while (more && guard++ < 200) {
          const res = await rpc("sync_pull", { p_since: META.rev, p_device: META.device, p_limit: 1000 });
          for (const row of res.rows || []) {
            const k = row.key;
            if (isOwnDevKey(k)) {
              if (devOf(k) === META.device) continue;
              if (k.startsWith("act:")) { if (row.deleted) delete META.actOthers[devOf(k)]; else META.actOthers[devOf(k)] = row.value || {}; ch.act = true; out.pulled++; }
              else if (!row.deleted && row.value && Array.isArray(row.value.entries)) { const d = k.split(":")[1]; (logAdd[d] = logAdd[d] || []).push(...row.value.entries); out.pulled++; }
              continue;
            }
            const rs = row.deleted ? null : JSON.stringify(row.value);
            const rh = row.deleted ? "DEL" : hash(rs);
            const loc = snap.get(k), lh = loc ? loc.h : "DEL", base = META.hashes[k];
            if (rh === lh) { META.hashes[k] = rh; META.ts[k] = row.ts; continue; }
            const changedHere = base === undefined ? !!loc : lh !== base;
            const localTs = loc ? (loc.ts || META.ts[k] || (base === undefined ? 1 : Date.now())) : (META.ts[k] || Date.now());
            if (changedHere && localTs > row.ts) continue;   // ours is newer: it is pushed below
            const val = row.deleted ? null : row.value;
            const [kind, ...rest] = k.split(":"), name = rest.join(":");
            if (kind === "w") ch.words[name] = val;
            else if (kind === "profile") { const p = Object.assign({}, val || {}), cur = (await mainData()).profile; if (cur && cur.interests != null) p.interests = cur.interests; ch.profile = p; }
            else if (kind === "si") ch.items[name] = val;
            else if (kind === "sk") ch.sk[name] = val;
            else if (kind === "kv") ch.kv[name] = val;
            else if (kind === "ls") ch.ls[name] = val;
            else continue;
            META.hashes[k] = rh; META.ts[k] = row.ts; out.pulled++;
          }
          META.rev = Math.max(META.rev || 0, +res.rev || 0); more = !!res.more;
        }
        // merge log days: entries are only ever added, so the union is the truth
        if (Object.keys(logAdd).length) {
          const main = await mainData();
          for (const [d, add] of Object.entries(logAdd)) {
            const cur = (main.logs[d] && main.logs[d].entries) || [], seen = new Set(cur.map(e => JSON.stringify(e))), merged = cur.slice();
            for (const e of add) { const s = JSON.stringify(e); if (!seen.has(s)) { seen.add(s); merged.push(e); } }
            if (merged.length !== cur.length) { merged.sort((a, b) => (a.t || 0) - (b.t || 0)); ch.logs[d] = { entries: merged }; }
          }
        }
        out.reload = await commit(ch, ownBefore);
        if (out.pulled) snap = await snapshot();
      }
      // push what changed here
      const rows = [], now = Date.now();
      for (const [k, d] of snap) {
        if (META.hashes[k] === d.h) continue;
        const ts = d.ts || (first && META.hashes[k] === undefined ? 1 : now);
        rows.push({ row: { key: k, value: d.v, ts }, h: d.h, size: d.s.length });
      }
      for (const k of Object.keys(META.hashes)) if (!snap.has(k) && META.hashes[k] !== "DEL" && !isOwnDevKey(k)) rows.push({ row: { key: k, deleted: true, ts: now }, h: "DEL", size: 50 });
      for (let i = 0; i < rows.length;) {
        const batch = []; let bytes = 0;
        while (i < rows.length && batch.length < BATCH_ROWS && (bytes + rows[i].size < BATCH_BYTES || !batch.length)) { bytes += rows[i].size; batch.push(rows[i++]); }
        const res = await rpc("sync_push", { p_device: META.device, p_rows: batch.map(b => b.row) }, opts.keepalive && bytes < 60000);
        const stale = new Set(res.stale || []);
        for (const b of batch) if (!stale.has(b.row.key)) { META.hashes[b.row.key] = b.h; META.ts[b.row.key] = b.row.ts; out.pushed++; }
      }
      // the server keeps no tombstone hashes for ever on this side
      for (const [k, h] of Object.entries(META.hashes)) if (h === "DEL" && !snap.has(k)) { delete META.hashes[k]; delete META.ts[k]; }
      META.at = Date.now(); await saveMeta();
      state = "idle";
      if (out.pulled || out.pushed) window.dispatchEvent(new CustomEvent("mandapp-sync", { detail: out }));
      return out;
    } catch (e) {
      state = "error"; lastErr = e; console.warn("sync", e);
      throw e;
    }
  }

  // write what came from the server; returns true when a running exercise holds some of it in memory (page reload needed)
  async function commit(ch, ownBefore) {
    let heavy = false;
    const words = Object.keys(ch.words).length, logs = Object.keys(ch.logs).length;
    if (words || logs || ch.profile) {
      // once the app may have read its storage, write through the app itself
      if (readyDone && !hooks) await attached;
      await mainApply({ words: ch.words, profile: ch.profile, logs: ch.logs });
    }
    for (const [id, v] of Object.entries(ch.items)) {
      heavy = true;
      if (!v) { await stDel("items", id).catch(() => { }); continue; }
      const cur = await stGet("items", id).catch(() => null);
      await stPut("items", keepBin(v, cur)).catch(e => console.warn("sync item", e));
    }
    for (const [k, v] of Object.entries(ch.sk)) { heavy = true; if (v == null) await stDel("kv", k).catch(() => { }); else await stPut("kv", v, k).catch(() => { }); }
    for (const [k, v] of Object.entries(ch.kv)) {
      heavy = true;
      if (v == null) await idb("mandapp", "kv", "readwrite", s => s.delete(k)).catch(() => { });
      else { const cur = await mainGet(k).catch(() => null); await mainSet(k, keepBin(v, cur)).catch(() => { }); }
    }
    for (const [k, v] of Object.entries(ch.ls)) lsSet(k, v == null ? null : String(v));
    if (ch.act) {
      // shown counters = this device's own + every other device's
      lsSet("mandapp-activity-v1", JSON.stringify(sumAct([ownBefore, ...Object.values(META.actOthers)])));
      if (window.Mandapp && Mandapp.activity) Mandapp.activity._cache = null;
    }
    return heavy && booted;
  }

  /* ---------- startup, sign-in, foreground/background ---------- */
  let readyRes; const ready = new Promise(r => { readyRes = r; });
  function markReady() { if (!readyDone) { readyDone = true; readyRes(); } }
  const reload = () => { try { location.reload(); } catch { } };
  async function startup() {
    if (!enabled || !A().signedIn()) { markReady(); return; }
    setTimeout(markReady, STARTUP_WAIT);
    try { const r = await run({ pull: true }); markReady(); if (r && r.reload) reload(); }
    catch { markReady(); }
  }

  let pushTimer = null, hiddenAt = 0;
  function soon(ms) { clearTimeout(pushTimer); pushTimer = setTimeout(() => { if (A().signedIn()) run({ pull: false }).catch(() => { }); }, ms == null ? 4000 : ms); }
  function flush() {
    if (!enabled || !A().signedIn()) return Promise.resolve();
    clearTimeout(pushTimer);
    return Promise.race([run({ pull: false }).catch(() => { }), new Promise(r => setTimeout(r, 5000))]);
  }
  if (enabled) {
    let wasIn = A().signedIn();
    window.addEventListener("mandapp-account", e => {
      const isIn = !!(e.detail && e.detail.signedIn);
      if (isIn && !wasIn) run({ pull: true }).then(r => { if (r && r.pulled && booted) reload(); }).catch(() => { });
      wasIn = isIn;
    });
    document.addEventListener("visibilitychange", () => {
      if (!A().signedIn()) return;
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); clearTimeout(pushTimer); run({ pull: false, keepalive: true }).catch(() => { }); }
      else if (hiddenAt && Date.now() - hiddenAt > 20000) run({ pull: true }).then(r => { if (r && r.reload) reload(); }).catch(() => { });
    });
    setInterval(() => { if (document.visibilityState === "visible" && A().signedIn()) run({ pull: false }).catch(() => { }); }, 60000);
    // a change in the app → push a few seconds later
    window.addEventListener("activity", () => soon());
    window.addEventListener("mandapp-saved", () => soon());
    startup();
  } else markReady();

  window.Mandapp = Object.assign(window.Mandapp || {}, { sync: {
    enabled, ready,
    // index.html calls this once its storage is loaded: from then on words, profile and log are read and written in the app
    attach(h) { hooks = h; booted = true; attachRes(); },
    now: opts => run(opts || { pull: true }),
    // the account was deleted: what is on this device is no longer tied to an account (a new account starts from it)
    forget: () => { META = null; return idb("mandapp", "kv", "readwrite", s => s.delete(META_KEY)).catch(() => { }); },
    soon, flush,
    status: () => ({ state, error: lastErr, at: META ? META.at : 0, device: META ? META.device : "" }),
    _test: { hash, json, keepBin, lsSynced, sumAct }
  } });
})();
