#!/usr/bin/env node
"use strict";
/* Serveur MCP (protocole « stdio ») du connecteur LTC Jumeau.
   Consultation en lecture seule ; modification limitée au plan (contenants et lots), Plan 2 par défaut.
   Claude pour ordinateur lance ce programme et dialogue avec lui en JSON-RPC, une ligne par message.
   Journal : uniquement sur la sortie d'erreur, sans aucune donnée (nom d'outil, durée, réussite ou échec). */
const readline = require("readline");
const { ouvrirSource } = require("./firestore");
const E = require("./ecriture");
const D = require("./donnees");
const OUTILS = require("./outils");
const VERSION = require("../manifest.json").version;
const VERSIONS_PROTOCOLE = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const journal = m => process.stderr.write(`[ltc-jumeau] ${m}\n`);
const envoyer = o => process.stdout.write(JSON.stringify(o) + "\n");
let source = null, ecrivain = null; // ouverts une fois, gardés pendant la session

const INSTRUCTIONS = "Connecteur du jumeau numérique de Le Timbre Classique (plan du bâtiment, lots rangés, caisses, ventes, visites clients, impression des fiches, listings). " +
  "Les clients sont désignés uniquement par leur n° dans la vente : leurs noms ne sont jamais transmis, ne les demande pas. Heures en heure de Paris. " +
  "Modification du plan (decrire_plan, modifier_contenant, creer_contenant, supprimer_contenant, ranger_lots, retirer_lots, deplacer_lots, annuler_modification) : mode direct, applique tout de suite ce que l'utilisateur demande et résume en une ou deux lignes. " +
  "Toujours sur le Plan 2 (nouveau plan en réaménagement) par défaut ; le Plan 1 (plan actuel, utilisé par les visites clients) seulement si l'utilisateur dit explicitement « Plan 1 ». " +
  "Avant de placer ou déplacer un contenant, appelle decrire_plan pour connaître les positions (mètres, x vers la droite, y vers le bas du plan). " +
  "Demande confirmation avant supprimer_contenant et avant de retirer plus de 20 lots. Les ventes, visites, listings et profils ne peuvent pas être modifiés. En cas d'erreur de l'utilisateur ou de doute, propose annuler_modification.";

async function traiter(m) {
  const { id, method, params } = m;
  if (method === "initialize") {
    const demande = params && params.protocolVersion;
    return { protocolVersion: VERSIONS_PROTOCOLE.includes(demande) ? demande : VERSIONS_PROTOCOLE[1], capabilities: { tools: { listChanged: false } }, serverInfo: { name: "ltc-jumeau-lecture", title: "LTC Jumeau (lecture seule)", version: VERSION }, instructions: INSTRUCTIONS };
  }
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: OUTILS.map(o => ({ name: o.name, title: o.title, description: o.description, inputSchema: o.inputSchema, annotations: { title: o.title, readOnlyHint: !o.ecrit, destructiveHint: !!o.detruit, idempotentHint: !o.ecrit, openWorldHint: false } })) };
  if (method === "tools/call") {
    const o = OUTILS.find(x => x.name === (params && params.name));
    if (!o) throw Object.assign(new Error("Outil inconnu"), { code: -32602 });
    const t0 = Date.now();
    try {
      source = source || ouvrirSource();
      const d = await D.charger(source);
      const ctx = { source, ecrivain: () => (ecrivain = ecrivain || E.ouvrirEcrivain()), action: resume => E.action(source, ctx.ecrivain(), resume) };
      if (o.ecrit && o.name !== "annuler_modification") ctx.ecrivain(); // vérifie tout de suite que l'écriture est activée
      let texte;
      try { texte = await o.executer(d, (params && params.arguments) || {}, ctx); }
      finally { if (o.ecrit) D.viderCache(); }
      journal(`${o.name} : réussi (${Date.now() - t0} ms)`);
      return { content: [{ type: "text", text: texte }], isError: false };
    } catch (e) {
      journal(`${o.name} : échec (${Date.now() - t0} ms)`);
      return { content: [{ type: "text", text: "Erreur : " + (e && e.message || "inconnue") }], isError: true };
    }
  }
  if (id === undefined) return undefined; // notification (ex. notifications/initialized) : pas de réponse
  throw Object.assign(new Error("Méthode inconnue : " + method), { code: -32601 });
}

const rl = readline.createInterface({ input: process.stdin });
rl.on("line", async ligne => {
  if (!ligne.trim()) return;
  let m; try { m = JSON.parse(ligne); } catch (_) { envoyer({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON illisible" } }); return; }
  try {
    const r = await traiter(m);
    if (m.id !== undefined && r !== undefined) envoyer({ jsonrpc: "2.0", id: m.id, result: r });
  } catch (e) {
    if (m.id !== undefined) envoyer({ jsonrpc: "2.0", id: m.id, error: { code: e.code || -32603, message: e.message } });
  }
});
journal(`démarré (version ${VERSION})`);
