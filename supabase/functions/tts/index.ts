// POST /functions/v1/tts  { text, voice, style?, rate? }  →  audio/mpeg
// Read-aloud for accounts without their own Azure key: the same SSML as modules/voice.js, built here so only plain text is accepted.
import { cors, fail, getUser, ipHash, logUsage, publicQuota, quota, quotaFail } from "../_shared/common.ts";
import { TTS_USD_PER_CHAR } from "../_shared/prices.ts";

const KEY = Deno.env.get("AZURE_SPEECH_KEY") || "";
const REGION = Deno.env.get("AZURE_SPEECH_REGION") || "swedencentral";
const STYLES = new Set(["chat", "cheerful", "calm", "serious", "gentle", "friendly", "angry", "sad", "disgruntled", "fearful", "embarrassed", "affectionate", "excited", "customerservice", "newscast"]);
const VOICE = /^(zh|wuu|yue)-[A-Za-z]{2,4}(-[A-Za-z]+)?-[A-Za-z]+Neural$/;   // Chinese Azure neural voices only

const esc = (s: string) => s.replace(/[<>&'"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]!));
function ssml(text: string, voice: string, style: string, rate: number) {
  let inner = esc(text);
  if (rate) inner = `<prosody rate="${rate > 0 ? "+" : ""}${rate}%">${inner}</prosody>`;
  if (style && STYLES.has(style)) inner = `<mstts:express-as style="${style}">${inner}</mstts:express-as>`;
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts" xml:lang="zh-CN"><voice name="${voice}">${inner}</voice></speak>`;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return fail(req, 405, "method", "POST only");
  if (!KEY) return fail(req, 503, "not_configured", "The server has no voice key yet.");
  const user = await getUser(req);
  if (!user) return fail(req, 401, "auth", "Sign in again.");

  let p: { text?: string; voice?: string; style?: string; rate?: number };
  try { p = await req.json(); } catch { return fail(req, 400, "bad_request", "Not JSON."); }
  const text = String(p.text || "").trim();
  const voice = String(p.voice || "zh-CN-XiaoxiaoNeural");
  if (!text) return fail(req, 400, "bad_request", "No text.");
  if (!VOICE.test(voice)) return fail(req, 400, "bad_request", "Unknown voice.");

  const ip = await ipHash(req);
  const q = await quota(user.id, ip);
  if (!q.ok) return quotaFail(req, q);
  if (q.pooled && text.length > q.tts_max_chars) return fail(req, 413, "too_large", "The text is too long to read aloud in one go.");
  const rate = Math.max(-50, Math.min(50, Math.round(Number(p.rate) || 0)));

  const doc = ssml(text, voice, String(p.style || ""), rate);
  let r: Response;
  try {
    r = await fetch(`https://${REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, { method: "POST",
      headers: { "Ocp-Apim-Subscription-Key": KEY, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "mandapp" },
      body: doc });
  } catch { return fail(req, 502, "azure_net", "Could not reach the voice service."); }
  if (!r.ok) {
    console.warn("azure", r.status, await r.text().catch(() => ""));
    return fail(req, r.status === 429 ? 429 : 502, r.status === 429 ? "azure_quota" : "azure_http", "The voice service could not read this aloud.");
  }
  const audio = await r.arrayBuffer();
  const cost = text.length * TTS_USD_PER_CHAR;
  await logUsage({ user: user.id, kind: "tts", model: "azure:" + voice, chars: text.length, cost, pooled: q.pooled, ip, status: 200 });
  const after = { ...q, day_used: q.day_used + cost, month_used: q.month_used + cost };
  return new Response(audio, { headers: { ...cors(req), "content-type": "audio/mpeg", "x-quota": JSON.stringify(publicQuota(after)) } });
});
