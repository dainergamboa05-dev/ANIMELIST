import * as D from './data.js';
import { MAX_MB, SCHEMA, STATUS, THEMES } from './config.js';
const $ = s => document.querySelector(s), view = $('#view');
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat().filter(k => k != null && k !== false)); return e; };
const btn = (t, onclick, className = '') => h('button', {type: 'button', textContent: t, onclick, className});
const field = (t, el) => h('label', {}, t, el);
let list = [], profile = {}, stop, dirty = false, filter = 'all', sort = 'updated';
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
const theme = t => { if (THEMES.includes(t)) { document.documentElement.dataset.theme = t; store('theme', t); } };
function toast(msg, undo) {
  const t = $('#toast'); t.replaceChildren(msg, undo ? btn('Deshacer', () => { undo(); t.replaceChildren(); }) : '');
  clearTimeout(toast.id); toast.id = setTimeout(() => t.replaceChildren(), 6000);
}
const fail = e => toast(e.message || 'No se pudo completar. Reintenta.');
const put = x => D.save({...x, updatedAt: Date.now()}).catch(fail); // sin await: offline queda en cola
const pic = (url, name, cls = 'cover') => {
  const fb = () => h('div', {className: cls, textContent: (name || '?').slice(0, 2).toUpperCase()});
  if (!url) return fb();
  const i = h('img', {className: cls, src: url, alt: name, loading: 'lazy'}); i.onerror = () => i.replaceWith(fb()); return i;
};
const card = x => h('a', {className: 'card', href: '#/anime/' + x.id},
  h('div', {className: 'poster'}, pic(x.coverUrl, x.title), x.stars ? h('span', {className: 'badge', textContent: x.stars + ' ★'}) : null),
  h('b', {textContent: x.title}), h('small', {textContent: `${x.episodesWatched} | ${x.episodesTotal || '?'}`}));
async function enrich(id) {
  const x = list.find(a => a.id === id); if (!x) return;
  const {remoteCover, ...info} = await D.details(x), now = list.find(a => a.id === id); if (!now) return;
  info.episodesTotal ||= now.episodesTotal;
  if (now.status === 'completed' && !now.episodesWatched) info.episodesWatched = info.episodesTotal;
  const merged = {...now, ...info, coverUrl: now.coverUrl || remoteCover};
  await D.save({...merged, updatedAt: now.updatedAt});
}
let syncing = false;
async function autoFill() {
  if (syncing || !navigator.onLine) return; syncing = true;
  const user = D.auth.currentUser?.uid;
  try { let errors = 0;
    for (const x of list.filter(a => a.v !== 5)) { if (D.auth.currentUser?.uid !== user || errors > 2) break;
      try { await enrich(x.id); } catch (e) { errors++; fail(e); }
      await new Promise(ok => setTimeout(ok, 2000)); } }
  finally { syncing = false; }
}
const shelf = (t, items, cls = '') => items.length ? [h('h2', {textContent: t}), h('div', {className: 'scroll ' + cls}, items.map(card))] : [];
const plus = x => put({...x, episodesWatched: Math.min(x.episodesWatched + 1, x.episodesTotal || 99999)});

async function setCover(x, file) {
  const blob = await D.compress(file, {w: 320, max: 120000});
  if (used() + blob.size > MAX_MB * 1048576) throw new Error('No cabe: llegaste a 100 MB.');
  const coverUrl = await D.upload(`covers/${x.id}.webp`, blob);
  const current = list.find(a => a.id === x.id) || x;
  await put({...current, coverUrl, coverBytes: blob.size});
}
async function add(seed, status) {
  if (list.some(a => a.title.toLowerCase() === seed.title.toLowerCase()) && !confirm('Ya tienes ese título. ¿Agregarlo de nuevo?')) return;
  const x = {externalId: '', year: 0, genres: [], synopsis: '', coverUrl: '', ...seed, id: crypto.randomUUID(), status, stars: 0, episodesWatched: 0, notes: '', coverBytes: 0, schemaVersion: SCHEMA};
  if (status === 'completed') x.episodesWatched = x.episodesTotal;
  put(x); toast('Guardado en ' + STATUS[status]); location.hash = '#/anime/' + x.id;
  if (x.coverUrl) try { const r = await fetch(x.coverUrl); if (r.ok) await setCover(x, await r.blob()); }
  catch { toast('No se pudo copiar la portada. Usa «Subir portada» en la ficha.'); }
  await autoFill();
}
const used = () => new Blob([JSON.stringify({list, profile})]).size;
const select = (opts, value, onchange) => { const s = h('select', {onchange}, Object.entries(opts).map(([v, t]) => h('option', {value: v, textContent: t}))); s.value = value; return s; };

