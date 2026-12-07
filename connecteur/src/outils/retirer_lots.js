"use strict";
const D = require("../donnees"), P_ = require("../plan");
module.exports = {
  name: "retirer_lots",
  title: "Retirer des lots du plan",
  ecrit: true, detruit: true,
  description: "Retire des lots du plan (ils ne sont plus rangés nulle part ; les contenants restent). Par liste ou plage de lots, et/ou tout le contenu d'un contenant (ou d'un de ses étages), caisses comprises. Une caisse dont une partie seulement des lots est visée n'est pas retirée (elle est signalée). Au-delà de 20 lots, demander d'abord confirmation à l'utilisateur. Plan 2 par défaut ; le Plan 1 seulement sur demande explicite.",
  inputSchema: { type: "object", properties: { plan: { type: "integer", enum: [1, 2] }, lots: { type: "array", items: { type: "string" } }, plage: { type: "string" }, code: { type: "string", description: "Contenant à vider (ou à qui limiter)" }, etage: { type: "integer", minimum: 1 } }, additionalProperties: false },
  async executer(d, a, ctx) {
    const plan = P_.lirePlan(a.plan), P = await P_.chargerPlan(ctx.source, plan);
    const lots = new Set(P_.listeLots(a)), r = a.code ? P_.trouverContenant(P, a.code) : null;
    if (!lots.size && !r) throw new Error("Indiquez des lots, une plage ou un contenant.");
    const vis = [], mixtes = [];
    for (const it of P.items.values()) {
      if (r && it.rackId !== r.id) continue; if (a.etage && it.niveau !== a.etage) continue;
      if (!lots.size) { vis.push(it); continue; }
      if (P_.estCaisse(it)) { const ls = (it.lots || it.contenu || []).map(x => String(x.l ?? x)); const k = ls.filter(l => lots.has(l)).length; if (k && k === ls.length) vis.push(it); else if (k) mixtes.push(it); }
      else if (lots.has(P_.lotDe(it))) vis.push(it);
    }
    if (!vis.length) return `${P_.nomP(plan)} — rien à retirer.${mixtes.length ? ` ${mixtes.length} caisse(s) contiennent une partie de ces lots : ${mixtes.map(c => c.nom).join(", ")} (non retirées).` : ""}`;
    const act = ctx.action(`Retrait de ${vis.length} fiche(s) (${P_.nomP(plan)})`);
    for (const it of vis) await act.retirer(P.col.items, it.id);
    act.terminer();
    const parR = new Map(); for (const it of vis) parR.set(it.rackId, (parR.get(it.rackId) || 0) + 1);
    const restent = [...parR.keys()].map(id => [P.racks.get(id), [...P.items.values()].filter(i => i.rackId === id).length - parR.get(id)]);
    return [`${P_.nomP(plan)} — ${vis.length} fiche${vis.length > 1 ? "s" : ""} retirée${vis.length > 1 ? "s" : ""} (${P_.resumerLots(vis.filter(i => !P_.estCaisse(i)).map(P_.lotDe))}${vis.some(P_.estCaisse) ? ` + ${vis.filter(P_.estCaisse).length} caisse(s)` : ""}).`,
      `Contenants : ${restent.map(([rk, n]) => `${rk ? D.nomEmplacement(rk) : "?"} ${n ? `(${n} fiche(s) restent)` : "(vide)"}`).join(", ")}.`,
      mixtes.length ? `Non retirées (caisses mixtes) : ${mixtes.map(c => c.nom).join(", ")}.` : ""].filter(Boolean).join("\n");
  }
};
