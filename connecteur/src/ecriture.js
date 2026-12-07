"use strict";
/* Écriture dans le plan du jumeau — SEULEMENT les contenants et leur contenu.
   Trois verrous :
   1. ce module n'accepte que 4 collections : racks, items (Plan 1) et racks_plan2, items_plan2 (Plan 2) ;
   2. il écrit avec le compte Firebase « claude@… », que les règles de la base limitent à ces 4 collections ;
   3. les lectures restent faites par la clé « lecture seule » (firestore.js).
   Chaque action est notée dans un journal local (sur le PC) pour pouvoir l'annuler. Le journal ne contient
   que des emplacements et des n° de lots, jamais de client. */
const fs = require("fs"), os = require("os"), path = require("path");
const { champs, transport } = require("./firestore");

const COMPTE = "claude@ltc-jumeau-numerique.firebaseapp.com";
const CLE_WEB = "AIzaSyCwDIW0f71vb_WknIn9bCa7ufx5VSBh4vM"; // clé web publique du projet (la même que dans firebase-config.js)
const PROJET = "ltc-jumeau-numerique";
const REFERER = "https://rottweilert.github.io/LTC-Jumeau-Numerique/";
const AUTORISEES = new Set(["racks", "items", "racks_plan2", "items_plan2"]);
const COL = { 1: { racks: "racks", items: "items", bat: "batiment" }, 2: { racks: "racks_plan2", items: "items_plan2", bat: "batiment_plan2" } };

/* ---- Encodage au format REST de Firestore ---- */
function enValeur(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(enValeur) } };
  if (typeof v === "object") return { mapValue: { fields: enChamps(v) } };
  return { stringValue: String(v) };
}
const enChamps = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, enValeur(v)]));
const verifierCol = col => { if (!AUTORISEES.has(col)) throw new Error(`Écriture refusée : « ${col} » n'est pas une collection du plan.`); };
const idSur = id => { if (!/^[A-Za-z0-9_-]{1,120}$/.test(String(id))) throw new Error("Identifiant refusé."); return String(id); };

/* ---- Écrivain Firestore (compte « claude ») ---- */
function ecrivainFirestore(motDePasse) {
  let jeton = null, expire = 0;
  async function connexion() {
    if (jeton && Date.now() < expire - 60000) return jeton;
    const r = await module.exports.transport(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${CLE_WEB}`,
      { method: "POST", headers: { "Content-Type": "application/json", Referer: REFERER }, body: JSON.stringify({ email: COMPTE, password: motDePasse, returnSecureToken: true }) });
    if (!r.ok) throw new Error(r.status === 400 ? "Connexion du compte « claude » refusée : mot de passe incorrect, ou compte pas encore créé dans Firebase › Authentication." : `Connexion impossible (${r.status}).`);
    const d = await r.json(); jeton = d.idToken; expire = Date.now() + (+d.expiresIn || 3600) * 1000;
    return jeton;
  }
  const url = (col, id) => `https://firestore.googleapis.com/v1/projects/${PROJET}/databases/(default)/documents/${col}/${id}`;
  async function envoyer(methode, col, id, corps) {
    verifierCol(col); idSur(id);
    const r = await module.exports.transport(url(col, id), { method: methode, headers: { Authorization: "Bearer " + await connexion(), "Content-Type": "application/json", Referer: REFERER }, body: corps ? JSON.stringify(corps) : undefined });
    if (r.status === 403) throw new Error("La base refuse l'écriture : les règles autorisant le compte « claude » ne sont pas encore publiées dans Firebase.");
    if (!r.ok && !(methode === "DELETE" && r.status === 404)) throw new Error(`Écriture refusée par la base (${r.status}).`);
  }
  return {
    async poser(col, id, donnees) { await envoyer("PATCH", col, id, { fields: enChamps(donnees) }); },
    async retirer(col, id) { await envoyer("DELETE", col, id); }
  };
}

/* ---- Écrivain « fausse base » pour les tests ---- */
function ecrivainFichier(chemin) {
  const maj = f => { const j = JSON.parse(fs.readFileSync(chemin, "utf8")); const c = j.collections || j; f(c); fs.writeFileSync(chemin, JSON.stringify(j)); };
  return {
    async poser(col, id, donnees) { verifierCol(col); idSur(id); maj(c => { (c[col] = c[col] || {})[id] = JSON.parse(JSON.stringify(donnees)); }); },
    async retirer(col, id) { verifierCol(col); idSur(id); maj(c => { if (c[col]) delete c[col][id]; }); }
  };
}

function ouvrirEcrivain() {
  if (process.env.JUMEAU_FAUSSE_BASE) return ecrivainFichier(process.env.JUMEAU_FAUSSE_BASE);
  const mdp = process.env.JUMEAU_MDP_CLAUDE;
  if (!mdp || mdp.startsWith("${")) throw new Error("Modification du plan pas encore activée : indiquez le mot de passe du compte « claude » dans Claude › Paramètres › Extensions › LTC Jumeau.");
  return ecrivainFirestore(mdp);
}

/* ---- Journal local des actions (pour « annuler ») ---- */
const cheminJournal = () => process.env.JUMEAU_JOURNAL || path.join(os.homedir(), ".ltc-jumeau", "journal-claude.json");
function lireJournal() { try { return JSON.parse(fs.readFileSync(cheminJournal(), "utf8")); } catch (_) { return []; } }
function ecrireJournal(j) { const c = cheminJournal(); fs.mkdirSync(path.dirname(c), { recursive: true }); fs.writeFileSync(c, JSON.stringify(j.slice(-200))); }

/* Une « action » regroupe plusieurs écritures ; on garde l'état avant/après de chaque document touché. */
function action(source, ecrivain, resume) {
  const ops = [];
  const lireDoc = (col, id) => source.document(col, id);
  return {
    async poser(col, id, donnees) { const avant = await lireDoc(col, id); await ecrivain.poser(col, id, donnees); ops.push({ col, id, avant, apres: donnees }); },
    async retirer(col, id) { const avant = await lireDoc(col, id); if (!avant) return; await ecrivain.retirer(col, id); ops.push({ col, id, avant, apres: null }); },
    terminer() { if (!ops.length) return; const j = lireJournal(); j.push({ t: new Date().toISOString(), resume, ops }); ecrireJournal(j); },
    get n() { return ops.length; }
  };
}

const egal = (a, b) => JSON.stringify(trier(a)) === JSON.stringify(trier(b));
function trier(o) { if (Array.isArray(o)) return o.map(trier); if (o && typeof o === "object") return Object.fromEntries(Object.keys(o).sort().map(k => [k, trier(o[k])])); return o; }

async function annuler(source, ecrivain, n) {
  const j = lireJournal(); if (!j.length) return { faites: [], conflits: 0 };
  const faites = [], k = Math.max(1, Math.min(+n || 1, j.length)); let conflits = 0;
  for (let i = 0; i < k; i++) {
    const a = j.pop();
    for (const op of [...a.ops].reverse()) {
      const actuel = await source.document(op.col, op.id);
      if (!egal(actuel, op.apres)) { conflits++; continue; } // modifié depuis par quelqu'un : on n'écrase pas
      if (op.avant) await ecrivain.poser(op.col, op.id, op.avant); else await ecrivain.retirer(op.col, op.id);
    }
    faites.push(a);
  }
  ecrireJournal(j);
  return { faites, conflits };
}

module.exports = { ouvrirEcrivain, action, annuler, lireJournal, COL, AUTORISEES, enChamps, champs, transport };
