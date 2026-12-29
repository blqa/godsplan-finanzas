// =============================================================
//  Logos de servicios: se busca por el nombre del pago (o por el
//  sitio que tú pongas) y se muestra el ícono de esa página.
//  Si no hay logo, se usa un ícono según el tipo de pago.
// =============================================================
const MARCAS = [
  [/netflix/, "netflix.com"],
  [/youtube/, "youtube.com"],
  [/google|gemini/, "google.com"],
  [/claude|anthropic/, "claude.ai"],
  [/chat ?gpt|openai/, "openai.com"],
  [/spotify/, "spotify.com"],
  [/disney/, "disneyplus.com"],
  [/\bhbo\b|\bmax\b/, "max.com"],
  [/prime video|amazon/, "amazon.com.mx"],
  [/apple|icloud/, "apple.com"],
  [/xbox|game ?pass/, "xbox.com"],
  [/playstation|\bps ?plus/, "playstation.com"],
  [/nintendo/, "nintendo.com"],
  [/microsoft|office|365/, "microsoft.com"],
  [/canva/, "canva.com"],
  [/github/, "github.com"],
  [/cloudflare/, "cloudflare.com"],
  [/vercel/, "vercel.com"],
  [/godaddy/, "godaddy.com"],
  [/at ?& ?t|\batt\b/, "att.com.mx"],
  [/telcel/, "telcel.com"],
  [/movistar/, "movistar.com.mx"],
  [/bait\b/, "bait.com.mx"],
  [/telmex|infinitum/, "telmex.com"],
  [/totalplay/, "totalplay.com.mx"],
  [/izzi/, "izzi.mx"],
  [/megacable/, "megacable.com.mx"],
  [/\bcfe\b|\bluz\b/, "cfe.mx"],
  [/\bagua\b|sacmex/, "sacmex.cdmx.gob.mx"],
  [/\bgas\b/, "gasbienestar.mx"],
  [/fonacot/, "fonacot.gob.mx"],
  [/infonavit/, "infonavit.org.mx"],
  [/\bimss\b/, "imss.gob.mx"],
  [/\bsat\b/, "sat.gob.mx"],
  [/\bnu\b|nubank/, "nu.com.mx"],
  [/stori/, "storicard.com"],
  [/revolut/, "revolut.com"],
  [/mercado ?pago/, "mercadopago.com.mx"],
  [/mercado ?libre/, "mercadolibre.com.mx"],
  [/banamex|citi/, "banamex.com"],
  [/bbva/, "bbva.mx"],
  [/santander/, "santander.com.mx"],
  [/banorte/, "banorte.com"],
  [/hsbc/, "hsbc.com.mx"],
  [/azteca|elektra/, "bancoazteca.com.mx"],
  [/coppel/, "coppel.com"],
  [/liverpool/, "liverpool.com.mx"],
  [/didi/, "didiglobal.com"],
  [/uber/, "uber.com"],
  [/rappi/, "rappi.com.mx"],
  [/smart ?fit/, "smartfit.com.mx"],
  [/oxxo/, "oxxo.com"],
  [/metro|movilidad|transporte|trolebus|cablebus|\brtp\b/, "metro.cdmx.gob.mx"],
];

/** Dominio del logo para un pago, o null. Usa p.sitio si lo pusiste. */
export function dominioDe(p) {
  const s = String(p?.sitio || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)) return s;
  const n = String(p?.nombre || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  for (const [re, d] of MARCAS) if (re.test(n)) return d;
  return null;
}

const ICONO = { suscripcion: "ph-play-circle", servicio: "ph-house-line", deuda: "ph-hand-coins", tdc: "ph-credit-card", otro: "ph-receipt" };

/** HTML del logo (img con respaldo a ícono). */
export function logoHTML(p, extra = "") {
  const ico = ICONO[p?.tipo] || ICONO.otro;
  const d = dominioDe(p);
  const respaldo = `<i class="ph-bold ${ico}"></i>`;
  if (!d) return `<span class="logo logo--ico ${extra}">${respaldo}</span>`;
  return `<span class="logo ${extra}"><img src="https://www.google.com/s2/favicons?domain=${d}&sz=64" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add('logo--ico');this.replaceWith(Object.assign(document.createElement('i'),{className:'ph-bold ${ico}'}))"></span>`;
}
