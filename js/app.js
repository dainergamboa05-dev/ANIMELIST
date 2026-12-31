import * as D from './data.js';
import { MAX_MB, SCHEMA, STATUS, THEMES, THEME_NAMES } from './config.js';
import { icon, catWait } from './icons.js';
const $ = s => document.querySelector(s), view = $('#view');
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat().filter(k => k != null && k !== false)); return e; };
const btn = (t, onclick, className = '') => h('button', {type: 'button', textContent: t, onclick, className});
const ibtn = (name, t, onclick, className) => { const b = btn(t, onclick, className); b.prepend(icon(name)); return b; };
const field = (t, el) => h('label', {}, t, el);
let list = [], profile = {}, stop, saving = 0, flush = null, filter = 'all', sort = 'updated';
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch { return null; } };
const theme = t => { if (THEMES.includes(t)) { document.documentElement.dataset.theme = t; store('theme', t); } };
function toast(msg, undo) {
  const t = $('#toast'); t.replaceChildren(msg, undo ? btn('Deshacer', () => { undo(); t.replaceChildren(); }) : '');
  clearTimeout(toast.id); toast.id = setTimeout(() => t.replaceChildren(), 6000);
}
// Ventana propia en lugar de los avisos del navegador
function ask(title, text, yes, no = 'Cancelar') {
  return new Promise(ok => {
    const done = v => { dlg.close(); dlg.remove(); ok(v); };
    const dlg = h('dialog', {oncancel: e => { e.preventDefault(); done(false); }}, h('h2', {textContent: title}), h('p', {textContent: text}),
      h('div', {className: 'row'}, btn(no, () => done(false), 'ghost'), btn(yes, () => done(true), 'pri')));
    document.body.append(dlg); dlg.showModal();
  });
}
const fail = e => toast(e.message || 'No se pudo completar. Reintenta.');
const put = x => D.save({...x, updatedAt: Date.now()}).catch(fail); // sin await: offline queda en cola
const pic = (url, name, cls = 'cover') => {
  const fb = () => h('div', {className: cls, textContent: (name || '?').slice(0, 2).toUpperCase()});
  if (!url || (D.saver() && url.startsWith('http'))) return fb();
  const i = h('img', {className: cls, alt: name, loading: 'lazy'});
  if (url.includes('anilist.co')) i.crossOrigin = 'anonymous'; // permite guardarla y no volver a descargarla
  i.src = url; i.onerror = () => i.replaceWith(fb()); return i;
};
const card = x => h('a', {className: 'card', href: '#/anime/' + x.id},
  h('div', {className: 'poster'}, pic(x.coverUrl, x.title), x.stars ? h('span', {className: 'badge', textContent: x.stars + ' ★'}) : null),
  h('b', {textContent: x.title}), h('small', {textContent: `${x.episodesWatched} | ${x.episodesTotal || '?'}`}));
async function enrich(id) {
  const x = list.find(a => a.id === id); if (!x) return;
  const {remoteCover, ...info} = await D.details(x), now = list.find(a => a.id === id); if (!now) return;
  info.episodesTotal ||= now.episodesTotal;
  if (now.status === 'completed' && !now.episodesWatched) info.episodesWatched = info.episodesTotal;
  const merged = {...now, ...info, coverUrl: now.coverUrl || remoteCover || ''};
  if (JSON.stringify(merged) !== JSON.stringify(now)) await D.save({...merged, updatedAt: now.updatedAt});
}
let syncing = false;
const failed = new Set(), checked = new Set(); // por sesión: un fallo no bloquea a los demás
async function autoFill() {
  if (syncing || !navigator.onLine || D.readOnly() || D.saver() || location.hash === '#/add') return; syncing = true;
  const user = D.auth.currentUser?.uid;
  try {
    for (const x of list.filter(a => !failed.has(a.id) && (a.v === undefined || (D.onWifi() && (a.v !== 7 || (a.airing && !checked.has(a.id))))))) {
      if (D.auth.currentUser?.uid !== user || !navigator.onLine || D.saver() || location.hash === '#/add') break;
      checked.add(x.id);
      try { await enrich(x.id); }
      catch (e) { if (e.wait) { checked.delete(x.id); setTimeout(autoFill, e.wait + 1000); break; } failed.add(x.id); if (e instanceof TypeError) break; }
      await new Promise(ok => setTimeout(ok, 2000));
    }
  } finally { syncing = false; }
}
const shelf = (t, items, cls = '') => items.length ? [h('h2', {textContent: t}), h('div', {className: 'scroll ' + cls}, items.map(card))] : [];
const perEp = a => { const d = a.duration || 24; return a.format === 'MOVIE' ? d : d - Math.min(4.5, d * .2); };
const seenEps = a => a.status === 'completed' ? Math.max(a.episodesWatched, a.episodesTotal) : a.episodesWatched;
const time = m => m >= 60 ? `${Math.floor(m / 60)} h ${Math.round(m % 60)} min` : `${Math.round(m)} min`;

