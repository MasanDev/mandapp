/* Interests: the learner picks topics from a fixed list (the same ids as bank_interests in the database and
   tools/bank/topics.py), and they steer which sentences, texts and scenes the learner gets.

   Why a fixed list and not free text: the shared sentences are tagged with these ids, the server can count learners per
   interest (aggregates only) to decide what to generate next, and nothing sensitive (health, religion, politics,
   sexuality) can end up as an interest. The optional free text ("anything more specific") stays in this browser and is
   only used in the learner's own prompts; it is never sent to the account.

   Stored in the profile:
     interestIds      confirmed interest ids, in the order picked
     interestSuggest  [{ id, by: "placement" | "teacher" | "app", date }] suggestions waiting for a yes/no on Home
     interestsAt      when the learner last changed them (ms)
     interests        the free text (old field, kept as "more specific")
   With an account the confirmed ids and open suggestions are mirrored to public.user_interests (RLS: own rows only).

   Mandapp.interests: LIST, ids(), names(lang?), has(id), set(ids), suggest(ids, by), accept(id), dismiss(id),
   suggestions(), fromText(text), match(item), order(items, share?), pick(items), summary(), promptLine(),
   picker(selected, onChange), settings(), sync(). */
(function () {
  "use strict";
  const t = (s, v) => window.t(s, v);
  // id, English, Chinese, one character for the chip. Keep in step with bank_interests (supabase/migrations) and topics.py.
  const LIST = [
    ["daily", "Daily life", "日常生活", "家"], ["food", "Food & cooking", "美食", "食"], ["travel", "Travel", "旅行", "旅"],
    ["transport", "Getting around", "交通", "车"], ["work", "Work & office", "工作", "工"], ["business", "Business", "商务", "商"],
    ["tech", "Tech & IT", "科技", "机"], ["study", "School & studying", "学习", "学"], ["sports", "Sports & fitness", "运动", "动"],
    ["football", "Football", "足球", "球"], ["music", "Music", "音乐", "乐"], ["film", "Film & TV", "影视", "影"],
    ["books", "Books & reading", "阅读", "书"], ["shopping", "Shopping", "购物", "买"], ["money", "Money", "理财", "钱"],
    ["family", "Family & friends", "家人朋友", "友"], ["social", "Social life", "社交", "聊"], ["nature", "Nature & weather", "自然天气", "山"],
    ["pets", "Pets & animals", "宠物", "猫"], ["culture", "Chinese culture", "中国文化", "茶"], ["games", "Games & hobbies", "游戏爱好", "棋"],
    ["city", "Living in China", "在中国生活", "城"], ["news", "News & society", "新闻社会", "报"], ["science", "Science & environment", "科学环境", "科"]
  ].map(([id, en, zh, g]) => ({ id, en, zh, g }));
  const BY_ID = new Map(LIST.map(x => [x.id, x]));
  const MAX = 8, SHARE = 0.6;
  // words in free text (English, Swedish, Chinese) that point to an interest: used to suggest, never to confirm
  const WORDS = {
    food: /food|cook|restaurant|eat|cuisine|mat|laga|kock|美食|做饭|吃|菜/i, travel: /travel|trip|holiday|vacation|tourism|resa|semester|旅行|旅游/i,
    transport: /metro|subway|taxi|train|bus\b|tunnelbana|tåg|交通|地铁/i, work: /\bwork|job|office|career|colleague|jobb|arbete|kontor|工作|上班/i,
    business: /business|econom|sales|client|customer|negotiat|trade|affär|ekonomi|kund|商务|生意|经济/i,
    tech: /tech|software|program|coding|comput|\bit\b|internet|app\b|teknik|dator|科技|电脑|编程/i, study: /school|study|universit|exam|class|skola|plugga|studera|学习|考试|大学/i,
    sports: /sport|gym|run|fitness|swim|basket|tennis|träning|löp|运动|健身|跑步/i, football: /football|soccer|fotboll|足球/i,
    music: /music|song|concert|guitar|piano|sing|musik|sjunga|音乐|唱歌/i, film: /film|movie|series|tv\b|cinema|drama|serie|电影|电视剧/i,
    books: /book|read|novel|literat|bok|läsa|roman|书|阅读|小说/i, shopping: /shop|buy|market|handla|köpa|购物|买东西/i,
    money: /money|finance|invest|bank|budget|pengar|ekonomi|理财|钱/i, family: /family|friend|kids|children|wife|husband|partner|familj|vän|barn|家人|朋友/i,
    social: /social|dating|party|chat|meet people|träffa|dejt|社交|聊天/i, nature: /nature|hiking|weather|outdoor|mountain|natur|vandr|väder|自然|爬山|天气/i,
    pets: /\bpets?\b|\bdogs?\b|\bcats?\b|animal|husdjur|hund|katt|宠物|猫|狗/i, culture: /culture|history|tea|festival|calligraph|kultur|historia|文化|历史|茶/i,
    games: /game|gaming|mahjong|chess|hobby|photograph|spel|hobby|游戏|麻将|爱好/i, city: /live in china|move to china|living in|beijing|shanghai|taiwan|bo i kina|flytta|在中国/i,
    news: /news|politic|society|nyheter|samhälle|新闻|社会/i, science: /science|space|climate|environment|research|vetenskap|klimat|miljö|科学|环境/i
  };
  let ctx = null;
  const P = () => (ctx ? ctx.profile() : (window.STATE && STATE.profile)) || {};
  const clean = a => [...new Set((Array.isArray(a) ? a : []).map(String).filter(id => BY_ID.has(id)))];
  const ids = () => clean(P().interestIds);
  const has = id => ids().includes(id);
  const label = (x, lang) => ((lang || (window.I18N && I18N.lang())) === "zh" ? x.zh : x.en);
  const names = lang => ids().map(id => label(BY_ID.get(id), lang));
  const suggestions = () => (Array.isArray(P().interestSuggest) ? P().interestSuggest : []).filter(s => s && BY_ID.has(s.id) && !has(s.id));

  async function save(patch, quiet) {
    const p = Object.assign({}, P(), patch, { interestsAt: Date.now() });
    if (ctx) await ctx.saveProfile(p); else if (window.Store) await Store.saveProfile(p);
    sync().catch(() => { });
    if (!quiet && ctx && ctx.refreshHome && /^#?(hem)?$/.test(location.hash.split("?")[0])) ctx.refreshHome();
    window.dispatchEvent(new CustomEvent("mandapp-interests"));
  }
  const set = list => { const v = clean(list).slice(0, MAX); return save({ interestIds: v, interestSuggest: suggestions().filter(s => !v.includes(s.id)) }); };
  // a suggestion only shows up when it is not already chosen or suggested; the learner says yes or no on Home
  function suggest(list, by) {
    const cur = suggestions(); const day = window.Mandapp && Mandapp.activity ? Mandapp.activity.day() : new Date().toISOString().slice(0, 10);
    const add = clean(list).filter(id => !has(id) && !cur.some(s => s.id === id) && !(P().interestNo || []).includes(id)).slice(0, 4);
    if (!add.length) return Promise.resolve([]);
    return save({ interestSuggest: cur.concat(add.map(id => ({ id, by: by || "app", date: day }))).slice(-6) }, true).then(() => add);
  }
  const accept = id => save({ interestIds: clean(ids().concat(id)).slice(0, MAX), interestSuggest: suggestions().filter(s => s.id !== id) });
  // a "no" is remembered so the same suggestion does not come back
  const dismiss = id => save({ interestSuggest: suggestions().filter(s => s.id !== id), interestNo: clean((P().interestNo || []).concat(id)) });
  const fromText = text => { const s = String(text || ""); return s ? LIST.filter(x => WORDS[x.id] && WORDS[x.id].test(s)).map(x => x.id) : []; };

  /* ---------- choosing content ---------- */
  // item.topics comes from the sentence tags (bank sentences); generated items have none and count as not matching
  const matcher = () => { const mine = new Set(ids()); return item => !!(mine.size && item && Array.isArray(item.topics) && item.topics.some(x => mine.has(x))); };
  const match = item => matcher()(item);
  // keeps the given order inside each group, but lets ~60 % of the places go to sentences on the learner's interests
  // (the rest stays mixed so the vocabulary does not narrow to a few topics)
  function order(items, share) {
    const a = Array.isArray(items) ? items : []; const m = matcher();
    const yes = [], no = []; for (const x of a) (m(x) ? yes : no).push(x);
    if (!yes.length || !no.length) return a.slice();
    const s = share == null ? SHARE : share, out = []; let i = 0, j = 0;
    while (i < yes.length || j < no.length) {
      const takeYes = j >= no.length || (i < yes.length && (out.length ? i / out.length < s : Math.random() < s));
      out.push(takeYes ? yes[i++] : no[j++]);
    }
    return out;
  }
  function pick(items) {
    const a = Array.isArray(items) ? items : []; if (!a.length) return null;
    const yes = a.filter(matcher()); const from = yes.length && Math.random() < SHARE ? yes : a;
    return from[Math.floor(Math.random() * from.length)];
  }
  // for prompts: the learner's own choice (their free text too, it is their own request in their own prompt)
  function summary() {
    const n = ids().map(id => BY_ID.get(id).en); const extra = String(P().interests || "").trim();
    return n.length ? n.join(", ") + (extra ? " (more specifically: " + extra + ")" : "") : extra;
  }
  const promptLine = () => { const s = summary(); return s ? " Where it fits, set things in the learner's interests (" + s + "), but vary: not every sentence about the same topic." : ""; };

  /* ---------- server mirror (public.user_interests) ---------- */
  const acct = () => window.Mandapp && Mandapp.account && Mandapp.account.enabled && Mandapp.account.signedIn() ? Mandapp.account : null;
  let syncing = null;
  function sync() {
    const A = acct(); if (!A) return Promise.resolve(false);
    if (syncing) return syncing.then(() => sync());
    const uid = A.userId(); const yes = ids(); const sug = suggestions().map(s => s.id);
    const rows = yes.map(id => ({ user_id: uid, interest_id: id, confirmed: true })).concat(sug.map(id => ({ user_id: uid, interest_id: id, confirmed: false })));
    const keep = rows.map(r => r.interest_id);
    syncing = (async () => {
      await A.rest("user_interests?user_id=eq." + uid + (keep.length ? "&interest_id=not.in.(" + keep.join(",") + ")" : ""), { method: "DELETE", headers: { prefer: "return=minimal" } });
      if (rows.length) await A.rest("user_interests?on_conflict=user_id,interest_id", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
      try { localStorage.setItem("mandapp-interests-synced", String(Date.now())); } catch { }
      return true;
    })().catch(e => { console.warn("interests sync", e); return false; }).finally(() => { syncing = null; });
    return syncing;
  }
  // on a new device: take the account's interests when this browser has never set any
  async function pull() {
    const A = acct(); if (!A || P().interestsAt) return;
    try {
      const rows = await A.rest("user_interests?select=interest_id,confirmed&order=created_at");
      if (!Array.isArray(rows) || !rows.length || P().interestsAt) return;
      const day = new Date().toISOString().slice(0, 10);
      await save({ interestIds: clean(rows.filter(r => r.confirmed).map(r => r.interest_id)), interestSuggest: clean(rows.filter(r => !r.confirmed).map(r => r.interest_id)).map(id => ({ id, by: "app", date: day })) }, true);
    } catch (e) { console.warn("interests pull", e); }
  }

  /* ---------- UI ---------- */
  // chips for the whole list; selected is a Set that the picker changes, onChange(set) after each tap
  function picker(selected, onChange) {
    const h = ctx.h; const box = h("div", { class: "row int-chips", role: "group", "aria-label": t("Interests") });
    const draw = () => box.replaceChildren(...LIST.map(x => {
      const on = selected.has(x.id);
      return h("button", { type: "button", class: "chip" + (on ? " on" : ""), "aria-pressed": on ? "true" : "false", onclick: () => {
        if (on) selected.delete(x.id); else { if (selected.size >= MAX) { ctx.toast(t("Pick at most {n}.", { n: MAX })); return; } selected.add(x.id); }
        draw(); if (onChange) onChange(selected);
      } }, h("span", { class: "int-g", "aria-hidden": "true" }, x.g), label(x));
    }));
    draw(); return box;
  }
  // used in Settings: chips save at once; the free text is saved with the Settings Save button (field id sInt)
  function settings() {
    const h = ctx.h; const sel = new Set(ids());
    return h("div", { class: "stack", style: "gap:6px" },
      h("label", { class: "lbl" }, t("Interests")),
      h("div", { class: "note" }, t("Sentences, texts and scene ideas lean towards these, with other topics mixed in.")),
      picker(sel, s => set([...s])),
      h("input", { type: "text", id: "sInt", value: P().interests || "", placeholder: t("Anything more specific? e.g. Italian cooking, Arsenal (optional, stays on this device)"), "aria-label": t("Anything more specific?") }));
  }
  function home(host, c) {
    const h = c.h; const sug = suggestions(); const p = P();
    if (sug.length) {
      const by = sug[0].by === "teacher" ? t("Your teacher suggests these interests:") : t("These interests might fit you:");
      host.append(h("div", { class: "card stack int-card" },
        h("b", null, by),
        h("div", { class: "note" }, t("They decide which sentences, texts and scenes you get. Say yes to the ones that fit.")),
        ...sug.map(s => { const x = BY_ID.get(s.id); return h("div", { class: "row", style: "justify-content:space-between;align-items:center" },
          h("span", null, h("span", { class: "int-g", "aria-hidden": "true" }, x.g), " ", label(x)),
          h("span", { class: "row", style: "gap:6px" },
            h("button", { class: "btn primary", type: "button", onclick: () => accept(s.id).then(() => c.refreshHome ? c.refreshHome() : host.remove()) }, t("Add")),
            h("button", { class: "btn ghost", type: "button", onclick: () => dismiss(s.id).then(() => c.refreshHome ? c.refreshHome() : host.remove()) }, t("No thanks")))); })));
      return;
    }
    // no interests yet: ask once the placement test is done (or skipped), and not again for a week after "Later"
    let later = 0; try { later = +localStorage.getItem("mandapp-interests-later") || 0; } catch { }
    if (ids().length || p.interestsAt || !p.placement || Date.now() - later < 7 * 864e5) return false;
    const sel = new Set(fromText([p.goals, p.interests].join(" ")));
    const go = h("button", { class: "btn primary", type: "button", onclick: () => set([...sel]).then(() => { c.toast(t("Saved")); c.refreshHome ? c.refreshHome() : host.remove(); }) }, t("Save"));
    host.append(h("div", { class: "card stack int-card" },
      h("b", null, t("What are you into?")),
      h("div", { class: "note" }, t("Pick a few topics. Your sentences, texts and scene ideas will lean towards them. You can change this any time under 我 › Settings.")),
      picker(sel, s => { go.disabled = !s.size; }),
      h("div", { class: "row" }, go, h("button", { class: "btn ghost", type: "button", onclick: () => { try { localStorage.setItem("mandapp-interests-later", String(Date.now())); } catch { } host.remove(); } }, t("Later")))));
    go.disabled = !sel.size;
  }

  Mandapp.modules.register({
    id: "interests",
    home: { order: 0.7, render: home },
    init(c) {
      ctx = c;
      const css = document.createElement("style");
      css.textContent = `.int-chips{flex-wrap:wrap;gap:6px}.int-chips .chip{display:inline-flex;align-items:center;gap:6px}
.int-g{font-family:"Noto Serif SC",serif;font-weight:600;opacity:.75}.int-chips .chip.on .int-g{opacity:1}`;
      document.head.append(css);
      // the old free-text field: turn what it says into suggestions once (the learner confirms them on Home)
      const p = P(); if (!p.interestsAt && !ids().length && p.interests) suggest(fromText(p.interests), "app");
      pull();
      window.addEventListener("mandapp-account", e => { if (e.detail && e.detail.signedIn) { pull().then(() => sync()); } });
      if (Mandapp.teacherTools) {
        Mandapp.teacherTools.register({ name: "suggest_interests", status: "Suggesting interests…",
          description: "Suggest up to 3 interests from the fixed list for the learner to confirm on the Home screen (nothing changes until they say yes). Use it when the learner mentions a hobby, job or plan that fits one. Interests steer which sentences, texts and scenes they get. Never guess sensitive things (health, religion, politics); those are not on the list anyway. Already chosen: get_learner → interestIds.",
          input_schema: { type: "object", properties: { ids: { type: "array", items: { type: "string", enum: LIST.map(x => x.id) }, maxItems: 3 } }, required: ["ids"], additionalProperties: false },
          run: async i => { const added = await suggest((i && i.ids) || [], "teacher"); return added.length ? { suggested: added.map(id => BY_ID.get(id).en), note: "The learner sees them on Home and says yes or no." } : { suggested: [], note: "Already chosen, already suggested or declined before." }; } });
      }
    }
  });
  window.Mandapp.interests = { LIST, ids, names, has, set, suggest, accept, dismiss, suggestions, fromText, match, order, pick, summary, promptLine, picker: (s, f) => picker(s, f), settings, sync, label: id => BY_ID.has(id) ? label(BY_ID.get(id)) : id };

  I18N.add("zh", {
    "Interests": "兴趣", "Pick at most {n}.": "最多选 {n} 个。",
    "Sentences, texts and scene ideas lean towards these, with other topics mixed in.": "句子、文章和场景建议会偏向这些话题，也会混入其他话题。",
    "Anything more specific? e.g. Italian cooking, Arsenal (optional, stays on this device)": "更具体一点？如：意大利菜、阿森纳（可选，只保存在这台设备上）", "Anything more specific?": "更具体一点？",
    "Your teacher suggests these interests:": "老师建议的兴趣：", "These interests might fit you:": "这些兴趣可能适合你：",
    "They decide which sentences, texts and scenes you get. Say yes to the ones that fit.": "它们决定你会收到哪些句子、文章和场景。合适的就选“添加”。",
    "Add": "添加", "No thanks": "不用了", "What are you into?": "你对什么感兴趣？", "Save": "保存", "Later": "以后再说", "Saved": "已保存",
    "Pick a few topics. Your sentences, texts and scene ideas will lean towards them. You can change this any time under 我 › Settings.": "选几个话题。你的句子、文章和场景建议会偏向它们。随时可以在“我 › 设置”里修改。",
    "Daily life": "日常生活", "Food & cooking": "美食", "Travel": "旅行", "Getting around": "交通", "Work & office": "工作", "Business": "商务", "Tech & IT": "科技",
    "School & studying": "学习", "Sports & fitness": "运动", "Football": "足球", "Music": "音乐", "Film & TV": "影视", "Books & reading": "阅读", "Shopping": "购物",
    "Money": "理财", "Family & friends": "家人朋友", "Social life": "社交", "Nature & weather": "自然天气", "Pets & animals": "宠物", "Chinese culture": "中国文化",
    "Games & hobbies": "游戏爱好", "Living in China": "在中国生活", "News & society": "新闻社会", "Science & environment": "科学环境"
  });
})();
