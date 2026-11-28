// Innholdet til publiseringen på hpgt.com: resultatene fra VoteRoom for kategoriene der kåringen er ferdig, de
// godkjente bidragene, jurygruppene og innstillingene. Siden lages av src/publish.js.
import { CATEGORY_IDS } from "../settings.js";
import { imageName } from "../publish.js";

export const INCLUDE_KEYS = ["winners", "scores", "jury", "images", "videos", "rules"];

export function parseInclude(value) {
  const set = new Set(String(value ?? "").split(","));
  return Object.fromEntries(INCLUDE_KEYS.map((k) => [k, set.has(k)]));
}

export async function publicationData(env, room, settings, include) {
  const all = await room.allResults();
  const categories = {};
  const notDone = [];
  for (const cat of CATEGORY_IDS) {
    const r = all[cat];
    if (!r || r.phase !== "done") {
      notDone.push(cat);
      categories[cat] = { rows: [] };
      continue;
    }
    const byId = Object.fromEntries(r.data.entries.map((e) => [e.id, e]));
    categories[cat] = { rows: r.result.rows.map((row) => ({ ...row, title: byId[row.id]?.title ?? "", by: byId[row.id]?.by ?? "" })) };
  }
  const { results: approved } = await env.DB.prepare(
    `SELECT e.id, e.category, e.title, e.url, e.file_type, u.name AS by FROM entries e JOIN users u ON u.id = e.user_id
     WHERE e.status = 'approved' ORDER BY e.category, e.created_at`,
  ).all();
  const taken = new Set();
  const photos = approved.filter((e) => e.category === "foto" && e.file_type.startsWith("image/"))
    .map((e) => ({ id: e.id, title: e.title, by: e.by, file: imageName(e.title, e.by, taken) }));
  const videos = approved.filter((e) => e.category !== "foto" && e.url).map((e) => ({ title: e.title, by: e.by, url: e.url, category: e.category }));
  const { results: groups } = await env.DB.prepare("SELECT name, members FROM jury_groups ORDER BY created_at").all();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }).format(new Date());
  return {
    notDone,
    data: {
      settings,
      include,
      categories,
      photos,
      videos,
      groups: groups.map((g) => ({ name: g.name, members: JSON.parse(g.members || "[]") })),
      today,
    },
  };
}
