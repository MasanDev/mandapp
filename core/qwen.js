/* Alibaba Qwen (Model Studio / DashScope) as an alternative to Claude for text and to Azure for voice.
   BYOK: the learner's own Model Studio key, stored only in this browser (localStorage), sent only to the chosen region's host.
   - Qwen.call(body, tier) takes a Claude Messages API body (system, tools, messages with text/image/tool_use/tool_result blocks)
     and returns a Claude-shaped response ({ content: [text/tool_use blocks], stop_reason }), so the rest of the app (claudeCall,
     the teacher's tool loop, approval cards) works unchanged. It calls the OpenAI-compatible endpoint /compatible-mode/v1/chat/completions.
   - Qwen.tts(text, voice, { model, lang, instruction, rate }) → ArrayBuffer (WAV, 24 kHz mono). model "qa31" (default):
     Qwen-Audio 3.1 TTS Flash via /api/v1/services/audio/tts/SpeechSynthesizer (numeric rate, natural-language instruction,
     dialect through language_hints). model "q3": qwen3-tts-flash via /api/v1/services/aigc/multimodal-generation/generation.
     Both with SSE, so the audio comes back inside the response (base64 PCM) and the temporary audio URL is rarely fetched.
   Regions: a key belongs to one region and only works on that region's host. Alibaba now recommends the workspace host
   ({WorkspaceId}.<region>.maas.aliyuncs.com, e.g. ws-abc123.ap-southeast-1.maas.aliyuncs.com) in every region, and Frankfurt has
   no other. When a workspace ID (or the pasted API host) is set it is used; a 401 on one host is retried once on the other. Errors throw { code } with the same codes as claudeCall (bad_key, network, …). */
