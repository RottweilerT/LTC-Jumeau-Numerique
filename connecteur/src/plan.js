"use strict";
/* Outils communs aux modifications du plan : chargement d'un plan, géométrie, recherche des lots. */
const D = require("./donnees");
const { COL } = require("./ecriture");

const TYPES = { armoire: "etagere", etagere: "etagere", coffre: "coffre", bureau: "bureau", table: "table", roulette: "roulette", sol: "sol", "au sol": "sol" };
const DEFAUTS = { etagere: { w: 1, d: .5, h: 2, niveaux: 4 }, coffre: { w: 1, d: 1, h: 1, niveaux: 5 }, bureau: { w: 1.4, d: .7, h: .75, niveaux: 1 }, table: { w: 1.6, d: .8, h: .75, niveaux: 1 }, roulette: { w: 1, d: .5, h: 1, niveaux: 1 }, sol: { w: 1, d: .5, h: 0, niveaux: 1 } };
const PREFIXE = { etagere: "A", coffre: "C", bureau: "B", table: "T", roulette: "R", sol: "S" };
const r2 = n => Math.round(n * 100) / 100;
const num = (v, d = 0) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : d; };

function lirePlan(arg) {
  if (arg === undefined || arg === null || arg === "") return 2; // par défaut : le Plan 2
  const p = +String(arg).replace(/\D/g, "");
  if (p !== 1 && p !== 2) throw new Error("Plan inconnu : indiquez 1 ou 2.");
  return p;
}
async function chargerPlan(source, plan) {
  const c = COL[plan];
  const [bat, racks, items] = await Promise.all([source.document("config", c.bat), source.collection(c.racks), source.collection(c.items)]);
  if (plan === 2 && !bat) throw new Error("Le Plan 2 n'existe pas encore : dans le jumeau, onglet Plan › Plan 2 › « Créer le Plan 2 ».");
  return { plan, col: c, bat: bat || {}, racks: new Map(Object.entries(racks).map(([id, r]) => [id, { id, ...r }])), items: new Map(Object.entries(items).map(([id, i]) => [id, { id, ...i }])) };
}
const nomP = p => `Plan ${p}`;
const kind = r => ["coffre", "bureau", "table", "roulette", "sol"].includes(r.type) ? r.type : "etagere";
function trouverContenant(P, code) {
  const c = String(code || "").trim().toUpperCase().replace(/^(ARMOIRE|COFFRE|ROULETTE|BUREAU|TABLE|AU SOL)\s+/, "");
  const l = [...P.racks.values()].filter(r => String(r.code || "").toUpperCase() === c);
  if (l.length === 1) return l[0];
  if (l.length > 1) throw new Error(`Plusieurs contenants portent le code « ${c} » dans le ${nomP(P.plan)}.`);
  const proches = [...P.racks.values()].map(r => String(r.code)).filter(x => x.toUpperCase().startsWith(c.slice(0, 1))).sort((a, b) => a.localeCompare(b, "fr", { numeric: true })).slice(0, 25);
  throw new Error(`Aucun contenant « ${c} » dans le ${nomP(P.plan)}.${proches.length ? " Codes proches : " + proches.join(", ") + "." : ""}`);
}
const itemsDe = (P, r) => [...P.items.values()].filter(i => i.rackId === r.id);
const codeLibre = (P, type) => { const p = PREFIXE[type] || "A", pris = new Set([...P.racks.values()].map(r => String(r.code).toUpperCase())); let k = 1; while (pris.has(p + k)) k++; return p + k; };
const nouvelId = () => Array.from({ length: 20 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 62)]).join("");

