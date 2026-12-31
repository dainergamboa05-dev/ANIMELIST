import { firebaseConfig } from './config.js';
// Todo se guarda en este dispositivo (IndexedDB), sin cuentas
const db = await new Promise((ok, no) => {
  const r = indexedDB.open('animevault', 2);
  r.onupgradeneeded = () => { const s = r.result.objectStoreNames;
    if (!s.contains('profiles')) r.result.createObjectStore('profiles', {keyPath: 'id'});
    if (!s.contains('anime')) r.result.createObjectStore('anime', {keyPath: ['uid', 'id']});
    if (!s.contains('meta')) r.result.createObjectStore('meta'); };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
  r.onerror = () => no(r.error);
  r.onblocked = () => no(new Error('Cierra las otras pestañas de AnimeVault y vuelve a abrirla.'));
}).catch(e => { document.querySelector('#view').textContent = 'No se pudo abrir el almacenamiento de este teléfono. ' + (e?.message || 'Revisa que no estés en modo incógnito.'); throw e; });
const run = (name, mode, fn) => new Promise((ok, no) => {
  const t = db.transaction(name, mode), r = fn(t.objectStore(name));
  t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error);
});
export const auth = {currentUser: null};
let userCb, listener;
export const onUser = cb => { userCb = cb; cb(null); };
let ro = false;
export const readOnly = () => ro;
const blocked = () => Promise.reject(new Error('Solo puedes ver este perfil.'));
export const login = (id, view = false) => { ro = view; auth.currentUser = {uid: id}; userCb(auth.currentUser); sync(); };
export const everyone = async () => (await run('anime', 'readonly', s => s.getAll())).filter(a => !a.deleted);
export const logout = () => { ro = false; auth.currentUser = null; userCb(null); };
export const profiles = async () => (await run('profiles', 'readonly', s => s.getAll())).filter(p => !p.deleted);
const mine = uid => IDBKeyRange.bound([uid], [uid, []]);
async function emit() {
  const uid = auth.currentUser?.uid; if (!uid || !listener) return;
  const l = await run('anime', 'readonly', s => s.getAll(mine(uid)));
  const p = await run('profiles', 'readonly', s => s.get(uid));
  if (auth.currentUser?.uid !== uid) return;
  if (p?.deleted) return logout();
  listener.onProfile(p || {}); listener.onList(l.filter(a => !a.deleted).map(a => a.status === 'rewatch' ? {...a, status: 'completed'} : a));
}
export const watch = (uid, onList, onProfile, onError) => { listener = {onList, onProfile}; emit().catch(onError); return () => listener = null; };
const write = async (kind, item) => { await run(kind, 'readwrite', s => s.put({...item, dirty: 1})); soon(); };
const tombstone = (uid, id) => ({uid, id, deleted: true, updatedAt: Date.now()});
export const save = async x => { if (ro) return blocked(); await write('anime', {...x, uid: auth.currentUser.uid}); await emit(); };
export const remove = async id => { if (ro) return blocked(); await write('anime', tombstone(auth.currentUser.uid, id)); await emit(); };
export const saveProfile = async (p, id = auth.currentUser.uid) => {
  if (ro) return blocked();
  const old = await run('profiles', 'readonly', s => s.get(id));
  await write('profiles', {...old, ...p, id, updatedAt: Date.now()}); await emit();
};
export async function deleteProfile(id) {
  for (const a of await run('anime', 'readonly', s => s.getAll(mine(id)))) await write('anime', tombstone(id, a.id));
  await write('profiles', {id, deleted: true, updatedAt: Date.now()});
  if (auth.currentUser?.uid === id) logout();
}
export const upload = (path, blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
export const removeFile = () => {};
export async function compress(file, {w, h, max}) {
  const img = await createImageBitmap(file);
  const c = document.createElement('canvas');
  let scale = Math.min(1, w / img.width);
  for (let q = .75; q > .25; q -= .1, scale *= .9) {
    c.width = h ? w : Math.round(img.width * scale);
    c.height = h || Math.round(img.height * scale);
    const side = Math.min(img.width, img.height), x = c.getContext('2d');
    if (h) x.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, w, h);
    else x.drawImage(img, 0, 0, c.width, c.height);
    const get = t => new Promise(r => c.toBlob(r, t, q));
    let b = await get('image/webp');
    if (b.type !== 'image/webp') b = await get('image/jpeg');
    if (b.size <= max) return b;
  }
  throw new Error('La imagen supera el límite incluso comprimida.');
}
// AniList admite unas 30 consultas por minuto: lo automático usa hasta 20 y deja el resto para buscar
let calls = [], blockedUntil = 0;
const answers = new Map(), sleep = ms => new Promise(ok => setTimeout(ok, ms));
const limited = () => Object.assign(new Error(`AniList pide una pausa. Espera ${Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000))} s.`), {wait: Math.max(1000, blockedUntil - Date.now())});
async function anilist(query, variables, {urgent = false, signal} = {}) {
  const key = JSON.stringify({query, variables});
  if (answers.has(key)) return answers.get(key);
  for (;;) {
    calls = calls.filter(t => Date.now() - t < 60000);
    if (Date.now() < blockedUntil) throw limited();
    if (calls.length < (urgent ? 28 : 20)) break;
    if (urgent) { blockedUntil = calls[0] + 60000; throw limited(); }
    await sleep(calls[0] + 60000 - Date.now());
  }
  calls.push(Date.now());
  let res;
  try { res = await fetch('https://graphql.anilist.co', {method: 'POST', signal, headers: {'Content-Type': 'application/json'}, body: key}); }
  catch (e) {
    if (e.name === 'AbortError' || !navigator.onLine) throw e;
    blockedUntil = Date.now() + 30000; throw limited(); // al pasarse del límite el navegador solo ve un fallo de red
  }
  if (res.status === 429) { blockedUntil = Date.now() + (Number(res.headers.get('Retry-After')) || 60) * 1000; throw limited(); }
  if (!res.ok) throw Object.assign(new Error('AniList no respondió. Intenta más tarde.'), {status: res.status});
  const data = (await res.json()).data;
  answers.set(key, data);
  return data;
}
let ctl;
const N = 'id type format title{romaji english} episodes duration seasonYear startDate{year month} genres coverImage{extraLarge large}';
const seed = m => ({externalId: String(m.id), title: m.title.english || m.title.romaji, alt: m.title.romaji || '', episodesTotal: m.episodes || 0, duration: m.duration || 0, format: m.format || '',
  year: m.seasonYear || m.startDate?.year || 0, month: m.startDate?.month || 0, start: (m.startDate?.year || 9999) * 100 + (m.startDate?.month || 0), genres: m.genres || [], coverUrl: m.coverImage.extraLarge, thumb: m.coverImage.large || m.coverImage.extraLarge});