(function () {
  "use strict";
  const LS = { key: "mandapp-qwen-key", region: "mandapp-qwen-region", ws: "mandapp-qwen-workspace", text: "mandapp-text-provider" };
  // host per region; ws: true = the host needs the workspace id
  const REGIONS = {
    "ap-southeast-1": { n: "Singapore (international)", host: "dashscope-intl.aliyuncs.com" },
    "us-east-1": { n: "US (Virginia)", host: "dashscope-us.aliyuncs.com" },
    "eu-central-1": { n: "Germany (Frankfurt), needs workspace ID", ws: true },
    "cn-hongkong": { n: "China (Hong Kong)", host: "cn-hongkong.dashscope.aliyuncs.com" },
    "cn-beijing": { n: "China (Beijing), Chinese mainland account", host: "dashscope.aliyuncs.com" }
  };
  // Current models in Singapore (international) with a free quota for new accounts (checked 2026-12-04).
  // The old aliases qwen-flash/qwen-plus/qwen-max (and qwen3-vl-plus) are deprecated: no longer on the free-quota page,
  // new purchases close 2026-12-30, retired 2027-03-01. New models think by default, so toOpenAI sends enable_thinking: false.
  const MODELS = { quick: "qwen3.8-flash", default: "qwen3.7-plus", complex: "qwen3.8-max", vision: "qwen3-vl-plus" };
  const TTS_MODEL = "qwen3-tts-flash", TTS_AUDIO = "qwen-audio-3.1-tts-flash";

  const ls = (k, v) => { try { if (v === undefined) return (localStorage.getItem(k) || "").trim(); if (!v) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } return ""; };
  const key = () => ls(LS.key).replace(/\s+/g, "");
  const region = () => REGIONS[ls(LS.region)] ? ls(LS.region) : "ap-southeast-1";
  // the workspace ID, also when the whole API host or URL from the console is pasted ("https://ws-x.ap-southeast-1.maas.aliyuncs.com/…")
  function parseWorkspace(v) {
    v = String(v || "").trim().toLowerCase().replace(/^https?:\/\//, "");
    const m = /^([a-z0-9-]+)\.([a-z0-9-]+)\.maas\.aliyuncs\.com/.exec(v); if (m) return m[1];
    return /^[a-z0-9-]{3,63}$/.test(v) ? v : "";
  }
  const workspace = () => parseWorkspace(ls(LS.ws));
  // a region taken from a pasted API host wins over the region list, so the two cannot disagree
  const wsRegion = () => { const m = /\.([a-z0-9-]+)\.maas\.aliyuncs\.com/.exec(ls(LS.ws).toLowerCase()); return m && REGIONS[m[1]] ? m[1] : region(); };
  function host(pub) {
    const r = REGIONS[region()], w = workspace();
    if (w && !pub) return w + "." + wsRegion() + ".maas.aliyuncs.com";
    if (r.ws) { if (!w) throw { code: "qwen_workspace" }; return w + "." + region() + ".maas.aliyuncs.com"; }
    return r.host;
  }
  // POST to the active host; with a workspace ID set, a 401 is retried once on the other host (public ↔ workspace)
  // POST to the active host. With a workspace ID set (outside Frankfurt), a 401 is retried once on the public host, and so is a
  // network error: the workspace host may not allow calls straight from a browser (no CORS headers), the public one does.
  // Once the workspace host has failed that way, this page goes to the public host first.
  let wsBlocked = false;
  async function post(path, k, headers, body) {
    if (/\*/.test(k)) throw { code: "qwen_masked" };
    const go = h => fetch("https://" + h + path, { method: "POST", headers: Object.assign({ "content-type": "application/json", authorization: "Bearer " + k }, headers || {}), body });
    const canSwap = !!workspace() && !REGIONS[region()].ws;
    const pubFirst = canSwap && wsBlocked;
    const first = pubFirst ? host(true) : host(), other = canSwap ? (pubFirst ? host() : host(true)) : null;
    let r;
    try { r = await go(first); }
    catch (e) {
      if (!other || pubFirst) throw e;
      wsBlocked = true;
      const r2 = await go(other);   // a network error here is thrown as usual
      r2.wsBlocked = true; return r2;
    }
    if (r.status === 401 && other) { try { const r2 = await go(other); if (r2.status !== 401) r = r2; } catch { if (!pubFirst) wsBlocked = true; } }
    if (wsBlocked && canSwap) r.wsBlocked = true;
    return r;
  }
  // which text provider is active: "anthropic" (default) or "qwen"
  const textProvider = () => ls(LS.text) === "qwen" ? "qwen" : "anthropic";

  /* ---------- Claude body → OpenAI chat body ---------- */
  const textOf = c => typeof c === "string" ? c : (c || []).filter(b => b && b.type === "text").map(b => b.text).join("\n\n");
  function toOpenAI(body, tier) {
    const msgs = [];
    const sys = textOf(body.system); if (sys) msgs.push({ role: "system", content: sys });
    let images = false;
    for (const m of body.messages || []) {
      const blocks = typeof m.content === "string" ? [{ type: "text", text: m.content }] : (m.content || []);
      if (m.role === "assistant") {
        const text = blocks.filter(b => b.type === "text").map(b => b.text).join("\n\n");
        const calls = blocks.filter(b => b.type === "tool_use").map(b => ({ id: b.id, type: "function", function: { name: b.name, arguments: JSON.stringify(b.input || {}) } }));
        if (!text && !calls.length) continue;   // thinking-only turns from Claude
        msgs.push(Object.assign({ role: "assistant", content: text || "" }, calls.length ? { tool_calls: calls } : {}));
        continue;
      }
      // user turn: tool results become "tool" messages (they must follow the assistant's tool_calls directly), the rest one user message
      for (const b of blocks.filter(b => b.type === "tool_result")) msgs.push({ role: "tool", tool_call_id: b.tool_use_id, content: (b.is_error ? "ERROR: " : "") + (typeof b.content === "string" ? b.content : textOf(b.content)) });
      const parts = [];
      for (const b of blocks) {
        if (b.type === "text") parts.push({ type: "text", text: b.text });
        else if (b.type === "image" && b.source) { images = true; parts.push({ type: "image_url", image_url: { url: b.source.type === "base64" ? "data:" + b.source.media_type + ";base64," + b.source.data : b.source.url } }); }
      }
      if (parts.length) msgs.push({ role: "user", content: parts.some(p => p.type !== "text") ? parts : parts.map(p => p.text).join("\n\n") });
    }
    const out = { model: images ? MODELS.vision : (MODELS[tier] || MODELS.quick), messages: msgs, max_tokens: Math.min(body.max_tokens || 4096, 8192), enable_thinking: false };
    if (body.tools && body.tools.length) out.tools = body.tools.map(t => ({ type: "function", function: { name: t.name, description: t.description || "", parameters: t.input_schema || { type: "object", properties: {} } } }));
    else if (/json/i.test(sys) && !images) out.response_format = { type: "json_object" };
    return out;
  }
  function fromOpenAI(j) {
    const ch = (j.choices || [])[0] || {}; const m = ch.message || {}; const content = [];
    if (m.content) content.push({ type: "text", text: typeof m.content === "string" ? m.content : textOf(m.content) });
    for (const c of m.tool_calls || []) {
      let input = {}; try { input = JSON.parse((c.function && c.function.arguments) || "{}"); } catch { }
      content.push({ type: "tool_use", id: c.id || "call_" + Math.random().toString(36).slice(2), name: c.function && c.function.name, input });
    }
    const fr = ch.finish_reason;
    const stop = (m.tool_calls || []).length || fr === "tool_calls" ? "tool_use" : fr === "length" ? "max_tokens" : fr === "content_filter" ? "refusal" : "end_turn";
    return { id: j.id, model: j.model, role: "assistant", content, stop_reason: stop, usage: j.usage };
  }
  // maps an Alibaba error to the app's codes
  function errCode(status, j) {
    const code = String((j && (j.code || (j.error && (j.error.code || j.error.type)))) || ""), msg = String((j && (j.message || (j.error && j.error.message))) || "");
    if (status === 401 || /invalid_api_key|InvalidApiKey/i.test(code)) return { code: "bad_key", detail: msg };
    if (/Arrearage|insufficient|quota|FreeTier/i.test(code + " " + msg) && status !== 429) return { code: "no_credit", detail: msg, qwen: true };
    if (status === 429) return { code: "rate_limited", detail: msg };
    if (/data_inspection|DataInspection/i.test(code + " " + msg)) return { code: "refused", detail: msg };
    if (status === 403 || /AccessDenied|model_not_found|ModelNotFound/i.test(code)) return { code: "permission", detail: msg };
    if (status >= 500) return { code: "upstream_error", detail: msg };
    return { code: "bad_request", detail: msg || code };
  }
  async function call(body, tier) {
    const k = key(); if (!k) throw { code: "no_key" };
    const req = toOpenAI(body, tier);
    let r; try { r = await post("/compatible-mode/v1/chat/completions", k, null, JSON.stringify(req)); }
    catch (e) { if (e && e.code) throw e; throw { code: "network", qwen: true }; }
    let j = null; try { j = await r.json(); } catch { }
    if (!r.ok) { const e = errCode(r.status, j); console.warn("Qwen API", r.status, j); if (r.wsBlocked && e.code === "bad_key") e.code = "qwen_ws_blocked"; throw e; }
    return fromOpenAI(j || {});
  }

  /* ---------- voice ---------- */
  // pcm16 mono → WAV
  function wav(chunks, rate) {
    const len = chunks.reduce((s, c) => s + c.length, 0); const buf = new ArrayBuffer(44 + len); const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, "RIFF"); v.setUint32(4, 36 + len, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, len, true);
    let o = 44; const u8 = new Uint8Array(buf); for (const c of chunks) { u8.set(c, o); o += c.length; }
    return buf;
  }
  const b64 = s => { const bin = atob(s); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };
  // tts(text, voice, o) → ArrayBuffer (WAV). o.model "q3" = qwen3-tts-flash (no speed or instruction);
  // otherwise Qwen-Audio 3.1: o.rate 0.5–2, o.instruction (how to speak, Chinese), o.lang a language_hints code such as "zh-sd"
  // (only the four multi-dialect voices speak dialects; the dialect must not be repeated in the instruction).
  async function tts(text, voice, o) {
    o = o || {}; const k = key(); if (!k) throw { code: "qwen_key" };
    const q3 = o.model === "q3"; let path, body;
    if (q3) {
      path = "/api/v1/services/aigc/multimodal-generation/generation";
      body = { model: TTS_MODEL, input: { text: String(text), voice, language_type: "Chinese" } };
    } else {
      path = "/api/v1/services/audio/tts/SpeechSynthesizer";
      const input = { text: String(text), voice, format: "pcm", sample_rate: 24000 };
      const r = +o.rate; if (r && r !== 1) input.rate = Math.max(0.5, Math.min(2, Math.round(r * 100) / 100));
      if (o.instruction) input.instruction = String(o.instruction).slice(0, 500);
      if (o.lang) input.language_hints = [o.lang];
      body = { model: TTS_AUDIO, input };
    }
    let r;
    try { r = await post(path, k, { "X-DashScope-SSE": "enable" }, JSON.stringify(body)); }
    catch (e) { if (e && e.code) throw e; throw { code: "qwen_net" }; }
    if (!r.ok) {
      // the error body may be JSON or SSE ("data:{...}"); show Alibaba's own code and message
      let raw = "", j = null; try { raw = await r.text(); } catch { }
      try { j = JSON.parse(raw); } catch { const m = /data:\s*(\{.*\})/.exec(raw); if (m) { try { j = JSON.parse(m[1]); } catch { } } }
      console.warn("Qwen TTS", r.status, raw);
      const e = errCode(r.status, j); const det = [j && (j.code || (j.error && j.error.code)), e.detail].filter(Boolean).join(": ") || raw.slice(0, 200);
      const sent = body.model + ", voice " + voice + (body.input.instruction ? ", instruction" : "") + (body.input.rate ? ", rate " + body.input.rate : "") + (body.input.language_hints ? ", " + body.input.language_hints[0] : "");
      throw { code: e.code === "bad_key" ? (r.wsBlocked ? "qwen_ws_blocked" : "qwen_key") : e.code === "rate_limited" ? "qwen_quota" : "qwen_http", status: r.status, detail: (det ? det + " · " : "") + "sent: " + sent };
    }
    // SSE: lines "data:{json}", each with output.audio.data (base64 pcm16, 24 kHz); the last one may carry output.audio.url instead
    const raw = await r.text(); const chunks = []; let url = "";
    const take = j => { const a = j.output && j.output.audio; if (!a) return; if (a.data) chunks.push(b64(a.data)); if (a.url) url = a.url; };
    for (const line of raw.split(/\r?\n/)) {
      const m = /^data:\s*(\{.*\})\s*$/.exec(line); if (!m) continue;
      let j; try { j = JSON.parse(m[1]); } catch { continue; }
      if (j.code && !j.output) throw { code: "qwen_http", status: 400, detail: j.message || j.code };
      take(j);
    }
    if (!chunks.length && !url && /^\s*\{/.test(raw)) { try { take(JSON.parse(raw)); } catch { } }
    if (chunks.length) return wav(chunks, 24000);
    if (url) { try { const ar = await fetch(url); if (ar.ok) return await ar.arrayBuffer(); } catch { } throw { code: "qwen_net", detail: "audio url" }; }
    throw { code: "qwen_http", detail: "no audio" };
  }

  window.Qwen = { LS, REGIONS, MODELS, TTS_MODEL, TTS_AUDIO, key, region, workspace, parseWorkspace, host, textProvider, call, tts, toOpenAI, fromOpenAI,
    setKey: v => ls(LS.key, String(v || "").trim()), setRegion: v => ls(LS.region, REGIONS[v] ? v : ""), setWorkspace: v => ls(LS.ws, String(v || "").trim()),
    setTextProvider: v => ls(LS.text, v === "qwen" ? "qwen" : "") };
})();
I18N.add("zh", {
  "Qwen on": "Qwen 已开启", "AI off (no API key)": "AI 已关闭（没有 API 密钥）", "Claude (Anthropic)": "Claude（Anthropic）", "Qwen (Alibaba Model Studio)": "Qwen（阿里云百炼 Model Studio）",
  "AI for texts and the teacher": "短文和老师用的 AI", "Qwen API key (Model Studio)": "Qwen API 密钥（Model Studio）", "Region the key was created in": "创建密钥的地域",
  "Workspace ID (Frankfurt only)": "业务空间 ID（仅法兰克福）",
  "Singapore (international)": "新加坡（国际）", "US (Virginia)": "美国（弗吉尼亚）", "Germany (Frankfurt), needs workspace ID": "德国（法兰克福），需要业务空间 ID", "China (Hong Kong)": "中国香港", "China (Beijing), Chinese mainland account": "中国（北京），中国内地账号",
  "Create the key in the Model Studio console (modelstudio.console.alibabacloud.com → API keys). Singapore has every Qwen model and all dialect voices. A key only works in the region it was made in.": "在 Model Studio 控制台（modelstudio.console.alibabacloud.com → API 密钥）创建密钥。新加坡有全部 Qwen 模型和所有方言音色。密钥只能在创建它的地域使用。",
  "Qwen is on. The key is only stored in this browser and only sent to Alibaba Cloud ({host}).": "Qwen 已开启。密钥只保存在这个浏览器里，只发送到阿里云（{host}）。",
  "Qwen is off. Paste your Model Studio key and choose its region.": "Qwen 已关闭。粘贴你的 Model Studio 密钥并选择它的地域。",
  "The key works. {ai} is on.": "密钥可以用。{ai} 已开启。", "The key is removed. {ai} is off.": "已删除密钥。{ai} 已关闭。",
  "Fast and cheap (Haiku / Qwen Flash)": "快而便宜（Haiku / Qwen Flash）", "Better, slower (Sonnet / Qwen Plus)": "更好、更慢（Sonnet / Qwen Plus）", "AI level for example sentences": "例句用的 AI 级别",
  "▶ reads aloud with Qwen voices.": "▶ 用 Qwen 声音朗读。",
  "Add your Alibaba Model Studio (Qwen) API key under Settings (我 at the top right), or switch back to Claude there.": "请在设置（右上角的“我”）里添加阿里云 Model Studio（Qwen）API 密钥，或在那里切换回 Claude。",
  "The Qwen key does not work in the chosen region. Check the key and the region under Settings.": "Qwen 密钥在所选地域不可用。请在设置里检查密钥和地域。",
  "The Qwen key has no access to this model in the chosen region.": "Qwen 密钥在所选地域无权使用这个模型。",
  "The Alibaba Cloud account has no free quota or credit left for this model. Top up in the Model Studio console.": "阿里云账号的这个模型已没有免费额度或余额。请在 Model Studio 控制台充值。",
  "Could not reach Qwen. Check your connection. If it never works, Alibaba may be blocking calls straight from the browser (CORS).": "无法连接 Qwen。请检查网络。如果一直不行，可能是阿里云不允许浏览器直接调用（CORS）。",
  "Qwen could not accept the request.": "Qwen 无法接受这个请求。", "Too many requests to Qwen right now. Wait a moment and try again.": "现在发给 Qwen 的请求太多，请稍等再试。",
  "Images cannot be sent to Qwen here.": "这里不能把图片发给 Qwen。", "Qwen's content filter stopped this. Rephrase it.": "Qwen 的内容审核拦下了这个请求，请换个说法。",
  "Qwen gave no answer. Try again with a shorter text.": "Qwen 没有回答，请用更短的文本再试。", "Temporary error at Qwen. Try again.": "Qwen 暂时出错，请再试。",
  "Frankfurt needs your Model Studio workspace ID. Add it under Settings, or choose another region.": "法兰克福需要你的 Model Studio 业务空间 ID。请在设置里添加，或选择其他地域。",
  "The pasted Qwen key contains ****: that is the masked copy from the key list. The console shows the whole key only once, when it is created. Create a new key (or Reset), copy it right away and paste it here.": "粘贴的 Qwen 密钥里有 ****：这是密钥列表里的遮盖版本。控制台只在创建时显示一次完整密钥。请新建（或重置）密钥，立刻复制并粘贴到这里。",
  "Qwen rejected the key (401). Check that it is the whole key copied when it was created (not the masked one from the list), that the region matches the console's region, and add your workspace ID below.": "Qwen 拒绝了密钥（401）。请确认这是创建时复制的完整密钥（不是列表里的遮盖版本）、地域和控制台一致，并在下面填入业务空间 ID。",
  "The workspace address does not accept calls from the browser (CORS), and the public Singapore address rejected the key (401). Check that the key is the whole key copied when it was created: Reset it in the console, copy it right away and paste it here.": "业务空间地址不接受浏览器直接调用（CORS），公共新加坡地址又拒绝了密钥（401）。请确认这是创建时复制的完整密钥：在控制台重置密钥，立刻复制并粘贴到这里。",
  "Workspace ID or API host (recommended; required for Frankfurt)": "业务空间 ID 或 API 地址（推荐；法兰克福必填）",
  "Find it in the Model Studio console: Settings → Workspaces → the ID of your workspace (for example ws-abc123…), or copy its API host. Pasting the whole host also works.": "在 Model Studio 控制台找：设置 → 业务空间 → 你的业务空间 ID（例如 ws-abc123…），或复制它的 API 地址。直接粘贴整个地址也可以。",
  "{s} voice: {v}": "{s} 声音：{v}", "Getting the voice…": "正在获取声音…", "Read by the {s} voice.": "由 {s} 语音朗读。",
  "Read by the device voice. Add an Azure or Qwen key under 我 for a natural voice.": "由设备语音朗读。在“我”里添加 Azure 或 Qwen 密钥可以听到自然的语音。",
  "Read by the Azure or Qwen voice, or the device voice without a key.": "由 Azure 或 Qwen 语音朗读；没有密钥时用设备语音。"
});
