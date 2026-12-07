"use strict";
const D = require("../donnees"), P_ = require("../plan");
module.exports = {
  name: "modifier_contenant",
  title: "Déplacer ou modifier un contenant",
  ecrit: true,
  description: "Déplace, tourne, redimensionne ou renomme un contenant (armoire, coffre, roulette…), ou change son nombre d'étages. Position en mètres : x vers la droite, y vers le bas du plan, (x, y) = coin haut-gauche. Déplacement absolu (x, y) ou relatif (dx, dy ; ex. dx = -1 pour 1 m vers la gauche). Refuse si le contenant sortirait du bâtiment ou en chevaucherait un autre (sauf « forcer »), ou si on retire un étage qui contient des lots. Plan 2 par défaut ; le Plan 1 seulement si l'utilisateur le demande explicitement.",
  inputSchema: { type: "object", properties: {
    plan: { type: "integer", enum: [1, 2] }, code: { type: "string", description: "Code du contenant, ex. A25, C3, R12" },
    x: { type: "number" }, y: { type: "number" }, dx: { type: "number" }, dy: { type: "number" },
    largeur: { type: "number", description: "w (m), le long de x" }, profondeur: { type: "number", description: "d (m), le long de y" }, hauteur: { type: "number" },
    tourner: { type: "boolean", description: "Pivoter d'un quart de tour (échange largeur et profondeur)" },
    etages: { type: "integer", minimum: 1, maximum: 20 }, nouveau_code: { type: "string" }, type: { type: "string", description: "armoire, coffre, roulette, table, bureau, sol" },
    forcer: { type: "boolean", description: "Accepter un chevauchement (à n'utiliser que si l'utilisateur le veut)" } }, required: ["code"], additionalProperties: false },
  async executer(d, a, ctx) {
    const plan = P_.lirePlan(a.plan), P = await P_.chargerPlan(ctx.source, plan), r = P_.trouverContenant(P, a.code);
    const { id, ...avant } = r, n = { ...avant }, fait = [];
    if (a.x != null || a.y != null) { if (a.x != null) n.x = P_.r2(a.x); if (a.y != null) n.y = P_.r2(a.y); fait.push(`placé en x ${n.x}, y ${n.y}`); }
    if (a.dx || a.dy) { n.x = P_.r2(P_.num(n.x) + (a.dx || 0)); n.y = P_.r2(P_.num(n.y) + (a.dy || 0)); fait.push(`déplacé de ${a.dx || 0} m en x et ${a.dy || 0} m en y`); }
    if (a.tourner) { const w = P_.num(n.w, 1), dd = P_.num(n.d, .5), cx = P_.num(n.x) + w / 2, cy = P_.num(n.y) + dd / 2; n.w = dd; n.d = w; n.x = P_.r2(cx - dd / 2); n.y = P_.r2(cy - w / 2); fait.push("tourné d'un quart de tour"); }
    if (a.largeur != null) { n.w = P_.r2(a.largeur); fait.push(`largeur ${n.w} m`); }
    if (a.profondeur != null) { n.d = P_.r2(a.profondeur); fait.push(`profondeur ${n.d} m`); }
    if (a.hauteur != null) { n.h = P_.r2(a.hauteur); fait.push(`hauteur ${n.h} m`); }
    if (a.type) { const t = P_.TYPES[String(a.type).toLowerCase()]; if (!t) throw new Error("Type inconnu : armoire, coffre, roulette, table, bureau ou sol."); n.type = t; fait.push(`type ${a.type}`); }
    if (a.etages != null) {
      const haut = Math.max(0, ...P_.itemsDe(P, r).map(i => i.niveau | 0));
      if (a.etages < haut) throw new Error(`Impossible : l'étage ${haut} de ${D.nomEmplacement(r)} contient des lots. Videz-le d'abord.`);
      n.niveaux = a.etages; fait.push(`${a.etages} étage${a.etages > 1 ? "s" : ""}`);
    }
    if (a.nouveau_code) { const c = String(a.nouveau_code).trim().toUpperCase(); if ([...P.racks.values()].some(o => o.id !== r.id && String(o.code).toUpperCase() === c)) throw new Error(`Le code ${c} est déjà pris dans le ${P_.nomP(plan)}.`); n.code = c; fait.push(`renommé ${c}`); }
    if (!fait.length) return "Rien à modifier : indiquez une position, une taille, un nombre d'étages, un code ou un type.";
    if (n.w <= 0 || n.d <= 0) throw new Error("Taille invalide.");
    const pb = P_.controlerPlace(P, n, r.id);
    if (pb.length && !a.forcer) throw new Error(`Non fait : ${D.nomEmplacement(r)} ${pb.join(" et ")}. Proposez une autre position (ou « forcer » si l'utilisateur le veut).`);
    const act = ctx.action(`${D.nomEmplacement(r)} (${P_.nomP(plan)}) : ${fait.join(", ")}`);
    await act.poser(P.col.racks, r.id, n); act.terminer();
    return `${P_.nomP(plan)} — ${D.nomEmplacement(r)} : ${fait.join(", ")}.\nMaintenant : ${P_.decrireRack({ ...n, id })}${pb.length ? `\nAttention : ${pb.join(" et ")}.` : ""}`;
  }
};
