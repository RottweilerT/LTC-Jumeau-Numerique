"use strict";
const D = require("../donnees"), P_ = require("../plan");
module.exports = {
  name: "creer_contenant",
  title: "Créer un contenant",
  ecrit: true,
  description: "Ajoute un contenant au plan (armoire, coffre, roulette, table, bureau, au sol). Position au choix : x, y (m, coin haut-gauche) ; ou « entre » deux contenants (au milieu) ; ou « a_cote_de » un contenant (côté gauche, droite, haut, bas ; collé, ou à « ecart » m). Taille et étages par défaut selon le type. Code libre attribué si absent. Refuse un chevauchement ou une sortie du bâtiment (sauf « forcer »). Plan 2 par défaut ; le Plan 1 seulement sur demande explicite.",
  inputSchema: { type: "object", properties: {
    plan: { type: "integer", enum: [1, 2] }, type: { type: "string", description: "armoire (défaut), coffre, roulette, table, bureau, sol" }, code: { type: "string" },
    x: { type: "number" }, y: { type: "number" }, entre: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 },
    a_cote_de: { type: "string" }, cote: { type: "string", enum: ["gauche", "droite", "haut", "bas"] }, ecart: { type: "number" },
    largeur: { type: "number" }, profondeur: { type: "number" }, hauteur: { type: "number" }, etages: { type: "integer", minimum: 1, maximum: 20 },
    forcer: { type: "boolean" } }, additionalProperties: false },
  async executer(d, a, ctx) {
    const plan = P_.lirePlan(a.plan), P = await P_.chargerPlan(ctx.source, plan);
    const type = P_.TYPES[String(a.type || "armoire").toLowerCase()]; if (!type) throw new Error("Type inconnu : armoire, coffre, roulette, table, bureau ou sol.");
    const def = P_.DEFAUTS[type], code = a.code ? String(a.code).trim().toUpperCase() : P_.codeLibre(P, type);
    if ([...P.racks.values()].some(o => String(o.code).toUpperCase() === code)) throw new Error(`Le code ${code} est déjà pris dans le ${P_.nomP(plan)}.`);
    const r = { code, type, zone: "", w: P_.r2(a.largeur ?? def.w), d: P_.r2(a.profondeur ?? def.d), h: P_.r2(a.hauteur ?? def.h), niveaux: a.etages ?? def.niveaux, x: 0, y: 0 };
    if (a.entre) {
      const [A, B] = a.entre.map(c => P_.rect(P_.trouverContenant(P, c)));
      r.x = P_.r2((A.x + A.w / 2 + B.x + B.w / 2) / 2 - r.w / 2); r.y = P_.r2((A.y + A.d / 2 + B.y + B.d / 2) / 2 - r.d / 2);
    } else if (a.a_cote_de) {
      const R = P_.rect(P_.trouverContenant(P, a.a_cote_de)), e = a.ecart || 0, c = a.cote || "droite";
      if (c === "droite") { r.x = R.x + R.w + e; r.y = R.y; } else if (c === "gauche") { r.x = R.x - r.w - e; r.y = R.y; }
      else if (c === "bas") { r.x = R.x; r.y = R.y + R.d + e; } else { r.x = R.x; r.y = R.y - r.d - e; }
      r.x = P_.r2(r.x); r.y = P_.r2(r.y);
    } else if (a.x != null && a.y != null) { r.x = P_.r2(a.x); r.y = P_.r2(a.y); }
    else throw new Error("Indiquez où le placer : x et y, « entre » deux contenants, ou « a_cote_de » un contenant.");
    const pb = P_.controlerPlace(P, r);
    if (pb.length && !a.forcer && !(type === "sol" && a.entre)) throw new Error(`Non créé : ${D.nomEmplacement(r)} ${pb.join(" et ")}. Proposez une autre position.`);
    const id = P_.nouvelId(), act = ctx.action(`Création de ${D.nomEmplacement(r)} (${P_.nomP(plan)})`);
    await act.poser(P.col.racks, id, r); act.terminer();
    return `${P_.nomP(plan)} — créé : ${P_.decrireRack(r)}.${pb.length ? `\nAttention : ${pb.join(" et ")}.` : ""}`;
  }
};
