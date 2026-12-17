// Lager public/assets/d27.css fra stilarket i den klikkbare prototypen (reference/design-2027/index.html, beslutning
// 0009). Alle velgere får .d27 foran, så stilene bare gjelder inne i <div class="d27"> og ikke krasjer med site.css.
// :root og body blir .d27. Det som bare finnes i prototypen (prototypelinjen, rammen og testløypen der), tas ut.
// Kjør på nytt når prototypen endres: `node scripts/design-css.mjs`. Filen som lages, skal ikke redigeres for hånd.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = await readFile(`${root}reference/design-2027/index.html`, "utf8");
const css = src.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, "");

// Bare i prototypen: linjen øverst, rammen rundt appen og testløypen (appen har sin egen i design.css)
const SKIP = /^(\.pbar|\.stage|#frame|\.tour|#app\b)/;

const scopeSelector = (sel) =>
  sel
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      if (SKIP.test(s)) return null;
      if (s === ":root" || s === "html" || s === "body") return ".d27";
      if (/^:root\[/.test(s)) return null;
      if (s === "*") return ".d27,.d27 *";
      return `.d27 ${s}`;
    })
    .filter(Boolean)
    .join(",");

// Går gjennom reglene og blokkene (@media, @container, @keyframes) og setter .d27 foran velgerne
function scope(text) {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf("{", i);
    if (open < 0) break;
    const head = text.slice(i, open).trim();
    let depth = 1;
    let j = open + 1;
    while (depth && j < text.length) {
      if (text[j] === "{") depth++;
      else if (text[j] === "}") depth--;
      j++;
    }
    const body = text.slice(open + 1, j - 1);
    if (head.startsWith("@keyframes")) out += `${head}{${body}}\n`;
    else if (head.startsWith("@")) out += `${head}{\n${scope(body)}}\n`;
    else {
      const sel = scopeSelector(head);
      if (sel) out += `${sel}{${body.trim()}}\n`;
    }
    i = j;
  }
  return out;
}

const header = `/* d27.css: lages av scripts/design-css.mjs fra reference/design-2027/index.html. Ikke rediger for hånd. */
.d27{container:app/inline-size}
`;
await writeFile(`${root}public/assets/d27.css`, header + scope(css));
console.log("public/assets/d27.css skrevet");
