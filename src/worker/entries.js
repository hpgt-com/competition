// Bidragene: opprettelse, opplasting i deler, ferdigstilling, tilbaketrekking og godkjenningen.
//
// Filene lastes opp i deler gjennom Workeren til R2 (multipart upload med R2-bindingen), ikke med signerte adresser.
// Da trengs ingen R2-nøkkel som hemmelighet (beslutning 0004). Hver del er på UPLOAD_PART_MB (16 MB), godt under
// grensen på 100 MB per forespørsel. Delene som er lastet opp, lagres i entry_parts, så nettleseren kan fortsette etter
// brudd, også etter at siden er lastet på nytt.
import { CATEGORY_IDS } from "../settings.js";
import { checkFile, checkLink, MB } from "../file-rules.js";
import { osloToUtc } from "../time.js";
import { audit } from "./audit.js";
import { sendEmail } from "./auth.js";

export const MAX_PARTS = 10_000;

export function partSize(env) {
  const mb = Number(env.UPLOAD_PART_MB) || 16;
  return Math.max(5, Math.min(64, mb)) * 1024 * 1024;
}

export const deadlinePassed = (settings, now = Date.now()) => now > osloToUtc(settings.deadline);

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);

// Kontroll av et nytt bidrag. Gir { error } eller { entry } med rensede verdier.
export function validateNewEntry(body, settings) {
  if (!body || typeof body !== "object") return { error: "Ugyldig forespørsel" };
  const category = body.category;
  if (!CATEGORY_IDS.includes(category)) return { error: "Velg en kategori" };
  const title = clean(body.title, 120);
  if (!title) return { error: "Skriv en tittel" };
  const description = clean(body.description, 1000);
  const url = clean(body.url, 300);
  const linkError = checkLink(category, url);
  if (linkError) return { error: linkError };
  if (body.consent !== true) return { error: "Du må godta reglene og personvernerklæringen" };
  const file = body.file ?? {};
  const meta = {
    category,
    type: String(file.type ?? ""),
    size: file.size,
    width: Number.isInteger(file.width) ? file.width : undefined,
    height: Number.isInteger(file.height) ? file.height : undefined,
    duration: typeof file.duration === "number" && Number.isFinite(file.duration) ? file.duration : undefined,
  };
  const check = checkFile(meta, settings);
  if (!check.ok) return { error: check.items.filter((i) => i.level === "bad").map((i) => i.text).join(". ") };
  const name = clean(file.name, 200).replace(/[/\\]/g, "_") || "fil";
  return { entry: { category, title, description, url, file: { ...meta, name } } };
}

const extension = (type) =>
  ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif", "image/avif": "avif", "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" })[type] ?? "bin";

export async function activeCount(env, userId, category) {
  return env.DB.prepare("SELECT COUNT(*) AS n FROM entries WHERE user_id = ? AND category = ? AND status NOT IN ('rejected', 'withdrawn')")
    .bind(userId, category).first("n");
}

export async function createEntry(env, user, entry, settings) {
  const id = crypto.randomUUID();
  const year = settings.year;
  const key = `${year}/${entry.category}/${id}.${extension(entry.file.type)}`;
  const upload = await env.MEDIA.createMultipartUpload(key, { httpMetadata: { contentType: entry.file.type } });
  const size = partSize(env);
  // Grensen per kategori sjekkes i samme setning som raden lages, så samtidige forespørsler ikke slipper forbi den
  const row = await env.DB.prepare(
    `INSERT INTO entries (id, user_id, category, title, description, url, status, file_key, file_name, file_type, file_size,
      width, height, duration, upload_id, part_size, consent_at)
     SELECT ?, ?, ?, ?, ?, ?, 'uploading', ?, ?, ?, ?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE (SELECT COUNT(*) FROM entries WHERE user_id = ? AND category = ? AND status NOT IN ('rejected', 'withdrawn')) < ?
     RETURNING id`,
  ).bind(id, user.id, entry.category, entry.title, entry.description, entry.url, key, entry.file.name, entry.file.type, entry.file.size,
    entry.file.width ?? null, entry.file.height ?? null, entry.file.duration ?? null, upload.uploadId, size,
    user.id, entry.category, settings.maxPerCat).first();
  if (!row) {
    await upload.abort().catch(() => {});
    return null;
  }
  await audit(env, user.email, "Opprettet bidrag", id, `${entry.category}: ${entry.title}`);
  return { id, partSize: size, parts: Math.ceil(entry.file.size / size) };
}

export async function getOwnEntry(env, user, id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return env.DB.prepare("SELECT * FROM entries WHERE id = ? AND user_id = ?").bind(id, user.id).first();
}

export async function uploadedParts(env, id) {
  const { results } = await env.DB.prepare("SELECT part_number, size FROM entry_parts WHERE entry_id = ? ORDER BY part_number").bind(id).all();
  return results.map((r) => r.part_number);
}

// Én del av filen. Størrelsen må stemme: alle deler unntatt den siste er nøyaktig partSize.
export async function uploadPart(env, entry, n, request) {
  const total = Math.ceil(entry.file_size / entry.part_size);
  if (!Number.isInteger(n) || n < 1 || n > total || n > MAX_PARTS) return { status: 400, error: "Ugyldig del" };
  const expected = n < total ? entry.part_size : entry.file_size - entry.part_size * (total - 1);
  const length = Number(request.headers.get("content-length"));
  if (length !== expected) return { status: 400, error: `Delen skal være ${expected} byte` };
  if (!request.body) return { status: 400, error: "Tom del" };
  const upload = env.MEDIA.resumeMultipartUpload(entry.file_key, entry.upload_id);
  const part = await upload.uploadPart(n, request.body);
  await env.DB.prepare("INSERT OR REPLACE INTO entry_parts (entry_id, part_number, etag, size) VALUES (?, ?, ?, ?)")
    .bind(entry.id, n, part.etag, expected).run();
  return { status: 200 };
}