async function setCover(x, file) {
  const blob = await D.compress(file, {w: 320, max: 120000});
  if (used() + blob.size > MAX_MB * 1048576) throw new Error('No cabe: llegaste a 100 MB.');
  const coverUrl = await D.upload(`covers/${x.id}.webp`, blob);
  const current = list.find(a => a.id === x.id) || x;
  await put({...current, coverUrl, coverBytes: blob.size});
}
async function add(seed, status) {
  if (list.some(a => a.title.toLowerCase() === seed.title.toLowerCase()) && !await ask('Ya está en tu lista', '¿Quieres agregarlo de nuevo?', 'Agregar')) return;
  const x = {externalId: '', year: 0, genres: [], synopsis: '', coverUrl: '', ...seed, id: crypto.randomUUID(), status, stars: 0, episodesWatched: 0, notes: '', coverBytes: 0, schemaVersion: SCHEMA};
  if (status === 'completed') x.episodesWatched = x.episodesTotal;
  await put(x); toast('Guardado en ' + STATUS[status]);
  if (x.coverUrl) try { const r = await fetch(x.coverUrl); if (r.ok) await setCover(x, await r.blob()); }
  catch { toast('No se pudo copiar la portada. Usa «Subir portada» en la ficha.'); }
  await autoFill();
}
const used = () => new Blob([JSON.stringify({list, profile})]).size;
const select = (opts, value, onchange) => { const s = h('select', {onchange}, Object.entries(opts).map(([v, t]) => h('option', {value: v, textContent: t}))); s.value = value; return s; };