const brand = () => h('img', {className: 'brand', src: 'icons/banner.jpg', alt: 'Anime Vault'});
function access() {
  const cards = h('div', {className: 'row'}), name = h('input', {maxLength: 30}), photo = h('input', {type: 'file', accept: 'image/*'}), title = h('h2', {textContent: 'Crear perfil'});
  let editing = null;
  const load = () => D.profiles().then(all => cards.replaceChildren(...all.map(p => h('div', {},
    h('button', {type: 'button', onclick: () => { location.hash = '#/home'; D.login(p.id); }}, pic(p.avatarUrl, p.displayName, 'avatar'), h('div', {textContent: p.displayName})),
    h('div', {className: 'row'}, btn('Editar', () => { editing = p.id; title.textContent = 'Editar ' + p.displayName; name.value = p.displayName; name.focus(); }),
      btn('Eliminar', () => confirm(`¿Eliminar el perfil «${p.displayName}» y todas sus listas?`) && D.deleteProfile(p.id).then(render, fail)))))), fail);
  const saveOne = async () => {
    if (!name.value.trim()) return toast('Escribe un nombre.');
    const p = {displayName: name.value.trim()};
    if (photo.files[0]) { const b = await D.compress(photo.files[0], {w: 200, h: 200, max: 25000}); p.avatarUrl = await D.upload('', b); p.avatarBytes = b.size; }
    await D.saveProfile(p, editing || crypto.randomUUID()); render();
  };
  load();
  return [brand(), h('h1', {textContent: '¿Quién está viendo?'}), cards, title, field('Nombre', name), field('Foto (opcional)', photo), btn('Guardar perfil', () => saveOne().catch(fail), 'pri')];
}
function home() {
  const by = st => list.filter(a => a.status === st), going = list.filter(a => a.status === 'dropped_paused' || (a.episodesWatched && a.status !== 'completed'));
  const top = going[0] || by('planned')[0] || list[0];
  return [brand(), h('div', {className: 'me'}, h('div', {}, h('b', {textContent: profile.displayName || ''}), h('small', {textContent: `${list.reduce((n, a) => n + a.episodesWatched, 0)} capítulos vistos`})), h('a', {href: '#/profile'}, pic(profile.avatarUrl, profile.displayName, 'avatar'))),
    top ? h('section', {className: 'hero'}, pic(top.banner || top.coverUrl, top.title), h('div', {}, h('h1', {textContent: top.title}),
      h('div', {className: 'row'}, btn('+1 capítulo', () => plus(top), 'pri'), h('a', {className: 'btn', href: '#/anime/' + top.id, textContent: 'Ver ficha'})))) : h('a', {className: 'btn pri', href: '#/add', textContent: 'Agrega tu primer anime'}),
    ...shelf('Seguir viendo', going), ...shelf('Tus favoritos', list.filter(a => a.stars >= 4).sort((a, b) => b.stars - a.stars), 'rank'),
    ...shelf('Por ver', by('planned')), ...shelf('Vistos', by('completed')), ...shelf('Volver a ver', by('rewatch'))];
}
function library() {
  const q = h('input', {type: 'search', placeholder: 'Buscar en mis listas'}), out = h('div', {className: 'grid'});
  const sorts = {updated: (a, b) => b.updatedAt - a.updatedAt, title: (a, b) => a.title.localeCompare(b.title), stars: (a, b) => b.stars - a.stars};
  const draw = () => { const r = list.filter(a => (filter === 'all' || a.status === filter) && a.title.toLowerCase().includes(q.value.toLowerCase())).sort(sorts[sort]);
    out.replaceChildren(...r.length ? r.map(card) : [h('p', {textContent: q.value ? 'Sin resultados.' : filter === 'all' ? 'Aún no hay animes.' : `Nada en «${STATUS[filter]}».`})]); };
  q.oninput = draw; draw();
  return [h('h1', {textContent: 'Mis listas'}), q, h('div', {className: 'row'}, Object.entries({all: 'Todos', ...STATUS}).map(([k, t]) => btn(t, () => { filter = k; render(); }, k === filter ? 'pri' : ''))),
    select({updated: 'Recientes', title: 'Título', stars: 'Estrellas'}, sort, e => { sort = e.target.value; draw(); }), out];
}
const found = (s, status) => {
  const own = list.find(a => a.externalId === s.externalId);
  return h('div', {className: 'card'}, pic(s.coverUrl, s.title), h('b', {textContent: s.title}), h('small', {textContent: s.year || ''}),
    own ? h('a', {className: 'btn', href: '#/anime/' + own.id, textContent: '✓ En tu lista'}) : btn('＋ Agregar', () => add(s, status()), 'pri'));
};
function adder() {
  const q = h('input', {type: 'search', placeholder: 'Ej.: super, dragon, naruto'}), out = h('div', {className: 'grid'}), status = select(STATUS, 'planned'), title = h('input'), total = h('input', {type: 'number', min: 0, value: 0});
  let timer;
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(async () => {
    const text = q.value.trim(); if (text.length < 2) return out.replaceChildren();
    out.textContent = 'Buscando…';
    try { const r = await D.search(text); out.replaceChildren(...r.length ? r.map(x => found(x, () => status.value)) : ['Sin resultados.']); }
    catch (e) { if (e.name !== 'AbortError') out.textContent = e.message; }
  }, 500); };
  return [h('h1', {textContent: 'Buscar anime'}), q, field('Agregar a', status), out,
    h('details', {}, h('summary', {textContent: 'No lo encuentro, agregar a mano'}), field('Título', title), field('Capítulos (0 si no sabes)', total),
      btn('Guardar', () => title.value.trim() ? add({title: title.value.trim(), episodesTotal: Math.max(0, Math.floor(+total.value))}, status.value) : toast('Escribe un título.'), 'pri'))];
}
const cache = new Map();
function saga(x) {
  const box = h('div', {className: 'scroll'}, 'Buscando animes de la saga…');
  if (!cache.has(x.title)) cache.set(x.title, D.related(x.title));
  cache.get(x.title).then(r => { const other = r.filter(s => s.externalId !== x.externalId);
    box.replaceChildren(...other.length ? other.map(s => found(s, () => 'planned')) : ['No encontré otros de esta saga.']); })
    .catch(() => { cache.delete(x.title); box.textContent = 'Sin conexión con AniList.'; });
  return [h('h2', {textContent: 'De la misma saga'}), box];
}
const ES = {Action: 'Acción', Adventure: 'Aventura', Comedy: 'Comedia', Fantasy: 'Fantasía', 'Sci-Fi': 'Ciencia ficción', 'Slice of Life': 'Vida cotidiana', Sports: 'Deportes', Mystery: 'Misterio', Supernatural: 'Sobrenatural', Psychological: 'Psicológico', Horror: 'Terror', Music: 'Música', Thriller: 'Suspenso'};
function detail(id) {
  const x = list.find(a => a.id === id); if (!x) return [h('p', {textContent: 'No encontrado.'})];
  const now = () => list.find(a => a.id === id) || x;
  let status = x.status, rating = x.stars;
  const touch = () => dirty = true;
  const num = v => h('input', {type: 'number', min: 0, value: v, oninput: touch});
  const ep = num(x.episodesWatched), total = num(x.episodesTotal), notes = h('textarea', {rows: 3, value: x.notes, oninput: touch});
  const pills = h('div', {className: 'row'}, Object.entries(STATUS).map(([k, t]) => { const b = btn(t, () => { status = k; touch(); [...pills.children].forEach(c => c.className = c === b ? 'pri' : ''); }, k === status ? 'pri' : ''); return b; }));
  const label = h('p'), gold = h('span', {textContent: '★★★★★'});
  const range = h('input', {type: 'range', min: 0, max: 5, step: .1, value: rating, ariaLabel: 'Tu calificación', oninput: () => { rating = +range.value; touch(); paint(); }});
  const paint = () => { gold.style.width = rating * 20 + '%'; label.replaceChildren(h('b', {textContent: rating ? rating.toFixed(1) : '–'}), ' de 5 estrellas'); };
  paint();
  const step = d => { ep.value = Math.max(0, +ep.value + d); touch(); };
  const saveForm = () => { const w = Math.floor(+ep.value), t = Math.floor(+total.value);
    if (w < 0 || t < 0 || (t && w > t)) return toast('Los capítulos vistos superan el total.');
    dirty = false; put({...now(), status, stars: rating, episodesWatched: w, episodesTotal: t, notes: notes.value}); toast('Cambios guardados'); };
  const update = () => dirty ? toast('Guarda tus cambios primero.') : (toast('Actualizando…'), enrich(id).then(() => { render(); toast('Información actualizada'); }, fail));
  const file = h('input', {type: 'file', accept: 'image/*', onchange: () => setCover(x, file.files[0]).then(() => toast('Portada subida'), fail)});
  const del = () => { const copy = now(); dirty = false; D.remove(id).catch(fail); location.hash = '#/library'; toast('Eliminado', () => put(copy)); };
  const fact = (v, t) => h('div', {}, h('b', {textContent: v}), t);
  return [h('section', {className: 'hero'}, pic(x.remoteCover || x.coverUrl, x.title), h('div', {}, h('h1', {textContent: x.title}), h('div', {className: 'chips'}, [x.score ? `AniList ${x.score}%` : '', x.year, x.format === 'MOVIE' ? 'Película' : x.format, x.studio, ...x.genres.slice(0, 3).map(g => ES[g] || g)].filter(Boolean).map(t => h('span', {textContent: t}))))),
    h('progress', {max: x.episodesTotal || 1, value: x.episodesTotal ? x.episodesWatched : 0, ariaLabel: 'Avance'}),
    h('div', {className: 'facts'}, fact(x.seasons || '?', x.seasonNumber ? `temporadas (esta es la ${x.seasonNumber})` : 'temporadas'), fact(x.episodesTotal || '?', 'capítulos aquí'), fact(x.seriesEpisodes || '?', 'en toda la serie')),
    pills, h('div', {className: 'rating'}, h('div', {className: 'meter'}, h('i', {textContent: '★★★★★'}), gold, range), label, h('small', {textContent: 'Desliza el dedo sobre las estrellas'})),
    h('h2', {textContent: 'Capítulos vistos'}), h('div', {className: 'row stepper'}, btn('−', () => step(-1)), ep, btn('+', () => step(1), 'pri')),
    field('Notas', notes), btn('Guardar cambios', saveForm, 'pri'),
    h('h2', {textContent: 'Sinopsis'}), h('p', {textContent: x.v >= 4 ? x.synopsis || 'Sin sinopsis.' : 'Buscando la información en español…'}),
    ...saga(x),
    h('details', {}, h('summary', {textContent: 'Más opciones'}), x.v >= 4 ? null : field('Total de capítulos (si AniList no lo encuentra)', total), field('Cambiar portada', file),
      btn('Actualizar información', update), btn('Eliminar anime', () => confirm('¿Eliminar este anime?') && del()))];
}
function download(name, text, type) { const a = h('a', {href: URL.createObjectURL(new Blob([text], {type})), download: name}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
async function importJson(file) {
  const d = JSON.parse(await file.text());
  const ok = a => a && /^[\w-]{1,64}$/.test(a.id) && typeof a.title === 'string' && a.title && STATUS[a.status] && a.stars >= 0 && a.stars <= 5 && a.episodesWatched >= 0 && a.episodesTotal >= 0 && Array.isArray(a.genres);
  if (d.schemaVersion !== SCHEMA || !Array.isArray(d.anime) || !d.anime.every(ok)) throw new Error('JSON no válido; no se importó nada.');
  const fresh = d.anime.filter(a => !list.some(b => b.id === a.id));
  fresh.forEach(a => put(a)); toast(`${fresh.length} importados`);
}
function settings() {
  const name = h('input', {value: profile.displayName || ''}), photo = h('input', {type: 'file', accept: 'image/*'}), imp = h('input', {type: 'file', accept: '.json', onchange: () => importJson(imp.files[0]).catch(fail)});
  const saveMe = async () => { const p = {displayName: name.value.trim()};
    if (photo.files[0]) { const b = await D.compress(photo.files[0], {w: 200, h: 200, max: 25000});
      p.avatarUrl = await D.upload('avatars/profile.webp', b); p.avatarBytes = b.size; }
    D.saveProfile(p).catch(fail); toast('Perfil guardado'); };
  const mb = used() / 1048576;
  const csv = () => '\ufeff' + [['titulo','estado','estrellas','vistos','total','notas'], ...list.map(a => [a.title, STATUS[a.status], a.stars, a.episodesWatched, a.episodesTotal, a.notes])]
    .map(r => r.map(v => `"${String(v).replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`).join(',')).join('\r\n');
  return [h('h1', {textContent: 'Perfil y respaldo'}), pic(profile.avatarUrl, profile.displayName, 'avatar'), 
    field('Nombre', name), field('Foto (recorte centrado 1:1)', photo), btn('Guardar perfil', () => saveMe().catch(fail), 'pri'),
    h('p', {textContent: Object.entries(STATUS).map(([k, t]) => `${t}: ${list.filter(a => a.status === k).length}`).join(', ')}),
    h('p', {textContent: `${mb.toFixed(1)} MB / ${MAX_MB} MB (estimado)${mb > 90 ? ' ⚠ casi lleno' : ''}`}), h('progress', {max: MAX_MB, value: mb}),
    field('Tema', select(Object.fromEntries(THEMES.map(t => [t, t])), document.documentElement.dataset.theme, e => { theme(e.target.value); D.saveProfile({theme: e.target.value}).catch(fail); })),
    h('div', {className: 'row'}, btn('Exportar JSON', () => download('animevault.json', JSON.stringify({schemaVersion: SCHEMA, anime: list}), 'application/json')), btn('Exportar CSV', () => download('animevault.csv', csv(), 'text/csv'))),
    field('Importar JSON', imp), btn('Cambiar de perfil', () => D.logout())];
}
function render() {
  const [, page = 'home', id] = location.hash.split('/'); dirty = false;
  document.body.dataset.page = page;
  const user = D.auth.currentUser; $('#nav').hidden = !user || page === 'profiles';
  view.replaceChildren(...(!user || page === 'profiles' ? access() : page === 'library' ? library() : page === 'add' ? adder() : page === 'anime' ? detail(id) : page === 'profile' ? settings() : home()));
}
// No repintar mientras se escribe o hay cambios sin guardar
const refresh = () => { if (!dirty && !['#/add', '#/profiles'].includes(location.hash) && !document.activeElement?.matches('input,textarea')) render(); };
let last = location.hash;
addEventListener('hashchange', () => { if (dirty && !confirm('¿Salir sin guardar?')) { history.replaceState(null, '', last); return; } last = location.hash; render(); });
addEventListener('beforeunload', e => dirty && e.preventDefault());
const net = () => $('#net').textContent = navigator.onLine ? '' : 'Sin conexión';
addEventListener('online', net); addEventListener('offline', net); net(); theme(store('theme'));
D.onUser(u => {
  stop?.(); list = []; profile = {}; dirty = false;
  if (u) { view.textContent = 'Recuperando tu biblioteca…';
    stop = D.watch(u.uid, l => { list = l; refresh(); autoFill(); }, p => { profile = p; theme(p.theme); refresh(); },
      e => view.replaceChildren(h('p', {textContent: 'No se pudo leer tu biblioteca: ' + e.code}), btn('Reintentar', () => location.reload()))); }
  else render();
});
navigator.serviceWorker?.register('sw.js');
