"use strict";
const D = require("../donnees"), P_ = require("../plan");
module.exports = {
  name: "supprimer_contenant",
  title: "Supprimer un contenant vide",
  ecrit: true, detruit: true,
  description: "Supprime un contenant du plan, seulement s'il est vide (aucun lot dedans). Demander confirmation à l'utilisateur avant. Plan 2 par défaut ; le Plan 1 seulement sur demande explicite.",
  inputSchema: { type: "object", properties: { plan: { type: "integer", enum: [1, 2] }, code: { type: "string" } }, required: ["code"], additionalProperties: false },
  async executer(d, a, ctx) {
    const plan = P_.lirePlan(a.plan), P = await P_.chargerPlan(ctx.source, plan), r = P_.trouverContenant(P, a.code), n = P_.itemsDe(P, r).length;
    if (n) throw new Error(`${D.nomEmplacement(r)} contient ${n} fiche${n > 1 ? "s" : ""} : videz-le d'abord (retirer_lots ou deplacer_lots).`);
    const act = ctx.action(`Suppression de ${D.nomEmplacement(r)} (${P_.nomP(plan)})`);
    await act.retirer(P.col.racks, r.id); act.terminer();
    return `${P_.nomP(plan)} — ${D.nomEmplacement(r)} supprimé (il était vide). « annuler_modification » le remet.`;
  }
};
