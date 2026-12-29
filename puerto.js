"use strict";
/* Dinero — el puerto espacial de Ventas.
   Cada venta del año es una nave: de izquierda a derecha según el mes, y más alta cuanto más ganaste. */
const Puerto = (() => {
  const TAU = Math.PI * 2, quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let caja, cv, cx, W = 0, H = 0, dpr = 1, naves = [], sel = null, raf = 0, visible = true, ultimo = 0, alTocar = () => {}, base = null;
  const azar = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const suelo = () => H - 58, rampa = () => [W / 2, suelo() - 14];
  function colocar() {
    const mx = Math.max(20, ...naves.map((n) => Math.abs(n.gan))), precio = Math.max(1, ...naves.map((n) => n.precio));
    const alto = suelo() - 70, usados = [];
    for (const n of naves) {
      n.r = 7 + 8 * Math.sqrt(n.precio / precio); n.X = 26 + n.dia * (W - 52);
      n.Y = n.gan >= 0 ? alto - (alto - 142) * Math.sqrt(n.gan / mx) : alto + 16;
      for (let k = 0; k < 14 && usados.some((o) => Math.hypot(o.X - n.X, o.Y - n.Y) < o.r + n.r + 5); k++) { n.X = Math.max(18, Math.min(W - 18, n.X + (k % 2 ? 1 : -1) * (k + 1) * 6)); n.Y = Math.max(136, n.Y - 5); }
      usados.push(n);
    }
  }
  function nave(c, n, x, y, r, ang, fuego, t) {
    c.save(); c.translate(x, y); c.rotate(ang);
    if (fuego > 0) { const l = r * (1 + fuego * 1.6) * (0.85 + 0.15 * Math.sin(t * 22 + n.i)), g = c.createLinearGradient(0, r * 0.8, 0, r * 0.8 + l); g.addColorStop(0, "rgba(255,240,190,.95)"); g.addColorStop(0.4, "rgba(255,150,50,.8)"); g.addColorStop(1, "rgba(230,70,10,0)"); c.fillStyle = g; c.beginPath(); c.moveTo(-r * 0.32, r * 0.8); c.quadraticCurveTo(0, r * 0.8 + l * 1.5, r * 0.32, r * 0.8); c.fill(); }
    c.fillStyle = n.color; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * r * 0.4, r * 0.1); c.lineTo(s * r * 0.95, r * 0.95); c.lineTo(s * r * 0.35, r * 0.75); c.fill(); }
    const g = c.createLinearGradient(-r * 0.5, 0, r * 0.5, 0); g.addColorStop(0, "#A9ADCB"); g.addColorStop(0.45, "#F4F5FC"); g.addColorStop(1, "#8D91B4");
    c.fillStyle = g; c.beginPath(); c.moveTo(0, -r * 1.35); c.bezierCurveTo(r * 0.62, -r * 0.7, r * 0.55, r * 0.4, r * 0.36, r * 0.85); c.lineTo(-r * 0.36, r * 0.85); c.bezierCurveTo(-r * 0.55, r * 0.4, -r * 0.62, -r * 0.7, 0, -r * 1.35); c.fill();
    c.fillStyle = n.color; c.beginPath(); c.moveTo(0, -r * 1.35); c.bezierCurveTo(r * 0.3, -r * 1.02, r * 0.38, -r * 0.84, r * 0.42, -r * 0.62); c.lineTo(-r * 0.42, -r * 0.62); c.bezierCurveTo(-r * 0.38, -r * 0.84, -r * 0.3, -r * 1.02, 0, -r * 1.35); c.fill();
    c.fillStyle = "#23305E"; c.beginPath(); c.arc(0, -r * 0.18, r * 0.24, 0, TAU); c.fill(); c.strokeStyle = "#E9C46A"; c.lineWidth = Math.max(0.8, r * 0.08); c.stroke(); c.restore();
  }
  function fondo() {
    base = document.createElement("canvas"); base.width = W * dpr; base.height = H * dpr; const g = base.getContext("2d"); g.scale(dpr, dpr); const s = suelo();
    for (let i = 0; i < 90; i++) { g.globalAlpha = 0.2 + azar(i, 3) * 0.6; g.fillStyle = azar(i, 4) > 0.8 ? "#FFE3A3" : "#fff"; g.beginPath(); g.arc(azar(i, 1) * W, azar(i, 2) * s, 0.4 + azar(i, 3) * 0.8, 0, TAU); g.fill(); } g.globalAlpha = 1;
    let q = g.createLinearGradient(0, s - 130, 0, s + 10); q.addColorStop(0, "rgba(120,100,220,0)"); q.addColorStop(1, "rgba(150,110,230,.3)"); g.fillStyle = q; g.fillRect(0, s - 130, W, 140);
    // superficie curva con cráteres
    q = g.createLinearGradient(0, s, 0, H); q.addColorStop(0, "#5A4F8A"); q.addColorStop(1, "#1C1A38"); g.fillStyle = q; g.beginPath(); g.moveTo(0, H); g.lineTo(0, s + 14); g.quadraticCurveTo(W / 2, s - 14, W, s + 14); g.lineTo(W, H); g.fill();
    for (const [x, y, r] of [[0.12, 30, 16], [0.3, 44, 9], [0.74, 38, 13], [0.92, 26, 9]]) { g.fillStyle = "rgba(20,16,50,.45)"; g.beginPath(); g.ellipse(W * x, s + y, r, r * 0.34, 0, 0, TAU); g.fill(); g.strokeStyle = "rgba(170,155,225,.35)"; g.lineWidth = 1; g.beginPath(); g.ellipse(W * x, s + y + 1.5, r, r * 0.34, 0, 0.1, Math.PI - 0.1); g.stroke(); }
    // hangares, torre y plataforma
    for (const [x, w] of [[0.1, 38], [0.8, 46]]) { const X = W * x; g.fillStyle = "#3A3768"; g.beginPath(); g.arc(X + w / 2, s + 6, w / 2, Math.PI, 0); g.fill(); g.fillStyle = "#F2C66B"; for (let k = 0; k < 3; k++) g.fillRect(X + w * (0.24 + k * 0.2), s - 5, 4, 5); }
    const X = W / 2; g.fillStyle = "#4A4678"; g.fillRect(X - 34, s - 2, 68, 9); g.fillStyle = "#E9C46A"; g.fillRect(X - 34, s - 2, 68, 2);
    g.strokeStyle = "#8C86C0"; g.lineWidth = 1.6; for (const d of [30, 38]) { g.beginPath(); g.moveTo(X + d, s - 2); g.lineTo(X + d, s - 56); g.stroke(); } g.lineWidth = 1; for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(X + 30, s - 4 - k * 11); g.lineTo(X + 38, s - 14 - k * 11); g.stroke(); }
    g.beginPath(); g.moveTo(X + 30, s - 36); g.lineTo(X + 13, s - 36); g.stroke();
    // meses
    g.fillStyle = "#9DA3C7"; g.font = "11px -apple-system, system-ui, sans-serif"; g.textAlign = "center"; "EFMAMJJASOND".split("").forEach((m, i) => g.fillText(m, 26 + (i + 0.5) / 12 * (W - 52), H - 8));
  }
  const punto = (n, q) => { const [x0, y0] = rampa(), e = 1 - Math.pow(1 - q, 2.4), y = y0 + (n.Y - y0) * e, x = x0 + (n.X - x0) * e * e; return [x, y]; };
  function cuadro(ms) {
    raf = 0; if (!visible || !W) return; const t = quieto ? 0 : ms / 1000, dt = Math.min(0.05, (ms - ultimo) / 1000 || 0.016); ultimo = ms;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); cx.drawImage(base, 0, 0, W, H);
    for (const n of naves) { if (n.q < 1) { n.q = quieto ? 1 : Math.min(1, n.q + (n.espera > 0 ? 0 : dt / n.dura)); n.espera -= dt; } }
    for (const n of naves) { // estelas
      if (n.q <= 0.02) continue; const on = sel === n.id, g = cx.createLinearGradient(0, rampa()[1], 0, n.Y); g.addColorStop(0, n.rgba + "0)"); g.addColorStop(1, n.rgba + (on ? ".9)" : sel ? ".12)" : ".42)")); cx.strokeStyle = g; cx.lineWidth = on ? 2.4 : 1.4; cx.beginPath(); for (let k = 0; k <= 20; k++) cx.lineTo(...punto(n, n.q * k / 20)); cx.stroke();
    }
    let espera = null;
    for (const n of naves) {
      if (n.q <= 0) { espera ||= n; continue; } const [x, y] = punto(n, n.q), [a, b] = punto(n, Math.max(0, n.q - 0.03)), fl = n.q >= 1 ? Math.sin(t * 1.1 + n.i * 1.7) * 2.5 : 0; n.x = x; n.y = y + fl;
      cx.globalAlpha = sel && sel !== n.id ? 0.45 : 1; const ang = Math.atan2(x - a, b - y) * 0.6;
      nave(cx, n, x, n.y, n.r * (sel === n.id ? 1.25 : 1), n.gan < 0 && n.q >= 1 ? 2.4 : ang, n.q < 1 ? 1 : n.gan < 0 ? 0 : 0.25, t); cx.globalAlpha = 1;
      if (n.q < 0.35 && !quieto) for (let k = 0; k < 7; k++) { const [X, Y] = rampa(), w = n.q / 0.35; cx.fillStyle = `rgba(200,200,225,${0.3 * (1 - w)})`; cx.beginPath(); cx.arc(X + (k - 3) * 13 * (0.4 + w), Y + 12 - azar(k, 4) * 6, 5 + w * 13, 0, TAU); cx.fill(); }
      if (sel === n.id) { cx.strokeStyle = "rgba(233,196,106,.9)"; cx.lineWidth = 1.5; cx.setLineDash([4, 4]); cx.beginPath(); cx.arc(x, n.y, n.r * 1.9, 0, TAU); cx.stroke(); cx.setLineDash([]); }
    }
    if (espera || !naves.length) { const [x, y] = rampa(); nave(cx, espera || { color: "#E9C46A", i: 0 }, x, y, 13, 0, 0, t); }
    raf = requestAnimationFrame(cuadro);
  }
  function mover() { if (!raf && visible && W) { ultimo = performance.now(); raf = requestAnimationFrame(cuadro); } }
  function medir() { if (!caja.clientWidth) { W = 0; return; } const w = caja.clientWidth, h = caja.clientHeight; dpr = Math.min(2, devicePixelRatio || 1); if (w === W && h === H) return mover(); W = w; H = h; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); fondo(); colocar(); mover(); }
  return {
    iniciar(el, tocar) {
      caja = el; alTocar = tocar; cv = el.querySelector("canvas"); cx = cv.getContext("2d"); new ResizeObserver(medir).observe(el);
      new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting && !document.hidden; mover(); }).observe(el);
      document.addEventListener("visibilitychange", () => { visible = !document.hidden && el.clientWidth > 0; mover(); });
      cv.addEventListener("click", (e) => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, n = naves.filter((o) => o.q >= 1).map((o) => ({ o, d: Math.hypot(o.x - x, o.y - y) - Math.max(20, o.r * 1.4) })).filter((o) => o.d < 0).sort((a, c) => a.d - c.d)[0]; alTocar(n ? n.o.id : null); });
    },
    // [{ id, gan, precio, dia: 0–1, color }]; despega: true para verlas salir todas
    datos(lista, despega) {
      const antes = new Map(naves.map((n) => [n.id, n])), nuevas = lista.filter((n) => !antes.has(n.id)).length;
      let k = 0; naves = lista.map((n, i) => { const v = antes.get(n.id), salir = despega || !v; const hx = parseInt(n.color.slice(1), 16); return { ...n, i, rgba: `rgba(${hx >> 16},${(hx >> 8) & 255},${hx & 255},`, q: salir ? 0 : v.q, espera: salir ? (nuevas === 1 && !despega ? 0.7 : 0.2 + k++ * Math.min(0.25, 2.5 / lista.length)) : 0, dura: nuevas === 1 && !despega ? 2.4 : 1.5 }; });
      if (W) { colocar(); mover(); }
    },
    elegir(id) { sel = id; mover(); },
  };
})();
