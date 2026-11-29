// Publisering på hpgt.com: forhåndsvisningen er et vanlig skjema som åpner /admin/publiser/visning i en ny fane. Her:
// markdownen for den som drifter nettsiden, skalering av bildene i nettleseren (maks 2400 px, JPEG, uten EXIF og GPS:
// canvas tar ikke med metadata) og enten pull request gjennom Workeren eller en ZIP-pakke med stiene i hpgt-web.
const form = document.getElementById("publish-form");
const status = document.getElementById("publish-status");
const preview = document.getElementById("publish-preview-text");
const MAX = 2400;

const include = () => [...form.querySelectorAll('input[name="include"]:checked')].map((i) => i.value);
const say = (t) => {
  status.textContent = t;
};

async function load() {
  const res = await fetch(`/api/admin/publish?include=${include().join(",")}`, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`Feil ${res.status}`);
  const data = await res.json();
  preview.textContent = data.markdown;
  return data;
}

// Henter originalen og lager en JPEG på maks 2400 px. Gir bytes.
async function scaled(id) {
  const res = await fetch(`/admin/bidrag/${id}/fil`, { credentials: "same-origin" });
  if (!res.ok) throw new Error(`Bildet ${id} kunne ikke hentes`);
  const bitmap = await createImageBitmap(await res.blob(), { imageOrientation: "from-image" });
  const k = Math.min(1, MAX / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.round(bitmap.width * k), Math.round(bitmap.height * k));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.85 });
  return new Uint8Array(await blob.arrayBuffer());
}

async function images(list) {
  const out = [];
  for (const [i, img] of list.entries()) {
    say(`Skalerer bilde ${i + 1} av ${list.length} …`);
    out.push({ path: img.path, bytes: await scaled(img.id) });
  }
  return out;
}

const base64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// ZIP uten komprimering (bildene er alt komprimert)
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zip(files) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.path);
    const crc = crc32(f.bytes);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 i navnet
    local.setUint32(14, crc, true);
    local.setUint32(18, f.bytes.length, true);
    local.setUint32(22, f.bytes.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, f.bytes);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, f.bytes.length, true);
    cd.setUint32(24, f.bytes.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + f.bytes.length;
  }
  const size = central.reduce((a, p) => a + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, size, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
}

document.getElementById("publish-zip").addEventListener("click", async () => {
  try {
    const data = await load();
    const imgs = await images(data.images);
    const files = [{ path: data.page, bytes: new TextEncoder().encode(data.markdown) }, ...imgs];
    const a = document.createElement("a");
    a.href = URL.createObjectURL(zip(files));
    a.download = `konkurranse-${form.dataset.year}-hpgt-web.zip`;
    a.click();
    say(`Pakken har ${files.length} filer. Pakk den ut i roten av hpgt-web.`);
  } catch (e) {
    say(e.message);
  }
});

document.getElementById("publish-pr").addEventListener("click", async () => {
  try {
    const data = await load();
    const imgs = await images(data.images);
    say("Sender …");
    const res = await fetch("/api/admin/publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ include: include(), images: imgs.map((i) => ({ path: i.path, base64: base64(i.bytes) })) }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || `Feil ${res.status}`);
    status.replaceChildren("Sendt til godkjenning. Siden vises på hpgt.com når den er godkjent. ", Object.assign(document.createElement("a"), { href: body.url, textContent: "Se forespørselen på GitHub" }));
  } catch (e) {
    say(e.message);
  }
});

form.addEventListener("change", () => load().catch(() => {}));
load().catch(() => {});