async function find(q, opts) {
  const data = await anilist(`query($q:String){Page(perPage:30){media(search:$q,type:ANIME,isAdult:false){${N}}}}`, {q}, opts);
  return data.Page.media.map(seed);
}
export async function search(q) {
  ctl?.abort(); ctl = new AbortController();
  const n = q.toLowerCase();
  const rank = s => { const t = [s.title, s.alt].map(v => v.toLowerCase()); return t.some(v => v.startsWith(n)) ? 0 : t.some(v => v.includes(n)) ? 1 : 2; };
  return (await find(q, {urgent: true, signal: ctl.signal})).sort((a, b) => rank(a) - rank(b)).map(({alt, ...s}) => s);
}
const LABEL = {SIDE_STORY: 'Historia paralela', SPIN_OFF: 'Spin-off', ALTERNATIVE: 'Versión alternativa', SUMMARY: 'Resumen', PARENT: 'Historia principal'};
export async function related({externalId, title}) {
  const map = new Map(), self = Number(externalId), queue = self ? [[self, 0]] : [];
  for (let i = 0; i < queue.length && i < 10; i++) {
    const [id, dir] = queue[i];
    let m; try { m = await gql(`query($id:Int){Media(id:$id){relations{edges{relationType node{${N}}}}}}`, {id}); } catch { break; }
    for (const {relationType: r, node} of m.relations.edges) {
      if (node.type !== 'ANIME' || node.id === self || map.has(String(node.id))) continue;
      const d = r === 'PREQUEL' ? -1 : r === 'SEQUEL' ? 1 : 0;
      if (d && (!dir || dir === d)) { map.set(String(node.id), {...seed(node), tag: d < 0 ? 'Precuela' : 'Secuela'}); queue.push([node.id, d]); }
      else if (!dir && LABEL[r]) map.set(String(node.id), {...seed(node), tag: LABEL[r]});
    }
  }
  const base = title.split(/:| - /)[0].replace(/\b(season|part|the movie|movie)\b.*$/i, '').replace(/(\s+(z|gt|kai|super|shippuden|\d+|ii|iii|iv))+\s*$/i, '').trim() || title;
  try { for (const s of await find(base)) if (s.externalId !== externalId && !map.has(s.externalId) && (s.title + ' ' + s.alt).toLowerCase().includes(base.toLowerCase())) map.set(s.externalId, {...s, tag: 'Relacionado'}); }
  catch (e) { if (!map.size) throw e; }
  return [...map.values()].sort((a, b) => a.start - b.start);
}
const gql = async (query, variables, opts) => (await anilist(query, variables, opts)).Media;
const F = 'id title{romaji english} format duration episodes nextAiringEpisode{episode} description(asHtml:false) bannerImage averageScore studios(isMain:true){nodes{name}} coverImage{extraLarge} relations{edges{relationType node{id type}}}';
// Traduce la sinopsis completa por trozos; el resultado se guarda y se comparte, así que se traduce una sola vez
function chunks(text, max) {
  const out = [''];
  for (let s of text.split(/(?<=[.!?])\s+/)) {
    while (s.length > max) { const cut = s.lastIndexOf(' ', max) > 0 ? s.lastIndexOf(' ', max) : max; out.push(s.slice(0, cut)); s = s.slice(cut).trim(); }
    const last = out.length - 1;
    if ((out[last] + ' ' + s).length > max) out.push(s); else out[last] = (out[last] + ' ' + s).trim();
  }
  return out.filter(Boolean);
}
async function google(q) {
  const j = await (await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=es&dt=t&q=' + encodeURIComponent(q))).json();
  return j[0].map(p => p[0]).join('');
}
async function memory(q) {
  const parts = [];
  for (const c of chunks(q, 450)) {
    const j = await (await fetch('https://api.mymemory.translated.net/get?langpair=en|es&q=' + encodeURIComponent(c))).json();
    if (Number(j.responseStatus) !== 200) throw new Error('Sin traducción');
    parts.push(j.responseData.translatedText);
  }
  return parts.join(' ');
}
const translated = new Map();
async function spanish(html) {
  if (translated.has(html)) return translated.get(html);
  const raw = (html || '').replace(/\n/g, ' ').replace(/<br\s*\/?>/gi, '\n');
  const text = new DOMParser().parseFromString(raw, 'text/html').body.textContent
    .replace(/\(Source:[^)]*\)/gi, '').replace(/\[Written by[^\]]*\]/gi, '');
  const out = [];
  for (const paragraph of text.split(/\n+/).map(p => p.trim()).filter(Boolean)) {
    const parts = [];
    for (const c of chunks(paragraph, 1200)) {
      try { parts.push(await google(c)); } catch { try { parts.push(await memory(c)); } catch { return null; } }
    }
    out.push(parts.join(' '));
  }
  translated.set(html, out.join('\n\n'));
  return out.join('\n\n');
}
const norm = t => (t || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const main = `query($id:Int){Media(id:$id){${F}}}`;
// Para ver una ficha sin agregarla: una sola consulta
export async function preview({externalId}) {
  const m = await gql(main, {id: Number(externalId)}, {urgent: true});
  return {synopsis: await spanish(m.description), banner: m.bannerImage || '', score: m.averageScore || 0, studio: m.studios.nodes[0]?.name || ''};
}
// onPart entrega los datos en cuanto llegan, sin esperar a recorrer todas las temporadas
export async function details({externalId, title, v}, {urgent = false, onPart} = {}) {
  const own = externalId ? await gql(main, {id: Number(externalId)}, {urgent})
    : await gql(`query($s:String){Media(search:$s,type:ANIME){${F}}}`, {s: title}).catch(e => { if (e.status === 404) return null; throw e; });
  if (!own) return {v: 7}; // no está en AniList
  // Agregado a mano: solo se usa AniList si el título es exactamente el mismo
  if (!externalId && ![own.title.english, own.title.romaji].some(t => norm(t) === norm(title))) return {v: 7};
  const basic = {externalId: String(own.id), banner: own.bannerImage || '', remoteCover: own.coverImage.extraLarge, score: own.averageScore || 0,
    studio: own.studios.nodes[0]?.name || '', format: own.format || '', duration: own.duration || 0, airing: !own.episodes && !!own.nextAiringEpisode,
    episodesTotal: own.episodes || (own.nextAiringEpisode ? own.nextAiringEpisode.episode - 1 : 0)};
  await onPart?.(basic);
  const synopsis = v >= 7 ? undefined : await spanish(own.description);
  if (synopsis != null) await onPart?.({...basic, synopsis});
  const seen = new Set(), queue = [[own.id, 0]], seasons = [];
  let complete = true;
  while (queue.length && seen.size < 15) {
    const [id, pos] = queue.shift(); if (seen.has(id)) continue; seen.add(id);
    let m = own;
    if (id !== own.id) try { m = await gql(`query($id:Int){Media(id:$id){${F}}}`, {id}); } catch { complete = false; break; }
    const eps = m.episodes || (m.nextAiringEpisode ? m.nextAiringEpisode.episode - 1 : 0);
    if (['TV', 'TV_SHORT', 'ONA'].includes(m.format)) seasons.push({id, pos, eps});
    for (const e of m.relations.edges) if (e.node.type === 'ANIME' && ['PREQUEL', 'SEQUEL'].includes(e.relationType)) queue.push([e.node.id, pos + (e.relationType === 'SEQUEL' ? 1 : -1)]);
  }
  seasons.sort((a, b) => a.pos - b.pos);
  return {...basic,
    ...(complete ? {seasons: seasons.length || 1, seasonNumber: seasons.findIndex(s => s.id === own.id) + 1, seriesEpisodes: seasons.reduce((n, s) => n + s.eps, 0)} : {}),
    ...(synopsis == null ? {} : {synopsis}), v: complete && synopsis !== null ? 7 : v >= 4 ? v : 0};
}

// ---------- Firebase: una bóveda compartida, sin cuentas visibles ----------
// Todo se lee del teléfono (IndexedDB). Firebase guarda la copia y reparte solo lo que cambió.
let cloud, busy = false, queued = null, status = '', timer, cloudCb = () => {};
export const onCloud = cb => cloudCb = cb;
export const saver = () => { try { return localStorage.getItem('saver') === '1'; } catch { return false; } };
// El aviso en caché es para que sw.js tampoco use internet
const flag = on => globalThis.caches?.open('av-flags').then(c => on ? c.put('saver-flag', new Response('1')) : c.delete('saver-flag')).catch(() => {});
export function setSaver(on) { try { localStorage.setItem('saver', on ? '1' : '0'); } catch {} flag(on); if (on) say(SAVING); else { status = ''; start(); } }
const SAVING = 'Modo sin datos: tus cambios se guardan en este teléfono y se subirán al desactivarlo.';
export const cloudState = () => ({ready: !!cloud, status: saver() ? SAVING : status});
export const onWifi = () => ['wifi', 'ethernet'].includes(navigator.connection?.type);
const say = (t, changed = false) => { status = t; cloudCb(changed); };
const mineIds = () => { try { return JSON.parse(localStorage.getItem('mine')) || []; } catch { return []; } };
export const isMine = id => mineIds().includes(id);
export const claim = id => { if (!isMine(id)) try { localStorage.setItem('mine', JSON.stringify([...mineIds(), id])); } catch {} };
function soon() { clearTimeout(timer); timer = setTimeout(() => sync('push'), 8000); }
const newer = (a, b) => ((a.updatedAt || 0) - (b.updatedAt || 0) || (a.v || 0) - (b.v || 0)) > 0;
const keyOf = (kind, x) => kind === 'anime' ? [x.uid, x.id] : x.id;
const path = (kind, x) => kind === 'anime' ? ['vault', 'main', 'profiles', x.uid, 'anime', x.id] : ['vault', 'main', 'profiles', x.id];
const clean = x => { const {dirty, syncedAt, ...rest} = x; return JSON.parse(JSON.stringify(rest)); };
// Lee y escribe en la misma transacción, para no pisar un cambio hecho mientras tanto
const settle = (kind, key, decide) => new Promise((ok, no) => {
  const t = db.transaction(kind, 'readwrite'), s = t.objectStore(kind), g = s.get(key);
  let changed = false;
  g.onsuccess = () => { const next = decide(g.result); if (next) { s.put(next); changed = true; } };
  t.oncomplete = () => ok(changed); t.onerror = t.onabort = () => no(t.error);
});
async function push(kind, x) {
  const {F} = cloud, ref = F.doc(cloud.db, ...path(kind, x)), data = clean(x);
  const winner = await F.runTransaction(cloud.db, async t => {
    const s = await t.get(ref);
    if (s.exists() && newer(s.data(), data)) return clean(s.data());
    t.set(ref, {...data, syncedAt: F.serverTimestamp()});
    return null;
  });
  await settle(kind, keyOf(kind, x), now => JSON.stringify(now) === JSON.stringify(x) ? winner || data : null);
  return !!winner;
}
const merge = (kind, remote) => {
  const x = clean(remote);
  return settle(kind, keyOf(kind, x), local => {
    if (local?.dirty && !newer(x, local)) return null;
    return JSON.stringify(local) === JSON.stringify(x) ? null : x;
  });
};
async function pull(name, parts, kind) {
  const {F} = cloud, cursor = await run('meta', 'readonly', s => s.get(name));
  const col = F.collection(cloud.db, ...parts);
  const snap = await F.getDocsFromServer(cursor ? F.query(col, F.where('syncedAt', '>', new F.Timestamp(cursor.s, cursor.n))) : col);
  let last = cursor, changed = false;
  for (const doc of snap.docs) {
    const data = doc.data(), at = data.syncedAt;
    if (await merge(kind, data)) changed = true;
    if (at && (!last || at.seconds > last.s || (at.seconds === last.s && at.nanoseconds > last.n))) last = {s: at.seconds, n: at.nanoseconds};
  }
  if (last) await run('meta', 'readwrite', s => s.put(last, name));
  return changed;
}
// 'push': solo sube. 'auto': con wifi baja todo; con datos solo el perfil propio abierto. 'all': el botón.
const RANK = {push: 0, auto: 1, all: 2}, seen = new Map();
export async function sync(mode = 'auto') {
  if (saver() || !cloud?.auth.currentUser || !navigator.onLine) return;
  if (busy) { if (!queued || RANK[mode] > RANK[queued]) queued = mode; return; }
  busy = true;
  let changed = false, talked = false, error;
  const tell = () => { if (!talked) { talked = true; say('Sincronizando…'); } };
  try {
    // La primera vez sube todo lo que este teléfono ya tenía guardado
    if (!await run('meta', 'readonly', s => s.get('seeded'))) {
      for (const kind of ['profiles', 'anime'])
        for (const x of await run(kind, 'readonly', s => s.getAll())) await run(kind, 'readwrite', s => s.put({...x, dirty: 1}));
      await run('meta', 'readwrite', s => s.put(true, 'seeded'));
    }
    // Un elemento que falle no detiene a los demás
    for (const kind of ['profiles', 'anime'])
      for (const x of await run(kind, 'readonly', s => s.getAll())) if (x.dirty) {
        tell();
        try { if (await push(kind, x)) changed = true; } catch (e) { error = e; if (!navigator.onLine || e.code === 'permission-denied') throw e; }
      }
    const all = mode === 'all' || (mode === 'auto' && onWifi());
    const pullAnime = async id => { if (await pull('anime:' + id, ['vault', 'main', 'profiles', id, 'anime'], 'anime')) changed = true; };
    const pullList = async () => { if (await pull('profiles', ['vault', 'main', 'profiles'], 'profiles')) changed = true; };
    const mine = auth.currentUser?.uid;
    if (all) { tell(); await pullList(); for (const p of await profiles()) await pullAnime(p.id); }
    else if (mode === 'auto') {
      // Teléfono recién instalado o sin caché: hace falta la lista de perfiles para poder entrar
      if (!(await run('profiles', 'readonly', s => s.getAll())).length) { tell(); await pullList(); }
      // Con datos: solo al entrar a tu perfil, y no más de una vez cada 10 minutos
      if (mine && isMine(mine) && Date.now() - (seen.get(mine) || 0) > 600000) {
        tell();
        const s = await cloud.F.getDocFromServer(cloud.F.doc(cloud.db, 'vault', 'main', 'profiles', mine));
        if (s.exists() && await merge('profiles', s.data())) changed = true;
        await pullAnime(mine); seen.set(mine, Date.now());
      }
    }
    if (error) throw error;
    if (talked) status = all ? 'Todo respaldado y al día ✓' : 'Tus cambios están respaldados ✓ Los otros perfiles se actualizan con wifi.';
  } catch (e) {
    talked = true;
    status = e.code === 'permission-denied' ? 'Falta publicar las reglas nuevas en Firebase.' : 'Pendiente de sincronizar (' + (e.code || e.message) + ')';
  }
  busy = false;
  if (changed) await emit();
  if (talked) cloudCb(changed);
  if (queued) { const next = queued; queued = null; await sync(next); }
}
async function init() {
  const B = 'https://www.gstatic.com/firebasejs/12.0.0/firebase-';
  const [app, A, F] = await Promise.all(['app', 'auth', 'firestore'].map(m => import(B + m + '.js')));
  const fb = app.initializeApp(firebaseConfig);
  cloud = {A, F, auth: A.getAuth(fb), db: F.getFirestore(fb)};
  A.onAuthStateChanged(cloud.auth, u => { if (u) sync(); });
  await signIn();
}
// Sesión anónima: la persona no ve ni escribe nada
async function signIn() {
  await cloud.auth.authStateReady();
  if (cloud.auth.currentUser) return;
  try { await cloud.A.signInAnonymously(cloud.auth); }
  catch (e) { say(/operation-not-allowed|admin-restricted/.test(e.code) ? 'Falta activar el acceso anónimo en Firebase.' : 'Sin conexión con Firebase'); }
}
const start = () => { if (!saver()) (cloud ? signIn().then(() => sync()) : init()).catch(() => say('Sin conexión con Firebase')); };
flag(saver());
start();
addEventListener('online', start);
navigator.connection?.addEventListener?.('change', () => sync());
let lastBack = Date.now();
document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); sync('push'); }
  if (!document.hidden && onWifi() && Date.now() - lastBack > 300000) { lastBack = Date.now(); sync(); } });
