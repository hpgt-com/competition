// Medlemslisten (Admin → Medlemsliste, beslutning 0009): leser eksporten fra KlubbAdmin i nettleseren, Excel (.xlsx)
// eller CSV, og sender bare e-postadressene og innmeldingsdatoene til appen. Excel-filen er en zip med XML: den pakkes
// opp med DecompressionStream og leses med regulære uttrykk (DOMParser er ikke tillatt med Trusted Types).

const $ = (id) => document.getElementById(id);
const EMAIL = /^[^\s@<>;,"]+@[^\s@<>;,"]+\.[^\s@<>;,"]{2,}$/;
let parsed = null;

// ---- Zip (bare det Excel bruker: lagret eller deflate) ----
async function unzip(buf, wanted) {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("Filen er ikke en Excel-fil (.xlsx)");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = {};
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    const method = v.getUint16(p + 10, true);
    const size = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extra = v.getUint16(p + 30, true);
    const comment = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    p += 46 + nameLen + extra + comment;
    if (!wanted(name)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = new Uint8Array(buf, start, size);
    if (method === 0) out[name] = dec.decode(data);
    else if (method === 8) out[name] = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  }
  return out;
}

// Tekst i XML: innholdet i <t>-elementene (eller hele verdien når den ikke har elementer), med entitetene dekodet i én omgang.
const ENTITIES = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
const decodeXml = (s) => s.replace(/&(lt|gt|quot|apos|amp);/g, (_, e) => ENTITIES[e]);
const xmlText = (s) => {
  const parts = [...s.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]);
  return decodeXml(parts.length ? parts.join("") : s.includes("<") ? "" : s);
};
const colIndex = (ref) => [...ref.replace(/\d+/g, "")].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;

async function readXlsx(buf) {
  const files = await unzip(buf, (n) => n === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const sheetName = Object.keys(files).filter((n) => n.startsWith("xl/worksheets/")).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))[0];
  if (!sheetName) throw new Error("Fant ikke noe ark i Excel-filen");
  const shared = [...(files["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText(m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, "")));
  const rows = [];
  for (const r of files[sheetName].matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const ref = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
      const type = attrs.match(/t="(\w+)"/)?.[1];
      const body = c[2] ?? "";
      let val = "";
      if (type === "s") val = shared[Number(body.match(/<v>(\d+)<\/v>/)?.[1])] ?? "";
      else if (type === "inlineStr") val = xmlText(body.match(/<is>([\s\S]*?)<\/is>/)?.[1] ?? "");
      else val = xmlText(body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "");
      row[ref ? colIndex(ref) : row.length] = val;
    }
    rows.push(row.map((x) => x ?? ""));
  }
  return rows;
}

function readCsv(text) {
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [";", ",", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// Datoer: Excel-tall (dager siden 1899-12-30), 31.12.2026, 2026-12-31 eller 31/12/2026
function toDate(v) {
  const s = String(v ?? "").trim();
  if (/^\d{4,5}(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "";
}

// Finner kolonnene for e-post og innmeldingsdato fra overskriftene, eller e-posten i hver rad hvis det ikke er
// overskrifter
function members(rows) {
  const norm = (x) => String(x).trim().toLowerCase();
  const head = rows.slice(0, 10).findIndex((r) => r.some((c) => /^(e-?post|epost|e-mail|email)/.test(norm(c))));
  let ec = -1, dc = -1, start = 0;
  if (head >= 0) {
    const h = rows[head].map(norm);
    ec = h.findIndex((c) => /^(e-?post|epost|e-mail|email)/.test(c));
    dc = h.findIndex((c) => /innmeld|medlem (fra|siden)|medlemskap (fra|start)|start ?dato|registrert/.test(c));
    start = head + 1;
  }
  const out = [];
  for (const r of rows.slice(start)) {
    const email = (ec >= 0 ? String(r[ec] ?? "") : String(r.find((c) => EMAIL.test(String(c).trim())) ?? "")).trim().toLowerCase();
    if (!EMAIL.test(email)) continue;
    out.push({ email, joined: dc >= 0 ? toDate(r[dc]) : "" });
  }
  return { list: out, dateColumn: dc >= 0 };
}

$("mFile").addEventListener("change", async () => {
  parsed = null;
  $("mSend").disabled = true;
  $("mMsg").textContent = "";
  const file = $("mFile").files[0];
  if (!file) return ($("mPreview").textContent = "");
  try {
    const buf = await file.arrayBuffer();
    const rows = /\.xlsx$/i.test(file.name) ? await readXlsx(buf) : readCsv(new TextDecoder().decode(buf));
    const r = members(rows);
    if (!r.list.length) throw new Error("Fant ingen e-postadresser i filen. Har den en kolonne som heter E-post?");
    parsed = r.list;
    const withDate = r.list.filter((m) => m.joined).length;
    $("mPreview").textContent = `Fant ${r.list.length} e-postadresser${r.dateColumn ? `, ${withDate} med innmeldingsdato` : ", men ingen kolonne for innmeldingsdato"}. Bare e-post og dato sendes.`;
    $("mSend").disabled = false;
  } catch (e) {
    $("mPreview").textContent = e.message || "Kunne ikke lese filen";
  }
});

$("mForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (!parsed) return;
  $("mSend").disabled = true;
  $("mMsg").textContent = "Laster opp …";
  try {
    const res = await fetch("/api/admin/members", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ members: parsed }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Feil ${res.status}`);
    location.assign(`/admin/medlemmer?lastet=${body.count}&godkjent=${body.approved}`);
  } catch (e) {
    $("mMsg").textContent = e.message;
    $("mSend").disabled = false;
  }
});

export { toDate, members, readCsv };
