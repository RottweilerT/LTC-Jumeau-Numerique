"use strict";
/* Liste des outils : un fichier = un outil. Les outils marqués « ecrit » modifient le plan (contenants et lots
   uniquement, Plan 2 par défaut) ; tous les autres sont en lecture seule. */
module.exports = [
  require("./trouver_lot"),
  require("./contenu_emplacement"),
  require("./contenu_caisse"),
  require("./ventes"),
  require("./clients_vente"),
  require("./visite_client"),
  require("./fiches_a_reimprimer"),
  require("./listings"),
  require("./decrire_plan"),
  require("./modifier_contenant"),
  require("./creer_contenant"),
  require("./supprimer_contenant"),
  require("./ranger_lots"),
  require("./retirer_lots"),
  require("./deplacer_lots"),
  require("./annuler_modification")
];
