/* Style: shared prompt rules that make generated Chinese sound real.
   - Dialogues are spoken Mandarin (口语) between people with a persona (name, role, age, region, mood).
   - Other texts use the register of a real genre: news is formal written Chinese, a WeChat message reads like one, and so on.
   - A few native sentences from the shadow corpus are sent along as a reference for natural rhythm.
   Used by Scenes (modules/scenes.js) and Quick topic (index.html). */
(function () {
  "use strict";
  const DIALOGUE =
`The dialogue must sound like real spoken Mandarin (口语) between these people, not textbook language: short turns, natural sentence particles (啊、吧、嘛、呢、哦、呗), fillers where a real person would use them (那个、就是、嗯、对对对), dropped subjects and incomplete sentences, people reacting to each other and sometimes cutting in. Use concrete, current details of life in China (prices in 块, real places and neighbourhoods, apps such as 微信、支付宝、美团、滴滴、大众点评, times, small everyday worries). Every person speaks in character: their age, region, job and mood show in how they talk (an impatient waiter is brief, a chatty taxi driver asks personal questions). Keep the words at the learner's level, apart from the colloquial bits.`;
  const TEXT =
`Write it in the register of a real genre that fits the topic. If the learner asks for news, write formal written Chinese (书面语) like a Chinese news site; a story or a blog post is natural written narrative; a message, post, review, notice or menu follows the conventions of that genre (a WeChat message, a 小红书 post, a 大众点评 review, a Weibo post, a notice on a wall). Use spoken style (口语) only when the text is someone talking. If the topic does not name a genre, choose a real one that fits. Use concrete, current details instead of general statements.`;
  const PEOPLE =
`"people":[{"id":"B","name":"how A would address them, e.g. 王师傅 or 小李","role":"short English role, e.g. taxi driver","gender":"m or f","age":45,"region":"where they are from, e.g. Beijing or Chengdu","mood":"short English, e.g. chatty, a bit impatient","style":"one of: chat, cheerful, calm, serious, gentle, friendly, angry, sad, disgruntled, embarrassed","sound":"how their voice and way of speaking sound, in Chinese, for a voice actor: age, attitude, tempo, e.g. 四十多岁的出租车司机，热情爱聊天，说话快，嗓门大 (no dialect, no name)"}]`;
  const PEOPLE_ASK = `Invent the other person (or people) in the situation as a believable persona that fits it, and list them under "people" with ids B, C …; A is always the learner and is not listed. A dialogue line may have its own "style" (same list) when the speaker's tone changes.`;
  // a few real sentences from the native corpus, as a rhythm reference (cheap: a handful of short lines)
  function examples(n) {
    try {
      const sk = window.SK; if (!sk || !sk.sentences) return "";
      const pool = sk.sentences().map(i => i.zh).filter(z => z && z.length >= 8 && z.length <= 30);
      if (pool.length < 3) return "";
      const out = new Set(); for (let k = 0; k < 40 && out.size < (n || 4); k++) out.add(pool[Math.floor(Math.random() * pool.length)]);
      return `For natural rhythm, here are a few real sentences spoken by native speakers (do not reuse their content): ${[...out].join(" / ")}.`;
    } catch { return ""; }
  }
  const clean = (p, str) => ({ id: str(p.id, 2).toUpperCase() || "B", name: str(p.name, 20), role: str(p.role, 60), gender: p.gender === "f" ? "f" : p.gender === "m" ? "m" : "", age: Math.max(0, Math.min(99, parseInt(p.age, 10) || 0)) || null, region: str(p.region, 40), mood: str(p.mood, 80), sound: str(p.sound, 120), style: (Mandapp.voice && Mandapp.voice.STYLES.includes(p.style)) ? p.style : "chat" });
  function people(arr) {
    const str = (x, n) => String(x == null ? "" : x).slice(0, n);
    const out = (Array.isArray(arr) ? arr : []).filter(p => p && typeof p === "object").slice(0, 4).map(p => clean(p, str)).filter(p => p.id !== "A");
    const seen = new Set(); return out.filter(p => !seen.has(p.id) && seen.add(p.id));
  }
  const whoOf = (who, ppl) => { const w = String(who || "").toUpperCase(); return w === "A" ? "A" : ppl.some(p => p.id === w) ? w : (ppl[0] ? ppl[0].id : "B"); };
  const label = p => p ? [p.name, p.role].filter(Boolean).join(", ") : "";
  const describe = p => p ? [p.name, p.role, p.age ? p.age + "" : "", p.region, p.mood].filter(Boolean).join(" · ") : "";
  // read a dialogue line aloud with the speaker's voice
  function speakLine(c, d, ppl) {
    const others = Mandapp.voice ? Mandapp.voice.cast(ppl) : ppl;
    if (d.who === "A") return c.speak(d.zh, { role: "learner", others, style: d.style });
    return c.speak(d.zh, { person: others.find(p => p.id === d.who) || others[0] || { gender: "" }, style: d.style });
  }
  Mandapp.style = { DIALOGUE, TEXT, PEOPLE, PEOPLE_ASK, examples, people, whoOf, label, describe, speakLine };
})();
