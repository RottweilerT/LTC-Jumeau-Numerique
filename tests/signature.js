// Signature fiable : identification, heure serveur, scellement, version figée, vérification
const { chromium } = require('playwright'); const fs = require('fs'), crypto = require('crypto');
(async () => {
  const b = await chromium.launch(); const errs = []; let ok = 0, ko = 0;
  const t = (c, m) => { console.log((c ? 'OK    ' : 'ÉCHEC ') + m); c ? ok++ : ko++; };
  const iso = m => { const d = new Date(); d.setDate(d.getDate() + m); return d.toLocaleDateString('sv-SE'); };
  const now = new Date(), vu = k => new Date(now.getTime() - k * 60000).toISOString();
  const data = { personnes: { p_a: { nom: 'Ernestine Valmorel' } }, config: { profils: { remise: 1, ajout: 1 }, batiment: { nom: 'Bâtiment', largeur: 9, profondeur: 14, zones: [], murs: [] },
      ventes: { liste: { vo: { nom: 'VO246', date: iso(20), type: 'offre' } } } },
    racks: {}, items: {},
    visites: { a: { prenom: 'Zéphirin', nom: 'Bouldoire', date: iso(0), heure: '09:00', statut: 'en_cours', vente: 'vo', typeVente: 'piece', signatures: {}, historique: [],
      lots: [{ lot: '53001', vu: vu(30) }, { lot: '53002', vu: vu(20) }, { lot: '53003', vu: vu(10) }, { lot: '53004', vu: null }] } } };
  const ctx = await b.newContext({ viewport: { width: 1100, height: 900 } });
  await ctx.route('**/*', r => { const u = r.request().url();
    if (u.includes('firebase-app-compat')) return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync('tests/fake-firebase.js', 'utf8') });
    if (u.includes('jspdf.umd')) return r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync('tests/fake-jspdf.js', 'utf8') });
    if (u.includes('compat')) return r.fulfill({ contentType: 'text/javascript', body: '' });
    if (u.endsWith('firebase-config.js')) return r.fulfill({ contentType: 'text/javascript', body: 'const FIREBASE_CONFIG = { apiKey: "x", projectId: "test" };' });
    if (u.startsWith('http://localhost')) return r.continue(); return r.abort(); });
  const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8765/importer.html');
  await p.evaluate(d => { localStorage.clear(); localStorage.setItem('__fakefs', JSON.stringify(d)); localStorage.setItem('jumeau-profil', 'p_a'); localStorage.setItem('jumeau-profil-nom', 'Ernestine Valmorel'); }, data);
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(900); await p.click('#tabVis'); await p.waitForTimeout(300);
  await p.locator('.vente-carte').first().click(); await p.waitForTimeout(300); await p.click('.vitem:has-text("Bouldoire")'); await p.waitForTimeout(500);
  const base = () => p.evaluate(() => JSON.parse(localStorage.getItem('__fakefs')));
  // Étape 1 : identification
  await p.click('.sigbox button:has-text("Signer sur l\'écran")'); await p.waitForTimeout(300);
  const decl = await p.textContent('.modal .sig-decl');
  t(/Je soussigné\(e\) Zéphirin BOULDOIRE, client n° 1 de la vente « VO246 », engage ma responsabilité en cas de dégradation d'un lot\./.test(decl), 'déclaration avec nom, n° client et vente : ' + decl);
  t(await p.locator('.modal button:has-text("Signer →")').isDisabled(), '« Signer » bloqué tant que les deux cases ne sont pas cochées');
  await p.check('#sg-lu'); t(await p.locator('.modal button:has-text("Signer →")').isDisabled(), '… toujours bloqué sans l\'attestation d\'identité');
  await p.check('#sg-id'); t(/Identité vérifiée sur pièce d'identité par Ernestine Valmorel/.test(await p.textContent('.modal')), 'attestation au nom du profil');
  await p.fill('#sg-mail', 'zephirin@exemple.invalid');
  await p.screenshot({ path: '/tmp/sig_etape1.png' });
  await p.click('.modal button:has-text("Signer →")'); await p.waitForTimeout(200);
  // Étape 2 : signature
  const bx = await p.locator('.modal canvas').boundingBox();
  await p.mouse.move(bx.x + 40, bx.y + 60); await p.mouse.down(); await p.mouse.move(bx.x + 200, bx.y + 120, { steps: 8 }); await p.mouse.move(bx.x + 320, bx.y + 50, { steps: 8 }); await p.mouse.up();
  await p.click('.modal button:has-text("Valider et sceller")'); await p.waitForTimeout(800);
  let s = await base(); const codes = Object.keys(s.preuves || {}); const pr = s.preuves?.[codes[0]];
  t(codes.length === 1 && /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(codes[0]), 'une preuve créée, identifiée par son code : ' + codes[0]);
  const h = crypto.createHash('sha256').update(pr.contenu, 'utf8').digest('hex');
  t(pr.empreinte === h && h.slice(0, 12).toUpperCase().replace(/(.{4})(?=.)/g, '$1-') === codes[0], 'empreinte SHA-256 du contenu exacte (recalculée hors appli)');
  const c = JSON.parse(pr.contenu);
  t(c.lots.length === 3 && c.client.email === 'zephirin@exemple.invalid' && c.identite.verifiee && c.identite.parNom === 'Ernestine Valmorel' && c.approuve && c.signature.startsWith('data:image/jpeg') && c.declaration === decl, 'contenu scellé : 3 lots, e-mail, identité vérifiée, approbation, image de la signature, déclaration');
  t(typeof pr.tServeur === 'string' && Math.abs(new Date(pr.tServeur) - Date.now()) < 60000, 'heure du serveur enregistrée');
  const sig = s.visites.a.signatures['client_' + iso(0)];
  t(sig && sig.preuve === codes[0] && sig.ts && sig.repere, 'signature de la visite reliée à sa preuve');
  t(/🔒 Scellée · code/.test(await p.textContent('.sigbox')), 'fiche : « Scellée · code … »');
  // Export : sceau sur le PDF + empreinte du PDF
  await p.click('button:has-text("Exporter le compte rendu")'); await p.waitForTimeout(300);
  t(/signé et scellé/.test(await p.textContent('.modal')) && await p.locator('.modal button:has-text("Envoyer au client")').count() === 1, 'export : « signé et scellé », bouton « Envoyer au client »');
  await p.evaluate(() => { window.__pdfTexte = []; });
  await p.click('.modal button:has-text("Exporter (PDF)")'); await p.waitForTimeout(1200);
  let txt = (await p.evaluate(() => window.__pdfTexte)).join('\n'), props = await p.evaluate(() => window.__pdfProps);
  t(txt.includes('Code de vérification : ' + codes[0]) && /Signature scellée le/.test(txt) && props?.subject === 'LTC-PREUVE:' + codes[0], 'PDF : code sous la signature + sceau dans les propriétés du fichier');
  s = await base(); t(Object.keys(s.preuves_pdf || {}).length === 1 && Object.values(s.preuves_pdf)[0].preuve === codes[0], 'empreinte du PDF exporté enregistrée');
  // La liste change après la signature
  await p.evaluate(async () => { const s = JSON.parse(localStorage.getItem('__fakefs')); s.visites.a.lots[3].vu = new Date().toISOString(); localStorage.setItem('__fakefs', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(900); await p.click('#tabVis').catch(() => {}); await p.waitForTimeout(300);
  if (!(await p.locator('.sigbox').count())) { await p.locator('.vente-carte').first().click().catch(() => {}); await p.waitForTimeout(300); await p.click('.vitem:has-text("Bouldoire")'); await p.waitForTimeout(500); }
  t(/la liste a changé depuis : faites re-signer/.test(await p.textContent('.sigbox')), 'lot vu après la signature : alerte « faites re-signer »');
  await p.click('button:has-text("Exporter le compte rendu")'); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__pdfTexte = []; });
  await p.click('.modal button:has-text("Exporter (PDF)")'); await p.waitForTimeout(1200);
  txt = (await p.evaluate(() => window.__pdfTexte)).join('\n');
  t(/Lots présentés le .* : 3/.test(txt) && !txt.includes('53004') && txt.includes('Code de vérification'), 'PDF de la journée signée : version figée (3 lots, sans le lot vu après)');
  // Vérifier un document : par code
  await p.click('.sigbox button:has-text("Vérifier")'); await p.waitForTimeout(700);
  let v = await p.textContent('.modal');
  t(/✓ Authentique : contenu scellé le/.test(v) && v.includes('Ernestine Valmorel') && v.includes('53001'), 'vérification par code : authentique, contenu affiché');
  await p.screenshot({ path: '/tmp/sig_verif.png' }); await p.click('.modal button:has-text("Fermer")');
  // Altération du contenu en base → détectée
  const orig = Buffer.from('%PDF-original-de-test\n'); const ho = crypto.createHash('sha256').update(orig).digest('hex');
  await p.evaluate(([code, ho]) => { const s = JSON.parse(localStorage.getItem('__fakefs')); s.preuves[code].contenu = s.preuves[code].contenu.replace('53002', '53999'); s.preuves_pdf[ho] = { preuve: code, t: new Date().toISOString() }; localStorage.setItem('__fakefs', JSON.stringify(s)); }, [codes[0], ho]);
  await p.reload(); await p.waitForTimeout(900);
  await p.evaluate(code => { document.querySelector('.vente-carte')?.click(); }, codes[0]); await p.waitForTimeout(300);
  await p.click('button:has-text("Vérifier un document")'); await p.waitForTimeout(300);
  await p.fill('#vd-code', codes[0].toLowerCase().replace(/-/g, '')); await p.click('.modal button:has-text("Vérifier le code")'); await p.waitForTimeout(700);
  t(/✗ ALTÉRÉ/.test(await p.textContent('.modal')), 'contenu modifié en base : « ALTÉRÉ »');
  await p.fill('#vd-code', 'AAAA-BBBB-CCCC'); await p.click('.modal button:has-text("Vérifier le code")'); await p.waitForTimeout(500);
  t(/Aucune preuve AAAA-BBBB-CCCC/.test(await p.textContent('.modal')), 'code inconnu : « document inconnu ou faux »');
  // Par fichier : copie portant un code → « pas un original » ; fichier enregistré → « original »
  fs.writeFileSync('/tmp/copie.pdf', '%PDF-1.3\n/Subject (LTC-PREUVE:' + codes[0] + ')\n');
  await p.setInputFiles('#vd-pdf', '/tmp/copie.pdf'); await p.waitForTimeout(700);
  t(/n'est pas un original enregistré/.test(await p.textContent('.modal')), 'PDF non enregistré : « comparez avec le contenu scellé »');
  fs.writeFileSync('/tmp/orig.pdf', orig); await p.setInputFiles('#vd-pdf', '/tmp/orig.pdf'); await p.waitForTimeout(700);
  t(/exactement l'original produit le/.test(await p.textContent('.modal')) && /ALTÉRÉ/.test(await p.textContent('.modal')), 'PDF enregistré : « exactement l\'original » (et contenu altéré toujours signalé)');
  fs.writeFileSync('/tmp/rien.pdf', '%PDF-1.3\nrien\n'); await p.setInputFiles('#vd-pdf', '/tmp/rien.pdf'); await p.waitForTimeout(600);
  t(/Aucun sceau LTC/.test(await p.textContent('.modal')), 'PDF sans sceau : signalé');
  await p.click('.modal button:has-text("Fermer")');
  // Téléphone : étape 1 lisible
  await p.setViewportSize({ width: 390, height: 844 });
  t(!errs.length, 'aucune erreur JavaScript ' + (errs.length ? JSON.stringify(errs) : ''));
  console.log(`\n${ok} réussis, ${ko} échoués`); await b.close(); process.exit(ko ? 1 : 0);
})();
