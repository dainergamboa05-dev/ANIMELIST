// Gato kawaii dibujado por piezas: avatar y escenas
const INK = '#4a3344';
const P = {
  f: ['#fffaf2', '#ffc27a', '#8d8794', '#4b4450', '#d9a57e', '#f8c9d8'], // pelaje
  p: ['liso', 'antifaz', 'rayas'],
  e: ['brillo', 'feliz', 'guiño', 'estrella'],
  a: ['nada', 'ninja', 'moño', 'lentes', 'audífonos', 'flor', 'corona'],
  b: ['#ffd6e0', '#cdeee4', '#d9d2ff', '#ffe9ad', '#c9e6ff', '#263a42']
};
const NAMES = {f: 'Pelaje', p: 'Manchas', e: 'Ojos', a: 'Accesorio', b: 'Fondo'};
const eye = (x, type) => type === 'feliz' ? `<path d="M${x - 11} 113q11-15 22 0" fill="none"/>`
  : type === 'estrella' ? `<path d="M${x} 96l4 10 11 1-8 8 3 11-10-6-10 6 3-11-8-8 11-1z" fill="#ffd23f" stroke-width="3"/>`
  : `<ellipse cx="${x}" cy="110" rx="11" ry="14" fill="${INK}"/><g fill="#fff" stroke="none"><circle cx="${x + 4}" cy="104" r="5"/><circle cx="${x - 4}" cy="117" r="2.5"/></g>`;
