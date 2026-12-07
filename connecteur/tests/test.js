// Tests du connecteur sur une fausse base : protocole MCP, outils, absence de noms, absence d'écriture.
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const base = require("./fausse-base")();
const fichier = path.join(os.tmpdir(), "jumeau-fausse-base.json"); fs.writeFileSync(fichier, JSON.stringify(base));
const NOMS = Object.values(base.collections.visites).flatMap(v => [v.prenom, v.nom]);
let ok = 0, ko = 0; const verifier = (c, m) => { c ? ok++ : ko++; console.log((c ? "OK    " : "ÉCHEC ") + m); };
(async () => {
  const journalF = path.join(os.tmpdir(), "jumeau-journal-test.json"); try { fs.unlinkSync(journalF); } catch (_) {}
  const p = spawn(process.execPath, [path.join(__dirname, "../src/serveur.js")], { env: { ...process.env, JUMEAU_FAUSSE_BASE: fichier, JUMEAU_JOURNAL: journalF } });
  let tampon = "", erreurs = ""; const attente = new Map();
  p.stdout.on("data", b => { tampon += b; let i; while ((i = tampon.indexOf("\n")) >= 0) { const l = tampon.slice(0, i); tampon = tampon.slice(i + 1); const m = JSON.parse(l); attente.get(m.id)?.(m); } });
  p.stderr.on("data", b => erreurs += b);
  let n = 0; const appel = (method, params) => new Promise(r => { const id = ++n; attente.set(id, r); p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n"); });
  const outil = async (name, args) => { const r = await appel("tools/call", { name, arguments: args }); return { texte: r.result.content[0].text, err: r.result.isError }; };
  const init = await appel("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  verifier(init.result.serverInfo.name === "ltc-jumeau-lecture" && init.result.capabilities.tools, "initialisation MCP");
  p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
  const liste = (await appel("tools/list", {})).result.tools;
  const ECRIT = ["modifier_contenant", "creer_contenant", "supprimer_contenant", "ranger_lots", "retirer_lots", "deplacer_lots", "annuler_modification"];
  verifier(liste.length === 16 && liste.filter(t => !ECRIT.includes(t.name)).every(t => t.annotations.readOnlyHint === true && t.annotations.destructiveHint === false) && liste.filter(t => ECRIT.includes(t.name)).every(t => t.annotations.readOnlyHint === false), "16 outils : 9 en lecture seule, 7 qui modifient le plan (marqués comme tels)");
  const textes = [];
  const t = async (nom, args, test, lib) => { const r = await outil(nom, args); textes.push(r.texte); verifier(!r.err && test(r.texte), lib); if (process.env.VOIR) console.log(r.texte + "\n"); };
  await t("trouver_lot", { numero: "50740" }, x => x.includes("Coffre C3 · étage 5 · Caisse 3") && x.includes("171753"), "trouver_lot : lot dans une caisse du coffre C3");
  await t("trouver_lot", { numero: "169610" }, x => x.includes("Lot 53532") && x.includes("Armoire A25 · étage 4"), "trouver_lot : par réf. à 6 chiffres");
  await t("trouver_lot", { numero: "77777" }, x => x.includes("n'est rangé dans aucun"), "trouver_lot : lot inconnu");
  await t("contenu_emplacement", { code: "c3" }, x => x.includes("Coffre C3") && x.includes("Étage 5") && x.includes("Caisse 3 · 50637 → 50840 : lots 50637 à 50840, 2 lots"), "contenu_emplacement : coffre C3");
  await t("contenu_caisse", { caisse: "3", emplacement: "C3" }, x => x.includes("50740 · 171753 · Enveloppe") && x.includes("2 lots"), "contenu_caisse : caisse 3");
  await t("contenu_caisse", { caisse: "SF 1" }, x => x.includes("50120"), "contenu_caisse : boîte SF 1");
  await t("ventes", {}, x => x.includes("en cours") && x.includes("à venir") && x.includes("passée") && x.includes("fichier des lots : 4 lots"), "ventes : états en cours / à venir / passée");
  await t("ventes", { etat: "a_venir" }, x => x.includes("Juin") && !x.includes("999"), "ventes : filtre à venir");
  await t("clients_vente", { vente: "999" }, x => x.includes("client n° 1") && x.includes("client n° 2") && x.includes("jamais imprimée"), "clients_vente : clients par n°");
  await t("visite_client", { vente: "offre 999", numero: 2 }, x => x.includes("52665") && x.includes("revu") && x.includes("Caisse 3") && x.includes("coin plié") && x.includes("53532"), "visite_client : vus, revus, boîte, annotation, pas encore vus");
  await t("fiches_a_reimprimer", { vente: "999" }, x => x.includes("Jamais imprimées (2)"), "fiches_a_reimprimer");
  await t("listings", {}, x => x.includes("Listing #71 · VSO 246 · vente du 08/12/2026") && x.includes("Listing #73 · VColl · juin 2026") && x.includes("vente collection"), "listings : liste");
  await t("listings", { numero: "165903" }, x => x.includes("Listing #85") && x.includes("Listing #73"), "listings : réf. présente dans plusieurs listings");
  await t("listings", { listing: "71", lots: true, format: "SF" }, x => x.includes("SF 1") && x.includes("50002"), "listings : détail et lots d'un format");
  // ---- Modification du plan (Plan 2 par défaut) ----
  const b0 = JSON.parse(fs.readFileSync(fichier, "utf8")).collections, base1 = JSON.stringify([b0.racks, b0.items, b0.config.batiment]);
  const lire = () => JSON.parse(fs.readFileSync(fichier, "utf8")).collections;
  await t("decrire_plan", {}, x => x.includes("Plan 2") && x.includes("Armoire A25 : x 3 m, y 1 m, 2 × 0.6 m, 5 étages") && x.includes("vide"), "decrire_plan : Plan 2 par défaut, positions");
  await t("modifier_contenant", { code: "A25", dx: 0.5 }, x => x.includes("Plan 2") && x.includes("déplacé"), "modifier_contenant : A25 déplacée de 0,5 m");
  verifier(lire().racks_plan2.a25.x === 3.5 && lire().racks.a25.x === 3, "… dans le Plan 2 seulement (Plan 1 intact)");
  let e = await outil("modifier_contenant", { code: "A25", x: 1.5 }); verifier(e.err && e.texte.includes("chevauche Armoire A26"), "modifier_contenant : chevauchement refusé");
  e = await outil("modifier_contenant", { code: "A25", x: 8.5 }); verifier(e.err && e.texte.includes("sort du bâtiment"), "modifier_contenant : sortie du bâtiment refusée");
  await t("modifier_contenant", { code: "A26", tourner: true, etages: 6 }, x => x.includes("tourné") && x.includes("6 étages"), "modifier_contenant : tourner et ajouter un étage");
  await t("creer_contenant", { type: "roulette", a_cote_de: "C3", cote: "droite" }, x => x.includes("Roulette R1 : x 6 m, y 5 m"), "creer_contenant : roulette à droite de C3, code R1 attribué");
  e = await outil("ranger_lots", { code: "A25", plage: "50000-50003" }); verifier(e.err && e.texte.includes("1 n° absents") && e.texte.includes("50003"), "ranger_lots : n° inconnu des listings refusé");
  await t("ranger_lots", { code: "A25", listing: "71", etages: [5, 4] }, x => x.includes("3 lots rangés") && x.includes("étages 5, 4"), "ranger_lots : lots d'un listing, du haut vers le bas");
  let b = lire(); const it50000 = Object.values(b.items_plan2).find(i => i.nom === "50000");
  verifier(it50000 && it50000.ref === "172057" && it50000.unite === "Single lot" && it50000.niveau === 5 && it50000.majPar === "claude" && Object.values(b.items_plan2).find(i => i.nom === "50002").niveau === 4, "… réf., format et étages repris du listing");
  await t("ranger_lots", { code: "C3", lots: ["50000"] }, x => x.includes("déjà rangé(s) ailleurs") && x.includes("Armoire A25"), "ranger_lots : pas de doublon, lot déjà rangé signalé");
  await t("trouver_lot", { numero: "50001", plan: 2 }, x => x.includes("Plan 2") && x.includes("Armoire A25 · étage 5"), "trouver_lot : dans le Plan 2");
  await t("contenu_emplacement", { code: "A25", plan: 2 }, x => x.includes("50002") && x.includes("Étage 4"), "contenu_emplacement : dans le Plan 2");
  await t("deplacer_lots", { lots: ["50002"], vers: "C3", etage: 1 }, x => x.includes("1 fiche déplacée vers Coffre C3, étage 1"), "deplacer_lots");
  await t("ranger_lots", { code: "C3", etage: 3, lots: ["50740", "50741"], caisse: "Caisse 9" }, x => x.includes("« Caisse 9 » créée avec 2 lots"), "ranger_lots : en caisse");
  b = lire(); const k9 = Object.values(b.items_plan2).find(i => i.nom === "Caisse 9");
  verifier(k9 && k9.lotDe === 50740 && k9.lotA === 50741 && k9.contenu[0].r === "171753", "… caisse avec plage et contenu");
  e = await outil("supprimer_contenant", { code: "C3" }); verifier(e.err && e.texte.includes("videz-le"), "supprimer_contenant : refusé si plein");
  await t("retirer_lots", { code: "C3" }, x => x.includes("2 fiches retirées") && x.includes("Coffre C3 (vide)"), "retirer_lots : vider un contenant");
  await t("supprimer_contenant", { code: "R1" }, x => x.includes("supprimé"), "supprimer_contenant : contenant vide");
  await t("annuler_modification", { voir: true }, x => x.includes("Suppression de Roulette R1") && x.includes("Retrait de 2 fiche(s)"), "annuler_modification : liste");
  await t("annuler_modification", { nombre: 2 }, x => x.includes("Annulé"), "annuler_modification : 2 dernières actions");
  b = lire(); verifier(Object.values(b.racks_plan2).some(r => r.code === "R1") && Object.values(b.items_plan2).filter(i => i.rackId === "c3").length === 2, "… roulette R1 et contenu de C3 restaurés");
  await t("modifier_contenant", { plan: 1, code: "A25", dy: 1 }, x => x.includes("Plan 1"), "Plan 1 seulement si demandé explicitement");
  verifier(lire().racks.a25.y === 2, "… Plan 1 modifié à la demande");
  await outil("annuler_modification", {});
  b = lire(); verifier(JSON.stringify([b.racks, b.items, b.config.batiment]) === base1, "après annulation : Plan 1 identique à l'origine");
  verifier(JSON.stringify(b.visites) === JSON.stringify(b0.visites) && JSON.stringify(b.config.ventes) === JSON.stringify(b0.config.ventes) && JSON.stringify(b.config.listings) === JSON.stringify(b0.config.listings), "visites, ventes et listings jamais modifiés");
  const r = await outil("visite_client", { vente: "inexistante", numero: 1 }); verifier(r.err && r.texte.includes("Aucune vente"), "erreur claire si vente inconnue");
  verifier(!textes.join("\n").match(new RegExp(NOMS.join("|"), "i")), "aucun nom de client dans les réponses");
  verifier(!erreurs.match(new RegExp(NOMS.join("|"), "i")) && !erreurs.match(/5\d{4}/), "journal sans nom ni n° de lot");
  p.kill();
  // Lecture seule : le code ne contient aucune requête d'écriture vers la base
  const src = fs.readFileSync(path.join(__dirname, "../src/firestore.js"), "utf8");
  const methodes = [...src.matchAll(/method:\s*"(\w+)"/g)].map(m => m[1]);
  verifier(methodes.filter(m => m !== "GET").length === 1 && /transport\(JETON, \{ method: "POST"/.test(src), "seules requêtes : GET sur Firestore (+ POST pour obtenir le jeton Google)");
  verifier(!/:commit|:batchWrite|PATCH|DELETE|:runTransaction|:beginTransaction/.test(fs.readFileSync(path.join(__dirname, "../src/firestore.js"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")), "aucune fonction d'écriture dans firestore.js");
  // Clé simulée : vérifie le jeton (JWT signé) et que les lectures partent en GET
  const { generateKeyPairSync } = require("crypto"), { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const cle = path.join(os.tmpdir(), "cle-test.json"); fs.writeFileSync(cle, JSON.stringify({ type: "service_account", project_id: "projet-test", client_email: "test@projet-test.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) }));
  const vues = []; const fauxTransport = async (url, o) => { vues.push(`${o.method} ${String(url).split("?")[0]}`); if (String(url).includes("oauth2")) return { ok: true, json: async () => ({ access_token: "x", expires_in: 3600 }) }; return { ok: true, status: 200, json: async () => ({ documents: [] }) }; };
  delete process.env.JUMEAU_FAUSSE_BASE; process.env.JUMEAU_CLE = cle;
  const fsm = require("../src/firestore"); fsm.transport = fauxTransport; const { ouvrirSource } = fsm; const s = ouvrirSource(); await s.collection("visites"); await s.document("config", "ventes");
  verifier(vues[0] === "POST https://oauth2.googleapis.com/token" && vues.slice(1).every(x => x.startsWith("GET https://firestore.googleapis.com/v1/projects/projet-test/")), "clé simulée : jeton Google puis lectures GET uniquement");
  // Écriture : seulement 4 collections, compte « claude », jamais sans mot de passe
  const E = require("../src/ecriture");
  delete process.env.JUMEAU_MDP_CLAUDE;
  let refus = ""; try { E.ouvrirEcrivain(); } catch (x) { refus = x.message; }
  verifier(/pas encore activée/.test(refus), "sans mot de passe : pas d'écriture possible");
  process.env.JUMEAU_MDP_CLAUDE = "mdp-de-test";
  const envois = []; E.transport = async (url, o) => { envois.push({ url: String(url), o }); if (String(url).includes("identitytoolkit")) return { ok: true, status: 200, json: async () => ({ idToken: "jeton", expiresIn: "3600" }) }; return { ok: true, status: 200, json: async () => ({}) }; };
  const w = E.ouvrirEcrivain(); await w.poser("racks_plan2", "abc", { code: "Z1", x: 1.5, niveaux: 2 }); await w.retirer("items_plan2", "it1");
  let interdit = 0; for (const col of ["visites", "config", "personnes", "racks/../visites"]) { try { await w.poser(col, "x", {}); } catch (_) { interdit++; } }
  verifier(interdit === 4, "écriture refusée hors contenants et lots (visites, config, profils…)");
  const corps = JSON.parse(envois[0].o.body);
  verifier(envois[0].url.includes("identitytoolkit") && corps.email === "claude@ltc-jumeau-numerique.firebaseapp.com" && envois[1].o.method === "PATCH" && envois[1].url.endsWith("/documents/racks_plan2/abc") && envois[1].o.headers.Authorization === "Bearer jeton" && JSON.parse(envois[1].o.body).fields.x.doubleValue === 1.5 && envois[2].o.method === "DELETE" && envois.length === 3, "compte « claude » : connexion puis PATCH / DELETE sur le plan uniquement");
  fs.unlinkSync(cle); fs.unlinkSync(fichier); try { fs.unlinkSync(journalF); } catch (_) {}
  console.log(`\n${ok} réussis, ${ko} échoués`); process.exit(ko ? 1 : 0);
})();
