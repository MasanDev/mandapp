// bank-embed: fills bank_sentences.embedding (gte-small, 384 dimensions, Supabase's built-in model, no extra cost)
// for rows that have none. Text = English translation + topics, so a learner's interests ("football, work") can be
// matched against sentences in any language of the profile. Service role only: call it after an import, e.g.
//   curl -X POST "$SUPABASE_URL/functions/v1/bank-embed" -H "Authorization: Bearer $SERVICE_ROLE_KEY" -d '{"limit":500}'
// Repeat until it answers { done: 0 }. The app uses the same model for the learner's query (see bank_pick).
import { createClient } from "jsr:@supabase/supabase-js@2";

const session = new Supabase.ai.Session("gte-small");

Deno.serve(async (req) => {
  const url = Deno.env.get("SUPABASE_URL")!, key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if ((req.headers.get("Authorization") || "") !== `Bearer ${key}`) return new Response("forbidden", { status: 403 });
  const { limit = 200 } = await req.json().catch(() => ({}));
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.from("bank_sentences").select("id,en,topics").is("embedding", null).limit(Math.min(limit, 1000));
  if (error) return Response.json({ error: error.message }, { status: 500 });
  let done = 0;
  for (const row of data ?? []) {
    const text = `${row.en} (${(row.topics ?? []).join(", ")})`;
    const embedding = await session.run(text, { mean_pool: true, normalize: true }) as number[];
    const { error: e } = await db.from("bank_sentences").update({ embedding: JSON.stringify(embedding) }).eq("id", row.id);
    if (!e) done++;
  }
  return Response.json({ done, left: (data?.length ?? 0) - done });
});
