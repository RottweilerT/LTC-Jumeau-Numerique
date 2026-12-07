// Faux Firebase (API « compat ») pour les tests : données gardées dans localStorage.
(function () {
  const KEY = '__fakefs'; let mem = null, lot = 0; const load = () => mem || (mem = JSON.parse(localStorage.getItem(KEY) || '{}')), save = s => { mem = s; if (!lot) localStorage.setItem(KEY, JSON.stringify(s)); };
  const L = new Set(), notify = () => setTimeout(() => L.forEach(l => l()), 0), clone = o => JSON.parse(JSON.stringify(o));
  let n = 0; const nid = () => 'id' + (++n) + Math.random().toString(36).slice(2, 6);
  function deep(a, b) { const o = clone(a); for (const [k, v] of Object.entries(b)) { if (v && v.__del) delete o[k]; else if (v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object') o[k] = deep(o[k], v); else o[k] = v; } return o; }
  function snap(c, id) { const d = (load()[c] || {})[id]; return { id, exists: !!d, data: () => d && clone(d), ref: doc(c, id) }; }
  const fixTs = o => { if (o && typeof o === 'object') { for (const k of Object.keys(o)) { if (o[k] && o[k].__ts) o[k] = new Date().toISOString(); else fixTs(o[k]); } } return o; };
  function write(c, id, f) { const s = load(); s[c] = s[c] || {}; const r = fixTs(f(s[c][id])); if (r === undefined) delete s[c][id]; else s[c][id] = clone(r); save(s); notify(); }
  function doc(c, id) { return { id,
    get: async () => snap(c, id),
    set: async (d, o) => write(c, id, old => o && o.merge ? deep(old || {}, d) : d),
    update: async d => { if (!snap(c, id).exists) { const e = new Error('not found'); e.code = 'not-found'; throw e; } write(c, id, old => { const n = clone(old); for (const [k, v] of Object.entries(d)) { const ks = k.split('.'); let o = n; ks.slice(0, -1).forEach(x => { o[x] = o[x] || {}; o = o[x]; }); if (v && v.__del) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = v; } return n; }); },
    delete: async () => write(c, id, () => undefined),
    onSnapshot(a, b) { const cb = typeof a === "function" ? a : b; const l = () => cb(snap(c, id)); L.add(l); setTimeout(l, 0); return () => L.delete(l); } }; }
  function col(c) { return {
    doc: id => doc(c, id || nid()),
    add: async d => { const r = doc(c, nid()); await r.set(d); return r; },
    get: async () => run(c),
    onSnapshot(cb) { const l = () => cb(run(c)); L.add(l); setTimeout(l, 0); return () => L.delete(l); } }; }
  function run(c) { const docs = Object.keys(load()[c] || {}).map(id => snap(c, id)); return { docs, size: docs.length }; }
  const db = { settings() {}, enablePersistence: async () => {}, collection: col,
    doc: p => { const [c, id] = p.split('/'); return doc(c, id); },
    batch() { const ops = []; return { set(r, d) { ops.push(() => r.set(d)); }, update(r, d) { ops.push(() => r.update(d)); }, delete(r) { ops.push(() => r.delete()); }, commit: async () => { lot++; try { for (const o of ops) await o(); } finally { lot--; save(load()); } } }; } };
  // Faux compte Firebase Auth : code = localStorage.__fakecode (défaut « codetest »), session gardée dans localStorage.__fakeauth
  const AL = new Set(); const cur = () => { const e = localStorage.getItem('__fakeauth'); return e ? { email: e, uid: 'u1' } : null; };
  const auth = { get currentUser() { return cur(); },
    onAuthStateChanged(cb) { AL.add(cb); setTimeout(() => cb(cur()), 0); return () => AL.delete(cb); },
    async signInWithEmailAndPassword(email, pw) { if (pw !== (localStorage.getItem('__fakecode') || 'codetest')) { const e = new Error('bad'); e.code = 'auth/invalid-credential'; throw e; } localStorage.setItem('__fakeauth', email); AL.forEach(c => c(cur())); },
    async signOut() { localStorage.removeItem('__fakeauth'); AL.forEach(c => c(null)); } };
  window.firebase = { initializeApp() {}, auth: () => auth, firestore: Object.assign(() => db, { FieldValue: { delete: () => ({ __del: true }), serverTimestamp: () => ({ __ts: true }) } }) };
})();
