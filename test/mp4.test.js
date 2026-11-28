// Lengde og format fra MP4/MOV (src/mp4.js) med filer testen bygger selv
import { test } from "node:test";
import assert from "node:assert/strict";
import { mp4Info } from "../src/mp4.js";

const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length);
  head.write(type, 4, "ascii");
  return Buffer.concat([head, body]);
};
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };

function mvhd(timescale, duration) {
  return box("mvhd", Buffer.from([0, 0, 0, 0]), u32(0), u32(0), u32(timescale), u32(duration), Buffer.alloc(80));
}
function tkhd(width, height, rotate) {
  const m = rotate ? [0, 65536, 0, -65536, 0, 0, 0, 0, 1 << 30] : [65536, 0, 0, 0, 65536, 0, 0, 0, 1 << 30];
  return box("tkhd", Buffer.from([0, 0, 0, 0]), u32(0), u32(0), u32(1), u32(0), u32(0), Buffer.alloc(8), Buffer.alloc(8),
    ...m.map(i32), u32(width * 65536), u32(height * 65536));
}
const hdlr = (kind) => box("hdlr", Buffer.alloc(4), u32(0), Buffer.from(kind), Buffer.alloc(12), Buffer.from("x\0"));
const trak = (kind, w, h, rot) => box("trak", tkhd(w, h, rot), box("mdia", hdlr(kind)));

const reader = (buf) => async (start, end) => buf.subarray(start, end).buffer.slice(buf.byteOffset + start, buf.byteOffset + Math.min(end, buf.length));

test("lengde og format fra moov i starten", async () => {
  const file = Buffer.concat([box("ftyp", Buffer.from("isom")), box("moov", mvhd(600, 600 * 75), trak("soun", 0, 0), trak("vide", 1920, 1080)), box("mdat", Buffer.alloc(1000))]);
  assert.deepEqual(await mp4Info(reader(file), file.length), { duration: 75, width: 1920, height: 1080 });
});

test("moov på slutten og stående video fra mobil (rotasjon)", async () => {
  const file = Buffer.concat([box("ftyp", Buffer.from("qt  ")), box("mdat", Buffer.alloc(5000)), box("moov", mvhd(1000, 30500), trak("vide", 1920, 1080, true))]);
  assert.deepEqual(await mp4Info(reader(file), file.length), { duration: 30.5, width: 1080, height: 1920 });
});

test("ikke en MP4-fil gir null", async () => {
  const file = Buffer.from("ikke en video, bare tekst som er lang nok");
  assert.equal(await mp4Info(reader(file), file.length), null);
  assert.equal(await mp4Info(reader(Buffer.alloc(4)), 4), null);
});
