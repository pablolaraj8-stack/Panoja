"use strict";
/* Dinero — la isla de la pestaña Piso.
   Tu edificio tiene 5 plantas (una por cada 20 % de lo que necesitas ahorrar) y alrededor está lo que tienes:
   bosque = MSCI World, volcán = bitcoin, cristales = emergentes, lago = liquidez, cofre = cartas. */
const Isla = (() => {
  const N = 10, TAU = Math.PI * 2, quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let caja, cv, cx, base = null, W = 0, H = 0, dpr = 1, u = 16, ox = 0, oy = 0, E = null, zonas = [], raf = 0, visible = true, alTocar = () => {}, elegido = null, p0 = 0, ultimo = 0;
  const azar = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const P = (x, y, z = 0) => [ox + (x - y) * u, oy + (x + y) * u / 2 - z * u];
  const col = (h, k = 1) => { const n = parseInt(h.slice(1), 16); return `rgb(${[16, 8, 0].map((b) => Math.min(255, Math.round(((n >> b) & 255) * k))).join()})`; };
  let g; // lienzo donde se dibuja
  const poli = (pts, f) => { g.fillStyle = f; g.strokeStyle = f; g.lineWidth = 0.6; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); g.stroke(); };
  const caraY = (y, x0, x1, z0, z1, f) => poli([P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)], f); // cara izquierda
  const caraX = (x, y0, y1, z0, z1, f) => poli([P(x, y0, z0), P(x, y1, z0), P(x, y1, z1), P(x, y0, z1)], f); // cara derecha
  const techo = (x0, x1, y0, y1, z, f) => poli([P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)], f);
  function bloque(x0, x1, y0, y1, z0, z1, h) { caraY(y1, x0, x1, z0, z1, col(h, 0.62)); caraX(x1, y0, y1, z0, z1, col(h, 0.82)); techo(x0, x1, y0, y1, z1, col(h)); }
  const linea = (a, b, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); };
  function brillo(c, x, y, r, rgba, a) { const q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${rgba},${a})`); q.addColorStop(1, `rgba(${rgba},0)`); c.fillStyle = q; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }

  // ---- hora y estación (horas de sol aproximadas de Madrid, mes a mes)
  const SOL = [[8.6, 18.1], [8.2, 18.7], [7.5, 19.3], [7.6, 20.8], [6.9, 21.3], [6.7, 21.8], [6.9, 21.8], [7.4, 21.2], [7.9, 20.4], [8.4, 19.5], [8.0, 17.9], [8.5, 17.8]];
  let ahora = null; // para probar otra hora o estación
  function momento() {
    const d = ahora || new Date(), h = d.getHours() + d.getMinutes() / 60, m = d.getMonth(), [sale, pone] = SOL[m];
    const fase = h < sale - 0.7 || h > pone + 0.7 ? "noche" : h < sale + 0.7 ? "amanecer" : h > pone - 0.7 ? "atardecer" : "dia";
    return { fase, est: m === 11 || m < 2 ? "invierno" : m < 5 ? "primavera" : m < 8 ? "verano" : "otono", arco: fase === "noche" ? ((h - pone + 24) % 24) / ((sale - pone + 24) % 24) : Math.max(0, Math.min(1, (h - sale) / (pone - sale))) };
  }
  let M = momento();
  const HOJA = { invierno: [["#5E9C97", "#2F6470"], ["#6FA8A0", "#3A6F78"]], primavera: [["#4DB383", "#2A7558"], ["#F2A7C8", "#B96B92"]], verano: [["#3FA57C", "#256B55"], ["#5DB86A", "#33794A"]], otono: [["#D98A3D", "#9A5526"], ["#C65B3A", "#8A3828"]] };
  const HIERBA = { invierno: "#C9DCEB", primavera: "#49A677", verano: "#3C9270", otono: "#8C8A4A" };
  const CIELO = { amanecer: ["8,10,23", "74,58,120", "214,120,110"], dia: ["8,10,23", "28,70,128", "70,134,190"], atardecer: ["8,10,23", "82,48,112", "226,112,70"] };

  // ---- terreno
  const dist = (i, j) => { const x = (i + 0.5 - N / 2) / (N / 2), y = (j + 0.5 - N / 2) / (N / 2); return Math.pow(Math.pow(Math.abs(x), 2.6) + Math.pow(Math.abs(y), 2.6), 1 / 2.6) + (azar(i, j) - 0.5) * 0.12; };
  const hay = (i, j) => i >= 0 && j >= 0 && i < N && j < N && dist(i, j) < 1.03;
  const ED = { x0: 3.5, x1: 6.3, y0: 3.3, y1: 6.1 }, PL = 1.18; // edificio y altura de planta
  const cerca = (cx0, cy0, libre) => { const l = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (hay(i, j) && libre(i, j)) l.push([i, j, Math.hypot(i + 0.5 - cx0, j + 0.5 - cy0) + azar(j, i) * 0.3]); return l.sort((a, b) => a[2] - b[2]); };
  const enObra = (i, j) => i >= 3 && i <= 7 && j >= 2 && j <= 6;
  const enVolcan = (i, j) => i < 3 && j > 3 && j < 8, enCristal = (i, j) => i >= 8 && j >= 4 && j <= 6;

  function suelo(agua) {
    for (let s = 0; s < 2 * N; s++) for (let i = 0; i < N; i++) {
      const j = s - i; if (!hay(i, j)) continue;
      const d = Math.min(1, dist(i, j)), f = Math.max(0, 1 - d), hondo = 1.1 + 6.6 * Math.pow(f, 0.9) + azar(i * 3, j * 5) * 1.3, w = agua.has(i + "," + j);
      const k = 0.88 + azar(i, j + 9) * 0.16, z = w ? -0.22 : 0;
      // roca: más oscura hacia abajo
      const capasR = [[z, -0.42, "#6B4A3F"], [-0.42, -1.1, "#4E3A4C"], [-1.1, -hondo * 0.6, "#3D3558"], [-hondo * 0.6, -hondo, "#2C2947"]];
      for (const [a, b, c] of capasR) if (b < a) { caraY(j + 1, i, i + 1, b, a, col(c, 0.62 * k)); caraX(i + 1, j, j + 1, b, a, col(c, 0.86 * k)); }
      if (w) techo(i, i + 1, j, j + 1, z, col("#4E8FCB", 0.86 + azar(i, j) * 0.14)); else { caraY(j + 1, i, i + 1, -0.16, 0, col(M.est === "invierno" ? "#A9C2D8" : "#2F7A5C", 0.62 * k)); caraX(i + 1, j, j + 1, -0.16, 0, col(M.est === "invierno" ? "#A9C2D8" : "#2F7A5C", 0.85 * k)); techo(i, i + 1, j, j + 1, 0, col(enObra(i, j) ? "#7C6A5C" : HIERBA[M.est], k)); }
      if (w) { // orilla de atrás
        if (hay(i, j - 1) && !agua.has(i + "," + (j - 1))) caraY(j, i, i + 1, z, 0, col("#6B4A3F", 0.7)); if (hay(i - 1, j) && !agua.has(i - 1 + "," + j)) caraX(i, j, j + 1, z, 0, col("#6B4A3F", 0.9));
      }
    }
  }
  function arbol(x, y, t, s) {
    const [a, b] = P(x, y), h = u * (1.25 + t * 0.55) * s, w = u * 0.46 * s; g.fillStyle = "rgba(8,14,30,.3)"; g.beginPath(); g.ellipse(a, b, w * 0.95, w * 0.42, 0, 0, TAU); g.fill();
    g.fillStyle = "#5A4038"; g.fillRect(a - u * 0.06, b - h * 0.2, u * 0.12, h * 0.2);
    const oro = t > 0.86 ? ["#E3BC5C", "#A98439"] : HOJA[M.est][t > 0.5 ? 1 : 0];
    for (const [z0, z1, k] of [[0.12, 0.58, 1], [0.36, 0.8, 0.78], [0.6, 1, 0.54]]) { poli([[a, b - h * z1], [a + w * k, b - h * z0], [a, b - h * z0 + w * 0.22 * k]], oro[0]); poli([[a, b - h * z1], [a - w * k, b - h * z0], [a, b - h * z0 + w * 0.22 * k]], oro[1]);
      if (M.est === "invierno") { const y = b - h * z1, v = w * k * 0.52, q = h * (z1 - z0) * 0.5; poli([[a, y], [a + v, y + q], [a + v * 0.3, y + q * 0.82], [a, y + q * 1.15]], "#F4FAFF"); poli([[a, y], [a - v, y + q], [a - v * 0.3, y + q * 0.82], [a, y + q * 1.15]], "#BFD3E6"); } }
  }
  function volcan(q) {
    const [a, b] = P(1.75, 5.9), h = u * (0.6 + 3.8 * q), R = u * (0.75 + 1.35 * q), r = u * (0.24 + 0.32 * q), n = 11;
    const pt = (k, rr, z) => { const t = (k / n) * TAU + 0.2, m = 1 + (azar(k % n, 4) - 0.5) * 0.16; return [a + Math.cos(t) * rr * m, b - z + Math.sin(t) * rr * 0.5 * m]; };
    for (let k = 0; k < n; k++) { const t = ((k + 0.5) / n) * TAU + 0.2; if (Math.sin(t) < -0.45) continue; const l = 0.55 + 0.4 * (Math.cos(t) + 1) / 2; const m1 = pt(k, R * 0.62, h * 0.45), m2 = pt(k + 1, R * 0.62, h * 0.45); poli([pt(k, R, 0), pt(k + 1, R, 0), m2, m1], col("#5B4560", l)); poli([m1, m2, pt(k + 1, r, h), pt(k, r, h)], col("#7A566A", l)); }
    g.fillStyle = "#FF8A2A"; g.beginPath(); g.ellipse(a, b - h, r, r * 0.5, 0, 0, TAU); g.fill(); g.fillStyle = "#FFE08A"; g.beginPath(); g.ellipse(a, b - h + 1, r * 0.6, r * 0.27, 0, 0, TAU); g.fill();
    g.lineCap = "round"; g.lineJoin = "round"; for (const [w, c] of [[u * 0.3, "#E0560F"], [u * 0.13, "#FFC65A"]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a + r * 0.2, b - h + r * 0.42); g.lineTo(a + r * 0.75, b - h * 0.66); g.lineTo(a + r * 0.6, b - h * 0.42); g.lineTo(a + r * 1.35, b - h * 0.1); g.stroke(); }
    E.crater = [a, b - h, r]; return [a, b - h * 0.45, R];
  }
  function cristales(q) {
    const [a, b] = P(8.75, 5.4), s = u * (0.4 + 1.1 * q);
    for (const [dx, dy, h, w, l] of [[-0.55, -0.1, 1.2, 0.3, -0.25], [0.55, -0.05, 1.05, 0.28, 0.28], [0, 0, 2, 0.4, 0.04], [-0.28, 0.2, 0.8, 0.24, -0.16], [0.32, 0.24, 0.65, 0.22, 0.2]]) {
      const x = a + dx * s, y = b + dy * s, tx = x + l * s, ty = y - h * s, v = w * s; poli([[x - v, y - h * s * 0.12], [tx - v * 0.8, ty + v * 1.2], [tx, ty], [x, y + v * 0.3]], "#7E4FC4"); poli([[x + v, y - h * s * 0.12], [tx + v * 0.8, ty + v * 1.2], [tx, ty], [x, y + v * 0.3]], "#C9A2FF");
    }
    E.cristal = [a, b - s, s * 1.6]; return [a, b - s * 0.7, s * 1.3];
  }
  function cofre() {
    const x = 8.1, y = 8, w = 0.72, d = 0.46; bloque(x, x + d, y, y + w, 0, 0.34, "#A5673A"); bloque(x - 0.02, x + d + 0.02, y - 0.02, y + w + 0.02, 0.34, 0.5, "#E9C46A");
    const [a, b] = P(x + d, y + w / 2, 0.3); g.fillStyle = "#FFF0B8"; g.fillRect(a - 1.5, b - 1.5, 3, 4); E.cofre = P(x + d / 2, y + w / 2, 0.6); return [...P(x + d / 2, y + w / 2, 0.25), u * 0.8];
  }
  function faro(k) { const x = 0.9 + k * 1.1, y = 1.6 - k * 0.2; bloque(x, x + 0.4, y, y + 0.4, 0, 1.3, "#5BC0BE"); return [...P(x + 0.2, y + 0.2, 0.7), u * 0.8]; }

  // ---- el edificio
  function planta(z, n, viva) {
    const { x0, x1, y0, y1 } = ED, m = 0.12;
    caraY(y1, x0, x1, z, z + PL - m, "#7C7AA6"); caraX(x1, y0, y1, z, z + PL - m, "#C4BEDA");
    for (let k = 0; k < 3; k++) {
      const a = (k + 0.24) / 3, b = (k + 0.78) / 3, lx = x1 - x0, ly = y1 - y0;
      const luz = M.fase !== "dia", l1 = viva && luz && azar(n, k + 3) > 0.35, l2 = viva && luz && azar(k + 5, n) > 0.3, puerta = n === 0 && k === 1;
      caraY(y1, x0 + a * lx, x0 + b * lx, z + 0.28, z + 0.86, l1 ? "#F2C66B" : luz ? "#2A2C50" : "#4C6C9C"); caraX(x1, y0 + a * ly, y0 + b * ly, z + (puerta ? 0 : 0.28), z + 0.86, puerta ? "#8A5636" : l2 ? "#FFDF94" : luz ? "#363963" : "#86B4DC");
      if (!puerta) caraX(x1 + 0.05, y0 + a * ly - 0.04, y0 + b * ly + 0.04, z + 0.2, z + 0.29, "#E8E3F4");
    }
    bloque(x0 - 0.07, x1 + 0.07, y0 - 0.07, y1 + 0.07, z + PL - m, z + PL, "#E3DEF0");
  }
  function obra(z, f) { // planta a medias: pilares, muro hasta donde llega y andamio
    const { x0, x1, y0, y1 } = ED, h = Math.max(0.06, f) * (PL - 0.12);
    techo(x0, x1, y0, y1, z + 0.01, "#8B86A8"); caraY(y1, x0, x1, z, z + h * 0.8, "#8A7F98"); caraX(x1, y0, y1, z, z + h * 0.8, "#B9A9B4");
    for (let k = 0; k <= 4; k++) { const x = x0 + (x1 - x0) * k / 4, y = y0 + (y1 - y0) * k / 4; linea(P(x, y1, z), P(x, y1, z + PL), "#C98A4B", 1.6); linea(P(x1, y, z), P(x1, y, z + PL), "#E2A55E", 1.6); }
    for (const q of [0.5, 1]) { linea(P(x0, y1, z + PL * q), P(x1, y1, z + PL * q), "#C98A4B", 1.4); linea(P(x1, y0, z + PL * q), P(x1, y1, z + PL * q), "#E2A55E", 1.4); }
  }
  function grua(alto) {
    const x = 6.95, y = 2.7, c = "#E9C46A", t = alto + 2.1, w = 0.13; for (const d of [-w, w]) linea(P(x + d, y - d, 0), P(x + d, y - d, t), c, 1.5);
    for (let z = 0; z < t - 0.3; z += 0.42) { linea(P(x - w, y + w, z), P(x + w, y - w, z + 0.42), "#B08C3F", 1); linea(P(x + w, y - w, z), P(x - w, y + w, z + 0.42), "#B08C3F", 1); }
    const izq = P(x - 2.4, y + 2.4, t), der = P(x + 0.85, y - 0.85, t), c0 = P(x, y, t + 0.75), m = P(x, y, t); linea(izq, der, c, 2.4); linea(P(x, y, t), c0, c, 2); linea(c0, izq, "#B08C3F", 1); linea(c0, der, "#B08C3F", 1);
    poli([[der[0] - 5, der[1]], [der[0] + 3, der[1]], [der[0] + 3, der[1] + 9], [der[0] - 5, der[1] + 9]], "#6E6A92"); E.gancho = [izq[0] + (m[0] - izq[0]) * 0.22, izq[1]];
  }
  function edificio(p) {
    const { x0, x1, y0, y1 } = ED, n = Math.min(5, Math.floor(p * 5 + 1e-9)), f = p * 5 - n, fin = n >= 5; let z = 0.12;
    if (!fin) grua((Math.min(5, n + 1)) * PL);
    bloque(x0 - 0.25, x1 + 0.25, y0 - 0.25, y1 + 0.25, 0, 0.12, "#9A93B4");
    for (let k = 0; k < n; k++) { planta(z, k, true); z += PL; }
    if (!fin) { obra(z, f); if (n + 1 <= 4) for (let k = n + 1; k < 5; k++) { const a = 0.12 + (k + 1) * PL, c = "rgba(200,205,255,.2)"; g.setLineDash([2, 4]); linea(P(x0, y1, a), P(x1, y1, a), c, 1); linea(P(x1, y0, a), P(x1, y1, a), c, 1); for (const q of [[x0, y1], [x1, y1], [x1, y0]]) linea(P(...q, a - PL), P(...q, a), c, 1); g.setLineDash([]); } }
    else { bloque(x0 + 0.3, x0 + 1.3, y0 + 0.3, y0 + 1.3, z, z + 0.7, "#C4BEDA"); for (const [a, b] of [[2.2, 0.6], [2.2, 1.7], [0.7, 2.2], [1.6, 2.3]]) { const [s, t] = P(x0 + a, y0 + b, z); g.fillStyle = "#3FA57C"; g.beginPath(); g.arc(s, t - 4, u * 0.24, 0, TAU); g.fill(); } }
    const c = P(x1, y1, 0); return [ox + ((x0 + x1) / 2 - (y0 + y1) / 2) * u, c[1] - u * 3.6, u * 3];
  }

  function construir() {
    if (!E || !W) return; M = momento();
    base = document.createElement("canvas"); base.width = W * dpr; base.height = H * dpr; g = base.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); zonas = [];
    const v = E.valores, mayor = Math.max(1, ...Object.values(v)), q = (k) => Math.sqrt((v[k] || 0) / mayor);
    const nAgua = v.lago > 0.5 ? Math.round(2 + 12 * q("lago")) : 0, agua = new Set(cerca(5.4, 8.6, (i, j) => !enObra(i, j) && !(i >= 7 && j >= 7)).slice(0, nAgua).map(([i, j]) => i + "," + j)); E.agua = [...agua].map((s) => s.split(",").map(Number));
    suelo(agua);
    const libres = cerca(8, 1.6, (i, j) => !enObra(i, j) && !agua.has(i + "," + j) && !enVolcan(i, j) && !enCristal(i, j) && !(i >= 7 && j >= 7)), arb = [];
    for (let k = 0; k < Math.min(E.arboles, libres.length * 2); k++) { const [i, j] = libres[k % libres.length], s = k >= libres.length; arb.push([i + (s ? 0.75 : 0.35) + azar(i, j) * 0.15, j + (s ? 0.25 : 0.65) + azar(j, i) * 0.12, azar(k, 2)]); }
    const cosas = arb.map(([x, y, t]) => ({ s: x + y, f: () => arbol(x, y, t, 1) }));
    const zona = (id, s, f) => cosas.push({ s, f: () => zonas.push({ id, z: f() }) });
    zona("piso", ED.x1 + ED.y1 - 2.2, () => edificio(p0)); if (v.volcan > 0.5) zona("volcan", 7.6, () => volcan(q("volcan"))); if (v.cristal > 0.5) zona("cristal", 14.1, () => cristales(q("cristal"))); if (v.cofre > 0.5) zona("cofre", 16.6, cofre);
    (E.otros || []).slice(0, 2).forEach((o, k) => zona(o, 2.6 + k, () => faro(k)));
    cosas.sort((a, b) => a.s - b.s).forEach((c) => c.f());
    if (arb.length) { const m = arb.slice(0, 8).reduce((a, [x, y]) => [a[0] + x / Math.min(8, arb.length), a[1] + y / Math.min(8, arb.length)], [0, 0]); zonas.push({ id: "bosque", z: [...P(m[0], m[1], 0.6), u * 2.1] }); }
    if (nAgua) zonas.push({ id: "lago", z: [...P(E.agua[0][0] + 0.5, E.agua[0][1] + 0.5), u * 1.7] });
  }

  const estrellas = Array.from({ length: 110 }, (_, i) => [azar(i, 1), azar(i, 2), azar(i, 3)]);
  function cuadro(ms) {
    raf = 0; if (!visible || !W || !E) return; const t = quieto ? 0 : ms / 1000, dt = Math.min(0.05, (ms - ultimo) / 1000 || 0.016); ultimo = ms;
    // la obra avanza hasta tu porcentaje real
    if (Math.abs(p0 - E.p) > 0.0005) { const d = E.p - p0; p0 = quieto || Math.abs(d) < 0.004 ? E.p : p0 + Math.sign(d) * Math.min(Math.abs(d), dt * (0.12 + Math.abs(d) * 1.6)); construir(); }
    const bob = Math.sin(t * 0.9) * 4;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H);
    const llueve = E.cambio <= -0.005, fuerte = E.cambio <= -0.015, sol = E.cambio >= 0.005;
    if (ms - (cuadro.rev || 0) > 60000) { cuadro.rev = ms; const n = momento(); if (n.fase !== M.fase || n.est !== M.est) construir(); else M = n; }
    if (CIELO[M.fase]) { const [a, b, c] = CIELO[M.fase], q = cx.createLinearGradient(0, 0, 0, H); q.addColorStop(0, `rgb(${a})`); q.addColorStop(0.3, `rgba(${b},.75)`); q.addColorStop(0.55, `rgba(${c},${llueve ? 0.35 : 0.62})`); q.addColorStop(0.8, `rgba(${b},.35)`); q.addColorStop(1, `rgba(${a},1)`); cx.fillStyle = q; cx.fillRect(0, 0, W, H); }
    { // sol o luna, según la hora
      const x = W * (0.1 + 0.8 * M.arco), y = oy - u * (1.2 + 4.2 * Math.sin(M.arco * Math.PI)), noche = M.fase === "noche", r = noche ? u * 0.75 : u * 0.95; cx.globalAlpha = llueve ? 0.35 : 1;
      brillo(cx, x, y, r * 4.5, noche ? "190,205,255" : M.fase === "dia" ? "255,236,170" : "255,150,90", noche ? 0.28 : 0.55); cx.fillStyle = noche ? "#E8ECFA" : M.fase === "dia" ? "#FFF3C4" : "#FFC08A"; cx.beginPath(); cx.arc(x, y, r, 0, TAU); cx.fill();
      if (noche) { cx.fillStyle = "rgba(150,160,200,.35)"; for (const [a, b, c] of [[-0.3, -0.2, 0.2], [0.25, 0.3, 0.26], [0.3, -0.35, 0.13]]) { cx.beginPath(); cx.arc(x + a * r, y + b * r, c * r, 0, TAU); cx.fill(); } } cx.globalAlpha = 1;
    }
    for (const [x, y, z] of M.fase === "dia" ? [] : estrellas) { cx.globalAlpha = (llueve ? 0.35 : 1) * (0.25 + z * 0.6) * Math.min(1, y * 8, (1 - y) * 8) * (0.75 + 0.25 * Math.sin(t * (0.5 + z) + x * 40)); cx.fillStyle = z > 0.8 ? "#FFE3A3" : "#fff"; cx.beginPath(); cx.arc(x * W, y * H, 0.4 + z * 0.9, 0, TAU); cx.fill(); } cx.globalAlpha = 1;
    if (sol && M.fase === "dia") { cx.lineWidth = 5; ["242,118,107", "247,170,90", "240,215,120", "100,200,140", "100,160,230", "170,130,230"].forEach((c, k) => { cx.strokeStyle = `rgba(${c},.3)`; cx.beginPath(); cx.arc(W / 2, oy + u * 5, u * 10.4 - k * 5, Math.PI * 1.04, Math.PI * 1.96); cx.stroke(); }); }
    else if (sol) { const y = oy - u * 1.2; for (let k = 0; k < 3; k++) { const q = cx.createLinearGradient(0, y - 90, 0, y + 110); q.addColorStop(0, "rgba(76,195,138,0)"); q.addColorStop(0.42, ["rgba(76,195,138,.13)", "rgba(91,192,190,.1)", "rgba(179,136,235,.1)"][k]); q.addColorStop(1, "rgba(76,195,138,0)"); cx.fillStyle = q; cx.beginPath(); cx.moveTo(0, y + 110); for (let x = 0; x <= W + 12; x += 12) cx.lineTo(x, y - 60 + k * 14 + Math.sin(x * 0.014 + t * 0.35 + k * 1.7) * 22); cx.lineTo(W + 12, y + 110); cx.fill(); } }
    brillo(cx, ox, oy + u * 7, u * 12, "110,120,220", 0.13);
    cx.save(); cx.translate(0, bob); if (base) cx.drawImage(base, 0, 0, W, H);
    // agua, lava, cristales, luces
    for (const [i, j] of E.agua || []) { const f = Math.sin(t * 1.3 + i * 2.1 + j * 1.3); if (f < 0.1) continue; const [x, y] = P(i + 0.3 + azar(i, j) * 0.4, j + 0.5, -0.2); cx.strokeStyle = `rgba(225,242,255,${0.5 * f})`; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x - 4, y); cx.lineTo(x + 4, y); cx.stroke(); }
    if (E.crater && E.valores.volcan > 0.5) { const [x, y, r] = E.crater, l = 0.42 + 0.12 * Math.sin(t * 2.1); brillo(cx, x, y, r * 4.4, "255,130,40", l); if (!quieto) for (let k = 0; k < 6; k++) { const q = (t * 0.16 + k / 6) % 1; cx.fillStyle = `rgba(150,140,175,${0.26 * Math.sin(q * Math.PI)})`; cx.beginPath(); cx.arc(x + Math.sin(q * 5 + k) * 7 + q * 14, y - q * u * 4, 3 + q * 10, 0, TAU); cx.fill(); } }
    if (E.cristal && E.valores.cristal > 0.5) brillo(cx, ...E.cristal.slice(0, 2), E.cristal[2] * 1.4, "179,136,235", 0.3 + 0.08 * Math.sin(t * 1.4)); if (E.cofre && E.valores.cofre > 0.5) brillo(cx, ...E.cofre, u * 1.3, "233,196,106", 0.32 + 0.1 * Math.sin(t * 1.9));
    if (p0 < 1 && E.gancho) { const [x, y] = E.gancho, s = Math.sin(t * 0.8) * 3, l = u * 0.95; cx.strokeStyle = "#C9CDE6"; cx.lineWidth = 1; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x + s, y + l); cx.stroke(); cx.fillStyle = "#C98A4B"; cx.fillRect(x + s - 6, y + l, 12, 5); }
    if (elegido) { const z = zonas.find((o) => o.id === elegido); if (z) { cx.strokeStyle = `rgba(233,196,106,${0.7 + 0.25 * Math.sin(t * 3)})`; cx.lineWidth = 1.6; cx.setLineDash([4, 5]); cx.lineDashOffset = -t * 8; cx.beginPath(); cx.ellipse(z.z[0], z.z[1], z.z[2] * 1.08, z.z[2] * (elegido === "piso" ? 1.5 : 0.95), 0, 0, TAU); cx.stroke(); cx.setLineDash([]); } }
    cx.restore();
    if (llueve) {
      for (let k = 0; k < 5; k++) { const x = W * (0.12 + k * 0.19) + Math.sin(t * 0.2 + k) * 12, y = oy - u * 3.4 + azar(k, 8) * 26; for (let m = 0; m < 4; m++) brillo(cx, x + (m - 1.5) * 17, y + Math.abs(m - 1.5) * 4, 25, "92,98,140", fuerte ? 0.62 : 0.42); }
      if (!quieto && M.est === "invierno") { cx.fillStyle = "rgba(240,247,255,.85)"; for (let k = 0; k < (fuerte ? 110 : 60); k++) { const q = (t * (0.13 + azar(k, 5) * 0.09) + azar(k, 6)) % 1; cx.beginPath(); cx.arc(W * (0.03 + 0.94 * azar(k, 7)) + Math.sin(t + k) * 7, oy - u * 2.4 + q * u * 12, 0.9 + azar(k, 9) * 1.3, 0, TAU); cx.fill(); } }
      else if (!quieto) { cx.strokeStyle = "rgba(170,195,240,.42)"; cx.lineWidth = 1; cx.beginPath(); for (let k = 0; k < (fuerte ? 90 : 45); k++) { const a = azar(k, 5), q = (t * (0.9 + a * 0.4) + azar(k, 6)) % 1, x = W * (0.04 + 0.92 * azar(k, 7)), y = oy - u * 2.4 + q * u * 11.5; cx.moveTo(x, y); cx.lineTo(x - 2, y + 8); } cx.stroke(); }
    }
    if (p0 >= 1 && !quieto) for (let k = 0; k < 4; k++) { const q = (t * 0.32 + k * 0.27) % 1, c = Math.floor(t * 0.32 + k * 0.27), x = W * (0.18 + 0.64 * azar(k, c)), y = oy - u * (2.5 + 2.5 * azar(c, k)); cx.fillStyle = ["#FFE3A3", "#B388EB", "#7FD1A8", "#8FB8E8"][(k + c) % 4]; cx.globalAlpha = Math.max(0, 1 - q); for (let m = 0; m < 14; m++) { const a = m / 14 * TAU; cx.beginPath(); cx.arc(x + Math.cos(a) * q * 34, y + Math.sin(a) * q * 34 + q * q * 14, 1.6, 0, TAU); cx.fill(); } cx.globalAlpha = 1; }
    raf = requestAnimationFrame(cuadro);
  }
  function mover() { if (!raf && visible && E && W) { ultimo = performance.now(); raf = requestAnimationFrame(cuadro); } }
  function medir() {
    if (!caja.clientWidth) { W = 0; return; } const w = caja.clientWidth, h = caja.clientHeight; dpr = Math.min(2, devicePixelRatio || 1);
    if (w !== W || h !== H || cv.width !== Math.round(w * dpr)) { W = w; H = h; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); u = Math.min(W / 21.4, 21, H / 27); ox = W / 2; oy = H - u * 16.2; construir(); if (raf) cancelAnimationFrame(raf); cuadro(performance.now()); } else mover();
  }
  function iniciar(el, tocar) {
    caja = el; cv = el.querySelector("canvas"); cx = cv.getContext("2d"); alTocar = tocar; new ResizeObserver(medir).observe(el);
    new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting && !document.hidden; mover(); }).observe(el);
    document.addEventListener("visibilitychange", () => { visible = !document.hidden && el.clientWidth > 0; mover(); });
    cv.addEventListener("click", (e) => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; const z = zonas.map((o) => ({ id: o.id, d: Math.hypot(o.z[0] - x, (o.z[1] - y) * (o.id === "piso" ? 0.65 : 1)) / o.z[2] })).filter((o) => o.d < 1.15).sort((a, c) => a.d - c.d)[0]; alTocar(z && z.id !== elegido ? z.id : null); });
  }
  let firma = "";
  return {
    momento: () => (M = momento()), hora: momento, simular: (d) => { ahora = d; construir(); mover(); },
    iniciar, elegir: (id) => { elegido = id; mover(); }, reiniciar: () => { p0 = 0; construir(); mover(); },
    // { p: 0–1, valores: { bosque, volcan, cristal, lago, cofre }, arboles, otros: [ids], cambio }
    datos: (d) => { const f = JSON.stringify([d.valores, d.arboles, d.otros]); E = { ...(E || {}), ...d }; if (f !== firma) { firma = f; construir(); } mover(); },
  };
})();
