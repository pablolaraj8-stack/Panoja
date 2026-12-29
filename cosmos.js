"use strict";
/* Dinero — el cosmos de Resumen.
   Cada cosa que tienes es un planeta: tamaño = lo que vale, halo = cómo ha ido el último día.
   app.js le pasa los planetas con Cosmos.datos(...), y Cosmos.viaje(...) los lleva a otra fecha. */
const Cosmos = (() => {
  const TW = 512, TH = 256, TAU = Math.PI * 2;
  let cv, cx, caja, etiquetas, W = 0, H = 0, dpr = 1;
  let planetas = [], cometa = null, foco = null, alTocar = () => {};
  let enViaje = false, giro = 0.6, vel = 0, arr = null, visible = true, raf = 0, antes = 0;
  const cam = { x: 0, y: 0, z: 1 };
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
    return (x, y, z) => {
      if (tipo === "mundo") { const n = capas(x * 1.7 + 4, y * 1.7, z * 1.7), nube = capas(x * 3 + 20, y * 5, z * 3, 3); const c = n > 0.53 ? tierra((n - 0.53) * 4.5) : mar(n * 1.7); const k = Math.max(0, nube - 0.58) * 3.2; return c.map((v) => mez(v, 245, Math.min(0.75, k))); }
      if (tipo === "lava") { const g = Math.abs(capas(x * 2.6 + 9, y * 2.6, z * 2.6) - 0.5) * 2; return lava(Math.min(1, g * 5)); }
      if (tipo === "hielo") return hielo(capas(x * 1.4 + 2, y * 3.4, z * 1.4) * 1.5 - 0.25);
      if (tipo === "cristal") { const n = capas(x * 3.4 + 7, y * 3.4, z * 3.4); return cristal(Math.floor(n * 9) / 9 * 1.5 - 0.3); }
      const rem = capas(x * 2 + 3, y * 2, z * 2, 3); return gas(0.5 + 0.5 * Math.sin(y * 9 + rem * 7));
    };
  }
  function pintarTextura(p) {
    const t = new Uint32Array(TW * TH), f = superficie(p.tipo, p.color);
    for (let j = 0; j < TH; j++) { const la = (j / (TH - 1) - 0.5) * Math.PI, cl = Math.cos(la), y = Math.sin(la);
      for (let i = 0; i < TW; i++) { const lo = (i / TW) * TAU, c = f(cl * Math.sin(lo), y, cl * Math.cos(lo)); t[j * TW + i] = (255 << 24) | (Math.min(255, c[2]) << 16) | (Math.min(255, c[1]) << 8) | Math.min(255, c[0]); } }
    return t;
  }
  // ---- esfera: para cada píxel del disco, a qué punto de la textura mira
  const lentes = {};
  function lente(n) {
    if (lentes[n]) return lentes[n];
    const u = new Int16Array(n * n), fila = new Int32Array(n * n).fill(-1), lienzo = document.createElement("canvas"); lienzo.width = lienzo.height = n;
    const c = lienzo.getContext("2d"), img = c.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / n * 2 - 1, d = x * x + y * y; if (d > 1) continue;
      const z = Math.sqrt(1 - d), k = j * n + i; u[k] = Math.round(Math.atan2(x, z) / TAU * TW) + TW; fila[k] = Math.round((Math.asin(y) / Math.PI + 0.5) * (TH - 1)) * TW;
    }
    return (lentes[n] = { n, u, fila, lienzo, c, img, d: new Uint32Array(img.data.buffer) });
  }
  function esfera(p, x, y, r, luz, t) {
    const L = lente(r * dpr > 90 ? 300 : r * dpr > 44 ? 160 : 80), rot = Math.floor((quieto ? 0 : t * p.gira) + p.fase * 80);
    // halo: más amplio si ha subido, más apagado si ha bajado
    const br = Math.max(-1, Math.min(1, (p.cambio || 0) / 0.03)), hr = r * (1.55 + 0.45 * br);
    let g = cx.createRadialGradient(x, y, r * 0.85, x, y, hr); const al = 0.42 + 0.26 * br;
    g.addColorStop(0, p.color + Math.round(al * 255).toString(16).padStart(2, "0")); g.addColorStop(1, p.color + "00");
    cx.fillStyle = g; cx.beginPath(); cx.arc(x, y, hr, 0, TAU); cx.fill();
    if (p.anillo) anillo(p, x, y, r, true);
    cx.save(); cx.beginPath(); cx.arc(x, y, r, 0, TAU); cx.clip();
    if (p.tex) { const { n, u, fila, d } = L, T = p.tex; for (let k = 0; k < d.length; k++) d[k] = fila[k] < 0 ? 0 : T[fila[k] + ((u[k] + rot) & (TW - 1))]; L.c.putImageData(L.img, 0, 0); cx.imageSmoothingEnabled = true; cx.drawImage(L.lienzo, x - r - 0.5, y - r - 0.5, r * 2 + 1, r * 2 + 1); }
    else { cx.fillStyle = p.color; cx.fillRect(x - r, y - r, r * 2, r * 2); }
    g = cx.createRadialGradient(x + luz[0] * r * 0.55, y + luz[1] * r * 0.55, r * 0.15, x + luz[0] * r * 0.4, y + luz[1] * r * 0.4, r * 1.45);
    g.addColorStop(0, "rgba(255,240,210,.16)"); g.addColorStop(0.35, "rgba(5,6,18,0)"); g.addColorStop(1, "rgba(5,6,18,.93)");
    cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2); cx.restore();
    if (p.anillo) anillo(p, x, y, r, false);
  }
  function anillo(p, x, y, r, detras) {
    cx.save(); cx.translate(x, y); cx.rotate(-0.32);
    for (const [k, w, a] of [[1.5, 0.1, "66"], [1.72, 0.16, "AA"], [1.95, 0.07, "55"]]) { cx.strokeStyle = p.color + a; cx.lineWidth = r * w; cx.beginPath(); cx.ellipse(0, 0, r * k, r * k * 0.3, 0, detras ? Math.PI : 0, detras ? TAU : Math.PI); cx.stroke(); }
    cx.restore();
  }

  // ---- estrellas de fondo
  const estrellas = Array.from({ length: 170 }, (_, i) => { const a = Math.sin(i * 12.9898) * 43758.5453, b = Math.sin(i * 78.233) * 12543.123, c = Math.sin(i * 39.425) * 9631.77; return { x: a - Math.floor(a), y: b - Math.floor(b), p: c - Math.floor(c) }; });
  function fondo(t) {
    for (const e of estrellas) {
      const f = 0.05 + e.p * 0.16; // paralaje
      const x = (((e.x * W - cam.x * f - giro * 40 * f) % W) + W) % W, y = (((e.y * H - cam.y * f) % H) + H) % H;
      const borde = Math.min(1, y / 50, (H - y) / 60), tit = quieto ? 1 : 0.7 + 0.3 * Math.sin(t * (0.6 + e.p) + e.x * 40);
      cx.globalAlpha = Math.max(0, borde) * tit * (0.25 + e.p * 0.65); cx.fillStyle = e.p > 0.85 ? "#FFE3A3" : e.p > 0.6 ? "#BFD4FF" : "#FFFFFF";
      cx.beginPath(); cx.arc(x, y, 0.45 + e.p * 0.95, 0, TAU); cx.fill();
    }
    cx.globalAlpha = 1;
  }
  const centroY = () => H * 0.625;
  const INCL = 0.8, LADEO = -0.3;
  function orbita(a, th) { const x = Math.cos(th) * a, y = Math.sin(th) * a * INCL; return [x * Math.cos(LADEO) - y * Math.sin(LADEO), x * Math.sin(LADEO) + y * Math.cos(LADEO)]; }
  const aPant = (x, y) => [W / 2 + (x - cam.x) * cam.z, centroY() + (y - cam.y) * cam.z];

  function cuadro(ms) {
    raf = 0; if (!visible || !W) return;
    const dt = Math.min(0.05, (ms - antes) / 1000 || 0.016); antes = ms; const t = ms / 1000;
    const k = quieto ? 1 : 1 - Math.exp(-dt * 5);
    if (!arr) { vel *= Math.exp(-dt * 2.2); if (!foco && !quieto) giro += (0.035 + vel) * dt; }
    const vivos = planetas.filter((p) => p.v > 0.001 || p.meta > 0), mayor = Math.max(1, ...planetas.map((p) => p.tope));
    const n = planetas.length, a0 = Math.min(74, W * 0.19), a1 = Math.min(W / 2 - 36, H * 0.29);
    planetas.forEach((p, i) => {
      p.v += (p.meta - p.v) * k;
      p.a = n > 1 ? a0 + (a1 - a0) * (i / (n - 1)) : (a0 + a1) / 2; p.th = giro + i * (TAU / Math.max(n, 1)) * (n > 3 ? 2 : 1) + (n > 3 && n % 2 === 0 ? (i >= n / 2 ? TAU / n : 0) : 0);
      [p.x, p.y] = orbita(p.a, p.th); p.prof = Math.sin(p.th);
      p.r = p.v <= 0.5 ? 0 : (9 + 26 * Math.sqrt(p.v / mayor)) * Math.min(1, p.v / (p.tope * 0.04 + 1)) * (1 + 0.14 * p.prof) * Math.min(1, W / 390);
    });
    const pf = foco && porId.get(foco), obj = pf ? { x: pf.x, y: pf.y + H * 0.29 / Math.max(1, 86 / Math.max(pf.r, 8)), z: 86 / Math.max(pf.r, 8) } : { x: 0, y: 0, z: 1 };
    for (const q of ["x", "y", "z"]) cam[q] += (obj[q] - cam[q]) * (quieto ? 1 : 1 - Math.exp(-dt * 4.2));
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); fondo(t);
    const lejos = Math.max(0, 1 - (cam.z - 1) / 1.6);
    // órbitas
    cx.lineWidth = 1;
    for (const p of vivos) { cx.globalAlpha = lejos * Math.min(1, p.r / 8); cx.strokeStyle = p.aparte ? p.color + "66" : "rgba(160,170,230,.2)"; cx.setLineDash(p.aparte ? [3, 6] : []); const [ox, oy] = aPant(0, 0); cx.beginPath(); cx.ellipse(ox, oy, p.a * cam.z, p.a * INCL * cam.z, LADEO, 0, TAU); cx.stroke(); }
    cx.setLineDash([]); cx.globalAlpha = 1;
    const [sx, sy] = aPant(0, 0), sr = 17 * cam.z;
    const sol = () => {
      if (lejos <= 0) return; cx.globalAlpha = lejos;
      if (sx < -sr * 6 || sx > W + sr * 6 || sy < -sr * 6 || sy > H + sr * 6) return;
      const lat = quieto ? 1 : 1 + 0.05 * Math.sin(t * 1.7), R = sr * 4.2 * lat; const g = cx.createRadialGradient(sx, sy, 0, sx, sy, R);
      g.addColorStop(0, "rgba(255,250,225,1)"); g.addColorStop(0.2, "rgba(255,226,140,.95)"); g.addColorStop(0.27, "rgba(240,180,80,.42)"); g.addColorStop(0.55, "rgba(233,150,80,.12)"); g.addColorStop(1, "rgba(233,150,80,0)");
      cx.fillStyle = g; cx.beginPath(); cx.arc(sx, sy, R, 0, TAU); cx.fill(); cx.globalAlpha = 1;
    };
    let solHecho = false;
    for (const p of [...vivos].sort((a, b) => a.y - b.y)) {
      if (!solHecho && p.y > 0) { sol(); solHecho = true; }
      const [x, y] = aPant(p.x, p.y), r = p.r * cam.z; p.sx = x; p.sy = y; p.sr = r;
      if (r < 0.5 || x < -r * 2.2 || x > W + r * 2.2 || y < -r * 2.2 || y > H + r * 2.2) continue;
      const d = Math.hypot(p.x, p.y) || 1; cx.globalAlpha = p.id === foco ? 1 : lejos;
      if (cx.globalAlpha > 0.01) esfera(p, x, y, r, [-p.x / d, -p.y / d], t);
      cx.globalAlpha = 1;
    }
    if (!solHecho) sol();
    // cometa: tu próxima aportación, más cerca cuanto menos falta
    if (cometa && enViaje) cometa.el.style.opacity = 0;
    else if (cometa) {
      const q = 1 - Math.min(30, cometa.dias) / 30, x = W * mez(0.93, 0.72, q), y = H * mez(0.24, 0.36, q); cx.globalAlpha = lejos;
      const g = cx.createLinearGradient(x, y, x + 62, y - 34); g.addColorStop(0, "rgba(190,215,255,.85)"); g.addColorStop(1, "rgba(190,215,255,0)");
      cx.fillStyle = g; cx.beginPath(); cx.moveTo(x - 1.5, y - 3.5); cx.lineTo(x + 62, y - 34); cx.lineTo(x + 2, y + 3.5); cx.fill();
      cx.fillStyle = "#fff"; cx.beginPath(); cx.arc(x, y, 3.4, 0, TAU); cx.fill(); cx.globalAlpha = 1;
      const w = cometa.el.offsetWidth; cometa.el.style.transform = `translate(${Math.min(W - w - 12, x - w / 2)}px, ${y + 8}px)`; cometa.el.style.opacity = lejos;
    }
    for (const p of planetas) {
      const e = p.el, w = p.w || (p.w = e.offsetWidth), op = p.r < 1 ? 0 : lejos * (0.86 + 0.14 * p.prof);
      e.style.opacity = op; e.style.pointerEvents = op > 0.2 ? "" : "none";
      if (p.r >= 1) e.style.transform = `translate(${Math.max(6, Math.min(W - w - 6, p.sx - w / 2))}px, ${p.sy + p.sr + 3}px)`;
    }
    // una textura por cuadro, para no bloquear al abrir
    const falta = planetas.find((p) => !p.tex); if (falta) falta.tex = pintarTextura(falta);
    raf = requestAnimationFrame(cuadro);
  }
  function mover() { if (!raf && visible) { antes = performance.now(); raf = requestAnimationFrame(cuadro); } }
  function medir() { if (!caja || !caja.clientWidth) return; W = caja.clientWidth; H = caja.clientHeight; dpr = Math.min(2, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; mover(); }

  function iniciar(el, tocar) {
    caja = el; alTocar = tocar; cv = el.querySelector("canvas"); cx = cv.getContext("2d"); etiquetas = el.querySelector(".etiquetas");
    new ResizeObserver(medir).observe(el);
    new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting && !document.hidden; mover(); }).observe(el);
    document.addEventListener("visibilitychange", () => { visible = !document.hidden && el.clientWidth > 0; mover(); });
    let movido = 0;
    cv.addEventListener("pointerdown", (e) => { arr = { x: e.clientX, t: performance.now() }; movido = 0; vel = 0; });
    cv.addEventListener("pointermove", (e) => { if (!arr) return; const dx = e.clientX - arr.x, dt = Math.max(1, performance.now() - arr.t) / 1000; movido += Math.abs(dx); if (!foco) { giro -= dx * 0.008; vel = Math.max(-3, Math.min(3, -dx * 0.008 / dt)); } arr = { x: e.clientX, t: performance.now() }; });
    const fin = () => { arr = null; };
    cv.addEventListener("pointercancel", fin); cv.addEventListener("pointerleave", fin);
    cv.addEventListener("pointerup", (e) => {
      fin(); if (movido > 8) return; vel = 0;
      const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
      const p = planetas.filter((q) => q.r > 1).map((q) => ({ q, d: Math.hypot(q.sx - x, q.sy - y) - Math.max(q.sr, 22) })).filter((o) => o.d < 0).sort((a, c) => a.d - c.d)[0];
      alTocar(foco ? null : p ? p.q.id : null);
    });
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
    planetas = nuevos;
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
  return { iniciar, datos: datosP, viaje, enfocar: (id) => { foco = id; mover(); }, ids: () => planetas.map((p) => p.id) };
})();
