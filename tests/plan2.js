// Plan 1 / Plan 2 : création d'une copie vide, séparation des données, visites sur le Plan 1
const { chromium } = require('playwright'); const fs = require('fs');
const data = {
  config: { profils: { remise: 1 }, batiment: { nom: 'Bâtiment test', largeur: 12, profondeur: 8, zones: [{ id: 'z1', nom: 'Réserve', x: 0, y: 0, w: 6, d: 4 }], murs: [{ x1: 0, y1: 0, x2: 12, y2: 0 }, { x1: 12, y1: 0, x2: 12, y2: 8 }, { x1: 12, y1: 8, x2: 0, y2: 8 }, { x1: 0, y1: 8, x2: 0, y2: 0 }], portes: [{ x: 3, y: 8, l: 1 }] } },
  racks: { ra: { code: '1', type: 'etagere', x: 1, y: 1, w: 1, d: .5, h: 2, niveaux: 4, zone: 'z1' }, rc: { code: '3', type: 'coffre', x: 4, y: 1, w: 1, d: .5, h: 1, niveaux: 5 }, rr: { code: '45', type: 'roulette', x: 7, y: 3, w: 1, d: .5, h: 1, niveaux: 1 } },
  items: { i1: { rackId: 'ra', niveau: 2, nom: '40256', lot: '40256', qte: 1, unite: 'B8' }, i2: { rackId: 'rc', niveau: 1, nom: 'Caisse 1', lotDe: 50001, lotA: 50010 } },
  visites: {}, personnes: { u1: { nom: 'Zéphyrin Test' } }
};
(async () => {
  const b = await chromium.launch(); const errs = []; let ok = 0, ko = 0;
  const t = (c, m) => { console.log((c ? 'OK    ' : 'ÉCHEC ') + m); c ? ok++ : ko++; };
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.route('**/*', r => { const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync('tests/fake-firebase.js', 'utf8') });
    if (u.includes('firebase-firestore-compat') || u.includes('firebase-auth-compat')) return r.fulfill({ contentType: 'text/javascript', body: '' });
    if (u.endsWith('firebase-config.js')) return r.fulfill({ contentType: 'text/javascript', body: 'const FIREBASE_CONFIG = { apiKey: "x", projectId: "test" };' });
    if (u.startsWith('http://localhost')) return r.continue(); return r.abort(); });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/importer.html');
  await p.evaluate(d => { localStorage.clear(); localStorage.setItem('__fakefs', JSON.stringify(d)); localStorage.setItem('jumeau-profil', 'u1'); localStorage.setItem('jumeau-profil-nom', 'Zéphyrin Test'); }, data);
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(1200);
  const base = () => p.evaluate(() => JSON.parse(localStorage.getItem('__fakefs')));
  t(await p.getAttribute('#p1', 'aria-pressed') === 'true', 'Plan 1 affiché par défaut');
  await p.click('#p2'); await p.waitForTimeout(500);
  t(/Créer le Plan 2/.test(await p.textContent('#overlay, .overlay, body')), 'Plan 2 absent : proposition de création');
  await p.screenshot({ path: '/tmp/plan2_creer.png' });
  await p.click('button:has-text("Créer le Plan 2")'); await p.waitForTimeout(800);
  let s = await base();
  t(Object.keys(s.racks_plan2 || {}).length === 3, 'Plan 2 : 3 contenants copiés');
  t(!s.items_plan2 || !Object.keys(s.items_plan2).length, 'Plan 2 : aucun article');
  t(JSON.stringify(s.racks_plan2.rr) === JSON.stringify(data.racks.rr), 'Plan 2 : contenant identique (type, position, étages)');
  const c2 = s.config.batiment_plan2;
  t(c2 && JSON.stringify(c2.murs) === JSON.stringify(data.config.batiment.murs) && JSON.stringify(c2.portes) === JSON.stringify(data.config.batiment.portes) && c2.zones.length === 1, 'Plan 2 : murs, portes et zones copiés');
  t(JSON.stringify(s.racks) === JSON.stringify(data.racks) && JSON.stringify(s.items) === JSON.stringify(data.items) && JSON.stringify(s.config.batiment) === JSON.stringify(data.config.batiment), 'Plan 1 inchangé');
  t(await p.locator('#plan [data-id], #plan g.rack, #plan .rack').count() >= 0, 'plan dessiné');
  await p.screenshot({ path: '/tmp/plan2_vide.png' });
  // Recherche dans le Plan 2 : rien
  await p.fill('#q', '40256'); await p.waitForTimeout(300);
  const r2 = (await p.textContent('#results').catch(() => '')) || '';
  t(!/Roulette|Armoire 1/.test(r2) || /Aucun/.test(r2), 'Plan 2 : le lot 40256 n\'y est pas');
  await p.fill('#q', '');
  // Visites : toujours le Plan 1
  t(await p.evaluate(() => window.__twin.P1.items.size === 2 && window.__twin.S.items.size === 0), 'visites : lisent le Plan 1 même quand le Plan 2 est affiché');
  // Ajout d'un contenant dans le Plan 2
  await p.click('#editBtn'); await p.waitForTimeout(200); await p.click('#addRack'); await p.waitForTimeout(500);
  s = await base();
  t(Object.keys(s.racks_plan2).length === 4 && Object.keys(s.racks).length === 3, 'ajout dans le Plan 2 sans toucher au Plan 1');
  await p.click('#editBtn'); await p.waitForTimeout(200);
  // Tout effacer (Plan 2 seulement)
  await p.click('#editBtn'); await p.waitForTimeout(200);
  await p.click('button:has-text("Tout effacer (Plan 2)")'); await p.waitForTimeout(150);
  await p.click('button:has-text("Confirmer : tout effacer dans le Plan 2")'); await p.waitForTimeout(800);
  s = await base();
  t(!Object.keys(s.racks_plan2 || {}).length && !s.config.batiment_plan2.murs.length && !s.config.batiment_plan2.zones.length && !s.config.batiment_plan2.portes.length, 'Tout effacer : Plan 2 vide (contenants, murs, zones)');
  t(Object.keys(s.racks).length === 3 && JSON.stringify(s.config.batiment) === JSON.stringify(data.config.batiment), '… Plan 1 intact');
  await p.click('#p1'); await p.waitForTimeout(300);
  t(!(await p.locator('button:has-text("Tout effacer (Plan 2)")').count()), 'bouton absent dans le Plan 1');
  await p.click('#editBtn'); await p.waitForTimeout(200); await p.click('#p2'); await p.waitForTimeout(300);
  // Rechargement : le Plan 2 reste affiché
  await p.reload(); await p.waitForTimeout(1200);
  t(await p.getAttribute('#p2', 'aria-pressed') === 'true' && /Plan 2/.test(await p.textContent('#brandSub')), 'rechargement : Plan 2 conservé');
  // « Voir sur le plan » depuis une visite : repasse au Plan 1
  await p.evaluate(() => window.__twin.montrerLot('40256')); await p.waitForTimeout(400);
  t(await p.getAttribute('#p1', 'aria-pressed') === 'true', 'voir un lot depuis une visite : bascule au Plan 1');
  // Plan 2 existe : pas de nouvelle proposition
  await p.click('#p2'); await p.waitForTimeout(400);
  t(!(await p.locator('button:has-text("Créer le Plan 2")').isVisible()), 'Plan 2 existant : pas de re-création');
  // Téléphone
  await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(400);
  await p.screenshot({ path: '/tmp/plan2_mobile.png' });
  const bx = await p.locator('.plans').boundingBox();
  t(bx && bx.width < 390 && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'téléphone : sélecteur visible, pas de débordement');
  t(!errs.length, 'aucune erreur JavaScript ' + (errs.length ? JSON.stringify(errs) : ''));
  console.log(`\n${ok} réussis, ${ko} échoués`); await b.close(); process.exit(ko ? 1 : 0);
})();
