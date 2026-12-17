// scripts/lib/sample.mjs: eksempeldataene fra prototypen som rader i databasen
import { test } from "node:test";
import assert from "node:assert/strict";
import { sampleData } from "../scripts/lib/sample.mjs";

test("eksempeldataene er de samme som i prototypen, med faste ID-er", () => {
  const a = sampleData();
  const b = sampleData();
  assert.equal(a.sql, b.sql, "samme SQL hver gang");
  assert.equal(a.files.length, 19, "8 foto, 5 film og 6 reels");
  assert.match(a.sql, /'Nordlys ved Gangsåstoppen', ''/);
  assert.match(a.sql, /'Fotojury \(eksempel\)', 'jury@fotoklubb\.eksempel\.no', '\["Anne","Ole","Siri"\]', 50, 50, 50/);
  assert.match(a.sql, /"Gavekort 1.500 kr \(Sponsor A\) \+ Klubbjakke \(HPGT\)"/, "premiene i innstillingene");
  assert.equal((a.sql.match(/INSERT INTO web_votes/g) ?? []).length, 214 + 131 + 388);
  assert.equal(Object.values(a.hall.foto).reduce((n, v) => n + v.hall, 0), 46);
  for (const f of a.files) assert.match(f.body, /^<\?xml[^>]*>\n<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" /);
  // Hver gruppe: poengene først, så leveringen (triggerne stopper poeng etter levering)
  for (const [, gid] of a.sql.matchAll(/UPDATE jury_groups SET .* WHERE id = '([0-9a-f-]{36})'/g)) {
    assert.ok(a.sql.indexOf(`WHERE id = '${gid}'`) > a.sql.indexOf(`INSERT INTO jury_scores (group_id, entry_id, c1, c2, c3, c4, reason, inhabil, updated_at, updated_by) VALUES ('${gid}'`), "poengene før leveringen");
    assert.equal(a.sql.indexOf(`VALUES ('${gid}'`, a.sql.indexOf(`WHERE id = '${gid}'`)), -1, "ingen poeng etter leveringen");
  }
});