const WEAR = {
  nada: '',
  ninja: '<path d="M40 82q60-32 120 0l-4 16q-56-24-112 0z" fill="#e4575f"/><rect x="80" y="65" width="40" height="17" rx="5" fill="#dfe6ee"/>',
  'moño': '<g fill="#ff7fa8"><path d="M140 62l-24-15v32zM140 62l24-15v32z"/><circle cx="140" cy="62" r="8"/></g>',
  lentes: '<g fill="none" stroke-width="5"><circle cx="72" cy="110" r="21"/><circle cx="128" cy="110" r="21"/><path d="M93 108q7-6 14 0"/></g>',
  'audífonos': '<path d="M38 112C30 30 170 30 162 112" fill="none" stroke="#7c6cf0" stroke-width="10"/><g fill="#9d8fff"><rect x="24" y="94" width="24" height="40" rx="11"/><rect x="152" y="94" width="24" height="40" rx="11"/></g>',
  flor: '<g fill="#fff" transform="translate(56 66)"><circle cy="-11" r="9"/><circle cx="11" cy="-3" r="9"/><circle cx="7" cy="10" r="9"/><circle cx="-7" cy="10" r="9"/><circle cx="-11" cy="-3" r="9"/><circle r="7" fill="#ffd23f"/></g>',
  corona: '<path d="M76 62l-4-34 17 15 11-22 11 22 17-15-4 34z" fill="#ffd23f"/>'
};
export function catSVG({f = 0, p = 'antifaz', e = 'brillo', a = 'ninja', b = 0} = {}, extra = '', bg = true) {
  const fur = P.f[f], mark = f === 0 ? '#8d8794' : '#fffaf2';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">${bg ? `<rect width="200" height="200" fill="${P.b[b]}"/>` : ''}
<g stroke="${INK}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
<path d="M56 204q2-44 44-44t44 44" fill="${fur}"/>
<path d="M42 92L44 34q3-9 12-3l36 28M158 92l-2-58q-3-9-12-3l-36 28" fill="${fur}"/>
<path d="M53 66l1-20 18 14M147 66l-1-20-18 14" fill="#ffabbd" stroke="none"/>
<ellipse cx="100" cy="112" rx="68" ry="56" fill="${fur}"/>
${p === 'antifaz' ? `<path d="M100 98q-10 26-48 36 12 32 48 32t48-32q-38-10-48-36z" fill="${mark}" stroke="none"/>` : p === 'rayas' ? '<path d="M100 60v18M82 63l4 14M118 63l-4 14M34 112h15M36 126l14-3M166 112h-15M164 126l-14-3" fill="none" opacity=".35" stroke-width="6"/>' : ''}
${eye(72, e === 'guiño' ? 'brillo' : e)}${eye(128, e === 'guiño' ? 'feliz' : e)}
<g fill="#ff8fab" opacity=".55" stroke="none"><ellipse cx="54" cy="133" rx="12" ry="7"/><ellipse cx="146" cy="133" rx="12" ry="7"/></g>
<path d="M95 127h10l-5 5z" fill="#ff8fab"/><path d="M100 133q-6 11-14 3M100 133q6 11 14 3" fill="none" stroke-width="3"/>
${WEAR[a] || ''}${extra}</g></svg>`;
}
const uri = cfg => 'data:image/svg+xml,' + encodeURIComponent(catSVG(cfg));
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

export function catMaker(start, done) {
  const cfg = {f: 0, p: 'antifaz', e: 'brillo', a: 'ninja', b: 0, ...start};
  let tab = 'f';
  const view = el('img', {className: 'maker-view', alt: 'Tu gato'}), tabs = el('div', {className: 'maker-tabs'}), options = el('div', {className: 'maker-options'});
  const button = (text, onclick, className = '') => el('button', {type: 'button', textContent: text, onclick, className});
  const paint = () => {
    view.src = uri(cfg);
    tabs.replaceChildren(...Object.entries(NAMES).map(([k, t]) => button(t, () => { tab = k; paint(); }, k === tab ? 'pri' : '')));
    options.replaceChildren(...P[tab].map((v, i) => {
      const value = tab === 'f' || tab === 'b' ? i : v;
      const o = button('', () => { cfg[tab] = value; paint(); }, cfg[tab] === value ? 'on' : '');
      o.ariaLabel = `${NAMES[tab]} ${typeof value === 'number' ? i + 1 : value}`;
      o.append(el('img', {alt: '', src: uri({...cfg, [tab]: value})}));
      return o;
    }));
  };
  const close = () => { dlg.close(); dlg.remove(); };
  const surprise = () => { for (const k in P) { const i = Math.floor(Math.random() * P[k].length); cfg[k] = k === 'f' || k === 'b' ? i : P[k][i]; } paint(); };
  const dlg = el('dialog', {className: 'maker', oncancel: () => setTimeout(close)}, view, button('Sorpréndeme', surprise, 'ghost'), tabs, options,
    el('div', {className: 'row'}, button('Cancelar', close), button('Listo', () => { close(); done({cat: {...cfg}, avatarUrl: uri(cfg)}); }, 'pri')));
  paint(); document.body.append(dlg); dlg.showModal();
}

const SCENES = {
  sleep: [{e: 'feliz', a: 'nada'}, '<ellipse cx="100" cy="182" rx="88" ry="16" fill="#9d8fff"/><g class="zz" fill="none" stroke="#9d8fff"><path d="M160 44h16l-16 16h16M178 18h10l-10 10h10"/></g>'],
  search: [{a: 'nada'}, '<g class="wave"><circle cx="146" cy="144" r="27" fill="#bfe8ff" fill-opacity=".55" stroke-width="7"/><path d="M165 164l22 23" stroke-width="11"/></g>'],
  offline: [{a: 'nada'}, '<path d="M8 184q30-30 68-6M192 184q-30-30-68-6" fill="none" stroke-width="7"/><path d="M76 168h13v20H76zM111 168h13v20h-13z" fill="#ffd23f"/><path class="zz" d="M97 166l3-9M100 190v8M103 166l7-6" fill="none"/>']
};
export function catScene(kind, title, text = '') {
  const [cfg, prop] = SCENES[kind];
  const box = el('div', {className: 'cat-wait'});
  box.innerHTML = catSVG(cfg, prop, false);
  box.append(el('b', {textContent: title}), el('p', {textContent: text}));
  return box;
}
// Siluetas mientras carga
export const bones = (n, type = 'poster') => Array.from({length: n}, () => el('div', {className: 'bone ' + type}));
