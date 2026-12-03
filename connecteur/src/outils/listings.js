"use strict";
/* Listings des ventes (onglet « Listings » de l'appli) : base à part, gardée dans config/listings et config/listing_<n°>_<k>.
   Sans argument : la liste des listings. Avec « numero » : dans quels listings figure ce n° de lot ou cette réf.
   Avec « listing » : le détail d'un listing (formats, et ses lots si « lots » est demandé). */
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const TYPES = { piece: "vente à la pièce", collection: "vente collection", suisse: "vente en Suisse" };
const dateFr = d => d ? d.split("-").reverse().join("/") : "";
const titre = m => `Listing #${m.num} · ${m.vente || m.code} · ${m.date ? "vente du " + dateFr(m.date) : MOIS[(m.mois || 1) - 1] + " " + m.annee}`;
const cleDate = x => x.date || `${x.annee}-${String(x.mois).padStart(2, "0")}-00`;
const ordre = (a, b) => cleDate(b).localeCompare(cleDate(a)) || (+b.num - +a.num);
const fmtLot = x => `lot ${x.l || "—"} · réf. ${x.r || "—"} · ${x.u || "—"}${x.q && x.q !== 1 ? " × " + x.q : ""}`;
function listings(d) {
  const l = (d.config.listings && d.config.listings.liste) || {};
  return Object.entries(l).filter(([, x]) => x && x.nom).map(([num, x]) => ({ num, ...x })).sort(ordre);
}
function lots(d, m) { const out = []; for (let k = 0; k < (m.parts || 1); k++) out.push(...(((d.config[`listing_${m.num}_${k}`] || {}).lots) || [])); return out; }
function trouverListing(tous, q) {
  const s = String(q).trim().toLowerCase().replace(/^#/, "").replace(/^listing\s*/, "");
  return tous.find(m => m.num === s) || tous.find(m => String(m.nom).toLowerCase().includes(s)) || tous.find(m => `${m.vente} ${MOIS[m.mois - 1]} ${m.annee} ${dateFr(m.date)}`.toLowerCase().includes(s));
}
module.exports = {
  name: "listings",
  title: "Listings des ventes",
  description: "Listings Excel des ventes gardés dans le jumeau (onglet « Listings » : VSO = vente sur offres, VEI = vente express internet, VS-xxx = vente spéciale, VColl = vente collection, SA = Stamp Auction en Suisse). Sans argument : liste des listings (n°, vente, mois, nombre de lots, formats). Avec « numero » : dans quels listings figure un n° de lot ou une réf. à 6 chiffres (utile pour l'historique d'un lot repassé de vente en vente). Avec « listing » (n° du listing, ex. 71, ou « VSO 246 ») : détail d'un listing, et ses lots si « lots » est vrai (filtrables par « format »).",
  inputSchema: { type: "object", properties: {
    numero: { type: "string", description: "N° de lot ou réf. à 6 chiffres à chercher dans tous les listings" },
    listing: { type: "string", description: "N° du listing (ex. 71) ou nom de la vente (ex. VSO 246, VColl décembre 2026)" },
    lots: { type: "boolean", description: "Avec « listing » : donner la liste des lots (500 au plus)" },
    format: { type: "string", description: "Avec « lots » : seulement ce format (ex. SF, Single lot, B8)" } }, additionalProperties: false },
  async executer(d, { numero, listing, lots: avecLots, format } = {}) {
    const tous = listings(d);
    if (!tous.length) return "Aucun listing n'est enregistré dans le jumeau (onglet Listings).";
    if (numero) {
      const q = String(numero).trim().toUpperCase().replace(/\s+/g, "");
      const res = [];
      for (const m of tous) for (const x of lots(d, m)) if (x.l === q || x.r === q) res.push(`- ${titre(m)} : ${fmtLot(x)}`);
      return res.length ? `${q} figure dans ${res.length} ligne${res.length > 1 ? "s" : ""} de listing :\n${res.join("\n")}` : `${q} ne figure dans aucun listing (n° de lot ou réf. exacts).`;
    }
    if (listing) {
      const m = trouverListing(tous, listing);
      if (!m) throw new Error(`Aucun listing ne correspond à « ${listing} ». Listings : ${tous.map(x => "#" + x.num + " " + x.vente).join(", ")}`);
      const out = [`${titre(m)} — ${TYPES[m.type] || m.type} — ${m.n} lots${m.sansNumero ? ` (dont ${m.sansNumero} sans n° de lot, repérés par leur réf.)` : ""} — fichier ${m.nom}.xlsx`,
        "Formats : " + Object.entries(m.formats || {}).sort((a, b) => b[1] - a[1]).map(([f, n]) => `${f} ${n}`).join(", ")];
      if (avecLots) {
        const f = format ? String(format).trim().toLowerCase() : "";
        const l = lots(d, m).filter(x => !f || String(x.u || "").toLowerCase() === f);
        out.push(`${l.length} lot${l.length > 1 ? "s" : ""}${f ? " au format " + format : ""}${l.length > 500 ? " (500 premiers)" : ""} :`, ...l.slice(0, 500).map(x => "- " + fmtLot(x)));
      }
      return out.join("\n");
    }
    return tous.map(m => `- ${titre(m)} — ${TYPES[m.type] || m.type} — ${m.n} lots — ` + Object.entries(m.formats || {}).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([f, n]) => `${f} ${n}`).join(", ")).join("\n");
  }
};
