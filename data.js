// Todo se guarda en este dispositivo (IndexedDB), sin cuentas
const db = await new Promise((ok, no) => {
  const r = indexedDB.open('animevault', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('profiles', {keyPath: 'id'}); r.result.createObjectStore('anime', {keyPath: ['uid', 'id']}); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = (name, mode, fn) => new Promise((ok, no) => {
  const t = db.transaction(name, mode), r = fn(t.objectStore(name));
  t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error);
});
export const auth = {currentUser: null};
let userCb, listener;
export const onUser = cb => { userCb = cb; cb(null); };
export const login = id => { auth.currentUser = {uid: id}; userCb(auth.currentUser); };
export const logout = () => { auth.currentUser = null; userCb(null); };
export const profiles = () => run('profiles', 'readonly', s => s.getAll());
const mine = uid => IDBKeyRange.bound([uid], [uid, []]);
async function emit() {
  const uid = auth.currentUser?.uid; if (!uid || !listener) return;
  const l = await run('anime', 'readonly', s => s.getAll(mine(uid)));
  const p = await run('profiles', 'readonly', s => s.get(uid));
  if (auth.currentUser?.uid !== uid) return;
  listener.onProfile(p || {}); listener.onList(l);
}
export const watch = (uid, onList, onProfile, onError) => { listener = {onList, onProfile}; emit().catch(onError); return () => listener = null; };
export const save = async x => { const uid = auth.currentUser.uid; await run('anime', 'readwrite', s => s.put({...x, uid})); await emit(); };
export const remove = async id => { await run('anime', 'readwrite', s => s.delete([auth.currentUser.uid, id])); await emit(); };
export const saveProfile = async (p, id = auth.currentUser.uid) => {
  const old = await run('profiles', 'readonly', s => s.get(id));
  await run('profiles', 'readwrite', s => s.put({...old, ...p, id})); await emit();
};
export async function deleteProfile(id) {
  await run('anime', 'readwrite', s => s.delete(mine(id)));
  await run('profiles', 'readwrite', s => s.delete(id));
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
let ctl;
async function find(q, signal) {
  const res = await fetch('https://graphql.anilist.co', {method: 'POST', signal, headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({variables: {q}, query: 'query($q:String){Page(perPage:30){media(search:$q,type:ANIME,isAdult:false){id title{romaji english} episodes seasonYear genres coverImage{extraLarge}}}}'})});
  if (!res.ok) throw new Error(res.status === 429 ? 'AniList pide esperar un minuto. Puedes agregarlo a mano.' : 'AniList no respondió.');
  return (await res.json()).data.Page.media.map(m => ({externalId: String(m.id), title: m.title.english || m.title.romaji, alt: m.title.romaji || '',
    episodesTotal: m.episodes || 0, year: m.seasonYear || 0, genres: m.genres || [], coverUrl: m.coverImage.extraLarge}));
}
export async function search(q) {
  ctl?.abort(); ctl = new AbortController();
  const n = q.toLowerCase();
  const rank = s => { const t = [s.title, s.alt].map(v => v.toLowerCase()); return t.some(v => v.startsWith(n)) ? 0 : t.some(v => v.includes(n)) ? 1 : 2; };
  return (await find(q, ctl.signal)).sort((a, b) => rank(a) - rank(b)).map(({alt, ...s}) => s);
}
export async function related(title) {
  const base = title.split(/:| - /)[0].replace(/\b(season|part|the movie|movie)\b.*$/i, '').replace(/(\s+(z|gt|kai|super|shippuden|\d+|ii|iii|iv))+\s*$/i, '').trim() || title;
  const n = base.toLowerCase();
  return (await find(base)).filter(s => (s.title + ' ' + s.alt).toLowerCase().includes(n)).sort((a, b) => (a.year || 9999) - (b.year || 9999)).map(({alt, ...s}) => s);
}
const gql = async (query, variables, retry = true) => {
  const r = await fetch('https://graphql.anilist.co', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({query, variables})});
  if (r.status === 429 && retry) { await new Promise(ok => setTimeout(ok, 61000)); return gql(query, variables, false); }
  if (!r.ok) throw new Error('AniList no respondió. Se reintentará al volver a abrir.');
  return (await r.json()).data.Media;
};
const F = 'id format episodes nextAiringEpisode{episode} description(asHtml:false) bannerImage averageScore studios(isMain:true){nodes{name}} coverImage{extraLarge} relations{edges{relationType node{id type}}}';
async function spanish(html) {
  const text = (html || '').replace(/<[^>]*>/g, ' ').replace(/\(Source:[^)]*\)/i, '').replace(/\s+/g, ' ').trim();
  let short = '';
  for (const s of text.match(/[^.!?]+[.!?]*/g) || []) { if ((short + s).length > 380) break; short += s; }
  const q = encodeURIComponent(short || text.slice(0, 380));
  if (!q) return '';
  try { const j = await (await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=es&dt=t&q=' + q)).json(); return j[0].map(p => p[0]).join(''); } catch {}
  try { const j = await (await fetch('https://api.mymemory.translated.net/get?langpair=en|es&q=' + q)).json(); if (Number(j.responseStatus) === 200) return j.responseData.translatedText; } catch {}
  return null;
}
export async function details({externalId, title, v}) {
  const own = externalId ? await gql(`query($id:Int){Media(id:$id){${F}}}`, {id: Number(externalId)})
    : await gql(`query($s:String){Media(search:$s,type:ANIME){${F}}}`, {s: title});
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
  const synopsis = v >= 4 ? undefined : await spanish(own.description);
  return {externalId: String(own.id), banner: own.bannerImage || '', remoteCover: own.coverImage.extraLarge,
    episodesTotal: own.episodes || (own.nextAiringEpisode ? own.nextAiringEpisode.episode - 1 : 0),
    ...(complete ? {seasons: seasons.length || 1, seasonNumber: seasons.findIndex(s => s.id === own.id) + 1, seriesEpisodes: seasons.reduce((n, s) => n + s.eps, 0)} : {}),
    ...(synopsis == null ? {} : {synopsis}), score: own.averageScore || 0, studio: own.studios.nodes[0]?.name || '', format: own.format || '',
    v: complete && synopsis !== null ? 5 : v >= 4 ? 4 : 0};
}
