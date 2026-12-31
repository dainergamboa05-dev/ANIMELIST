// Iconos de Lucide (licencia ISC), incluidos aquí para que funcionen sin conexión
const P = {
 "home": "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\" /> <path d=\"M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" />",
 "list": "<path d=\"m16 6 4 14\" /> <path d=\"M12 6v14\" /> <path d=\"M8 8v12\" /> <path d=\"M4 4v16\" />",
 "search": "<circle cx=\"11\" cy=\"11\" r=\"8\" /> <path d=\"m21 21-4.3-4.3\" />",
 "stats": "<path d=\"M3 3v16a2 2 0 0 0 2 2h16\" /> <path d=\"M18 17V9\" /> <path d=\"M13 17V5\" /> <path d=\"M8 17v-3\" />",
 "user": "<circle cx=\"12\" cy=\"8\" r=\"5\" /> <path d=\"M20 21a8 8 0 0 0-16 0\" />",
 "lock": "<circle cx=\"12\" cy=\"16\" r=\"1\" /> <rect x=\"3\" y=\"10\" width=\"18\" height=\"12\" rx=\"2\" /> <path d=\"M7 10V7a5 5 0 0 1 10 0v3\" />",
 "eye": "<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\" /> <circle cx=\"12\" cy=\"12\" r=\"3\" />",
 "cloud": "<path d=\"M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z\" />",
 "off": "<path d=\"M12 20h.01\" /> <path d=\"M8.5 16.429a5 5 0 0 1 7 0\" /> <path d=\"M5 12.859a10 10 0 0 1 5.17-2.69\" /> <path d=\"M19 12.859a10 10 0 0 0-2.007-1.523\" /> <path d=\"M2 8.82a15 15 0 0 1 4.177-2.643\" /> <path d=\"M22 8.82a15 15 0 0 0-11.288-3.764\" /> <path d=\"m2 2 20 20\" />",
 "common": "<path d=\"M18 21a8 8 0 0 0-16 0\" /> <circle cx=\"10\" cy=\"8\" r=\"5\" /> <path d=\"M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3\" />",
 "tv": "<rect width=\"20\" height=\"15\" x=\"2\" y=\"7\" rx=\"2\" ry=\"2\" /> <polyline points=\"17 2 12 7 7 2\" />",
 "play": "<polygon points=\"6 3 20 12 6 21 6 3\" />",
 "film": "<path d=\"M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z\" /> <path d=\"m6.2 5.3 3.1 3.9\" /> <path d=\"m12.4 3.4 3.1 4\" /> <path d=\"M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z\" />",
 "done": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m9 12 2 2 4-4\" />",
 "check": "<path d=\"M20 6 9 17l-5-5\" />",
 "plus": "<path d=\"M5 12h14\" /> <path d=\"M12 5v14\" />",
 "next": "<path d=\"m9 18 6-6-6-6\" />"
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = P[name];
  return s;
}

// Aviso de pausa: un gato gordito (dibujo propio) corriendo en su rueda
const spokes = [0, 45, 90, 135].map(a => `<path d="M26 118h188" transform="rotate(${a} 120 118)"/>`).join('');
const leg = (x, c) => `<g class="leg ${c}"><ellipse cx="${x}" cy="202" rx="10" ry="15" fill="#fbf4e8"/></g>`;
const CAT = `<svg viewBox="0 0 240 244" aria-hidden="true">
<path d="M70 236l50-118 50 118M56 236h128" fill="none" stroke="#8a6a52" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
<g class="wheel" fill="none" stroke="#c99a6b"><circle cx="120" cy="118" r="100" stroke-width="10"/><circle cx="120" cy="118" r="94" stroke-width="5" stroke-dasharray="3 17"/><g stroke-width="3" opacity=".45">${spokes}</g></g>
<g stroke="#3b3238" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
${leg(92, 'b')}${leg(152, 'a')}
<g class="body">
<path d="M70 170C40 172 34 138 52 126c10-4 16 6 8 12-8 7-2 18 16 16z" fill="#55505a"/>
<ellipse cx="112" cy="166" rx="54" ry="38" fill="#55505a"/>
<path d="M82 184c8 22 70 22 88-6-10-20-70-20-88 6z" fill="#fbf4e8"/>
<path d="M126 116l2-32 25 18M172 102l24-17 1 33" fill="#55505a"/>
<path d="M133 104l1-10 9 8M182 102l9-7 1 12" fill="#f2a7a0" stroke="none"/>
<ellipse cx="162" cy="134" rx="40" ry="36" fill="#55505a"/>
<path d="M162 120c-8 16-30 20-34 32 10 24 58 24 70-2-8-12-28-14-36-30z" fill="#fbf4e8"/>
<path d="M124 120c20-14 58-14 76 0l-3 12c-20-11-50-11-70 0z" fill="#d9564f"/>
<path d="M125 124l-22-10 8 14-10 10 25-6z" fill="#d9564f"/>
<circle cx="148" cy="142" r="6" fill="#3b3238" stroke="none"/><circle cx="178" cy="142" r="6" fill="#3b3238" stroke="none"/>
<circle cx="150" cy="140" r="2" fill="#fff" stroke="none"/><circle cx="180" cy="140" r="2" fill="#fff" stroke="none"/>
<path d="M159 151h8l-4 4zM163 155q-5 7-10 1M163 155q5 7 10 1" fill="#f2a7a0" stroke-width="2"/>
<path d="M134 150l-18-3M135 156l-17 3M192 150l17-3M191 156l17 3" stroke-width="1.5"/>
</g>
${leg(106, 'a')}${leg(166, 'b')}
</g>
<path class="drop" d="M208 74q10 14 0 18-10-4 0-18z" fill="#8fd0f0"/></svg>`;
export function catWait(ms) {
  const end = Date.now() + ms, box = document.createElement('div'), time = document.createElement('p');
  box.className = 'cat-wait'; box.setAttribute('role', 'status');
  box.innerHTML = CAT + '<b>¡Demasiadas búsquedas!</b>';
  const tick = () => { const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); time.textContent = s ? `Espera ${s} s mientras el gato recarga.` : '¡Listo!'; if (!s) clearInterval(id); };
  const id = setInterval(() => box.isConnected ? tick() : clearInterval(id), 1000);
  tick(); box.append(time);
  return box;
}
