"use strict";
const D = require("../donnees"), P_ = require("../plan");
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
function lotsListing(d, q) {
  const L = Object.entries((d.config.listings && d.config.listings.liste) || {}).map(([num, x]) => ({ num, ...x }));
  const s = String(q).trim().toLowerCase().replace(/^#/, "").replace(/^listing\s*/, "");
  const m = L.find(x => x.num === s) || L.find(x => String(x.nom).toLowerCase().includes(s)) || L.find(x => `${x.vente} ${MOIS[(x.mois || 1) - 1]} ${x.annee}`.toLowerCase().includes(s));
  if (!m) throw new Error(`Listing « ${q} » introuvable.`);
  const out = []; for (let k = 0; k < (m.parts || 1); k++) out.push(...(((d.config[`listing_${m.num}_${k}`] || {}).lots) || []));
  return { m, lots: out.filter(x => x.l) };
}
module.exports = {
  name: "ranger_lots",
  title: "Ranger des lots dans un contenant",
  ecrit: true,
  description: "Range des lots dans un contenant, à un étage (1 = en bas) ou répartis sur plusieurs étages dans l'ordre donné (ex. du haut vers le bas). Lots donnés par liste ou par plage (ex. 40100-40160), éventuellement limités aux lots d'un listing et/ou d'un format. Réf. et format sont repris automatiquement des listings et fichiers des ventes. Option « caisse » : met tous ces lots dans une seule caisse/boîte nommée. Un lot déjà rangé ailleurs dans le même plan n'est pas dupliqué : il est signalé, ou déplacé si « deplacer » est vrai. Les n° inconnus de tous les listings sont refusés sauf « accepter_inconnus ». 500 lots au plus par appel. Plan 2 par défaut ; le Plan 1 seulement sur demande explicite.",
  inputSchema: { type: "object", properties: {
    plan: { type: "integer", enum: [1, 2] }, code: { type: "string", description: "Contenant, ex. A26" },
    etage: { type: "integer", minimum: 1 }, etages: { type: "array", items: { type: "integer", minimum: 1 }, description: "Plusieurs étages, remplis dans cet ordre (répartition égale)" },
    lots: { type: "array", items: { type: "string" } }, plage: { type: "string", description: "ex. 40100-40160" },
    listing: { type: "string", description: "Limiter aux lots de ce listing (n° ou nom, ex. 71, VColl janvier 2027)" }, format: { type: "string", description: "Limiter à ce format (ex. B8, A, SF)" },
    caisse: { type: "string", description: "Nom de la caisse/boîte qui regroupe ces lots (ex. Caisse 4)" }, note: { type: "string" },
    deplacer: { type: "boolean" }, accepter_inconnus: { type: "boolean" } }, required: ["code"], additionalProperties: false },
  async executer(d, a, ctx) {
    const plan = P_.lirePlan(a.plan), P = await P_.chargerPlan(ctx.source, plan), r = P_.trouverContenant(P, a.code), nE = Math.max(1, r.niveaux | 0);
    let lots = P_.listeLots(a), src = null;
    if (a.listing) { src = lotsListing(d, a.listing); const set = new Set(src.lots.map(x => String(x.l).toUpperCase())); lots = lots.length ? lots.filter(l => set.has(l)) : [...set]; }
    if (a.format) { const f = String(a.format).toUpperCase().replace(/\s+/g, ""); lots = lots.filter(l => String(P_.infoLot(d, l).unite).toUpperCase().replace(/\s+/g, "") === f); }
    if (!lots.length) throw new Error("Aucun lot à ranger (vérifiez la liste, la plage, le listing ou le format).");
    if (lots.length > 500) throw new Error(`${lots.length} lots : 500 au plus par appel. Découpez la plage.`);
    lots.sort((x, y) => x.localeCompare(y, "fr", { numeric: true }));
    const etages = a.etages && a.etages.length ? a.etages : [a.etage || 1];
    const trop = etages.filter(e => e > nE); if (trop.length) throw new Error(`${D.nomEmplacement(r)} n'a que ${nE} étage${nE > 1 ? "s" : ""} (étage ${nE} en haut). Ajoutez des étages avec modifier_contenant si besoin.`);
    const infos = new Map(lots.map(l => [l, P_.infoLot(d, l)]));
    const inconnus = lots.filter(l => !infos.get(l).connu);
    if (inconnus.length && !a.accepter_inconnus) throw new Error(`${inconnus.length} n° absents de tous les listings et fichiers de ventes : ${P_.resumerLots(inconnus)}. Vérifiez, ou relancez avec « accepter_inconnus » si l'utilisateur confirme.`);
    // déjà rangés dans ce plan ?
    const ou = new Map(); for (const it of P.items.values()) if (!P_.estCaisse(it)) ou.set(P_.lotDe(it), it);
    const t = new Date().toISOString(), act = ctx.action(`Rangement de ${lots.length} lot(s) dans ${D.nomEmplacement(r)} (${P_.nomP(plan)})`);
    const parEtage = Math.ceil(lots.length / etages.length), niveau = i => etages[Math.min(etages.length - 1, Math.floor(i / parEtage))];
    const ignores = [], deplaces = [], poses = [];
    if (a.caisse) {
      const num = lots.map(Number); if (num.some(x => !isFinite(x))) throw new Error("Une caisse ne peut regrouper que des n° de lots numériques.");
      const it = { nom: String(a.caisse).trim(), lotDe: Math.min(...num), lotA: Math.max(...num), lots: num.sort((x, y) => x - y), contenu: lots.map(l => { const e = infos.get(l), c = { l: +l }; if (e.ref) c.r = e.ref; if (e.unite) c.f = e.unite; return c; }), rackId: r.id, niveau: etages[0], note: a.note || "", maj: t, majPar: "claude" };
      await act.poser(P.col.items, `cl-${r.id}-caisse-${P_.nouvelId().slice(0, 8)}`, it); act.terminer();
      return `${P_.nomP(plan)} — ${D.nomEmplacement(r)}, étage ${etages[0]} : « ${it.nom} » créée avec ${lots.length} lots (${P_.resumerLots(lots)}).`;
    }
    for (const [i, l] of lots.entries()) {
      const e = infos.get(l), N = niveau(i), deja = ou.get(l);
      if (deja) {
        if (deja.rackId === r.id && deja.niveau === N) { ignores.push(l); continue; }
        if (!a.deplacer) { ignores.push(l); continue; }
        const { id, ...x } = deja; await act.poser(P.col.items, id, { ...x, rackId: r.id, niveau: N, maj: t, majPar: "claude" }); deplaces.push(l); continue;
      }
      const it = { nom: l, ref: e.ref, qte: e.qte, unite: e.unite, note: a.note || "", rackId: r.id, niveau: N, maj: t, majPar: "claude" };
      await act.poser(P.col.items, `cl-${r.id}-${l.replace(/[^A-Za-z0-9]/g, "")}`.slice(0, 100), it); poses.push(l);
    }
    act.terminer();
    const rep = etages.length > 1 ? ` (répartis sur les étages ${etages.join(", ")})` : `, étage ${etages[0]}`;
    const out = [`${P_.nomP(plan)} — ${D.nomEmplacement(r)}${rep} : ${poses.length} lot${poses.length > 1 ? "s" : ""} rangé${poses.length > 1 ? "s" : ""}${poses.length ? " (" + P_.resumerLots(poses) + ")" : ""}.`];
    if (deplaces.length) out.push(`${deplaces.length} déplacé(s) depuis un autre emplacement : ${P_.resumerLots(deplaces)}.`);
    const ailleurs = ignores.filter(l => ou.get(l).rackId !== r.id || ou.get(l).niveau !== niveau(lots.indexOf(l)));
    if (ailleurs.length) out.push(`${ailleurs.length} déjà rangé(s) ailleurs, laissé(s) en place : ${ailleurs.slice(0, 15).map(l => `${l} (${D.lieu({ racks: P.racks }, ou.get(l))})`).join(", ")}${ailleurs.length > 15 ? "…" : ""}. Relancer avec « deplacer » pour les déplacer.`);
    const la = ignores.length - ailleurs.length; if (la) out.push(`${la} déjà à cet endroit.`);
    if (inconnus.length) out.push(`${inconnus.length} n° inconnus des listings rangés sans réf. ni format.`);
    if (src) out.push(`Source : listing #${src.m.num}.`);
    return out.join("\n");
  }
};