/* ---- Géométrie (mètres ; x vers la droite, y vers le bas du plan ; x, y = coin haut-gauche) ---- */
function limites(P) {
  const m = Array.isArray(P.bat.murs) ? P.bat.murs : [];
  if (!m.length) return { x0: 0, y0: 0, x1: num(P.bat.largeur, 30), y1: num(P.bat.profondeur, 20) };
  const xs = m.flatMap(w => [num(w.x1), num(w.x2)]), ys = m.flatMap(w => [num(w.y1), num(w.y2)]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
const rect = r => ({ x: num(r.x), y: num(r.y), w: num(r.w, 1), d: num(r.d, .5) });
const chevauche = (a, b) => { const A = rect(a), B = rect(b), e = .005; return A.x < B.x + B.w - e && B.x < A.x + A.w - e && A.y < B.y + B.d - e && B.y < A.y + A.d - e; };
function controlerPlace(P, r, sauf) {
  const pb = [], L = limites(P), R = rect(r);
  if (R.x < L.x0 - .01 || R.y < L.y0 - .01 || R.x + R.w > L.x1 + .01 || R.y + R.d > L.y1 + .01) pb.push(`sort du bâtiment (${r2(L.x1 - L.x0)} × ${r2(L.y1 - L.y0)} m)`);
  const gene = [...P.racks.values()].filter(o => o.id !== sauf && chevauche(r, o));
  if (gene.length) pb.push(`chevauche ${gene.map(D.nomEmplacement).join(", ")}`);
  return pb;
}
const decrireRack = r => `${D.nomEmplacement(r)} : x ${r2(num(r.x))} m, y ${r2(num(r.y))} m, ${r2(num(r.w, 1))} × ${r2(num(r.d, .5))} m, ${Math.max(1, r.niveaux | 0)} étage${(r.niveaux | 0) > 1 ? "s" : ""}`;

/* ---- Lots : liste demandée et informations (listings, puis fichiers des ventes, puis Plan 1) ---- */
function listeLots({ lots, plage } = {}) {
  const out = [];
  for (const x of [].concat(lots || [])) for (const p of String(x).split(/[\s,;]+/)) if (p.trim()) out.push(p.trim().toUpperCase());
  if (plage) {
    const m = /^\s*(\d+)\s*(?:-|à|a|→)\s*(\d+)\s*$/i.exec(String(plage));
    if (!m) throw new Error("Plage illisible : écrire par exemple « 40100-40160 ».");
    const a = +m[1], b = +m[2]; if (b < a || b - a > 2000) throw new Error("Plage invalide (2 000 lots au plus).");
    for (let n = a; n <= b; n++) out.push(String(n));
  }
  return [...new Set(out)];
}
function indexLots(d) {
  if (d._indexLots) return d._indexLots;
  const m = new Map();
  // 1. fichiers des ventes, 2. listings du plus ancien au plus récent (le plus récent l'emporte)
  for (const v of d.ventes.values()) { const c = D.catVente(d, v.id); if (c) for (const x of c.values()) m.set(String(x.l).toUpperCase(), { r: x.r, u: x.u, q: x.q, source: v.nom }); }
  const L = Object.entries((d.config.listings && d.config.listings.liste) || {}).map(([num, x]) => ({ num, ...x })).sort((a, b) => String(a.date || `${a.annee}-${String(a.mois).padStart(2, "0")}`).localeCompare(String(b.date || `${b.annee}-${String(b.mois).padStart(2, "0")}`)) || (+a.num - +b.num));
  for (const x of L) for (let k = 0; k < (x.parts || 1); k++) for (const l of ((d.config[`listing_${x.num}_${k}`] || {}).lots || [])) if (l.l) m.set(String(l.l).toUpperCase(), { r: l.r, u: l.u, q: l.q, source: `listing #${x.num}` });
  d._indexLots = m; return m;
}
function infoLot(d, lot) {
  const e = indexLots(d).get(String(lot).toUpperCase());
  if (e) { let u = String(e.u || "").trim(), q = +e.q || 0; const mx = /^([A-Za-z]+\s*\d*)\s*[x×*]\s*(\d+)$/.exec(u); if (mx) { u = mx[1].replace(/\s+/g, ""); q = q || +mx[2]; } return { connu: true, ref: e.r ? String(e.r) : "", unite: u, qte: q || 1, source: e.source }; }
  const c = d.catalogue.get(String(lot));
  if (c) return { connu: true, ref: c.idlot ? String(c.idlot) : "", unite: c.unite || "", qte: c.qte || 1, source: "Plan 1" };
  return { connu: false, ref: "", unite: "", qte: 1, source: "" };
}
const lotDe = it => String(it.lot ?? it.nom ?? "").trim().toUpperCase();
const estCaisse = it => it.lotDe != null && it.lotA != null;
function resumerLots(ls) {
  const n = ls.map(x => +x).filter(x => isFinite(x)).sort((a, b) => a - b); if (!n.length || n.length !== ls.length) return ls.slice(0, 12).join(", ") + (ls.length > 12 ? "…" : "");
  const p = []; let a = n[0], b = n[0];
  for (const x of n.slice(1)) { if (x === b + 1) b = x; else { p.push(a === b ? `${a}` : `${a}-${b}`); a = b = x; } }
  p.push(a === b ? `${a}` : `${a}-${b}`); return p.slice(0, 10).join(", ") + (p.length > 10 ? "…" : "");
}

// Vue « lecture » d'un plan pour les outils de consultation : Plan 1 = données habituelles, Plan 2 = ses propres contenants et lots
async function vuePlan(d, ctx, arg) {
  if (arg === undefined || arg === null || +arg === 1) return d;
  const P = await chargerPlan(ctx.source, 2), v = { ...d, racks: P.racks, items: P.items, plan: 2 };
  v.catalogue = D.catalogue(v); v.cats = d.cats; v.catsFor = new Map(); return v;
}

module.exports = { vuePlan, TYPES, DEFAUTS, r2, num, lirePlan, chargerPlan, nomP, kind, trouverContenant, itemsDe, codeLibre, nouvelId, limites, rect, chevauche, controlerPlace, decrireRack, listeLots, infoLot, lotDe, estCaisse, resumerLots };
