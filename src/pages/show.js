// Sidene for kåringen. Storskjermen, kontrollen og fjernkontrollen ligger bak Access og fylles av skript fra egen side
// (public/assets/js/) med oppdateringer over WebSocket. Stemmesiden for salen virker også uten JavaScript.
import { html } from "./html.js";

const KIND = { foto: "foto", film: "film", reels: "reels" };
const mmss = (ms) => {
  const t = Math.ceil(ms / 1000);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
export const linkInfo = (url) => {
  if (!/^https:\/\//i.test(url ?? "")) return null;
  const h = url.toLowerCase();
  return { url, label: /youtu\.?be/.test(h) ? "YouTube" : /instagram\.com/.test(h) ? "Instagram" : "Bilde/lenke" };
};
// Lenken under tittelen på kortene, som linkHTML i prototypen
export const linkHtml = (url) => {
  const l = linkInfo(url);
  return l ? html`<a href="${l.url}" target="_blank" rel="noopener noreferrer">${l.label === "Bilde/lenke" ? "Åpne bildet" : `Se på ${l.label}`} ↗</a>` : "Ingen lenke ennå";
};

// Statusteksten i salen, som renderVote i prototypen (modus «sal»)
export function hallStatus({ phase, open, closeAt, codeOk }, now = Date.now()) {
  const closed = phase === "open" && !!closeAt && now >= closeAt;
  const needCode = !codeOk && phase === "open";
  if (closed) return { ok: false, text: "Stemmingen er stengt. Følg med på storskjermen!" };
  if (phase === "open" && closeAt && codeOk) return { ok: true, text: `Stemmingen stenger om ${mmss(closeAt - now)}. Én stemme per kategori, og du kan endre den til nedtellingen er ferdig.` };
  if (needCode) return { ok: false, needCode, text: "Stemmingen er åpen. Skriv inn koden fra storskjermen for å stemme." };
  if (open && codeOk) return { ok: true, text: "Stemmingen er åpen. Én stemme per kategori, og du kan endre den helt til stemmingen stenger." };
  if (phase === "ready") return { ok: false, text: "Stemmingen i salen åpner når bidragene i denne kategorien er vist på storskjermen." };
  return { ok: false, text: "Stemmingen er stengt. Følg med på storskjermen!" };
}

// Visningen «Stem (mobil)» i prototypen, modus «Jeg er i salen». Alle kortene ligger i ett skjema, og knappen på
// kortet sender bidraget. Turnstile vises mens stemmingen er åpen: serveren sjekker tokenet bare første gang en mobil
// stemmer, men widgeten fornyer klareringen (forhåndsklarering), så brannmurregelen for stemmer ikke stopper en mobil
// som endrer stemmen etter at klareringen har gått ut (docs/competition.md i hpgt-com/operations).
export function renderVote({ year, cat, categories, state, entries, code, sitekey, testToken, chosen, msg, now = Date.now() }) {
  const st = hallStatus(state, now);
  const kind = KIND[cat];
  return html`<div class="dkwrap" id="v-stem" data-cat="${cat}" data-open="${state.open ? "1" : "0"}">
  <span class="hint brandline">Kåring ${year}</span>
  <h1 id="vTitle">Stem i salen</h1>
  <nav class="seg" id="vMode" aria-label="Hvor du stemmer"><a href="/stem" aria-current="page">Jeg er i salen</a><a href="/stem-nett">Jeg stemmer på nett</a></nav>
  <nav class="seg" id="vTabs" aria-label="Kategorier">${categories.map((k) => html`<a${k.id === cat ? html` aria-current="page"` : ""} href="/stem?kat=${k.id}">${k.name}</a>`)}</nav>
  <div class="status${st.ok ? " open" : ""}" id="vStatus" role="status">${st.text}</div>
  ${msg ? html`<p class="msg" role="${msg.kind === "error" ? "alert" : "status"}">${msg.text}</p>` : ""}
  ${st.needCode ? html`<form class="card codeform" id="vCodeForm" method="get" action="/stem" autocomplete="off">
   <label class="f" for="vCode">Skriv inn koden som står på storskjermen</label>
   <div class="codein"><input type="text" id="vCode" name="k" inputmode="numeric" maxlength="7" placeholder="123 456" pattern="[0-9 ]{6,7}" required><button type="submit" class="btn main big">Fortsett</button></div>
   <input type="hidden" name="kat" value="${cat}">
  </form>` : ""}
  <form class="vlist" id="vCards" method="post" action="/stem">
   <input type="hidden" name="code" value="${code}">
   ${entries.length ? entries.map((e) => {
     const sel = chosen === e.id;
     return html`<div class="card vcw${sel ? " sel" : ""}"><button type="submit" class="vc" name="entry" value="${e.id}" aria-pressed="${sel ? "true" : "false"}"${st.ok ? "" : " disabled"}><span class="th ${kind}">${e.image ? html`<img src="/stem-nett/bilde/${e.id}" alt="">` : html`<span class="vid">${kind === "reels" ? "Reel" : "Film"}</span>`}</span><span class="b"><span><b>${e.title}</b><br><span class="hint">${e.by}</span></span><span class="mk">${sel ? "Din stemme ✓" : "Stem på dette"}</span></span></button>${e.url ? html`<span class="vlink">${linkHtml(e.url)}</span>` : ""}</div>`;
   }) : html`<section class="empty"><h2>Ingen bidrag i denne kategorien ennå</h2></section>`}
   ${st.ok ? (testToken ? html`<input type="hidden" name="cf-turnstile-response" value="${testToken}">`
     : html`<div class="cf-turnstile" data-size="flexible" data-sitekey="${sitekey}" data-action="vote" data-language="nb"></div>`) : ""}
  </form>
</div>
${st.ok && !testToken ? html`<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : ""}
<script type="module" src="/assets/js/vote.js"></script>`;
}

// Visningen «Storskjerm» i prototypen, med samme elementer og klasser. public/assets/js/screen.js fyller den over
// WebSocket, som renderScreen i prototypen.
export function renderScreen() {
  return html`<section class="view on" id="v-skjerm">
 <div class="screen" id="screen">
  <div class="shead">
   <div><div class="brand" id="sBrand"></div><h2 id="sCat"></h2><div class="sub" id="sSub"></div></div>
   <div class="meta"><span class="pill" id="sPhase">Kobler til …</span><span class="weights" id="sW"></span><span class="weights" id="sJoinLine"></span></div>
  </div>
  <div id="sOpen" class="sopen">
   <div class="call">
    <h3 id="sCallH">Stem på din favoritt</h3>
    <p id="sCallP"></p>
    <div class="hall"><div class="qr" id="sQr"></div><div><span class="hl">Kode</span><b class="hc" id="sHall"></b></div></div>
    <div class="count"><span id="sCount">0</span><small id="sCountTxt">stemmer</small></div>
    <div class="cdown" id="sCdown"></div>
   </div>
   <div class="mosaic" id="sMosaic"></div>
  </div>
  <div id="sBoard">
   <div class="ann" id="sAnn"></div>
   <div class="why" id="sWhy"></div>
   <div class="cols"><span>Plass</span><span></span><span>Bidrag</span><span>Jury</span><span>Internett</span><span>Salen</span><span>Sum</span></div>
   <div class="board" id="board"></div>
  </div>
  <div class="podium" id="podium"><div class="pods" id="pods"></div></div>
  <div class="allwin" id="allwin"><div class="brand" id="awBrand"></div><h2 id="awTitle">Vinnerne</h2><div class="awgrid" id="awGrid"></div><p class="awthanks" id="awThanks"></p></div>
  <div class="pause" id="pause"><div><div class="brand" id="pBrand"></div><h2 id="pText">Vi er straks tilbake</h2><p id="pSub"></p></div></div>
  <div class="join" id="join">
   <div class="jqr" id="jQr"></div>
   <div><h3 aria-level="2">Koble til avstemmingen</h3><p id="jText">Skann QR-koden, eller gå til <b id="jUrl">stem.hpgt.com</b> og skriv inn koden.</p><span class="hl">Kode</span><b class="jcode" id="jCode"></b><span class="jconn" id="jConn"></span></div>
  </div>
  <div class="thanks" id="thanks"><div class="brand" id="thBrand"></div><h2>Takk til juryen og sponsorene</h2><p class="sub">Uten dere hadde vi ikke kunnet ha konkurransen</p><p class="gl" id="thJuryH">Juryen</p><div class="tg" id="thJury"></div><p class="gl" id="thSpH">Sponsorene</p><div class="tg" id="thGrid"></div><p class="end">Og takk til alle som sendte inn, stemte og var med på kåringen!</p></div>
  <div class="ov" id="ov">
   <div class="ovwrap"><div class="ovm" id="ovMedia"></div><button type="button" class="ovnav prev" id="ovPrev" aria-label="Forrige bidrag">‹</button><button type="button" class="ovnav next" id="ovNext" aria-label="Neste">›</button></div>
   <div class="ovt"><div><div class="ovk" id="ovKick"></div><h3 id="ovTitle"></h3><p id="ovBy"></p><div class="ovwhy" id="ovWhy"></div><div class="ovsoon" id="ovSoon"></div></div><div class="ovside" id="ovSide"></div></div>
  </div>
  <div class="stools">
   <span class="offline" id="sOffline"></span>
   <button type="button" class="btn" id="sPrev">Forrige</button>
   <button type="button" class="btn main" id="sNext"></button>
   <button type="button" class="btn" id="sJoin">Vis QR-kode</button>
   <button type="button" class="btn" id="sAll">Alle vinnere</button>
   <button type="button" class="btn" id="sFull">Fullskjerm</button>
   <span class="corner" id="sCorner"></span>
   <span class="hint">← → / peker blar og angrer · Q stor QR · V alle vinnere · T takk til juryen og sponsorene · B pause · F fullskjerm</span>
  </div>
 </div>
</section>
<script type="module" src="/assets/js/screen.js"></script>`;
}

// Visningen «Kåring» i prototypen. public/assets/js/control.js fyller den over WebSocket. Simuleringen og «Start
// avsløringen på nytt» finnes bare i prototypen (se docs/architecture.md).
// testReset: knappen «Nullstill kåringen», bare i testmiljøet (ENVIRONMENT=staging) og i ende-til-ende-testene
export function renderControl({ testReset = false } = {}) {
  const check = (id, text) => html`<label class="stat chkrow"><input type="checkbox" id="${id}"> ${text}</label>`;
  const nw = html` target="_blank" rel="noopener"`;
  return html`<section class="apage" id="v-kontroll">
 <div class="ah"><div><span class="k">3 · KÅRING</span><h1 id="aTitle">Kåring</h1></div><div class="kmode"><a class="btn" href="/skjerm"${nw}>Storskjerm ↗</a><a class="btn" href="/fjernkontroll"${nw}>Fjernkontroll ↗</a></div></div>
 <div class="kg">
  <section class="ctl night" aria-label="Styr kåringen">
   <div class="seg" id="cTabs"><button type="button" data-cat="foto">Foto</button><button type="button" data-cat="film">Film</button><button type="button" data-cat="reels">Reels</button></div>
   <div class="now"><div class="r"><span class="pill" id="cPh">Kobler til …</span></div><span class="nk">Neste klikk</span></div>
   <span class="split"><button type="button" class="go" id="cNext" disabled>Neste</button><button type="button" class="sarrow" id="cMoreBtn" popovertarget="cMore" aria-haspopup="menu" aria-expanded="false" aria-label="Flere steg" disabled>▾</button></span>
   <div id="cMore" popover class="pmenu" role="menu" aria-label="Flere steg">
    <button type="button" role="menuitem" id="cPrev" disabled>Forrige bidrag</button>
    <button type="button" role="menuitem" id="cRepeat" disabled>Vis bidragene på nytt</button>
    <button type="button" role="menuitem" id="cSkip" disabled>Hopp over presentasjonen</button>
    <hr>
    <button type="button" role="menuitem" id="cAllJ" disabled>Vis hele juryen</button>
   </div>
   <div class="two"><button type="button" class="btn" id="cUndo">Angre siste steg</button><a class="btn" href="/stem"${nw}>Stem i salen ↗</a></div>
   <div class="kacts">
    <button type="button" class="btn" id="cOpen" hidden>Åpne stemmingen</button>
    <span id="cCountWrap" hidden><button type="button" class="btn" id="cCount">Steng stemmingen om</button><select id="cCountS" aria-label="Sekunder"><option value="30">30 s</option><option value="60" selected>60 s</option><option value="120">2 min</option></select></span>
    <button type="button" class="btn" id="cCountX" hidden>Avbryt nedtelling</button>
    <button type="button" class="btn" id="cJoin">Vis QR-kode på skjermen</button>
    <button type="button" class="btn" id="cHallNew" hidden>Ny kode for salen</button>
    <button type="button" class="btn" id="cThanks" hidden>Vis takk til juryen og sponsorene</button>
   </div>
   <p class="msg" id="cMsg" role="status"></p>
   <div class="meta" id="cStat">Kobler til …</div>
  </section>
  <section class="card kp">
   <h2>Gang i kåringen</h2>
   ${check("cWhy", "Vis bidraget og juryens begrunnelse før hvert jurypoeng")}
   ${check("cWebAll", "Vis poengene fra internett samlet i én runde")}
   <label class="stat chkrow"><input type="number" id="cTop" min="0" max="20" step="1" inputmode="numeric"> Bare topp så mange vises enkeltvis i hver runde. De andre får poengene samlet i ett klikk først, som i Eurovision (0: alle enkeltvis).</label>
   ${check("cSound", "Lydeffekter: fanfare når vinneren står på pallen (spilles på maskinen der det klikkes)")}
   <div class="acts"><button type="button" class="btn text danger" id="cClearV" disabled>Nullstill stemmene</button></div>
   <p class="n">Tilkoblet teller telefoner som er inne på stemmesiden med koden fra salen. «Nullstill stemmene» sletter stemmene fra salen i kategorien, og bare før avsløringen. Når avsløringen har startet, er poengene og stemmene låst.</p>
  </section>
 </div>
 <div class="g2">
  <section class="card kp">
   <h2>Formel</h2>
   <div class="seg" id="cMode"><button type="button" data-mode="rank">Plassering</button><button type="button" data-mode="hybrid">Kombinert</button><button type="button" data-mode="prop">Proporsjonal</button></div>
   <p class="stat" id="cWl"></p>
   <label for="cW" class="stat">Jury</label>
   <input type="range" id="cW" min="40" max="80" step="10">
   <label for="cN" class="stat">Internett</label>
   <input type="range" id="cN" min="0" max="20" step="10">
   <p class="n" id="cRest">Salen får resten. Settes internett til 0 %, hoppes runden over.</p>
   <ol class="formula" id="cFormula"></ol>
  </section>
  <section class="card kp">
   <h2>Klar for visning</h2>
   <p class="n">Storskjermen laster ned filene til bidragene i alle kategoriene i kåringen når de er klargjort, så presentasjonen tåler at nettet faller ut. Resten hentes fra nettet når de vises.</p>
   <fieldset class="incl" id="cInclude">
    <legend class="stat">Med i kåringen: Neste går gjennom dem etter hverandre, og bare de klargjøres</legend>
    <label class="stat chkrow"><input type="checkbox" data-cat="foto"> Foto</label>
    <label class="stat chkrow"><input type="checkbox" data-cat="film"> Film</label>
    <label class="stat chkrow"><input type="checkbox" data-cat="reels"> Reels</label>
   </fieldset>
   <ul class="chk" id="cReady"></ul>
   <div class="acts"><button type="button" class="btn" id="cPrep">Klargjør for visning</button></div>
   <p class="msg" id="cPrepMsg" role="status"></p>
  </section>
 </div>
 <div class="g2">
  <form class="card kp" id="cManualP">
   <h2>Reserve: stemmer for hånd</h2>
   <p class="n">Hvis stemmingen på mobil svikter, tell håndsopprekning eller lapper og skriv inn tallene her. Erstatter stemmene i denne kategorien og logges.</p>
   <div class="scroll" tabindex="0" role="region" aria-label="Stemmer for hånd"><table><thead><tr><th>Bidrag</th><th class="n">Salen</th><th class="n">Internett</th></tr></thead><tbody id="cManual"></tbody></table></div>
   <div class="acts"><button type="submit" class="btn" id="cManualGo" disabled>Bruk disse tallene</button></div>
   <p class="msg" id="cManualMsg" role="status"></p>
  </form>
  <section class="card kp">
   <h2>Premier i denne kategorien</h2>
   <p class="n">Vises under hver plass på pallen. Samme felt som under Mer › Premier.</p>
   <div class="form" id="cPrizes"></div>
  </section>
 </div>
 <section class="card kp">
  <h2>Fasit for konferansier</h2>
  <p class="n" id="cFasitWait" hidden>Vises når juryen og internettstemmingen er stengt, eller når avsløringen har startet, fordi arrangøren kan delta selv.</p>
  <p class="n" id="cFasitN">Hele resultatet, også det som ikke er avslørt ennå. Ikke vis denne siden på storskjermen.</p>
  <div class="scroll" tabindex="0" role="region" aria-label="Fasit"><table><thead><tr><th>Bidrag</th><th class="n">Jurysum</th><th class="n">Jurypoeng</th><th class="n">Nettstemmer</th><th class="n">Nettpoeng</th><th class="n">Salstemmer</th><th class="n">Salpoeng</th><th class="n">Sum</th></tr></thead><tbody id="cTable"></tbody></table></div>
 </section>
 ${testReset ? html`<section class="card kp" id="cTestReset">
  <h2>Testmiljøet</h2>
  <p class="n">Starter kåringen på nytt i alle kategoriene, så den kan prøves flere ganger: stemmene og tallene fra salen, koden for salen, låste poeng og hvor langt visningen har kommet, slettes. Bidragene, juryens poeng og internettstemmene beholdes. Finnes bare i testmiljøet.</p>
  <div class="acts"><button type="button" class="btn text danger" id="cResetTest">Nullstill kåringen</button></div>
  <p class="msg" id="cResetMsg" role="status"></p>
 </section>` : ""}
</section>
<script type="module" src="/assets/js/control.js"></script>`;
}

// Visningen «Fjernkontroll» i prototypen. public/assets/js/remote.js fyller den over WebSocket.
export function renderRemote() {
  return html`<section class="view on" id="v-fjern">
 <div class="remote">
  <div><div class="brand">For konferansier på mobilen</div><h1>Fjernkontroll</h1></div>
  <div class="seg" id="rTabs"><button type="button" data-cat="foto">Foto</button><button type="button" data-cat="film">Film</button><button type="button" data-cat="reels">Reels</button></div>
  <div class="rnow"><span class="k">På skjermen nå</span><span class="v" id="rNow">Kobler til …</span><span class="k">Neste trykk</span><span class="v" id="rNextTxt"></span></div>
  <div class="rbig"><button type="button" id="rPrev" disabled>Angre</button><button type="button" id="rNext" disabled>Neste</button></div>
  <div class="rquick"><button type="button" id="rQr">Stor QR</button><button type="button" id="rPause">Pause</button><button type="button" id="rAll">Alle vinnere</button></div>
  <div class="acts"><button type="button" class="btn tonal" id="rOpen" hidden>Åpne stemmingen</button><button type="button" class="btn tonal" id="rCount" hidden>Steng stemmingen om 60 s</button></div>
  <p class="rstat" id="rStat"></p>
  <p class="msg" id="rMsg" role="status"></p>
  <p class="n">Telefonen styrer storskjermen over nettet. Presentasjonspekere virker på PC-en ved storskjermen: Page Down og → er Neste, Page Up og ← er Forrige/Angre, B eller punktum gir pauseskjerm.</p>
 </div>
</section>
<script type="module" src="/assets/js/remote.js"></script>`;
}
