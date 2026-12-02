/* Pinyin above every character (ruby), one syllable per character, coloured by tone.

   Ruby.text(zh, pinyin?, opts?) → <span class="rbl"> with one <span class="rc"> (pinyin .rt over character .rb) per Chinese character.
     pinyin   optional: tone numbers or tone marks. It is used when it has exactly one syllable per character;
              otherwise the syllables come from the dictionary (CC-CEDICT, word by word, then character by character).
     opts.mode    "show" | "tap" to fix the mode for this text; default the learner's setting (Ruby.mode()).
     opts.onWord  (word, text, segEl) => {} makes the words tappable (e.g. openWordSheet). Needs the dictionary for word breaks.
     opts.target  a word to highlight (class "target").
     opts.tones   pronounced tones per syllable (tone sandhi); a different one is shown as a small →n.
     opts.cls     extra classes for the wrapper.

   Modes (Settings › Pinyin above characters, localStorage "mandapp-pinyin"):
     auto (default)  "show" below HSK 3, "tap" from HSK 3 (Mandapp.level)
     show            pinyin over every character
     tap             the pinyin row keeps its space but is invisible; tap a character to show the pinyin of the whole text.
   Tapping a character whose syllable is hidden shows the pinyin of every character in that text (whatever hides it: the mode or a parent such as the Shadow
   player's text setting). Tapping it again opens the word when the text has onWord, otherwise hides them again.
   Revealed syllables stay until the text is drawn again. */
