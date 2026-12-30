"use strict";
/* Dinero — el cosmos de Resumen.
   Cada cosa que tienes es un planeta: tamaño = lo que vale, halo = cómo ha ido el último día.
   app.js le pasa los planetas con Cosmos.datos(...), y Cosmos.viaje(...) los lleva a otra fecha. */
const Cosmos = (() => {
  const TW = 512, TH = 256, TAU = Math.PI * 2;
  let cv, cx, caja, etiquetas, W = 0, H = 0, dpr = 1;
  let planetas = [], cometa = null, foco = null, alTocar = () => {};
  let alComparar = () => {}, alCometa = () => {}, llevo = null, pellizco = null, escala = 0, fx = [], zUlt = 3, torm = 0, tormQ = 0, rayo = 0, incl = { x: 0, y: 0, tx: 0, ty: 0 };
  let enViaje = false, giro = 0.6, vel = 0, arr = null, visible = true, raf = 0, antes = 0;
  const cam = { x: 0, y: 0, z: 1 };
  let ent = null, oculto = 0; // la entrada: { w: velocidad de las estrellas, s: cuánto han llegado los planetas, t, hay }
  let anim = 0, animQ = 0, sombra = 0, sombraQ = 0; // ánimo del mercado (−1 a 1) y silueta del tamaño de siempre
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const porId = new Map();

  // ---- ruido 3D (para que las texturas no tengan costura)
  const P = new Uint8Array(512); { let s = 7; const a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) P[i] = a[i & 255]; }
  const sua = (t) => t * t * (3 - 2 * t), mez = (a, b, t) => a + (b - a) * t;
  function ruido(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = sua(x - xi), v = sua(y - yi), w = sua(z - zi);
    const h = (a, b, c) => P[P[P[(xi + a) & 255] + ((yi + b) & 255)] + ((zi + c) & 255)] / 255;
    return mez(mez(mez(h(0, 0, 0), h(1, 0, 0), u), mez(h(0, 1, 0), h(1, 1, 0), u), v), mez(mez(h(0, 0, 1), h(1, 0, 1), u), mez(h(0, 1, 1), h(1, 1, 1), u), v), w);
  }
  const capas = (x, y, z, n = 4) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < n; i++) { s += a * ruido(x, y, z); t += a; a /= 2; x = x * 2.03 + 5; y = y * 2.03 + 3; z = z * 2.03 + 9; } return s / t; };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const rampa = (cs) => { const c = cs.map(rgb); return (t) => { t = Math.max(0, Math.min(0.9999, t)) * (c.length - 1); const i = Math.floor(t), f = t - i; return [0, 1, 2].map((k) => mez(c[i][k], c[i + 1][k], f)); }; };
  const oscura = (h, k) => "#" + rgb(h).map((v) => Math.round(Math.min(255, v * k)).toString(16).padStart(2, "0")).join("");

  // ---- superficies: mundo (continentes), gas (bandas), lava (grietas), hielo, cristal
  function superficie(tipo, color) {
    const mar = rampa(["#0A1B3D", "#12386B", "#1E5C8F"]), tierra = rampa(["#8A6A2A", "#E9C46A", "#FBEBB8"]);
    const gas = rampa([oscura(color, 0.35), color, oscura(color, 0.7), oscura(color, 1.35), color]), lava = rampa(["#FFF0B0", "#FFB02E", "#D9560B", "#5A1C08", "#260B06"]);
    const hielo = rampa(["#3E6FA8", "#8FB8E8", "#DDEEFF", "#FFFFFF"]), cristal = rampa([oscura(color, 0.3), color, "#E8FFF3"]);
    // Detalle menudo y repartido por toda la esfera: al girar siempre se reconoce el mismo planeta
    return (x, y, z) => {
      if (tipo === "mundo") { const n = capas(x * 3.5 + 58.1, y * 3.5 + 2.7, z * 3.5), k = Math.max(0, Math.min(1, (n - 0.502) * 28)), m = mar(0.35 + n * 0.7), t = tierra(0.35 + (n - 0.502) * 3.2); return m.map((v, i) => mez(v, t[i], k)); }
      if (tipo === "lava") { const g = Math.abs(capas(x * 3.4 + 9, y * 3.4, z * 3.4, 3) - 0.5) * 2; return lava(Math.min(1, g * 4.2)); }
      if (tipo === "hielo") return hielo(capas(x * 2.6 + 2, y * 6, z * 2.6, 3) * 1.5 - 0.22);
      if (tipo === "cristal") return cristal(capas(x * 4 + 7, y * 4, z * 4, 3) * 1.7 - 0.4);
      const rem = capas(x * 2.6 + 3, y * 2.6, z * 2.6, 3); return gas(0.5 + 0.5 * Math.sin(y * 9 + rem * 4.5));
    };
  }
  function pintarTextura(p) {
    const t = new Uint32Array(TW * TH), f = superficie(p.tipo, p.color);
    for (let j = 0; j < TH; j++) { const la = (j / (TH - 1) - 0.5) * Math.PI, cl = Math.cos(la), y = Math.sin(la);
      for (let i = 0; i < TW; i++) { const lo = (i / TW) * TAU, c = f(cl * Math.sin(lo), y, cl * Math.cos(lo)); t[j * TW + i] = (255 << 24) | (Math.min(255, c[2]) << 16) | (Math.min(255, c[1]) << 8) | Math.min(255, c[0]); } }
    // versiones a mitad y a un cuarto de tamaño (promediadas), para que de lejos no centellee
    const mips = [t];
    for (let w = TW, h = TH; mips.length < 3; w /= 2, h /= 2) {
      const s = mips[mips.length - 1], d = new Uint32Array((w / 2) * (h / 2));
      for (let j = 0; j < h / 2; j++) for (let i = 0; i < w / 2; i++) { const q = [s[2 * j * w + 2 * i], s[2 * j * w + 2 * i + 1], s[(2 * j + 1) * w + 2 * i], s[(2 * j + 1) * w + 2 * i + 1]]; let v = 255 << 24; for (const b of [0, 8, 16]) v |= Math.round(q.reduce((a, x) => a + ((x >> b) & 255), 0) / 4) << b; d[j * w / 2 + i] = v; }
      mips.push(d);
    }
    return mips;
  }
  // ---- esfera: para cada píxel del disco, a qué punto de la textura mira
  const lentes = {};
  function lente(nivel) { // 0: de cerca (256 px), 1: en órbita (128), 2: pequeño (64)
    if (lentes[nivel]) return lentes[nivel];
    const n = 256 >> nivel, tw = TW >> nivel, th = TH >> nivel, u = new Int32Array(n * n), fila = new Int32Array(n * n).fill(-1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / n * 2 - 1, d = Math.min(0.9999, x * x + y * y); if (x * x + y * y > 1.06) continue; // un poco de margen: el borde lo recorta el lienzo
      const z = Math.sqrt(1 - d), k = j * n + i; u[k] = Math.round((Math.atan2(x, z) / TAU + 1) * tw * 256); fila[k] = Math.round((Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI + 0.5) * (th - 1)) * tw;
    }
    return (lentes[nivel] = { n, tw, u, fila });
  }
  // Cada planeta pinta en su propio lienzo: compartido, el iPhone acababa poniendo a unos la superficie de otros
  function lienzoDe(p, nivel, n) {
    const ls = (p.lienzos ||= {}); if (ls[nivel]) return ls[nivel];
    const el = document.createElement("canvas"); el.width = el.height = n; const c = el.getContext("2d", { willReadFrequently: true }), img = c.createImageData(n, n);
    return (ls[nivel] = { el, c, img, d: new Uint32Array(img.data.buffer) });
  }
  // Pinta la esfera girada; el giro avanza por fracciones de píxel (mezcla de dos vecinos), sin saltos
  function girar(L, Z, T, vuelta) {
    const { tw, u, fila } = L, d = Z.d, m = tw - 1, rot = Math.floor((vuelta - Math.floor(vuelta)) * tw * 256);
    for (let k = 0; k < d.length; k++) {
      const fi = fila[k]; if (fi < 0) { d[k] = 0; continue; }
      const q = u[k] + rot, i = q >> 8, f = q & 255, g = 256 - f, a = T[fi + (i & m)], b = T[fi + ((i + 1) & m)];
      d[k] = 0xff000000 | ((((a & 0xff00ff) * g + (b & 0xff00ff) * f) >>> 8) & 0xff00ff) | ((((a & 0xff00) * g + (b & 0xff00) * f) >>> 8) & 0xff00);
    }
    Z.c.putImageData(Z.img, 0, 0);
  }
  function esfera(p, x, y, r, luz, t) {
    const nivel = p.id === foco || cam.z > 1.6 ? 0 : p.nivel, vuelta = p.fase * 0.17 + (quieto ? 0 : t * p.gira / TW);
    // halo: más amplio si ha subido, más apagado si ha bajado
    const br = Math.max(-1, Math.min(1, (p.cambio || 0) / 0.03)), hr = r * (1.55 + 0.45 * br);
    let g = cx.createRadialGradient(x, y, r * 0.85, x, y, hr); const al = 0.42 + 0.26 * br;
    g.addColorStop(0, p.color + Math.round(al * 255).toString(16).padStart(2, "0")); g.addColorStop(1, p.color + "00");
    cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, hr, 0, TAU); cx.fill();
    if (p.tipo === "cristal") return gema(p, x, y, r, luz, vuelta);
    if (p.tipo === "lava") { corona(p, x, y, r, t); erupcion(p, x, y, r, t); }
    if (p.anillo) anillo(p, x, y, r, true);
    if (p.tipo === "hielo") aro(x, y, r, true);
    cx.save(); cx.beginPath(); cx.arc(x, y, r, 0, TAU); cx.clip();
    { const L = lente(nivel), Z = lienzoDe(p, nivel, L.n); girar(L, Z, p.tex[nivel], vuelta); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high"; cx.drawImage(Z.el, x - r - 0.5, y - r - 0.5, r * 2 + 1, r * 2 + 1); }
    g = cx.createRadialGradient(x + luz[0] * r * 0.55, y + luz[1] * r * 0.55, r * 0.15, x + luz[0] * r * 0.4, y + luz[1] * r * 0.4, r * 1.45);
    g.addColorStop(0, "rgba(255,240,210,.16)"); g.addColorStop(0.35, "rgba(5,6,18,0)"); g.addColorStop(1, "rgba(5,6,18,.82)");
    cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2); cx.restore();
    if (p.tipo === "mundo" && !p.icono) luces(p, x, y, r, luz, vuelta, t);
    if (p.anillo) anillo(p, x, y, r, false);
    if (p.tipo === "hielo") aro(x, y, r, false);
    if (p.tipo === "mundo") { const a = quieto ? 0.8 : t * 0.5 + 0.8, lx = x + Math.cos(a) * r * 1.42, ly = y + Math.sin(a) * r * 0.4, lr = r * 0.13; if (Math.sin(a) > 0 || Math.hypot(lx - x, ly - y) > r + lr) { const q = cx.createRadialGradient(lx + luz[0] * lr * 0.5, ly + luz[1] * lr * 0.5, 0, lx, ly, lr); q.addColorStop(0, "#F4F1E6"); q.addColorStop(1, "#7C7A8C"); cx.fillStyle = q; cx.beginPath(); cx.arc(lx, ly, lr, 0, TAU); cx.fill(); } }
  }
  // MSCI World: una luz de ciudad por cada 100 € (hasta 160), en tierra firme; se ven en la cara de noche
  let ciudades = null;
  function urbes() {
    if (ciudades) return ciudades; ciudades = []; let s = 11; const al = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 9000 && ciudades.length < 160; i++) {
      const c = ciudades.length > 12 && al() < 0.62 ? ciudades[Math.floor(al() * ciudades.length)] : null, la = c ? c.la + (al() - 0.5) * 0.6 : Math.asin(al() * 1.7 - 0.85), lo = c ? c.lo + (al() - 0.5) * 0.75 : al() * TAU, cl = Math.cos(la), y = Math.sin(la);
      if (Math.abs(y) < 0.9 && capas(cl * Math.sin(lo) * 3.5 + 58.1, y * 3.5 + 2.7, cl * Math.cos(lo) * 3.5) > 0.522) ciudades.push({ la, lo, cl, y, g: 0.6 + al() * 0.8, f: al() * TAU });
    }
    return ciudades;
  }
  function luces(p, x, y, r, luz, vuelta, t) {
    const v = p.v ?? p.valor, n = Math.min(160, Math.round(v / 100)), ga = cx.globalAlpha, h = document.body.dataset.hora, k = h === "noche" ? 1 : h === "dia" ? 0.6 : 0.85, q = Math.hypot(luz[0], luz[1]) || 1; if (r < 9 || !n) return;
    cx.save(); { const X = luz[0] / q, Y = luz[1] / q, g = cx.createLinearGradient(x + X * r * 0.25, y + Y * r * 0.25, x - X * r, y - Y * r); g.addColorStop(0, "rgba(4,7,24,0)"); g.addColorStop(0.55, `rgba(4,7,24,${0.62 * k})`); g.addColorStop(1, `rgba(4,7,24,${0.8 * k})`); cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, r, 0, TAU); cx.fill(); }
    cx.globalCompositeOperation = "lighter";
    for (const c of urbes().slice(0, n)) {
      const lo = c.lo - vuelta * TAU, z = c.cl * Math.cos(lo); if (z < 0.08) continue; const sx = c.cl * Math.sin(lo), sy = c.y, noche = Math.max(0, Math.min(1, 0.55 - (sx * luz[0] + sy * luz[1]) / q * 1.3)); if (noche < 0.05) continue;
      const a = ga * k * noche * Math.min(1, z * 2.5) * (quieto ? 1 : 0.85 + 0.15 * Math.sin(t * 2 + c.f)), R = Math.max(0.55, r * 0.0125 * c.g);
      cx.globalAlpha = a * 0.3; cx.fillStyle = "#FFB347"; cx.beginPath(); cx.arc(x + sx * r, y + sy * r, R * 2.8, 0, TAU); cx.fill(); cx.globalAlpha = a; cx.fillStyle = "#FFE9B0"; cx.beginPath(); cx.arc(x + sx * r, y + sy * r, R, 0, TAU); cx.fill();
    }
    cx.restore();
  }
  // Bitcoin: arcos de fuego los días que se mueve mucho, suba o baje
  const furia = (p) => Math.min(1, Math.abs(p.cambio || 0) / 0.05);
  function erupcion(p, x, y, r, t) {
    const f = furia(p), n = f < 0.25 ? 0 : Math.round(1 + f * 4), ga = cx.globalAlpha; if (!n || r < 6) return; cx.save(); cx.globalCompositeOperation = "lighter"; cx.lineCap = "round";
    for (let i = 0; i < n; i++) {
      const T = 3.2 + i * 0.7, q = quieto ? 0.5 : ((t + i * 1.9) % T) / T, vez = quieto ? i : Math.floor((t + i * 1.9) / T) * 2.4 + i * 1.7, gir = Math.sin(vez) > 0.45 ? Math.PI : 0, sube = Math.sin(q * Math.PI), alto = r * (0.22 + 0.34 * f) * sube, ab = 0.3 + 0.12 * (i % 3);
      const P = (a, d) => [x + Math.cos(a + gir) * d, y + Math.sin(a + gir) * d], A = P(vez - ab, r * 0.97), B = P(vez + ab, r * 0.97), C = P(vez - ab * 0.9, r + alto * 1.35), D = P(vez + ab * 0.9, r + alto * 1.35);
      for (const [w, c, a] of [[0.1, "255,110,25", 0.3], [0.03, "255,205,110", 0.85]]) { cx.globalAlpha = ga * a * sube; cx.strokeStyle = `rgb(${c})`; cx.lineWidth = Math.max(0.7, r * w); cx.beginPath(); cx.moveTo(...A); cx.bezierCurveTo(...C, ...D, ...B); cx.stroke(); }
    }
    cx.restore();
  }
  // Emergentes: un aro fino más por cada aportación (hasta 16); el último brilla una semana
  const PASO = 0.036, bordeAnillo = (p) => 2 + Math.min(16, p.aport || 0) * PASO;
  // Bitcoin: llamaradas alrededor
  function corona(p, x, y, r, t) {
    const q = cx.createRadialGradient(x, y, r * 0.9, x, y, r * 1.7); q.addColorStop(0, "rgba(255,196,90,.75)"); q.addColorStop(0.3, "rgba(255,130,35,.42)"); q.addColorStop(1, "rgba(230,70,10,0)"); cx.fillStyle = q;
    for (const [k, f, v] of [[0.75, 7, 0.5], [0.55, 11, -0.7], [0.4, 17, 0.9]]) {
      cx.beginPath();
      for (let i = 0; i <= 180; i++) { const a = i / 180 * TAU, R = r * (1.03 + k * (0.7 + 0.75 * furia(p)) * Math.pow(0.5 + 0.5 * Math.sin(a * f + t * v + Math.sin(a * 3 - t * 0.6) * 1.4), 2)); cx.lineTo(x + Math.cos(a) * R, y + Math.sin(a) * R); }
      cx.fill();
    }
  }
  // Liquidez: un aro de hielo fino y casi vertical
  function aro(x, y, r, detras) { cx.save(); cx.translate(x, y); cx.rotate(1.2); for (const [k, w, c] of [[1.42, 0.05, "rgba(225,242,255,.85)"], [1.56, 0.025, "rgba(160,205,255,.6)"]]) { cx.strokeStyle = c; cx.lineWidth = Math.max(0.8, r * w); cx.beginPath(); cx.ellipse(0, 0, r * k, r * k * 0.24, 0, detras ? Math.PI : 0, detras ? TAU : Math.PI); cx.stroke(); } cx.restore(); }
  // Cartas: no es un planeta, es una gema tallada
  function gema(p, x, y, r, luz, vuelta) {
    const n = 6, g0 = vuelta * TAU * 1.5, R = r * 0.86, c = rgb(p.color), caras = [];
    const v = (k, rr, yy) => { const a = g0 + k / n * TAU; return [Math.sin(a) * rr, yy, Math.cos(a) * rr]; };
    for (let k = 0; k < n; k++) { const a1 = v(k, R * 0.62, -R * 0.85), a2 = v(k + 1, R * 0.62, -R * 0.85), b1 = v(k, R, -R * 0.3), b2 = v(k + 1, R, -R * 0.3), q = [0, R * 1.2, 0]; caras.push([a1, a2, b2, b1], [b1, b2, q]); }
    caras.push(Array.from({ length: n }, (_, k) => v(n - k, R * 0.62, -R * 0.85)));
    const inc = 0.42, gir = ([a, b, z]) => [a, b * Math.cos(inc) + z * Math.sin(inc) * 0.999, z * Math.cos(inc) - b * Math.sin(inc)];
    for (const f of caras.map((q) => q.map(gir))) {
      const e = f[1].map((w, i) => w - f[0][i]), h = f[2].map((w, i) => w - f[0][i]); let m = [e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]];
      const cen = [0, 1, 2].map((i) => f.reduce((s, w) => s + w[i], 0) / f.length); if (m[0] * cen[0] + m[1] * cen[1] + m[2] * cen[2] < 0) m = m.map((w) => -w);
      const l = Math.hypot(...m) || 1; if (m[2] / l <= 0.01) continue;
      const s = 0.42 + 0.5 * Math.max(0, (m[0] * luz[0] * 0.6 + m[1] * luz[1] * 0.4 + m[2] * 0.7) / l) + 0.35 * Math.pow(Math.max(0, (m[2] * 0.8 - m[1] * 0.6) / l), 6);
      cx.beginPath(); f.forEach((w, i) => (i ? cx.lineTo(x + w[0], y + w[1]) : cx.moveTo(x + w[0], y + w[1]))); cx.closePath(); cx.fillStyle = `rgb(${c.map((w) => Math.min(255, Math.round(w * s + Math.max(0, s - 0.95) * 260)))})`; cx.fill(); cx.strokeStyle = "rgba(225,255,240,.55)"; cx.lineWidth = Math.max(0.5, r * 0.02); cx.stroke();
    }
  }
  function anillo(p, x, y, r, detras) {
    cx.save(); cx.translate(x, y); cx.rotate(-0.32);
    for (const [k, w, a] of [[1.5, 0.1, "66"], [1.72, 0.16, "AA"], [1.95, 0.07, "55"]]) { cx.strokeStyle = p.color + a; cx.lineWidth = r * w; cx.beginPath(); cx.ellipse(0, 0, r * k, r * k * 0.3, 0, detras ? Math.PI : 0, detras ? TAU : Math.PI); cx.stroke(); }
    for (let i = 0, n = Math.min(16, p.aport || 0); i < n; i++) { const k = 2.02 + i * PASO, nuevo = p.nuevo && i === n - 1; cx.strokeStyle = nuevo ? "#FFF3D0" : p.color + (i % 3 === 1 ? "44" : "88"); cx.lineWidth = Math.max(0.5, r * PASO * (nuevo ? 0.8 : 0.55)); cx.beginPath(); cx.ellipse(0, 0, r * k, r * k * 0.3, 0, detras ? Math.PI : 0, detras ? TAU : Math.PI); cx.stroke(); }
    cx.restore();
  }

  // Un planeta suelto, quieto, para usarlo de icono fuera del cosmos
  function retrato(d, n = 128) {
    const el = document.createElement("canvas"), antes = cx, ya = porId.get(d.id); el.width = el.height = n; cx = el.getContext("2d");
    if (n <= 200) d = { ...d, aport: 0, icono: true, cambio: 0 };
    try { esfera({ ...d, id: "retrato", fase: 2, gira: 0, nivel: n > 200 ? 0 : 1, tex: d.tipo === "cristal" ? null : (ya && ya.tipo === d.tipo && ya.tex) || pintarTextura(d) }, n / 2, n / 2, n * (d.anillo ? 0.52 / bordeAnillo(d) : d.tipo === "lava" ? 0.29 : d.tipo === "hielo" ? 0.31 : 0.36), [-0.75, -0.65], 0); } finally { cx = antes; }
    return el.toDataURL("image/png");
  }

  // ---- estrellas de fondo
  const estrellas = Array.from({ length: 170 }, (_, i) => { const a = Math.sin(i * 12.9898) * 43758.5453, b = Math.sin(i * 78.233) * 12543.123, c = Math.sin(i * 39.425) * 9631.77; return { x: a - Math.floor(a), y: b - Math.floor(b), p: c - Math.floor(c) }; });
  // La entrada va en un lienzo propio que ocupa toda la pantalla, por detrás de todo; solo existe mientras dura
  let salto = null;
  const rayos = Array.from({ length: 260 }, (_, i) => { const h = (k, m) => { const v = Math.sin((i + 1) * k) * m; return v - Math.floor(v); }; return { x: h(12.9898, 43758.5453), y: h(78.233, 12543.123), p: h(39.425, 9631.77) }; });
  function quitarSalto() { if (salto) { salto.remove(); salto = null; } }
  function pintarSalto() {
    if (!ent || ent.w <= 0.01) return quitarSalto();
    if (!salto) { salto = document.createElement("canvas"); salto.className = "salto"; salto.setAttribute("aria-hidden", "true"); document.body.appendChild(salto); }
    const A = salto.clientWidth, B = salto.clientHeight, w = Math.round(A * dpr), h = Math.round(B * dpr); if (salto.width !== w || salto.height !== h) { salto.width = w; salto.height = h; }
    const c = salto.getContext("2d"), v = ent.w, X = A / 2, Y = cv.getBoundingClientRect().top + centroY(), R = Math.hypot(X, Math.max(Y, B - Y));
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, A, B); c.lineCap = "round";
    for (const e of rayos) { const a = e.x * TAU, q = (e.y + ent.t * (0.55 + e.p * 0.9)) % 1, d = q * q * R + 8, l = v * (10 + 120 * q * q), co = Math.cos(a), si = Math.sin(a); c.globalAlpha = v * Math.min(1, q * 2.4) * (0.35 + e.p * 0.6); c.strokeStyle = e.p > 0.8 ? "#FFE3A3" : e.p > 0.5 ? "#BFD4FF" : "#fff"; c.lineWidth = 0.5 + q * 1.5; c.beginPath(); c.moveTo(X + co * d, Y + si * d); c.lineTo(X + co * (d + l), Y + si * (d + l)); c.stroke(); }
  }
  function fondo(t) {
    pintarSalto();
    const llega = ent ? 1 - ent.w : 1;
    for (const e of estrellas) {
      const f = 0.05 + e.p * 0.16; // paralaje
      const x = (((e.x * W - cam.x * f - giro * 40 * f - incl.x * 90 * f) % W) + W) % W, y = (((e.y * H - cam.y * f - incl.y * 90 * f) % H) + H) % H;
      const borde = Math.min(1, y / 50, (H - y) / 60), tit = quieto ? 1 : 0.7 + 0.3 * Math.sin(t * (0.6 + e.p) + e.x * 40);
      cx.globalAlpha = llega * Math.max(0, borde) * tit * (0.25 + e.p * 0.65); cx.fillStyle = e.p > 0.85 ? "#FFE3A3" : e.p > 0.6 ? "#BFD4FF" : "#FFFFFF";
      cx.beginPath(); cx.arc(x, y, 0.45 + e.p * 0.95, 0, TAU); cx.fill();
    }
    cx.globalAlpha = 1;
  }
  const centroY = () => H * 0.635;
  const INCL = 0.8, LADEO = -0.3;
  function orbita(a, th) { const x = Math.cos(th) * a, y = Math.sin(th) * a * INCL; return [x * Math.cos(LADEO) - y * Math.sin(LADEO), x * Math.sin(LADEO) + y * Math.cos(LADEO)]; }
  const aPant = (x, y) => [W / 2 + (x - cam.x) * cam.z, centroY() + (y - cam.y) * cam.z];

  function cuadro(ms) {
    raf = 0; if (!visible || !W) return quitarSalto();
    const dt = Math.min(0.05, (ms - antes) / 1000 || 0.016); antes = ms; const t = ms / 1000;
    const k = quieto ? 1 : 1 - Math.exp(-dt * 5);
    if (!arr) { vel *= Math.exp(-dt * 2.2); if (!foco && !quieto) giro += (0.035 * (1 + 0.65 * anim) + vel) * dt; } anim += (animQ - anim) * k * 0.4; sombra += (sombraQ - sombra) * k;
    const vivos = planetas.filter((p) => p.v > 0.001 || p.meta > 0), hoyMayor = Math.max(1, ...planetas.map((p) => p.tope)), quiere = Math.max(hoyMayor, Math.max(0, ...planetas.map((p) => p.meta)) / 1.5);
    if (ent) { ent.t += dt; const ya = ent.hay && ent.t > 0.6 && (ent.t > 5 || planetas.every((p) => p.tex)); if (ya) { ent.w = Math.max(0, ent.w - dt * 2.4); ent.s = Math.min(1, ent.s + dt / 1.15); } if (ent.s >= 1) ent = null; }
    const es = ent ? 1 - Math.pow(1 - ent.s, 3) : 1;
    escala = !planetas.length ? 0 : escala ? escala + (quiere - escala) * k : quiere; const mayor = escala; incl.x += (incl.tx - incl.x) * k; incl.y += (incl.ty - incl.y) * k;
    const n = planetas.length, a0 = Math.min(74, W * 0.19), a1 = Math.min(W / 2 - 50, H * 0.275);
    planetas.forEach((p, i) => {
      if (p.tex) p.v += (p.meta - p.v) * k; // no aparece hasta tener su superficie
      const pa = n > 1 ? a0 + (a1 - a0) * (i / (n - 1)) : (a0 + a1) / 2; let pd = i * (TAU / Math.max(n, 1)) * (n > 3 ? 2 : 1) + (n > 3 && n % 2 === 0 ? (i >= n / 2 ? TAU / n : 0) : 0);
      if (p.a == null) { p.a = pa; p.d = pd; }
      pd = p.d + ((((pd - p.d) % TAU) + TAU * 1.5) % TAU) - Math.PI; p.a += (pa - p.a) * k * 0.4; p.d += (pd - p.d) * k * 0.4; p.th = giro + p.d;
      [p.x, p.y] = orbita(p.a * (1 + (1 - es) * 3.2), p.th - (1 - es) * 1.5); p.prof = Math.sin(p.th); p.x += incl.x * (8 + 12 * p.prof); p.y += incl.y * (6 + 9 * p.prof); if (torm > 0.02 && !quieto) { p.x += Math.sin(t * 9 + i * 2) * torm * 2.2; p.y += Math.cos(t * 11 + i * 3) * torm * 1.8; }
      if (llevo && llevo.p === p) { p.x = (llevo.x - W / 2) / cam.z + cam.x; p.y = (llevo.y - centroY()) / cam.z + cam.y; }
      const RM = Math.min(46, W * 0.118), rt = RM * Math.sqrt(p.tope / mayor) * dpr;
      p.nivel = rt > 58 ? 0 : rt > 26 ? 1 : 2;
      p.r = p.v <= 0.5 || !p.tex ? 0 : Math.max(4.5 * Math.min(1, p.v / (p.tope * 0.04 + 1)), RM * Math.sqrt(p.v / mayor)) * (1 + 0.05 * p.prof) * (1 + 0.3 * (p.pulso || 0)) * (llevo && llevo.p === p ? 1.15 : 1); p.pulso = Math.max(0, (p.pulso || 0) - dt * 1.4); // el área del disco es proporcional al valor
    });
    const pf = foco && porId.get(foco), obj = pf ? { x: pf.x, y: pf.y + H * 0.29 / Math.max(1, 86 / Math.max(pf.r, 8)), z: 86 / Math.max(pf.r, 8) } : { x: 0, y: 0, z: 1 };
    if (pellizco) { const o = pellizco.p, zf = 86 / Math.max(o.r, 8), z = Math.max(1, Math.min(zf, pellizco.z)), f = zf > 1 ? (z - 1) / (zf - 1) : 0; pellizco.f = f; obj.z = z; obj.x = o.x * f; obj.y = (o.y + H * 0.29 / zf) * f; }
    for (const q of ["x", "y", "z"]) cam[q] += (obj[q] - cam[q]) * (pellizco ? 0.45 : 1) * (quieto ? 1 : 1 - Math.exp(-dt * 4.2));
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); fondo(t); if (Math.abs(anim) > 0.02) clima();
    const cercaZ = foco || pellizco ? 86 / Math.max((pf || pellizco.p).r, 8) : 0; if (cercaZ) zUlt = cercaZ;
    const lejos = Math.max(0, 1 - (cam.z - 1) / Math.max(0.15, (zUlt - 1) * 0.6)) * (ent ? Math.min(1, ent.s * 1.6) : 1);
    // órbitas
    cx.lineWidth = 1;
    for (const p of vivos) { cx.globalAlpha = lejos * Math.min(1, p.r / 8); cx.strokeStyle = p.aparte ? p.color + "66" : "rgba(160,170,230,.2)"; cx.setLineDash(p.aparte ? [3, 6] : []); const [ox, oy] = aPant(0, 0); cx.beginPath(); cx.ellipse(ox, oy, p.a * cam.z, p.a * INCL * cam.z, LADEO, 0, TAU); cx.stroke(); }
    cx.setLineDash([]); cx.globalAlpha = 1;
    const [sx, sy] = aPant(0, 0), sr = 17 * cam.z;
    const sol = () => {
      if (lejos <= 0) return; cx.globalAlpha = lejos;
      if (sx < -sr * 6 || sx > W + sr * 6 || sy < -sr * 6 || sy > H + sr * 6) return;
      const lat = quieto ? 1 : 1 + 0.05 * Math.sin(t * 1.7), R = sr * 4.2 * lat * (1 + 0.3 * anim), fr = Math.max(0, -anim), tinte = (a, b) => a.map((q, i) => Math.round(mez(q, b[i], fr))); const g = cx.createRadialGradient(sx, sy, 0, sx, sy, R);
      g.addColorStop(0, "rgba(255,250,225,1)"); g.addColorStop(0.2, `rgba(${tinte([255, 226, 140], [205, 222, 255])},.95)`); g.addColorStop(0.27, `rgba(${tinte([240, 180, 80], [120, 160, 235])},.42)`); g.addColorStop(0.55, `rgba(${tinte([233, 150, 80], [90, 130, 220])},${(0.12 + 0.1 * Math.max(0, anim)).toFixed(3)})`); g.addColorStop(1, "rgba(233,150,80,0)");
      cx.fillStyle = g; cx.beginPath(); cx.arc(sx, sy, R, 0, TAU); cx.fill(); cx.globalAlpha = 1;
    };
    torm += (tormQ - torm) * k; let solHecho = false;
    for (const p of [...vivos].sort((a, b) => a.y - b.y)) {
      if (!solHecho && p.y > 0) { sol(); solHecho = true; }
      const [x, y] = aPant(p.x, p.y), r = p.r * cam.z; p.sx = x; p.sy = y; p.sr = r;
      if (r < 0.5 || x < -r * 2.2 || x > W + r * 2.2 || y < -r * 2.2 || y > H + r * 2.2) continue;
      const d = Math.hypot(p.x, p.y) || 1; cx.globalAlpha = p.id === foco || (pellizco && pellizco.p === p) ? 1 : lejos;
      if (cx.globalAlpha > 0.01) esfera(p, x, y, r, [-p.x / d, -p.y / d], t);
      if (sombra > 0.02 && p.v > 0.5) { const rs = r * Math.sqrt(p.tope / p.v); if (rs > r + 0.8) { cx.globalAlpha = sombra * lejos; cx.strokeStyle = "rgba(255,227,163,.85)"; cx.lineWidth = 1.2; cx.setLineDash([2, 4]); cx.beginPath(); cx.arc(x, y, rs, 0, TAU); cx.stroke(); cx.setLineDash([]); } }
      cx.globalAlpha = 1;
    }
    if (!solHecho) sol();
    // cometa: tu próxima aportación, más cerca cuanto menos falta
    if (cometa && enViaje) cometa.el.style.opacity = 0;
    else if (cometa) {
      const q = 1 - Math.min(30, cometa.dias) / 30, x = W * mez(0.93, 0.72, q), y = H * mez(0.24, 0.36, q); cometa.x = x; cometa.y = y; cx.globalAlpha = lejos;
      const g = cx.createLinearGradient(x, y, x + 62, y - 34); g.addColorStop(0, "rgba(190,215,255,.85)"); g.addColorStop(1, "rgba(190,215,255,0)");
      cx.fillStyle = g; cx.beginPath(); cx.moveTo(x - 1.5, y - 3.5); cx.lineTo(x + 62, y - 34); cx.lineTo(x + 2, y + 3.5); cx.fill();
      cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(x, y, 3.4, 0, TAU); cx.fill(); cx.globalAlpha = 1;
      const w = cometa.el.offsetWidth; cometa.el.style.transform = `translate(${Math.min(W - w - 12, x - w / 2)}px, ${y + 8}px)`; cometa.el.style.opacity = lejos;
    }
    if (torm > 0.02) temporal(t, dt);
    efectos(dt, sx, sy);
    if (llevo) { const o = sobre(llevo.x, llevo.y, llevo.p); cx.setLineDash([4, 5]); cx.strokeStyle = "rgba(233,196,106,.9)"; cx.lineWidth = 1.6; for (const q of o ? [o, llevo.p] : [llevo.p]) { cx.beginPath(); cx.arc(q.sx, q.sy, q.sr + 7, 0, TAU); cx.stroke(); } cx.setLineDash([]); }
    for (const p of planetas) {
      const e = p.el, w = p.w || (p.w = e.offsetWidth), op = p.r < 1 ? 0 : lejos * (0.86 + 0.14 * p.prof);
      e.style.opacity = op; e.style.pointerEvents = op > 0.2 ? "" : "none";
      if (p.r >= 1) e.style.transform = `translate(${Math.max(6, Math.min(W - w - 6, p.sx - w / 2))}px, ${p.sy + p.sr + 3}px)`;
    }
    // una textura por cuadro, para no bloquear al abrir
    const falta = planetas.find((p) => !p.tex); if (falta) falta.tex = pintarTextura(falta);
    raf = requestAnimationFrame(cuadro);
  }
  // ---- sucesos: el cometa que choca y la supernova
  const chispas = (x, y, n, v, cs) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU + (i % 3) * 0.2, k = v * (0.4 + ((i * 37) % 60) / 100); return { x, y, vx: Math.cos(a) * k, vy: Math.sin(a) * k, c: cs[i % cs.length], r: 1 + (i % 3) * 0.7 }; });
  function efectos(dt, sx, sy) {
    fx = fx.filter((f) => (f.t += dt) < f.dura);
    for (const f of fx) {
      if (f.tipo === "cometa") {
        const p = porId.get(f.id); if (!p) { f.t = 99; continue; } if (f.t < 0) continue; const x0 = W * 1.1, y0 = H * 0.1, q = Math.min(1, f.t / f.vuelo), e = q * q;
        if (q < 1) { const x = mez(x0, p.sx, e), y = mez(y0, p.sy, e) - Math.sin(q * Math.PI) * 24, dx = x0 - p.sx, dy = y0 - p.sy, l = Math.hypot(dx, dy) || 1, L = 90; const g = cx.createLinearGradient(x, y, x + dx / l * L, y + dy / l * L); g.addColorStop(0, "rgba(205,225,255,.95)"); g.addColorStop(1, "rgba(150,190,255,0)"); cx.strokeStyle = g; cx.lineWidth = 6; cx.lineCap = "round"; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + dx / l * L, y + dy / l * L); cx.stroke(); cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(x, y, 5, 0, TAU); cx.fill(); }
        else { if (!f.dado) { f.dado = true; p.pulso = 1; f.ch = chispas(p.sx, p.sy, 34, 130, ["#fff", p.color, "#FFE3A3"]); if (f.alDar) f.alDar(); } const s = f.t - f.vuelo, a = Math.max(0, 1 - s / 1.1); cx.strokeStyle = `rgba(255,240,200,${a})`; cx.lineWidth = 3 * a + 0.5; cx.beginPath(); cx.arc(p.sx, p.sy, p.sr + s * 95, 0, TAU); cx.stroke(); }
      }
      if (f.tipo === "nova") {
        if (!f.ch) f.ch = chispas(sx, sy, 90, 230, ["#FFF6D8", "#FFE3A3", "#E9C46A", "#B388EB", "#8FB8E8"]);
        const q = f.t / f.dura, a = Math.pow(1 - q, 1.6), R = 30 + Math.pow(q, 0.45) * Math.hypot(W, H) * 0.8, g = cx.createRadialGradient(sx, sy, 0, sx, sy, R); g.addColorStop(0, `rgba(255,248,220,${0.95 * a})`); g.addColorStop(0.35, `rgba(240,180,90,${0.42 * a})`); g.addColorStop(0.75, `rgba(150,110,230,${0.22 * a})`); g.addColorStop(1, "rgba(80,90,200,0)"); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
        for (const k of [0, 0.12]) { const s = Math.max(0, q - k); cx.strokeStyle = `rgba(255,236,180,${a * 0.8})`; cx.lineWidth = 2.5 * a + 0.4; cx.beginPath(); cx.ellipse(sx, sy, s * W * 1.1, s * W * 0.88, LADEO, 0, TAU); cx.stroke(); }
      }
      for (const s of f.ch || []) { s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.985; s.vy *= 0.985; const a = Math.max(0, 1 - (f.t - (f.vuelo || 0)) / (f.dura - (f.vuelo || 0))); cx.globalAlpha = a; cx.fillStyle = s.c; cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, TAU); cx.fill(); }
      cx.globalAlpha = 1;
    }
  }
  // El ánimo del día: frío y azul si tus inversiones caen, cálido si suben
  function clima() {
    const c = anim < 0 ? "70,120,215" : "240,170,80", a = Math.abs(anim) * (anim < 0 ? 0.24 : 0.15), y = centroY(), g = cx.createRadialGradient(W / 2, y, 0, W / 2, y, H * 0.5);
    g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(1, `rgba(${c},0)`); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
  }
  // La tormenta: nubes oscuras, viento y relámpagos suaves (como mucho uno cada par de segundos)
  function temporal(t, dt) {
    let g = cx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(20,14,44,0)"); g.addColorStop(0.25, `rgba(40,24,66,${0.5 * torm})`); g.addColorStop(0.75, `rgba(60,22,44,${0.34 * torm})`); g.addColorStop(1, "rgba(20,14,44,0)"); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) { const x = ((i * 0.137 + t * (0.012 + 0.006 * (i % 3))) % 1.3 - 0.15) * W, y = H * (0.3 + 0.075 * ((i * 5) % 9)), r = 70 + (i % 4) * 22; g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(92,74,130,${0.26 * torm})`); g.addColorStop(1, "rgba(92,74,130,0)"); cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2); }
    if (quieto) return;
    cx.strokeStyle = `rgba(205,190,240,${0.3 * torm})`; cx.lineWidth = 1; cx.beginPath(); for (let i = 0; i < 46 * torm; i++) { const v = 0.5 + ((i * 29) % 50) / 60, x = ((i * 0.6180 + t * v) % 1.2 - 0.1) * W, y = H * (0.22 + 0.72 * ((i * 0.3819) % 1)); cx.moveTo(x, y); cx.lineTo(x - 16 * v, y - 5 * v); } cx.stroke();
    rayo -= dt; if (torm > 0.35 && rayo < -2.2 && Math.random() < dt * 0.9) { rayo = 0.42; let x = W * (0.15 + Math.random() * 0.7), y = H * 0.24; temporal.p = [[x, y]]; while (y < H * 0.8) { x += (Math.random() - 0.5) * 38; y += 14 + Math.random() * 16; temporal.p.push([x, y]); } }
    if (rayo > 0) { const a = rayo / 0.42; cx.fillStyle = `rgba(200,190,255,${0.1 * a})`; cx.fillRect(0, 0, W, H); for (const [w, c] of [[7, `rgba(160,140,255,${0.25 * a})`], [1.8, `rgba(245,240,255,${0.95 * a})`]]) { cx.strokeStyle = c; cx.lineWidth = w; cx.beginPath(); temporal.p.forEach((q, i) => (i ? cx.lineTo(...q) : cx.moveTo(...q))); cx.stroke(); } }
  }
  const sobre = (x, y, menos) => planetas.filter((q) => q.r > 1 && q !== menos).map((q) => ({ q, d: Math.hypot(q.sx - x, q.sy - y) - Math.max(q.sr, 24) })).filter((o) => o.d < 0).sort((a, b) => a.d - b.d).map((o) => o.q)[0];
  function entrada() { if (quieto || foco || enViaje) return; ent = { w: 1, s: 0, t: 0, hay: planetas.length > 0 }; }
  function mover() { if (!raf && visible) { antes = performance.now(); raf = requestAnimationFrame(cuadro); } }
  function medir() { if (!caja || !caja.clientWidth) return; W = caja.clientWidth; H = caja.clientHeight; dpr = Math.min(2, devicePixelRatio || 1); const w = Math.round(W * dpr), h = Math.round(H * dpr); if (cv.width === w && cv.height === h) return mover(); cv.width = w; cv.height = h; if (raf) cancelAnimationFrame(raf); antes = performance.now(); cuadro(antes); }

  function iniciar(el, tocar) {
    caja = el; alTocar = tocar; cv = el.querySelector("canvas"); cx = cv.getContext("2d"); etiquetas = el.querySelector(".etiquetas");
    new ResizeObserver(medir).observe(el);
    new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting && !document.hidden; if (!visible) quitarSalto(); mover(); }).observe(el);
    document.addEventListener("visibilitychange", () => { if (document.hidden) oculto = Date.now(); else if (oculto && Date.now() - oculto > 18e5) entrada(); visible = !document.hidden && el.clientWidth > 0; mover(); });
    let movido = 0, tCoger = 0;
    const pos = (e) => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const fin = () => { arr = null; clearTimeout(tCoger); };
    cv.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary) return; const [x, y] = pos(e); arr = { x: e.clientX, y: e.clientY, t: performance.now() }; movido = 0; vel = 0; clearTimeout(tCoger);
      // mantener pulsado un planeta: lo coges, y al soltarlo sobre otro se comparan
      const p = !foco && !enViaje && sobre(x, y); if (p) tCoger = setTimeout(() => { if (arr && movido < 8 && !pellizco) { llevo = { p, x, y }; try { cv.setPointerCapture(e.pointerId); } catch (err) {} } }, 320);
    });
    cv.addEventListener("pointermove", (e) => {
      if (!arr || !e.isPrimary) return; const [x, y] = pos(e);
      if (llevo) { llevo.x = x; llevo.y = y; movido = 99; return; }
      const dx = e.clientX - arr.x, dt = Math.max(1, performance.now() - arr.t) / 1000; movido += Math.hypot(dx, e.clientY - arr.y);
      if (!foco && !pellizco) { giro -= dx * 0.008; vel = Math.max(-3, Math.min(3, -dx * 0.008 / dt)); } arr = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    cv.addEventListener("pointercancel", () => { fin(); llevo = null; }); cv.addEventListener("pointerleave", (e) => { if (!llevo) fin(); });
    cv.addEventListener("pointerup", (e) => {
      if (!e.isPrimary) return; fin(); const [x, y] = pos(e);
      if (llevo) { const a = llevo.p, b = sobre(x, y, a); llevo = null; vel = 0; if (b) alComparar(a.id, b.id); return; }
      if (movido > 8 || pellizco) return; vel = 0;
      if (!foco && cometa && !enViaje && Math.hypot(x - cometa.x, y - cometa.y - 14) < 40) return alCometa();
      const p = sobre(x, y); alTocar(foco ? null : p ? p.id : null);
    });
    cv.addEventListener("contextmenu", (e) => e.preventDefault());
    // dos dedos: acercarse a un planeta estirando, alejarse pellizcando
    const dedos = (e) => { const [a, b] = e.touches, r = cv.getBoundingClientRect(); return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top }; };
    cv.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 2 || enViaje) return; e.preventDefault(); clearTimeout(tCoger); movido = 99; llevo = null; const m = dedos(e);
      const p = foco ? porId.get(foco) : planetas.filter((q) => q.r > 1).sort((a, b) => Math.hypot(a.sx - m.x, a.sy - m.y) - Math.hypot(b.sx - m.x, b.sy - m.y))[0]; if (p) pellizco = { p, d: m.d, z0: cam.z, z: cam.z, f: foco ? 1 : 0 };
    }, { passive: false });
    cv.addEventListener("touchmove", (e) => { if (pellizco && e.touches.length === 2) { e.preventDefault(); pellizco.z = pellizco.z0 * dedos(e).d / pellizco.d; } else if (llevo) e.preventDefault(); }, { passive: false });
    const suelta = (e) => { if (!pellizco || e.touches.length > 1) return; const { p, f } = pellizco, ya = !!foco; setTimeout(() => { pellizco = null; }, 0); alTocar(f > (ya ? 0.75 : 0.22) ? p.id : null); };
    cv.addEventListener("touchend", suelta); cv.addEventListener("touchcancel", suelta);
    medir();
  }
  // lista: [{ id, nombre, valor, texto, sub, clase, color, tipo, anillo, aparte, cambio }]
  function datosP(lista, com) {
    const nuevos = lista.map((d, i) => {
      let p = porId.get(d.id);
      if (!p) { p = { id: d.id, v: quieto ? d.valor : 0, fase: i + 1, gira: 5 + (i * 3) % 7, el: document.createElement("button") }; p.el.type = "button"; p.el.className = "et"; p.el.addEventListener("click", () => alTocar(d.id)); etiquetas.appendChild(p.el); porId.set(d.id, p); }
      Object.assign(p, d, { meta: d.valor, tope: d.valor, w: 0 });
      p.el.innerHTML = `<b></b><span></span><i></i>`; p.el.children[0].textContent = d.nombre; p.el.children[1].textContent = enViaje ? "" : d.texto; p.el.children[2].textContent = enViaje ? "" : d.var || ""; p.el.children[2].className = d.clase || "";
      return p;
    });
    for (const [id, p] of porId) if (!nuevos.includes(p)) { p.el.remove(); porId.delete(id); }
    planetas = nuevos; if (ent) ent.hay = true;
    if (cometa) cometa.el.remove(); cometa = null;
    if (com) { const el = document.createElement("div"); el.className = "et et-cometa"; el.innerHTML = "<b></b><span></span>"; el.firstChild.textContent = com.texto; el.lastChild.textContent = com.cuando; etiquetas.appendChild(el); cometa = { dias: com.dias, el }; }
    if (foco && !porId.has(foco)) { foco = null; alTocar(null); }
    mover();
  }
  // valores en otra fecha ({ id: { valor, texto } }) o null para volver a hoy
  function viaje(v) {
    enViaje = !!v;
    for (const p of planetas) { const o = v ? v[p.id] : { valor: p.valor, texto: p.texto }; p.meta = o ? o.valor : 0; p.el.children[1].textContent = o ? o.texto : ""; p.el.children[2].textContent = v ? "" : p.var || ""; p.w = 0; }
    mover();
  }
  return {
    impacto: (id, alDar, espera = 0) => { if (quieto) { if (alDar) alDar(); return; } fx.push({ tipo: "cometa", id, t: -espera, vuelo: 1.15, dura: 2.6, alDar }); mover(); },
    entrada, animo: (k) => { animQ = Math.max(-1, Math.min(1, k)); mover(); }, sombra: (on) => { sombraQ = on ? 1 : 0; mover(); },
    tormenta: (k) => { tormQ = k; mover(); },
    supernova: () => { if (!quieto) { fx.push({ tipo: "nova", t: 0, dura: 3.4 }); mover(); } },
    inclinar: (x, y) => { if (!quieto) { incl.tx = Math.max(-1, Math.min(1, x)); incl.ty = Math.max(-1, Math.min(1, y)); } },
    gestos: (comparar, tocarCometa) => { alComparar = comparar; alCometa = tocarCometa; },
    retrato, iniciar, datos: datosP, viaje, enfocar: (id) => { foco = id; mover(); }, ids: () => planetas.map((p) => p.id) };
})();
