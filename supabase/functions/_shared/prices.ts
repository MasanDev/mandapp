// USD per million tokens (Anthropic list prices, December 2026). Check https://platform.claude.com/docs/en/about-claude/pricing
// when a model changes. Cache writes (5 min) cost 1.25 × input, cache reads 0.1 × input (Sonnet/Opus: as listed).
export const MODELS: Record<string, { in: number; out: number; cacheRead: number; cacheWrite: number; longIn?: number; longOut?: number }> = {
  "claude-haiku-5-5": { in: 0.10, out: 0.50, cacheRead: 0.01, cacheWrite: 0.125, longIn: 0.50, longOut: 2.50 },   // long = prompts over 100K tokens
  "claude-sonnet-5-5": { in: 2.00, out: 10.00, cacheRead: 0.10, cacheWrite: 2.50 },
  "claude-opus-5-5": { in: 4.00, out: 20.00, cacheRead: 0.20, cacheWrite: 5.00 },
  "claude-sonnet-5": { in: 2.00, out: 10.00, cacheRead: 0.20, cacheWrite: 2.50 },   // server-side fallback model
  "claude-opus-4-8": { in: 5.00, out: 25.00, cacheRead: 0.50, cacheWrite: 6.25 },
};

// The app asks for a tier, never a model: the server picks the model.
export const TIERS: Record<string, string> = { quick: "claude-haiku-5-5", default: "claude-sonnet-5-5", complex: "claude-opus-5-5" };

type Usage = { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number };

export function textCost(model: string, u: Usage): number {
  const p = MODELS[model] || MODELS["claude-opus-5-5"];   // unknown model: charge the expensive price
  const inTok = u.input_tokens || 0, outTok = u.output_tokens || 0, cr = u.cache_read_input_tokens || 0, cw = u.cache_creation_input_tokens || 0;
  const long = p.longIn && inTok + cr + cw > 100_000;
  return ((long ? p.longIn! : p.in) * inTok + (long ? p.longOut! : p.out) * outTok + p.cacheRead * cr + p.cacheWrite * cw) / 1e6;
}

// Azure neural text to speech, pay as you go: about 15 USD per million characters (estimate; check the Azure price page).
export const TTS_USD_PER_CHAR = 15 / 1e6;