(function () {
  "use strict";
  const KEY = "mandapp-pinyin";
  const tr = (s, v) => (window.t ? window.t(s, v) : s);
  const PREFS = ["auto", "show", "tap"];
  const isHan = c => /[㐀-鿿豈-﫿]/.test(c);
  const REVEAL = "mandapp-pinyin-reveal";   // "sentence" (default) | "char"
  const revealPref = () => { try { return localStorage.getItem(REVEAL) === "char" ? "char" : "sentence"; } catch { return "sentence"; } };
  const pref = () => { try { const v = localStorage.getItem(KEY); return PREFS.includes(v) ? v : "auto"; } catch { return "auto"; } };
  function mode() {
    const p = pref(); if (p !== "auto") return p;
    let band = 4; try { band = window.Mandapp && Mandapp.level ? Mandapp.level.get().band : 4; } catch { }
    return band >= 3 ? "tap" : "show";
  }
  function setPref(v) {
    try { localStorage.setItem(KEY, PREFS.includes(v) ? v : "auto"); } catch { }
    const m = mode(); document.querySelectorAll(".rbl:not([data-fixed])").forEach(el => { el.dataset.py = m; });
  }
  const parse = p => { try { return p && window.MA ? MA.parsePinyin(String(p)) : []; } catch { return []; } };
  const toSyl = s => ({ t: MA.marked(s.syl, s.tone), tone: s.tone });
  // the dictionary lives in the main app (index.html); global lexical names are reachable from here at call time
  const dictReady = () => { try { return typeof DICT !== "undefined" && DICT.ready && typeof segment === "function"; } catch { return false; } };

  // one syllable (or null) per Chinese character, or null when the dictionary is needed and not loaded yet
  function syllables(zh, pinyin) {
    const hans = [...zh].filter(isHan);
    if (pinyin) { const s = parse(pinyin); if (s.length === hans.length) return s.map(toSyl); }
    if (!hans.length) return [];
    if (!dictReady()) return null;
    const out = [];
    for (const seg of segment(zh)) {
      const cs = [...seg.t].filter(isHan); if (!cs.length) continue;
      const e = seg.w ? bestEntry(seg.t) : null; const ps = e ? parse(e.p) : [];
      if (ps.length === cs.length) { out.push(...ps.map(toSyl)); continue; }
      for (const c of cs) { const ec = bestEntry(c); const pc = ec ? parse(ec.p) : []; out.push(pc.length === 1 ? toSyl(pc[0]) : null); }
    }
    return out;
  }

  function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

  function text(zh, pinyin, opts) {
    zh = String(zh || ""); opts = opts || {};
    const wrap = el("span", "rbl zh" + (opts.cls ? " " + opts.cls : ""));
    wrap.lang = "zh-CN"; wrap.setAttribute("data-noi18n", "");
    if (opts.mode) { wrap.dataset.py = opts.mode; wrap.dataset.fixed = ""; } else wrap.dataset.py = mode();
    const S = syllables(zh, pinyin);
    let k = 0;
    const ruby = c => {
      const s = S ? S[k] : null; const pt = opts.tones ? opts.tones[k] : null; k++;
      // inline-flex column, pinyin over character, aligned at the bottom:
      // unlike native <ruby>, the box is always as wide as the wider of the two, so syllables never run together
      const r = el("span", "rc rh");   // rh = a Chinese character
      const rt = el("span", "rt");
      if (s) {
        rt.className = "rt t" + s.tone; rt.textContent = s.t;
        if (pt && pt !== s.tone) { const sup = el("sup", "t" + pt, "→" + pt); sup.title = tr("pronounced with tone {n}", { n: pt }); rt.append(sup); }
      } else { r.classList.add("nopy"); rt.textContent = " "; }
      r.append(rt, el("span", "rb", c)); return r;
    };
    // punctuation and other text get the same box with an empty pinyin row, so everything sits on one baseline;
    // whitespace stays plain text so lines can break there
    const box = str => { const r = el("span", "rc nopy"); r.append(el("span", "rt", "\u00a0"), el("span", "rb", str)); return r; };
    // closing punctuation (。，！？ …) never starts a line: it is kept together with the character or word before it
    const CLOSE = /^[。，、！？；：.,!?;:…）)」』”’》〉】]/;
    const glue = (host, b, str) => {
      const prev = host.lastChild;
      if (!CLOSE.test(str) || !prev || prev.nodeType !== 1) { host.append(b); return; }
      const g = prev.classList.contains("rnb") ? prev : el("span", "rnb");
      if (g !== prev) { host.replaceChild(g, prev); g.append(prev); }
      g.append(b);
    };
    const run = (host, str) => {
      let plain = "";
      const flush = () => { if (!plain) return; plain.split(/(\s+)/).forEach(x => { if (!x) return; if (/^\s+$/.test(x)) host.append(x); else glue(host, box(x), x); }); plain = ""; };
      for (const c of str) { if (isHan(c)) { flush(); host.append(ruby(c)); } else plain += c; }
      flush();
    };
    if (S && dictReady() && (opts.onWord || opts.target)) {
      for (const seg of segment(zh)) {
        if (!seg.w) { run(wrap, seg.t); continue; }
        const sp = el("span", "seg" + (opts.target && seg.t === opts.target ? " target" : "")); sp.dataset.w = seg.t;
        if (opts.onWord) { sp.setAttribute("role", "button"); sp.tabIndex = 0; }
        run(sp, seg.t); wrap.append(sp);
      }
    } else run(wrap, zh);
    // without given pinyin the syllables come from the dictionary: draw the characters now, the pinyin when it is loaded
    if (!S && typeof loadDict === "function") loadDict().then(() => { if (wrap.parentNode) wrap.replaceWith(text(zh, pinyin, opts)); }).catch(() => { });

    wrap.addEventListener("click", ev => {
      const r = ev.target.closest && ev.target.closest(".rc");
      if (r && wrap.contains(r) && !r.classList.contains("nopy")) {
        const rt = r.querySelector(".rt");
        // one tap shows the whole sentence's pinyin, not one syllable at a time (tester feedback, mandapp-tester#2)
        // Settings › "Tapping hidden pinyin shows": the whole sentence (default) or only that character
        if (rt && getComputedStyle(rt).visibility === "hidden") { (revealPref() === "char" ? [r] : wrap.querySelectorAll(".rc:not(.nopy)")).forEach(x => x.classList.add("on")); ev.stopPropagation(); ev.preventDefault(); return; }
      }
      const seg = ev.target.closest && ev.target.closest(".seg");
      if (opts.onWord && seg && wrap.contains(seg)) { ev.stopPropagation(); opts.onWord(seg.dataset.w, zh, seg); return; }
      if (r && r.classList.contains("on") && wrap.dataset.py !== "show") { (revealPref() === "char" ? [r] : wrap.querySelectorAll(".rc.on")).forEach(x => x.classList.remove("on")); ev.stopPropagation(); }
    });
    if (opts.onWord) wrap.addEventListener("keydown", ev => { const seg = ev.target.closest && ev.target.closest(".seg"); if (ev.key === "Enter" && seg) opts.onWord(seg.dataset.w, zh, seg); });
    return wrap;
  }

  // Settings › "Pinyin above characters"
  function settings() {
    const sel = el("select"); sel.id = "sPinyin";
    [["auto", "Automatic: always below HSK 3, tap to show from HSK 3"], ["show", "Always show"], ["tap", "Tap a sentence to show its pinyin"]]
      .forEach(([v, l]) => { const o = el("option", null, tr(l)); o.value = v; sel.append(o); });
    sel.value = pref();
    sel.onchange = () => { setPref(sel.value); try { Mandapp.app.toast(tr("Saved")); } catch { } };
    const lbl = el("label", "lbl", "Pinyin above characters"); lbl.htmlFor = "sPinyin";
    const box = el("div", "stack"); box.style.gap = "4px";
    const rsel = el("select"); rsel.id = "sPyReveal";
    [["sentence", "The whole sentence"], ["char", "Only that character"]].forEach(([v, l]) => { const o = el("option", null, tr(l)); o.value = v; rsel.append(o); });
    rsel.value = revealPref();
    rsel.onchange = () => { try { localStorage.setItem(REVEAL, rsel.value); Mandapp.app.toast(tr("Saved")); } catch { } };
    const rl = el("label", "small", tr("Tapping hidden pinyin shows")); rl.htmlFor = "sPyReveal";
    box.append(lbl, sel, rl, rsel, el("div", "note", "Pinyin sits above each character, coloured by tone (1 red, 2 green, 3 blue, 4 purple, neutral grey). When it is hidden, tap a sentence to see its pinyin. The Shadow player has its own Text setting."));
    return box;
  }

  window.Ruby = { text, syllables, mode, pref, setPref, settings };
  if (window.I18N) I18N.add("zh", {
    "Pinyin above characters": "汉字上方的拼音",
    "Automatic: always below HSK 3, tap to show from HSK 3": "自动：HSK 3 以下总是显示，HSK 3 起点击显示",
    "Always show": "总是显示", "Tap a sentence to show its pinyin": "点击句子显示拼音",
    "Pinyin sits above each character, coloured by tone (1 red, 2 green, 3 blue, 4 purple, neutral grey). When it is hidden, tap a sentence to see its pinyin. The Shadow player has its own Text setting.":
      "拼音在每个汉字上方，按声调着色（一声红、二声绿、三声蓝、四声紫、轻声灰）。拼音隐藏时，点击句子可以看到拼音。跟读播放器有自己的文字设置。"
  });
})();
