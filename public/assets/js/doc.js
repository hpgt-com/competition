// Reglene og personvernerklæringen: «Kopier som Markdown» og «Last ned .md», som i prototypen. Markdownen lages fra
// teksten på siden (overskrifter, avsnitt, lister og tabeller), så den alltid er den samme som det som vises.
const body = document.querySelector(".docbody");
const bar = document.querySelector(".docbar");
const msg = bar.querySelector(".msg");

const inline = (el) =>
  [...el.childNodes]
    .map((n) => {
      if (n.nodeType === Node.TEXT_NODE) return n.textContent.replace(/\s+/g, " ");
      if (n.nodeName === "B" || n.nodeName === "STRONG") return `**${inline(n).trim()}**`;
      if (n.nodeName === "A") return `[${inline(n).trim()}](${new URL(n.getAttribute("href"), location.href).href})`;
      return inline(n);
    })
    .join("");

function markdown(root) {
  const out = [];
  for (const el of root.children) {
    const tag = el.nodeName;
    if (tag === "H2") out.push(`# ${inline(el).trim()}`);
    else if (tag === "H3") out.push(`## ${inline(el).trim()}`);
    else if (tag === "P") out.push(inline(el).trim());
    else if (tag === "UL") out.push([...el.children].map((li) => `- ${inline(li).trim()}`).join("\n"));
    else if (tag === "OL") out.push([...el.children].map((li, i) => `${i + 1}. ${inline(li).trim()}`).join("\n"));
    else if (tag === "DIV" || tag === "TABLE") {
      const table = tag === "TABLE" ? el : el.querySelector("table");
      if (!table) continue;
      const rows = [...table.rows].map((r) => `| ${[...r.cells].map((c) => inline(c).trim()).join(" | ")} |`);
      rows.splice(1, 0, `|${[...table.rows[0].cells].map(() => "---").join("|")}|`);
      out.push(rows.join("\n"));
    }
  }
  return `${out.join("\n\n")}\n`;
}

const say = (text) => {
  msg.textContent = text;
};

bar.querySelector("[id$=Copy]").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(markdown(body));
    say("Kopiert.");
  } catch {
    say("Kunne ikke kopiere. Bruk «Last ned .md».");
  }
});

bar.querySelector("[id$=Dl]").addEventListener("click", () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([markdown(body)], { type: "text/markdown" }));
  a.download = `${body.dataset.file}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  say("Lastet ned.");
});