export async function completeUpload(env, user, entry) {
  const total = Math.ceil(entry.file_size / entry.part_size);
  const { results } = await env.DB.prepare("SELECT part_number, etag FROM entry_parts WHERE entry_id = ? ORDER BY part_number").bind(entry.id).all();
  if (results.length !== total) return { status: 409, error: `Mangler ${total - results.length} deler` };
  const upload = env.MEDIA.resumeMultipartUpload(entry.file_key, entry.upload_id);
  const object = await upload.complete(results.map((r) => ({ partNumber: r.part_number, etag: r.etag })));
  if (object.size !== entry.file_size) return { status: 409, error: "Filen har feil størrelse" };
  await env.DB.batch([
    env.DB.prepare("UPDATE entries SET status = 'pending', upload_id = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? AND status = 'uploading'").bind(entry.id),
    env.DB.prepare("DELETE FROM entry_parts WHERE entry_id = ?").bind(entry.id),
  ]);
  await audit(env, user.email, "Lastet opp bidrag", entry.id, entry.title);
  return { status: 200 };
}

// Deltakeren kan trekke tilbake et bidrag som ikke er avgjort. Filen slettes.
export async function withdrawEntry(env, user, entry) {
  if (!["uploading", "pending"].includes(entry.status)) return { status: 409, error: "Bidraget er allerede avgjort" };
  if (entry.upload_id) await env.MEDIA.resumeMultipartUpload(entry.file_key, entry.upload_id).abort().catch(() => {});
  else await env.MEDIA.delete(entry.file_key);
  await env.DB.batch([
    env.DB.prepare("UPDATE entries SET status = 'withdrawn', upload_id = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(entry.id),
    env.DB.prepare("DELETE FROM entry_parts WHERE entry_id = ?").bind(entry.id),
  ]);
  await audit(env, user.email, "Trakk tilbake bidrag", entry.id, entry.title);
  return { status: 200 };
}

// Opplastinger som ikke ble ferdige på en uke. R2 sletter delene selv etter sju dager, så de kan ikke fortsette.
// Bidraget trekkes tilbake, så plassen i kategorien blir ledig.
export const STALE_UPLOAD_DAYS = 7;
export async function withdrawStaleUploads(env, now = Date.now()) {
  const before = new Date(now - STALE_UPLOAD_DAYS * 24 * 3600_000).toISOString();
  const { results } = await env.DB.prepare(
    "SELECT id, title, status, file_key, upload_id FROM entries WHERE status = 'uploading' AND created_at < ? ORDER BY created_at LIMIT 20",
  ).bind(before).all();
  for (const entry of results) await withdrawEntry(env, { email: "system" }, entry);
  return results.length;
}

export async function listOwnEntries(env, user) {
  const { results } = await env.DB.prepare(
    "SELECT id, category, title, url, status, reject_reason, file_name, file_size, created_at FROM entries WHERE user_id = ? AND status != 'withdrawn' ORDER BY created_at",
  ).bind(user.id).all();
  return results;
}

// Administratorene: alle bidrag som er lastet opp, med deltakeren
export async function listAllEntries(env) {
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.category, e.title, e.description, e.url, e.status, e.reject_reason, e.file_name, e.file_type, e.file_size,
       e.width, e.height, e.duration, e.created_at, e.decided_by, e.decided_at, u.name AS user_name, u.email AS user_email
     FROM entries e JOIN users u ON u.id = e.user_id WHERE e.status IN ('pending', 'approved', 'rejected') ORDER BY e.category, e.created_at`,
  ).all();
  return results;
}

export async function decideEntry(env, request, admin, id, decision, reason) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return { status: 404, error: "Fant ikke bidraget" };
  if (!["approve", "reject"].includes(decision)) return { status: 400, error: "Ugyldig valg" };
  const why = clean(reason, 1000);
  if (decision === "reject" && !why) return { status: 400, error: "Skriv en begrunnelse for avvisningen" };
  const row = await env.DB.prepare(
    `UPDATE entries SET status = ?, reject_reason = ?, decided_by = ?, decided_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
     WHERE id = ? AND status IN ('pending', 'approved', 'rejected') RETURNING title, category, user_id`,
  ).bind(decision === "approve" ? "approved" : "rejected", decision === "approve" ? "" : why, admin.email, id).first();
  if (!row) return { status: 404, error: "Fant ikke bidraget" };
  await audit(env, admin.email, decision === "approve" ? "Godkjente bidrag" : "Avviste bidrag", id, decision === "approve" ? row.title : `${row.title}: ${why}`);
  const user = await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(row.user_id).first();
  if (user) {
    const origin = new URL(request.url).origin;
    await sendEmail(env, request, {
      to: user.email,
      subject: decision === "approve" ? "Bidraget ditt er godkjent" : "Bidraget ditt ble ikke godkjent",
      text: decision === "approve"
        ? `Bidraget «${row.title}» er godkjent og går videre til juryen.\n\nSe bidragene dine: ${origin}/mine`
        : `Bidraget «${row.title}» ble ikke godkjent.\n\nBegrunnelse: ${why}\n\nDu kan sende inn et nytt bidrag før fristen: ${origin}/mine`,
    }).catch(() => {});
  }
  return { status: 200 };
}

export async function getEntryForAdmin(env, id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  return env.DB.prepare("SELECT * FROM entries WHERE id = ?").bind(id).first();
}

export { MB };