const brand = () => h('img', {className: 'brand', src: 'icons/banner.jpg', alt: 'Anime Vault'});
function cloudBox() {
  const c = D.cloudState();
  return h('section', {}, h('h2', {textContent: 'Respaldo en la nube'}),
    h('p', {className: 'sync-status', textContent: c.status || 'Tus listas se guardan solas.'}),
    h('div', {className: 'row center'},
      D.saver() ? null : btn(D.onWifi() ? 'Sincronizar ahora' : 'Actualizar otros perfiles (puede usar datos)', () => navigator.onLine ? D.sync('all') : toast('No hay conexión.'), 'pri'),
      btn(D.saver() ? 'Desactivar modo sin datos' : 'Activar modo sin datos', () => { D.setSaver(!D.saver()); render(); autoFill(); }, D.saver() ? 'pri' : 'ghost')),
    h('p', {className: 'note', textContent: 'El modo sin datos detiene la sincronización, las búsquedas y las descargas.'}));
}
let editMode = false, cloudOpen = false;
const hashPin = async (id, pin) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id + ':' + pin))), b => b.toString(16).padStart(2, '0')).join('');
function askPin(p, onOk, onView) {
  const boxes = [0, 1, 2, 3].map(() => h('span')), msg = h('p', {className: 'pin-msg', role: 'alert', textContent: p.pinHash ? '' : 'El PIN inicial es 0000.'});
  const input = h('input', {type: 'password', inputMode: 'numeric', maxLength: 4, autocomplete: 'off', ariaLabel: 'PIN de 4 dígitos', className: 'pin-input'});
  const close = () => { dlg.close(); dlg.remove(); };
  const paint = () => boxes.forEach((b, i) => { b.textContent = i < input.value.length ? '✱' : ''; b.className = i === input.value.length ? 'now' : ''; });
  input.oninput = async () => {
    input.value = input.value.replace(/\D/g, ''); paint();
    if (input.value.length < 4) return;
    const ok = p.pinHash ? await hashPin(p.id, input.value) === p.pinHash : input.value === '0000';
    if (ok) { close(); return onOk(); }
    input.value = ''; paint(); msg.textContent = 'PIN incorrecto. Inténtalo otra vez.';
  };
  const forgot = () => D.isMine(p.id)
    ? D.saveProfile({pinHash: ''}, p.id).then(() => { close(); render(); toast('PIN restablecido a 0000'); }, fail)
    : toast('Solo se puede restablecer en un teléfono donde ya hayas entrado a este perfil.');
  const dlg = h('dialog', {oncancel: () => setTimeout(close)}, pic(p.avatarUrl, p.displayName, 'avatar'), h('h2', {}, icon('lock'), 'Introducir PIN'), h('p', {textContent: p.displayName}),
    h('label', {className: 'pin'}, boxes, input), msg,
    onView ? ibtn('eye', 'Solo ver', () => { close(); onView(); }, 'all') : null,
    h('div', {className: 'row'}, btn('Cancelar', close), btn('Olvidé mi PIN', forgot, 'ghost')));
  paint(); document.body.append(dlg); dlg.showModal(); input.focus();
}
function profileDialog(p) {
  const name = h('input', {maxLength: 30, value: p?.displayName || '', placeholder: 'Nombre del perfil', ariaLabel: 'Nombre del perfil'});
  const preview = h('div', {}, pic(p?.avatarUrl, p?.displayName || '＋', 'avatar'));
  const photo = h('input', {type: 'file', accept: 'image/*', className: 'hidden-file', onchange: () => photo.files[0] && preview.replaceChildren(h('img', {className: 'avatar', alt: 'Vista previa', src: URL.createObjectURL(photo.files[0])}))});
  const pin = h('input', {type: 'password', inputMode: 'numeric', maxLength: 4, autocomplete: 'off', placeholder: p ? 'Nuevo PIN (vacío: no cambia)' : 'PIN de 4 dígitos', ariaLabel: 'PIN de 4 dígitos'});
  const close = () => { dlg.close(); dlg.remove(); };
  const save = async () => {
    if (!name.value.trim()) return toast('Escribe un nombre.');
    const data = {displayName: name.value.trim()};
    if (photo.files[0]) { const b = await D.compress(photo.files[0], {w: 200, h: 200, max: 25000}); data.avatarUrl = await D.upload('', b); data.avatarBytes = b.size; }
    if ((!p || pin.value) && !/^\d{4}$/.test(pin.value)) return toast('El PIN debe tener 4 números.');
    const id = p?.id || crypto.randomUUID();
    if (pin.value) data.pinHash = await hashPin(id, pin.value);
    await D.saveProfile(data, id); D.claim(id); close(); render();
  };
  const dlg = h('dialog', {oncancel: () => setTimeout(close)}, h('h2', {textContent: p ? 'Editar perfil' : 'Nuevo perfil'}),
    h('label', {className: 'pick'}, preview, h('span', {textContent: 'Elegir foto'}), photo), name, pin,
    h('div', {className: 'row'}, btn('Cancelar', close), btn('Guardar', () => save().catch(fail), 'pri')),
    p ? btn('Eliminar perfil', async () => { if (await ask('Eliminar perfil', `Se borrarán «${p.displayName}» y todas sus listas en todos los teléfonos.`, 'Eliminar')) D.deleteProfile(p.id).then(() => { close(); render(); }, fail); }, 'danger') : null);
  document.body.append(dlg); dlg.showModal();
}
function access() {
  const who = h('div', {className: 'who'});
  const manage = btn('', () => { editMode = !editMode; paint(); }, 'ghost');
  let all = [];
  const paint = () => {
    manage.textContent = editMode ? 'Listo' : 'Editar perfiles'; manage.hidden = !all.length;
    who.replaceChildren(...all.map(p => h('button', {type: 'button', className: editMode ? 'tile editing' : 'tile', onclick: () => { const enter = view => { location.hash = '#/home'; D.login(p.id, view); if (!view) D.claim(p.id); else if (!D.onWifi()) toast('Sin wifi se muestra lo último guardado en este teléfono.'); };
        askPin(p, () => editMode ? profileDialog(p) : enter(false), editMode ? null : () => enter(true)); }},
      pic(p.avatarUrl, p.displayName, 'avatar'), h('span', {textContent: p.displayName}))),
      h('button', {type: 'button', className: 'tile add', onclick: () => profileDialog()}, h('div', {className: 'avatar', textContent: '+'}), h('span', {textContent: 'Añadir perfil'})));
  };
  D.profiles().then(r => { all = r; paint(); }, fail);
  const cloud = h('details', {className: 'cloud', open: cloudOpen, ontoggle: () => cloudOpen = cloud.open}, h('summary', {}, icon(D.saver() ? 'off' : 'cloud'), D.saver() ? 'Modo sin datos activado' : 'Respaldo en la nube'), cloudBox());
  return [brand(), h('h1', {textContent: '¿Quién está viendo?'}), who, manage, cloud];
}
function home() {
  const by = st => list.filter(a => a.status === st), going = by('watching');
  const top = going[0] || by('planned')[0] || list[0];
  return [brand(), h('div', {className: 'me'}, h('div', {}, h('b', {textContent: profile.displayName || ''}), h('small', {textContent: `${list.reduce((n, a) => n + a.episodesWatched, 0)} capítulos vistos`})), h('a', {href: '#/profile'}, pic(profile.avatarUrl, profile.displayName, 'avatar'))),
    top ? h('section', {className: 'hero'}, pic(D.onWifi() ? top.banner || top.coverUrl : top.coverUrl || top.banner, top.title), h('div', {}, h('h1', {textContent: top.title}),
      h('div', {className: 'row'}, h('a', {className: 'btn', href: '#/anime/' + top.id, textContent: 'Ver ficha'})))) : h('a', {className: 'btn pri', href: '#/add', textContent: 'Agrega tu primer anime'}),
    commonLink(), ...shelf('Viendo', going), ...shelf('En pausa', by('dropped_paused')), ...shelf('Tus favoritos', list.filter(a => a.stars >= 4).sort((a, b) => b.stars - a.stars), 'rank'),
    ...shelf('Próximamente', by('planned')), ...shelf('Visto', by('completed'))];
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
const found = (item, status) => {
  const {tag, start, month, ...s} = item;
  const own = list.find(a => a.externalId === s.externalId);
  const when = [month ? ['Invierno', 'Primavera', 'Verano', 'Otoño'][Math.floor((month - 1) / 3)] : '', s.year || 'Sin fecha'].join(' ');
  const redraw = () => el.isConnected && el.replaceWith(found(item, status));
  const save_ = st => { add(s, st).catch(fail); setTimeout(redraw, 300); };
  const el = h('div', {className: 'card'}, pic(s.coverUrl, s.title), tag ? h('em', {textContent: tag}) : null, h('b', {textContent: s.title}), h('small', {textContent: when}),
    own ? h('a', {className: 'btn', href: '#/anime/' + own.id, textContent: 'En tu lista'}) : [ibtn('plus', 'Agregar', () => save_(status()), 'pri'), ibtn('check', 'Ya lo vi', () => save_('completed'))]);
  return el;
};
let lastSearch = '';
function adder() {
  const q = h('input', {type: 'search', placeholder: 'Ej.: super, dragon, naruto'}), out = h('div', {className: 'grid'}), status = select(STATUS, 'planned'), title = h('input'), total = h('input', {type: 'number', min: 0, value: 0});
  let timer;
  const run = async () => {
    const text = q.value.trim(); lastSearch = q.value; if (text.length < 2) return out.replaceChildren();
    if (D.saver()) return out.replaceChildren('Desactiva el modo sin datos para buscar. También puedes agregarlo a mano.');
    out.textContent = 'Buscando…';
    try { const r = await D.search(text); out.replaceChildren(...r.length ? r.map(x => found(x, () => status.value)) : ['Sin resultados.']); }
    catch (e) { if (e.name === 'AbortError') return;
      if (!e.wait) return out.replaceChildren(e.message);
      out.replaceChildren(catWait(e.wait));
      if (q.isConnected && q.value.trim() === text) timer = setTimeout(() => q.isConnected && run(), e.wait + 500); }
  };
  q.oninput = () => { clearTimeout(timer); timer = setTimeout(run, 900); };
  q.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(timer); q.blur(); run(); } };
  if (lastSearch) { q.value = lastSearch; run(); }
  return [h('h1', {textContent: 'Buscar anime'}), q, field('Agregar a', status), out,
    h('details', {}, h('summary', {textContent: 'No lo encuentro, agregar a mano'}), field('Título', title), field('Capítulos (0 si no sabes)', total),
      btn('Guardar', () => title.value.trim() ? add({title: title.value.trim(), episodesTotal: Math.max(0, Math.floor(+total.value))}, status.value) : toast('Escribe un título.'), 'pri'))];
}
const cache = new Map();
function saga(x) {
  const box = h('div', {className: 'scroll'});
  const load = () => {
    if (D.saver()) return toast('Desactiva el modo sin datos para ver la saga.');
    box.replaceChildren('Buscando animes de la saga…');
    if (!cache.has(x.title)) cache.set(x.title, D.related(x));
    cache.get(x.title).then(r => { const other = r.filter(s => s.externalId !== x.externalId);
      box.replaceChildren(...other.length ? other.map(s => found(s, () => 'planned')) : ['No encontré otros de esta saga.']); })
      .catch(e => { cache.delete(x.title); box.replaceChildren(e.wait ? catWait(e.wait) : 'Sin conexión con AniList.', btn('Reintentar', load, 'ghost')); });
  };
  if (D.onWifi() && !D.saver()) load(); else box.append(btn('Ver la saga (usa internet)', load, 'ghost'));
  return [h('h2', {textContent: 'De la misma saga'}), box];
}
const ES = {Action: 'Acción', Adventure: 'Aventura', Comedy: 'Comedia', Fantasy: 'Fantasía', 'Sci-Fi': 'Ciencia ficción', 'Slice of Life': 'Vida cotidiana', Sports: 'Deportes', Mystery: 'Misterio', Supernatural: 'Sobrenatural', Psychological: 'Psicológico', Horror: 'Terror', Music: 'Música', Thriller: 'Suspenso'};
function synopsisBox(x) {
  if (!(x.v >= 4)) return [h('p', {textContent: 'Buscando la información en español…'})];
  const p = h('p', {className: 'synopsis', textContent: x.synopsis || 'Sin sinopsis.'});
  if ((x.synopsis || '').length < 320) return [p];
  p.classList.add('short');
  const more = btn('Leer más', () => more.textContent = p.classList.toggle('short') ? 'Leer más' : 'Leer menos', 'ghost');
  return [p, more];
}
function detail(id) {
  const x = list.find(a => a.id === id); if (!x) return [h('p', {textContent: 'No encontrado.'})];
  const now = () => list.find(a => a.id === id) || x;
  let status = x.status, rating = x.stars, timer;
  const num = v => h('input', {type: 'number', inputMode: 'numeric', min: 0, value: v});
  const ep = num(x.episodesWatched), total = num(x.episodesTotal), notes = h('textarea', {rows: 3, value: x.notes});
  const pills = h('div', {className: 'row'}, Object.entries(STATUS).map(([k, t]) => btn(t, () => {
    status = k; if (k === 'completed' && +total.value) ep.value = total.value; store_(); })));
  const bar = h('progress', {ariaLabel: 'Avance'}), left = h('p'), label = h('p'), gold = h('span', {textContent: '★★★★★'});
  const range = h('input', {type: 'range', min: 0, max: 5, step: .1, value: rating, ariaLabel: 'Tu calificación', oninput: () => { rating = +range.value; paint(); }, onchange: () => store_()});
  const paint = () => {
    const w = +ep.value, t = +total.value, seen = status === 'completed' ? Math.max(w, t) : w;
    [...pills.children].forEach((c, i) => c.className = Object.keys(STATUS)[i] === status ? 'pri' : '');
    bar.max = t || 1; bar.value = t ? w : 0;
    left.textContent = x.duration ? `${x.duration} min por capítulo. ${t > seen ? 'Te faltan ' + time((t - seen) * perEp(x)) : ''}` : '';
    gold.style.width = rating * 20 + '%'; label.replaceChildren(h('b', {textContent: rating ? rating.toFixed(1) : '–'}), ' de 5 estrellas');
  };
  // Cada cambio se guarda solo, sin botón ni preguntas
  const store_ = () => {
    clearTimeout(timer); flush = null;
    const t = Math.max(0, Math.floor(+total.value) || 0);
    let w = Math.max(0, Math.floor(+ep.value) || 0);
    if (t && w > t && !now().airing) w = t;
    ep.value = w; total.value = t; paint();
    const next = {status, stars: rating, episodesWatched: w, episodesTotal: t, notes: notes.value}, old = now();
    if (Object.entries(next).every(([k, v]) => old[k] === v)) return;
    saving++;
    put({...old, ...next}).finally(() => { if (!--saving && !location.hash.startsWith('#/anime/')) refresh(); });
  };
  // Al cambiar capítulos el estado se ajusta solo
  const counted = () => {
    const w = +ep.value, t = +total.value;
    if (t && w >= t && !now().airing) status = 'completed';
    else if (w > 0 && (status === 'completed' || status === 'planned')) status = 'watching';
    store_();
  };
  ep.onchange = total.onchange = counted;
  notes.oninput = () => { clearTimeout(timer); flush = store_; timer = setTimeout(store_, 1000); };
  notes.onchange = () => store_();
  const step = d => { ep.value = Math.max(0, +ep.value + d); counted(); };
  paint();
  const update = () => D.saver() ? toast('Desactiva el modo sin datos para actualizar.') : (toast('Actualizando…'), enrich(id).then(() => { render(); toast('Información actualizada'); }, fail));
  const file = h('input', {type: 'file', accept: 'image/*', onchange: () => setCover(x, file.files[0]).then(() => toast('Portada subida'), fail)});
  const del = () => { const copy = now(); clearTimeout(timer); flush = null; D.remove(id).catch(fail); location.hash = '#/library'; toast('Eliminado', () => put(copy)); };
  const fact = (v, t) => h('div', {}, h('b', {textContent: v}), t);
  return [h('section', {className: 'hero'}, pic(D.onWifi() ? x.remoteCover || x.coverUrl : x.coverUrl || x.remoteCover, x.title), h('div', {}, h('h1', {textContent: x.title}), h('div', {className: 'chips'}, [x.score ? `AniList ${x.score}%` : '', x.year, x.format === 'MOVIE' ? 'Película' : x.format, x.studio, ...x.genres.slice(0, 3).map(g => ES[g] || g)].filter(Boolean).map(t => h('span', {textContent: t}))))),
    bar,
    h('div', {className: 'facts'}, fact(x.seasons || '?', x.seasonNumber ? `temporadas (esta es la ${x.seasonNumber})` : 'temporadas'), fact(x.episodesTotal || '?', 'capítulos aquí'), fact(x.seriesEpisodes || '?', 'en toda la serie')),
    left,
    pills, h('div', {className: 'rating'}, h('div', {className: 'meter'}, h('i', {textContent: '★★★★★'}), gold, range), label, h('small', {textContent: 'Desliza el dedo sobre las estrellas'})),
    h('h2', {textContent: 'Capítulos vistos'}), h('div', {className: 'row stepper'}, btn('−', () => step(-1)), ep, btn('+', () => step(1), 'pri')),
    ibtn('check', 'Lo vi todo', () => { if (!+total.value) return toast('No sé cuántos capítulos tiene. Escríbelo en «Más opciones».');
      status = 'completed'; ep.value = total.value; store_(); toast('Marcado como visto'); }, 'all'),
    field('Notas', notes), h('p', {className: 'note', textContent: 'Los cambios se guardan solos.'}),
    h('h2', {textContent: 'Sinopsis'}), ...synopsisBox(x),
    ...saga(x),
    h('details', {}, h('summary', {textContent: 'Más opciones'}), x.externalId && x.episodesTotal && !x.airing ? null : field('Total de capítulos', total), field('Cambiar portada', file),
      btn('Actualizar información', update), btn('Eliminar anime', async () => { if (await ask('Eliminar anime', `¿Quitar «${x.title}» de tus listas?`, 'Eliminar')) del(); }))];
}
// Une temporadas y partes; Naruto y Naruto Shippuden siguen siendo dos
const serie = t => t.toLowerCase().replace(/[\s:–-]*\b(the )?(final season|season \d+|\d+(st|nd|rd|th) season|part \d+|cour \d+)\b.*$/, '').replace(/:.*\barc\b.*$/, '').replace(/\s+(ii|iii|iv|v|\d)$/, '').trim();
function stats() {
  const rows = list.map(a => ({a, eps: seenEps(a), min: seenEps(a) * perEp(a)})).filter(r => r.eps);
  const min = rows.reduce((n, r) => n + r.min, 0), eps = rows.reduce((n, r) => n + r.eps, 0), guess = rows.filter(r => !r.a.duration).length;
  const shows = new Set(rows.filter(r => r.a.format !== 'MOVIE').map(r => serie(r.a.title))).size, movies = rows.filter(r => r.a.format === 'MOVIE').length;
  const unit = (v, t) => h('div', {}, h('strong', {textContent: v}), h('span', {textContent: t}));
  const tile = (name, v, t) => h('div', {}, h('i', {}, icon(name)), h('b', {textContent: v.toLocaleString('es')}), t);
  const panel = (title, ...kids) => h('section', {className: 'panel'}, h('h2', {textContent: title}), ...kids);
  const colors = ['#2dd4bf', '#60a5fa', '#f472b6', '#fbbf24'];
  const counts = Object.entries(STATUS).map(([k, t], i) => ({t, n: list.filter(a => a.status === k).length, c: colors[i]}));
  let acc = 0;
  const donut = h('div', {className: 'donut'}, h('b', {textContent: list.length}), 'en listas');
  donut.style.background = list.length ? `conic-gradient(${counts.map(x => `${x.c} ${acc}% ${acc += x.n / list.length * 100}%`).join()})` : 'var(--surface-2)';
  const legend = h('ul', {}, counts.map(x => { const dot = h('i'); dot.style.background = x.c; return h('li', {}, dot, x.t, h('b', {textContent: x.n})); }));
  const genres = {};
  rows.forEach(r => r.a.genres.forEach(g => genres[g] = (genres[g] || 0) + r.min));
  const topG = Object.entries(genres).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const top = [...rows].sort((a, b) => b.min - a.min).slice(0, 5);
  return [h('h1', {textContent: 'Tus estadísticas'}), commonLink(),
    h('section', {className: 'total'}, h('img', {src: 'icons/icon-192.png', alt: ''}), h('p', {textContent: 'Tiempo total viendo anime'}),
      h('div', {className: 'clock'}, unit(Math.floor(min / 1440), 'días'), unit(Math.floor(min % 1440 / 60), 'horas'), unit(Math.floor(min % 60), 'minutos')),
      h('small', {textContent: `Unos ${Math.round(min).toLocaleString('es')} minutos, como ver ${Math.round(min / 120)} películas de 2 horas`})),
    h('div', {className: 'tiles'}, tile('tv', shows, 'animes distintos'), tile('play', eps, 'capítulos vistos'), tile('film', movies, 'películas'), tile('done', list.filter(a => a.status === 'completed').length, 'entradas completas')),
    panel('Tus listas', h('div', {className: 'split'}, donut, legend)),
    top.length ? panel('Donde más tiempo pasaste', top.map((r, n) => h('a', {className: 'top', href: '#/anime/' + r.a.id}, h('em', {textContent: n + 1}), pic(r.a.coverUrl, r.a.title),
      h('div', {}, h('b', {textContent: r.a.title}), h('progress', {max: top[0].min, value: r.min}), h('small', {textContent: `${time(r.min)}, ${r.eps} caps.`}))))) : null,
    topG.length ? panel('Géneros favoritos', topG.map(([g, v]) => h('div', {className: 'bar'}, h('span', {textContent: ES[g] || g}), h('b', {textContent: time(v)}), h('progress', {max: topG[0][1], value: v})))) : null,
    h('p', {className: 'note', textContent: 'Cálculo aproximado: se descuentan hasta 4.5 min por capítulo de opening, ending y resúmenes (en películas no).' + (guess ? ` En ${guess} animes sin duración se usan 24 min.` : '')})];
}
let pick = 'all';
const commonLink = () => h('a', {className: 'common-link', href: '#/common'}, h('i', {}, icon('common')), h('div', {}, h('b', {textContent: 'En común'}), h('small', {textContent: 'Animes que han visto otros perfiles y tú'})), icon('next'));
function common() {
  const box = h('div', {textContent: 'Comparando…'}), me = D.auth.currentUser.uid, you = D.readOnly() ? profile.displayName : 'Tú';
  const key = a => a.externalId || a.title.trim().toLowerCase();
  Promise.all([D.profiles(), D.everyone()]).then(([people, all]) => {
    const others = people.filter(p => p.id !== me);
    if (!others.length) return box.replaceChildren(h('p', {textContent: 'Crea otro perfil para poder comparar.'}));
    if (!others.some(p => p.id === pick)) pick = 'all';
    const seen = id => new Map(all.filter(a => a.uid === id && seenEps(a)).map(a => [key(a), a]));
    const mine = seen(me), lists = others.map(p => ({p, seen: seen(p.id)}));
    const draw = () => {
      const chosen = lists.filter(l => pick === 'all' || l.p.id === pick);
      const shared = [...mine].map(([k, a]) => ({a, who: chosen.filter(l => l.seen.has(k)).map(l => ({p: l.p, x: l.seen.get(k)}))})).filter(r => r.who.length).sort((x, y) => y.who.length - x.who.length || x.a.title.localeCompare(y.a.title));
      const chip = (id, name, face) => h('button', {type: 'button', className: pick === id ? 'chip on' : 'chip', ariaPressed: String(pick === id), onclick: () => { pick = id; draw(); }}, face, h('span', {textContent: name}));
      const rate = (name, x) => h('small', {textContent: `${name}: ${x.stars ? '★ ' + x.stars : 'sin nota'}`});
      const item = r => h('a', {className: 'match', href: '#/anime/' + r.a.id}, pic(r.a.coverUrl, r.a.title), h('div', {}, h('b', {textContent: r.a.title}), rate(you, r.a), r.who.map(w => rate(w.p.displayName, w.x)),
        h('div', {className: 'faces'}, r.who.map(w => pic(w.p.avatarUrl, w.p.displayName, 'avatar')))));
      const everybody = pick === 'all' && lists.length > 1 ? shared.filter(r => r.who.length === lists.length) : [];
      const rest = shared.filter(r => !everybody.includes(r));
      const name = pick === 'all' ? 'otros perfiles' : chosen[0].p.displayName;
      box.replaceChildren(
        h('div', {className: 'chips-row'}, chip('all', 'Todos', h('div', {className: 'avatar'}, icon('common'))), others.map(p => chip(p.id, p.displayName, pic(p.avatarUrl, p.displayName, 'avatar')))),
        h('section', {className: 'total'}, h('strong', {textContent: shared.length}), h('p', {textContent: `animes en común con ${name}`}), h('small', {textContent: mine.size ? `${Math.round(shared.length / mine.size * 100)}% de lo que has visto` : 'Aún no hay animes vistos'})),
        ...(everybody.length ? [h('h2', {textContent: 'Los han visto todos'}), ...everybody.map(item)] : []),
        ...(rest.length ? [h('h2', {textContent: 'En común'}), ...rest.map(item)] : []),
        ...(shared.length ? [] : [h('p', {textContent: 'Todavía no coinciden en ningún anime.'})]));
    };
    draw();
  }).catch(fail);
  return [h('h1', {textContent: 'En común'}), box];
}
function download(name, text, type) { const a = h('a', {href: URL.createObjectURL(new Blob([text], {type})), download: name}); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
async function importJson(file) {
  const d = JSON.parse(await file.text());
  d.anime?.forEach(a => { if (a?.status === 'rewatch') a.status = 'completed'; });
  const ok = a => a && /^[\w-]{1,64}$/.test(a.id) && typeof a.title === 'string' && a.title && STATUS[a.status] && a.stars >= 0 && a.stars <= 5 && a.episodesWatched >= 0 && a.episodesTotal >= 0 && Array.isArray(a.genres);
  if (d.schemaVersion !== SCHEMA || !Array.isArray(d.anime) || !d.anime.every(ok)) throw new Error('JSON no válido; no se importó nada.');
  const fresh = d.anime.filter(a => !list.some(b => b.id === a.id));
  fresh.forEach(a => put(a)); toast(`${fresh.length} importados`);
}
function settings() {
  if (D.readOnly()) return [h('h1', {textContent: profile.displayName || 'Perfil'}), pic(profile.avatarUrl, profile.displayName, 'avatar'), h('p', {textContent: 'Estás viendo este perfil sin poder modificarlo.'}), btn('Cambiar de perfil', () => D.logout(), 'pri')];
  const name = h('input', {value: profile.displayName || ''}), photo = h('input', {type: 'file', accept: 'image/*'}), imp = h('input', {type: 'file', accept: '.json', onchange: () => importJson(imp.files[0]).catch(fail)});
  const saveMe = async () => { if (!name.value.trim()) return toast('Escribe un nombre.');
    const p = {displayName: name.value.trim()};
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
    field('Tema', select(THEME_NAMES, document.documentElement.dataset.theme, e => { theme(e.target.value); D.saveProfile({theme: e.target.value}).catch(fail); })),
    h('div', {className: 'row'}, btn('Exportar JSON', () => download('animevault.json', JSON.stringify({schemaVersion: SCHEMA, anime: list}), 'application/json')), btn('Exportar CSV', () => download('animevault.csv', csv(), 'text/csv'))),
    field('Importar JSON', imp), cloudBox(), btn('Cambiar de perfil', () => D.logout())];
}
function render() {
  const [, page = 'home', id] = location.hash.split('/');
  const user = D.auth.currentUser; document.body.toggleAttribute('data-ro', D.readOnly()); document.body.dataset.page = user ? page : 'profiles'; $('#nav').hidden = !user || page === 'profiles';
  view.replaceChildren(...(!user || page === 'profiles' ? access() : page === 'library' ? library() : page === 'common' ? common() : page === 'stats' ? stats() : page === 'add' && !D.readOnly() ? adder() : page === 'anime' ? detail(id) : page === 'profile' ? settings() : home()));
  if (D.readOnly() && page === 'anime') view.querySelectorAll('input,textarea').forEach(e => e.disabled = true);
}
// No repintar mientras se escribe, hay cambios sin guardar o una ventana abierta
const refresh = () => { if (!(saving && location.hash.startsWith('#/anime/')) && !['#/add', '#/profiles'].includes(location.hash) && !document.activeElement?.matches('input,textarea') && !document.querySelector('dialog[open]')) render(); };
addEventListener('hashchange', () => { flush?.(); render(); if (D.auth.currentUser) autoFill(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) flush?.(); });
// Sin menús ni arrastres de página web al mantener pulsado
addEventListener('contextmenu', e => { if (!e.target.closest?.('input:not([type=range]),textarea')) e.preventDefault(); });
addEventListener('dragstart', e => e.preventDefault());
const net = () => $('#net').textContent = navigator.onLine ? '' : 'Sin conexión';
addEventListener('online', net); addEventListener('offline', net); net(); theme(store('theme'));
D.onCloud(changed => {
  const status = $('.sync-status'); if (status) status.textContent = D.cloudState().status;
  const page = location.hash.split('/')[1];
  if (changed && (!D.auth.currentUser || page === 'profiles') && !document.querySelector('dialog[open]') && !document.activeElement?.matches('input,textarea')) render();
});
D.onUser(u => {
  stop?.(); list = []; profile = {}; flush = null;
  if (u) { view.textContent = 'Recuperando tu biblioteca…';
    stop = D.watch(u.uid, l => { list = l; refresh(); autoFill(); }, p => { profile = p; theme(p.theme); refresh(); },
      e => view.replaceChildren(h('p', {textContent: 'No se pudo leer tu biblioteca: ' + e.code}), btn('Reintentar', () => location.reload()))); }
  else render();
});
navigator.serviceWorker?.register('sw.js');
