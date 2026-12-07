"use strict";
const E = require("../ecriture");
module.exports = {
  name: "annuler_modification",
  title: "Annuler les dernières modifications",
  ecrit: true,
  description: "Annule les dernières modifications du plan faites par Claude (par défaut la dernière), ou avec « voir » liste les 10 dernières sans rien changer. Une fiche modifiée depuis par quelqu'un d'autre n'est pas écrasée (signalé).",
  inputSchema: { type: "object", properties: { nombre: { type: "integer", minimum: 1, maximum: 20 }, voir: { type: "boolean" } }, additionalProperties: false },
  async executer(d, a, ctx) {
    if (a.voir) { const j = E.lireJournal().slice(-10).reverse(); return j.length ? "Dernières modifications (la plus récente d'abord) :\n" + j.map((x, i) => `${i + 1}. ${new Date(x.t).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })} — ${x.resume} (${x.ops.length} écriture${x.ops.length > 1 ? "s" : ""})`).join("\n") : "Aucune modification enregistrée."; }
    const { faites, conflits } = await E.annuler(ctx.source, ctx.ecrivain(), a.nombre || 1);
    if (!faites.length) return "Rien à annuler.";
    return `Annulé : ${faites.map(x => x.resume).join(" ; ")}.${conflits ? `\n${conflits} fiche(s) modifiée(s) depuis par quelqu'un d'autre : laissée(s) telle(s) quelle(s).` : ""}`;
  }
};
