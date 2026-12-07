"use strict";
const D = require("../donnees"), P_ = require("../plan");
module.exports = {
  name: "deplacer_lots",
  title: "Déplacer des lots",
  ecrit: true,
  description: "Déplace des lots déjà rangés vers un autre contenant/étage du même plan : par liste ou plage de lots, ou tout le contenu d'un contenant (« depuis », éventuellement un seul étage), caisses comprises. Plan 2 par défaut ; le Plan 1 seulement sur demande explicite.",
  inputSchema: { type: "object", properties: { plan: { type: "integer", enum: [1, 2] }, lots: { type: "array", items: { type: "string" } }, plage: { type: "string" },
    depuis: { type: "string" }, depuis_etage: { type: "integer", minimum: 1 }, vers: { type: "string" }, etage: { type: "integer", minimum: 1 } }, required: ["vers", "etage"], additionalProperties: false },
  async executer(d, a, ctx) {
    const plan = P_.lirePlan(a.plan), P = await P_.chargerPlan(ctx.source, plan), cible = P_.trouverContenant(P, a.vers);
    if (a.etage > Math.max(1, cible.niveaux | 0)) throw new Error(`${D.nomEmplacement(cible)} n'a que ${cible.niveaux} étage(s).`);
    const lots = new Set(P_.listeLots(a)), dep = a.depuis ? P_.trouverContenant(P, a.depuis) : null;
    if (!lots.size && !dep) throw new Error("Indiquez des lots, une plage ou un contenant de départ.");
    const vis = [...P.items.values()].filter(it => (!dep || it.rackId === dep.id) && (!a.depuis_etage || it.niveau === a.depuis_etage) && (!lots.size || (P_.estCaisse(it) ? false : lots.has(P_.lotDe(it)))));
    const absents = [...lots].filter(l => !vis.some(i => P_.lotDe(i) === l));
    if (!vis.length) throw new Error(`Aucun de ces lots n'est rangé dans le ${P_.nomP(plan)}${absents.length ? " : utilisez ranger_lots pour les placer" : ""}.`);
    const t = new Date().toISOString(), act = ctx.action(`Déplacement de ${vis.length} fiche(s) vers ${D.nomEmplacement(cible)} (${P_.nomP(plan)})`);
    for (const { id, ...x } of vis) await act.poser(P.col.items, id, { ...x, rackId: cible.id, niveau: a.etage, maj: t, majPar: "claude" });
    act.terminer();
    return `${P_.nomP(plan)} — ${vis.length} fiche${vis.length > 1 ? "s" : ""} déplacée${vis.length > 1 ? "s" : ""} vers ${D.nomEmplacement(cible)}, étage ${a.etage}.${absents.length ? `\nPas rangés dans ce plan (ignorés) : ${P_.resumerLots(absents)}.` : ""}`;
  }
};
