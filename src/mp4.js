// Lengde og format for MP4 og MOV (ISO BMFF), lest rett fra filen i nettleseren, uten å spille den av. Finner
// moov-boksen (i starten eller slutten av filen), lengden i mvhd og bredde, høyde og rotasjon i tkhd for videosporet.
// Mobiler lagrer stående video liggende med en rotasjon. Da byttes bredde og høyde, som i en avspiller.
// Bygget kopierer fila til dist/assets/js/, og testene kjører den i Node (test/mp4.test.js).

const MAX_MOOV = 64 * 1024 * 1024;

// read(start, end) gir en Promise<ArrayBuffer> med byte fra start til end. size er størrelsen på filen.
export async function mp4Info(read, size) {
  let pos = 0;
  while (pos + 8 <= size) {
    const head = new DataView(await read(pos, Math.min(size, pos + 16)));
    let boxSize = head.getUint32(0);
    const type = fourcc(head, 4);
    let headerSize = 8;
    if (boxSize === 1) {
      boxSize = Number(head.getBigUint64(8));
      headerSize = 16;
    } else if (boxSize === 0) boxSize = size - pos;
    if (boxSize < headerSize) return null;
    if (type === "moov") {
      if (boxSize > MAX_MOOV) return null;
      return parseMoov(new DataView(await read(pos + headerSize, pos + boxSize)));
    }
    pos += boxSize;
  }
  return null;
}

function fourcc(view, at) {
  return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
}

function* boxes(view, start = 0, end = view.byteLength) {
  let pos = start;
  while (pos + 8 <= end) {
    let size = view.getUint32(pos);
    const type = fourcc(view, pos + 4);
    let header = 8;
    if (size === 1) {
      size = Number(view.getBigUint64(pos + 8));
      header = 16;
    } else if (size === 0) size = end - pos;
    if (size < header || pos + size > end) return;
    yield { type, start: pos + header, end: pos + size };
    pos += size;
  }
}

function parseMoov(view) {
  const out = {};
  for (const box of boxes(view)) {
    if (box.type === "mvhd") {
      const version = view.getUint8(box.start);
      const timescale = view.getUint32(box.start + (version === 1 ? 20 : 12));
      const duration = version === 1 ? Number(view.getBigUint64(box.start + 24)) : view.getUint32(box.start + 16);
      if (timescale > 0) out.duration = duration / timescale;
    } else if (box.type === "trak") {
      const track = parseTrak(view, box);
      if (track && !out.width) Object.assign(out, track);
    }
  }
  return out;
}

function parseTrak(view, trak) {
  let dims = null;
  let isVideo = false;
  for (const box of boxes(view, trak.start, trak.end)) {
    if (box.type === "tkhd") {
      const version = view.getUint8(box.start);
      // versjon og flagg (4), tider, spor-ID, reservert og lengde (20 eller 32), reservert (8), lag, gruppe, volum og
      // reservert (8). Deretter matrisen (36), bredden og høyden.
      const base = box.start + 4 + (version === 1 ? 32 : 20) + 16;
      const a = view.getInt32(base) / 65536;
      const b = view.getInt32(base + 4) / 65536;
      const width = Math.round(view.getUint32(base + 36) / 65536);
      const height = Math.round(view.getUint32(base + 40) / 65536);
      const rotated = Math.abs(a) < 0.5 && Math.abs(b) > 0.5; // 90 eller 270 grader
      dims = rotated ? { width: height, height: width } : { width, height };
    } else if (box.type === "mdia") {
      for (const m of boxes(view, box.start, box.end)) {
        if (m.type === "hdlr" && fourcc(view, m.start + 8) === "vide") isVideo = true;
      }
    }
  }
  return isVideo && dims && dims.width > 0 && dims.height > 0 ? dims : null;
}
