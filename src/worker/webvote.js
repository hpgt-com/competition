// Internettstemmingen: i perioden etter fristen, mens juryene vurderer (webFrom–webTo). Innlogging med lenke på e-post
// (med Turnstile), én stemme per kategori som kan endres til stemmingen stenger, ingen stemmer på egne bidrag, og ingen
// resultater før kåringen. Stemmene lagres i D1 (web_votes).
import { CATEGORY_IDS } from "../settings.js";
import { webVotingOpen } from "./jury.js";

export async function myVotes(env, user) {
  const { results } = await env.DB.prepare("SELECT category, entry_id FROM web_votes WHERE user_id = ?").bind(user.id).all();
  return Object.fromEntries(results.map((r) => [r.category, r.entry_id]));
}

export async function castVote(env, user, category, entryId, settings, now = Date.now()) {
  if (!webVotingOpen(settings, now)) return { error: "Internettstemmingen er stengt" };
  if (!CATEGORY_IDS.includes(category)) return { error: "Ukjent kategori" };
  if (!/^[0-9a-f-]{36}$/.test(entryId ?? "")) return { error: "Ukjent bidrag" };
  const entry = await env.DB.prepare("SELECT user_id FROM entries WHERE id = ? AND category = ? AND status = 'approved'").bind(entryId, category).first();
  if (!entry) return { error: "Ukjent bidrag" };
  if (entry.user_id === user.id) return { error: "Du kan ikke stemme på ditt eget bidrag" };
  await env.DB.prepare(
    `INSERT INTO web_votes (user_id, category, entry_id) VALUES (?, ?, ?)
     ON CONFLICT (user_id, category) DO UPDATE SET entry_id = excluded.entry_id, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
  ).bind(user.id, category, entryId).run();
  return { ok: true };
}

// Antall stemmer per bidrag, til poengberegningen
export async function webTally(env, category) {
  const { results } = await env.DB.prepare("SELECT entry_id, COUNT(*) AS n FROM web_votes WHERE category = ? GROUP BY entry_id").bind(category).all();
  return Object.fromEntries(results.map((r) => [r.entry_id, r.n]));
}

// Bare totalen per kategori, til administratorene, så ingen ser hvem som leder før kåringen
export async function webTotals(env) {
  const { results } = await env.DB.prepare("SELECT category, COUNT(*) AS n FROM web_votes GROUP BY category").all();
  return Object.fromEntries(results.map((r) => [r.category, r.n]));
}

