# LTC – Jumeau numérique du bâtiment

Plan 2D/3D du bâtiment avec les armoires, coffres, tables, roulettes et les lots rangés à chaque niveau, plus l'onglet **Visites clients** (lots à présenter, cochage en direct, compte rendu PDF signé) et l'onglet **Listings** (base à part des listings Excel des ventes).

- Site : https://rottweilert.github.io/LTC-Jumeau-Numerique/ (GitHub Pages, mis à jour à chaque modification de la branche `main`).
- Données partagées : Firebase Firestore (projet `ltc-jumeau-numerique`). La configuration est dans `firebase-config.js`.
- `firestore.rules` : règles d'accès à coller dans Firebase → Firestore Database → Règles. Base fermée : seul le compte de l'équipe (code d'accès) peut lire et modifier.
- Code d'accès : compte Firebase Authentication partagé (adresse dans `JUMEAU_ACCES`, `firebase-config.js`) ; le code n'est jamais dans le dépôt. Les sauvegardes s'identifient avec le secret `JUMEAU_CODE`.
- `importer.html` : importe un fichier d'export (bouton « Exporter toutes les données » du jumeau) dans la base.

## Base Firebase

| Collection | Contenu |
| --- | --- |
| `config` | Document `batiment` : nom, dimensions, murs, portes, fenêtres, zones · document `ventes` : liste des ventes (nom, date, classement `etat` : en cours, à venir ou passée) où sont rangées les visites · document `profils` |
| `racks` | Un document par emplacement (armoire, coffre, table, bureau, roulette, sol…) |
| `items` | Un document par lot rangé (ou par niveau quand un lot occupe plusieurs niveaux) |
| `visites` | Une visite client par document : vente où elle est rangée, lots à présenter, heures de présentation, historique, signature |
| `config/listings` + `config/listing_<n°>_<k>` | Onglet **Listings** : index des listings des ventes (n°, vente, mois, année, type, formats) et leurs lots par morceaux de 1 500 (`l` n° de lot, `r` réf., `u` format, `q` quantité). Base à part : ne crée aucune vente et ne range aucun lot |
| `personnes` | Profils des utilisateurs (choisis ou créés sur la page de connexion, gardés sur chaque appareil) |

## Modifier le code

L'application est dans `src/app.html`, le pont vers Firebase dans `src/shim.js`. Après modification : `node build.js` reconstruit `index.html`.

Charte graphique LTC « rouge et noir » : les couleurs, polices, rayons et espacements viennent de `jetons-ltc.css` (intégré à `index.html` par `node build.js`), **identique** dans LTC-Jumeau-Numerique, LTC-Pointage-Lots et LTC-Traitement-Images (`docs/`). Pour changer une valeur, modifier les trois copies ensemble. Un petit bouton rond en haut de l'écran permet de revenir à l'ancienne charte (copie exacte, dans `src/charte-ancienne.css`, intégrée elle aussi par `node build.js`) ; le choix est gardé sur l'appareil (localStorage), jamais dans la base. Un nouveau composant doit avoir son style dans les deux feuilles.

## Sauvegardes (onglet Actions)

- **Sauvegarde de la base** : chaque nuit, copie chiffrée de toute la base dans `sauvegarde/base.json.enc` (secret du dépôt `SAUVEGARDE_CLE` requis).
- **Restaurer la base** : remet une sauvegarde dans Firebase (taper RESTAURER pour confirmer).

## Onglet Listings

- « Importer des listings… » : un ou plusieurs fichiers `Listing_<n°>_<vente>-<mois>-<année>.xlsx` (ex. `Listing_71_VSO-246-Decembre-2026.xlsx`). Le nom donne le n° du listing, la vente (VSO, VEI, VS-xxx = à la pièce, bleu ; VColl = collection, jaune ; SA-xx = Suisse), le mois et l'année. Colonnes lues : Numéro de lot, Référence du lot, Nom de l'emballage, Quantité. Un listing réimporté avec le même n° remplace l'ancien.
- Lots sans n° de lot (listings de ventes futures) : gardés avec leur réf.
- « Chercher dans tous les listings » : n° de lot ou réf. exacts → toutes les lignes de tous les listings (historique d'un lot repassé de vente en vente), avec son emplacement dans le jumeau (par la réf., sinon par le n°) et le bouton Plan.
- Détail d'un listing : filtre par format et par n°, suppression avec confirmation.
- Connecteur Claude : outil `listings` (lecture seule).
