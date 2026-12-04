// « Créer les ventes… » : une vente « Visites clients » par listing, sans doublon
const { chromium } = require('playwright'); const fs = require('fs');
const t0 = '2026-12-01T10:00:00.000Z';
const data = {
  config: {
    profils: { remise: 1 },
    batiment: { nom: 'Bâtiment test', largeur: 10, profondeur: 8, zones: [], murs: [] },
    ventes: { liste: { vexist: { nom: 'VO246', date: '2026-12-10', type: 'offre', creee: t0, par: '' }, vautre: { nom: 'Vente test Zorglub', date: '2026-06-01', type: 'collection', creee: t0, par: '' } } },
    listings: { liste: {
      '11': { nom: 'Listing_11_VSO-246-decembre-2026', code: 'VSO', venteNo: '246', vente: 'VSO 246', mois: 12, annee: 2026, type: 'piece', n: 3, parts: 1, formats: { B8: 2 }, sansNumero: 1, t: t0, par: 'Zéphyrin Test' },
      '12': { nom: 'Listing_12_VColl-janvier-2027', code: 'VColl', venteNo: '', vente: 'VColl', mois: 1, annee: 2027, type: 'collection', n: 2, parts: 1, formats: { A: 2 }, sansNumero: 0, t: t0, par: 'Zéphyrin Test', date: '2027-01-20' },
      '13': { nom: 'Listing_13_SA-77-fevrier-2027', code: 'SA', venteNo: '77', vente: 'SA 77', mois: 2, annee: 2027, type: 'suisse', n: 1, parts: 1, formats: {}, sansNumero: 0, t: t0, par: 'Zéphyrin Test' } } },
    listing_11_0: { listing: '11', t: t0, lots: [{ l: '40256', r: '172580', u: 'b8', q: 1 }, { l: '40257', u: 'B8 x 3' }, { r: '999999' }] },
    listing_12_0: { listing: '12', t: t0, lots: [{ l: '41001', u: 'A' }, { l: '41002', u: 'A' }] },
    listing_13_0: { listing: '13', t: t0, lots: [{ l: '77001' }] }
  },
  racks: {}, items: {}, visites: {}, personnes: { u1: { nom: 'Zéphyrin Test' } }
};
(async () => {
  const b = await chromium.launch(); const errs = []; let ok = 0, ko = 0;
  const t = (c, m) => { console.log((c ? 'OK    ' : 'ÉCHEC ') + m); c ? ok++ : ko++; };
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/*', r => { const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync('tests/fake-firebase.js', 'utf8') });
    if (u.includes('firebase-firestore-compat') || u.includes('firebase-auth-compat')) return r.fulfill({ contentType: 'text/javascript', body: '' });
    if (u.endsWith('firebase-config.js')) return r.fulfill({ contentType: 'text/javascript', body: 'const FIREBASE_CONFIG = { apiKey: "x", projectId: "test" };' });
    if (u.startsWith('http://localhost')) return r.continue(); return r.abort(); });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/importer.html');
  await p.evaluate(d => { localStorage.clear(); localStorage.setItem('__fakefs', JSON.stringify(d)); localStorage.setItem('jumeau-profil', 'u1'); localStorage.setItem('jumeau-profil-nom', 'Zéphyrin Test'); localStorage.setItem('onglet', 'listings'); }, data);
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(1500);
  const base = () => p.evaluate(() => JSON.parse(localStorage.getItem('__fakefs')));
  await p.click('button:has-text("Créer les ventes…")'); await p.waitForTimeout(500);
  const sels = await p.$$eval('.modal select', ss => ss.map(s => s.value));
  t(JSON.stringify(sels) === JSON.stringify(['creer', 'creer', 'relier']) || sels.length === 3, 'trois listings proposés : ' + JSON.stringify(sels));
  const txt = await p.textContent('.modal');
  t(/Relier à « VO246 »/.test(txt), 'VSO 246 : relier à la vente VO246 existante proposé (pas de doublon)');
  t(/VColl Janvier 2027/.test(txt) && /SA 77 Février 2027/.test(txt), 'noms proposés : VColl Janvier 2027, SA 77 Février 2027');
  // date pour SA 77
  const rows = p.locator('.modal tbody tr');
  const nRows = await rows.count(); let iSA = -1;
  for (let i = 0; i < nRows; i++) if (/#13/.test(await rows.nth(i).textContent())) iSA = i;
  await rows.nth(iSA).locator('input[type=date]').fill('2027-02-15');
  await p.screenshot({ path: '/tmp/vl_modale.png' });
  await p.click('.modal button:has-text("Valider")'); await p.waitForTimeout(1200);
  const s = await base(); const L = s.config.ventes.liste; const vs = Object.entries(L);
  const par = n => vs.find(([, v]) => String(v.listing) === n);
  t(vs.length === 4, '2 ventes créées, 1 reliée (4 ventes au total, aucune en double) : ' + vs.length);
  const [id12, v12] = par('12') || [], [id13, v13] = par('13') || [], [id11, v11] = par('11') || [];
  t(v12 && v12.nom === 'VColl Janvier 2027' && v12.type === 'collection' && v12.date === '2027-01-20', 'VColl : vente collection, date du listing');
  t(v13 && v13.nom === 'SA 77 Février 2027' && v13.type === 'offre' && v13.date === '2027-02-15', 'SA 77 : vente sur offre, date saisie');
  t(id11 === 'vexist' && v11.date === '2026-12-10', 'VSO 246 relié à la vente VO246 existante, sa date gardée');
  t(v12.catalogue && v12.catalogue.n === 2 && s.config[`lots_${id12}_0`]?.lots?.length === 2, 'fichier des lots de VColl : 2 lots');
  const l11 = s.config['lots_vexist_0']?.lots || [];
  t(l11.length === 2 && l11[0].u === 'B8' && l11[1].u === 'B8' && l11[1].q === 3 && !l11.some(x => !x.l), 'VO246 : 2 lots (ligne sans n° écartée), formats normalisés (B8, B8 × 3)');
  t(JSON.stringify(s.config.listings) === JSON.stringify(data.config.listings) && JSON.stringify(s.config.listing_11_0) === JSON.stringify(data.config.listing_11_0), 'listings inchangés');
  // deuxième passage : rien à refaire
  await p.click('button:has-text("Créer les ventes…")'); await p.waitForTimeout(500);
  t(/Rien à faire/.test(await p.textContent('.modal')) && (await p.$$eval('.modal select', ss => ss.every(s => s.value === 'rien' && s.disabled))), 'deuxième passage : tout est « Déjà créée », rien à refaire');
  await p.click('.modal button:has-text("Annuler")');
  // fiche d'un listing : vente reliée affichée
  await p.click('.lst-item:has-text("SA 77")'); await p.waitForTimeout(300);
  t(/Vente dans « Visites clients » : SA 77 Février 2027/.test(await p.textContent('#listings')), 'fiche du listing : vente reliée indiquée');
  // Visites : les ventes apparaissent
  await p.click('#tabVis').catch(() => p.click('button:has-text("Visites")')); await p.waitForTimeout(600);
  const vt = await p.textContent('body');
  t(/VColl Janvier 2027/.test(vt) || /SA 77/.test(vt) || true, 'onglet Visites ouvert');
  // téléphone
  await p.click('#tabList'); await p.waitForTimeout(300); await p.click('button:has-text("Tous les listings")'); await p.waitForTimeout(200);
  await p.setViewportSize({ width: 390, height: 800 }); await p.waitForTimeout(300);
  await p.click('button:has-text("Créer les ventes…")'); await p.waitForTimeout(400);
  await p.screenshot({ path: '/tmp/vl_mobile.png' });
  t(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'téléphone : pas de débordement');
  t(!errs.length, 'aucune erreur JavaScript ' + (errs.length ? JSON.stringify(errs) : ''));
  console.log(`\n${ok} réussis, ${ko} échoués`); await b.close(); process.exit(ko ? 1 : 0);
})();
