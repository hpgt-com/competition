// Personvernerklæringen for appen, laget fra innstillingene. Bygger på privacyHTML i reference/prototype.html, rettet etter
// beslutning 0002 (innlogging med lenke på e-post), 0010 (Google og Microsoft) og arkitekturen (Cloudflare, data i EU, ingen
// IP-adresser). Medlemskapet sjekkes av styret i KlubbAdmin, og medlemslisten i appen er valgfri (beslutning 0009).
import { html, docPage } from "./html.js";
import { addDays, formatDate } from "../settings.js";

export function privacyTitle(s) {
  return `Personvernerklæring for Foto- og videokonkurransen ${s.year}`;
}

export function renderPrivacy(s) {
  return docPage({
    id: "pv",
    view: "v-personvern",
    title: "Personvernerklæring",
    lead: "Gjelder konkurranse.hpgt.com. For resten av hpgt.com gjelder klubbens egen personvernerklæring.",
    other: ["/regler", "Reglene"],
    body: privacyBody(s),
  });
}

function privacyBody(s) {
  const deletion = addDays(s.eventDate, s.deleteAfterDays);
  return html`
    <h2>${privacyTitle(s)}</h2>
    <p>Harstad Hang- og Paragliderklubb er behandlingsansvarlig for personopplysningene som samles inn i konkurransen.</p>

    <h3 aria-level="2">Hva vi samler inn</h3>
    <ul>
      <li><b>Deltakere:</b> navn, e-postadresse og bidragene, med lenker og filer. Logger du inn med Google eller
        Microsoft, får vi navnet og e-postadressen fra kontoen din, ikke noe annet.</li>
      <li><b>Medlemskap:</b> styret sjekker navnet og e-postadressen til den som sender inn, mot klubbens medlemsregister
        (KlubbAdmin i Min idrett). Laster klubben opp medlemslisten i appen, lagres bare e-postadressen og
        innmeldingsdatoen til medlemmene, ikke navn.</li>
      <li><b>Juryen:</b> navn på medlemmene, en e-postadresse per jurygruppe og poengene med begrunnelser.</li>
      <li><b>Stemmer på internett:</b> e-postadressen du logger inn med, slik at hver person bare kan stemme én
        gang per kategori, og hvilket bidrag du stemte på.</li>
      <li><b>Stemmer i salen:</b> lagres uten navn. Telefonen får en midlertidig nøkkel som bare brukes den
        kvelden.</li>
      <li><b>Administratorene:</b> e-postadressen til dem som har tilgang til admin, og hvem som har gjort endringer, i
        en logg.</li>
      <li><b>Meld fra:</b> hva det gjelder, hvilken side, meldingen din og e-post hvis du vil ha svar. Det blir en
        sak i et lukket arkiv hos GitHub, som bare de som har ansvaret for konkurransen og nettsidene, kan lese. Saken
        slettes når den er ferdig behandlet og ikke trengs lenger.</li>
    </ul>
    <p>IP-adresser lagres ikke. De brukes bare i minnet for å begrense misbruk, og forsvinner etter kort tid.</p>

    <h3 aria-level="2">Informasjonskapsler</h3>
    <p>Siden bruker bare informasjonskapsler som trengs: én for innloggingen og én for stemmingen. De brukes ikke til
      sporing eller statistikk. Cloudflare Turnstile, som skiller mennesker fra roboter, kan sette sin egen
      informasjonskapsel når du logger inn, stemmer eller melder fra.</p>

    <h3 aria-level="2">Hvorfor</h3>
    <p>For å gjennomføre konkurransen, kontakte deltakere og vinnere, hindre juks og vise bidragene på kåringen.
      Grunnlaget er avtalen deltakeren inngår ved innsending, der publisering av bidraget med navn er en del av
      deltakelsen. For stemmer og innlogging er grunnlaget klubbens berettigede interesse i en rettferdig konkurranse.</p>

    <h3 aria-level="2">Hvor lenge</h3>
    <p>E-postadresser, medlemslisten, innlogginger og stemmelogg slettes ${s.deleteAfterDays} dager etter kåringen
      ${formatDate(s.eventDate)}, det vil si ${formatDate(deletion)}. Originalfilene (bilder og videoer) slettes samtidig.
      Resultater og bilder som er publisert på hpgt.com, blir liggende der som en del av klubbens historikk. Listen over administratorer og
      kontaktpersonene hos jury og sponsorer beholdes så lenge klubben samarbeider med dem. Ønsker du
      senere at navnet ditt fjernes fra en publisert side, kan du be om det.</p>

    <h3 aria-level="2">Hvem som har tilgang</h3>
    <p>Styret og de som administrerer konkurransen for klubben. Den som godkjenner bidragene, ser navnet og
      e-postadressen til innsenderen for å sjekke medlemskapet. Juryen ser bidragene, men ikke e-postadresser. Løsningen driftes hos
      Cloudflare som databehandler for klubben. Databasen ligger i EU. Innloggingslenker sendes med Resend.
      Logger du inn med Google eller Microsoft, ser de at du logger inn her.
      Meldinger fra «Meld fra» lagres hos GitHub. Cloudflare, GitHub, Google, Microsoft og Resend er amerikanske selskaper, så opplysninger kan bli
      overført til USA, under EUs rammeverk for overføring av personopplysninger til USA (EU–US Data Privacy
      Framework).</p>

    <h3 aria-level="2">Dine rettigheter</h3>
    <p>Du kan be om innsyn i, retting av eller sletting av opplysningene om deg, og du kan be om at navnet ditt fjernes fra
      publiserte resultater. ${s.contact ? html`Kontakt ${s.contact}.` : "Kontakt klubben."} Du kan også klage
      til Datatilsynet.</p>
  `;
}
