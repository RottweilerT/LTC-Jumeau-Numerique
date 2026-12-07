"use strict";
const D = require("../donnees"), P_ = require("../plan");
module.exports = {
  name: "decrire_plan",
  title: "Décrire le plan",
  description: "Décrit un plan du bâtiment pour pouvoir le modifier : dimensions, murs, portes, fenêtres, zones et tous les contenants avec leur position (x, y en mètres, coin haut-gauche ; x vers la droite, y vers le bas du plan), leur taille, leurs étages et leur remplissage. Plan 2 par défaut (le plan en cours de réaménagement) ; Plan 1 = plan actuel des visites. À appeler avant de déplacer ou créer un contenant.",
  inputSchema: { type: "object", properties: { plan: { type: "integer", enum: [1, 2], description: "1 = plan actuel, 2 = nouveau plan (par défaut)" }, type: { type: "string", description: "Facultatif : seulement ce type (armoire, coffre, roulette, table, bureau, sol)" } }, additionalProperties: false },
  async executer(d, args, ctx) {
    const P = await P_.chargerPlan(ctx.source, P_.lirePlan(args.plan)), L = P_.limites(P);
    const out = [`${P_.nomP(P.plan)} — bâtiment de ${P_.r2(L.x1 - L.x0)} × ${P_.r2(L.y1 - L.y0)} m (x de ${P_.r2(L.x0)} à ${P_.r2(L.x1)}, y de ${P_.r2(L.y0)} à ${P_.r2(L.y1)} ; y = 0 en haut du plan).`];
    const m = Array.isArray(P.bat.murs) ? P.bat.murs : [];
    const ouv = m.filter(w => w.type === "porte" || w.type === "fenetre");
    if (ouv.length) out.push("Ouvertures : " + ouv.map(w => `${w.type === "porte" ? "porte" : "fenêtre"} (${P_.r2(+w.x1)};${P_.r2(+w.y1)})→(${P_.r2(+w.x2)};${P_.r2(+w.y2)})`).join(" ; "));
    if ((P.bat.zones || []).length) out.push("Zones : " + P.bat.zones.map(z => `${z.nom || z.id} (x ${z.x}, y ${z.y}, ${z.w} × ${z.d} m)`).join(" ; "));
    const t = args.type ? (P_.TYPES[String(args.type).toLowerCase()] || args.type) : null;
    const rs = [...P.racks.values()].filter(r => !t || P_.kind(r) === t).sort((a, b) => String(a.code).localeCompare(String(b.code), "fr", { numeric: true }));
    out.push(`\n${rs.length} contenant${rs.length > 1 ? "s" : ""} :`);
    for (const r of rs) { const n = P_.itemsDe(P, r).length; out.push(`- ${P_.decrireRack(r)} — ${n ? n + " fiche" + (n > 1 ? "s" : "") : "vide"}`); }
    return out.join("\n");
  }
};
