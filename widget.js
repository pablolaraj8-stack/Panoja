// Panoja — widget para Scriptable (iOS).
// El código que copias en Panoja (Ajustes → Widget) es un cargador pequeño: trae tus claves (const D = {...})
// y descarga en cada actualización este archivo y nucleo.js de la web. Así el widget se actualiza solo.
// Usa la misma lógica de dinero que la app (nucleo.js): meses de nómina a nómina, ahorro, saldos automáticos.

const ORO = new Color("#E9C46A"), FONDO = new Color("#0E1512"), TEXTO = new Color("#EEF2EF"),
  GRIS = new Color("#8FA399"), VERDE = new Color("#4CC38A"), ROJO = new Color("#F2766B"), AZUL = new Color("#6CA6E0");

const eurW = (n, dec = 0) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: dec, minimumFractionDigits: dec, useGrouping: true }).format(n);
const signoW = (n) => (n >= 0 ? "+" : "−") + eurW(Math.abs(n));
async function J(url) { const r = new Request(url); r.timeoutInterval = 20; return await r.loadJSON(); }

// ---- datos: de la nube (si está activada en Panoja) o la copia incluida en el código.
// Si la nube falla, se usa la última copia buena guardada en Scriptable.
const fm = FileManager.local(), CACHE = fm.joinPath(fm.documentsDirectory(), "panoja-datos.json");
let sinConexion = false;
if (D.nube) {
  try {
    const r = new Request(`${D.nube.url}/rest/v1/rpc/panoja_get`);
    r.method = "POST"; r.timeoutInterval = 20;
    r.headers = { apikey: D.nube.key, "Content-Type": "application/json" };
    r.body = JSON.stringify({ p_token: D.nube.token });
    const d = await r.loadJSON();
    if (!d || !Array.isArray(d.movimientos)) throw new Error("sin datos");
    D.datos = d;
    fm.writeString(CACHE, JSON.stringify(d));
  } catch (e) {
    sinConexion = true;
    if (fm.fileExists(CACHE)) D.datos = JSON.parse(fm.readString(CACHE));
  }
}
let datos = D.datos || { movimientos: [], plan: [], liquidez: 0 };
if (!Array.isArray(datos.movimientos)) datos.movimientos = [];

// ---- precios
const P = {};
function idxHasta(p, f) { let lo = 0, hi = p.f.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (p.f[m] <= f) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
function precioEn(id, f) { const p = P[id]; if (!p) return null; const i = idxHasta(p, f); return i < 0 ? null : p.v[i]; }
function precioDesde(id, f) { const p = P[id]; if (!p) return null; const i = idxHasta(p, sumarDias(f, -1)) + 1; return i < p.f.length ? p.v[i] : null; }

// ---- operaciones (misma lógica que la app)
function operaciones() {
  const h = hoy(), ops = [...(datos.movimientos || [])];
  for (const r of datos.plan || []) {
    if (!r.desde) continue;
    let [y, m] = r.desde.split("-").map(Number);
    for (let k = 0; k < 600; k++) {
      const f = `${y}-${String(m).padStart(2, "0")}-${String(r.dia).padStart(2, "0")}`;
      if (f > h || (r.hasta && f > r.hasta)) break;
      if (f >= r.desde && !(r.omitidas || []).includes(f)) {
        const aj = (r.ajustes || {})[f];
        ops.push({ fecha: aj ? aj.fecha : f, activo: r.activo, tipo: "compra", importe: aj ? aj.importe : r.importe, unidades: aj ? aj.unidades : null });
      }
      if (++m > 12) { m = 1; y++; }
    }
  }
  return ops.map((o) => {
    let u = o.unidades, pend = false;
    if (u == null || u === "") { const p = precioDesde(o.activo, o.fecha); if (p) u = o.importe / p; else { u = 0; pend = true; } }
    return { ...o, u: Number(u), pend };
  }).sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}
// Estado por activo hasta una fecha: unidades, coste y lo pendiente de precio
function estadoEn(ops, f) {
  const st = {};
  for (const o of ops) {
    if (o.fecha > f) break;
    const s = st[o.activo] || (st[o.activo] = { u: 0, coste: 0, pend: 0 });
    if (o.tipo === "venta") { const med = s.u > 0 ? s.coste / s.u : 0, uv = Math.min(o.u, s.u); s.u -= uv; s.coste -= med * uv; }
    else if (o.pend) { s.pend += o.importe; s.coste += o.importe; }
    else { s.u += o.u; s.coste += o.importe; }
  }
  return st;
}
// Saldo real de bitcoin (Kraken + Ledger) en vez del calculado con tus compras
function btcReal() {
  const cr = (datos.banco || {}).cripto; if (!cr) return null;
  const v = Object.values(cr).filter((x) => x && typeof x.btc === "number");
  return v.length ? v.reduce((t, x) => t + x.btc, 0) : null;
}
function valorActivos(st, f, real) {
  const out = {};
  for (const [id, s] of Object.entries(st)) {
    const p = precioEn(id, f), u = id === "btc" && real != null ? real : s.u;
    out[id] = (p != null ? u * p : s.coste - s.pend) + s.pend;
  }
  if (real != null && !st.btc && precioEn("btc", f) != null) out.btc = real * precioEn("btc", f);
  return out;
}
const suma = (o) => Object.values(o).reduce((t, v) => t + v, 0);

// ---- calcular
let error = null, porActivo = {}, inv = 0, invAyer = 0, serieInv = [], cartas = null, fechaPrecios = "", nombres = {};
try {
  const conf = await J(D.base + "config/activos.json");
  for (const a of conf.activos) {
    nombres[a.id] = a.corto || a.nombre;
    try {
      const d = await J(D.base + "data/precios/" + a.id + ".json");
      const f = Object.keys(d.historial).sort();
      P[a.id] = { f, v: f.map((k) => d.historial[k]) };
    } catch (e) { /* activo sin precios */ }
  }
  const ops = operaciones(), h = hoy(), real = btcReal();
  for (let i = 30; i >= 0; i--) { const f = sumarDias(h, -i); serieInv.push(suma(valorActivos(estadoEn(ops, f), f, real))); }
  porActivo = valorActivos(estadoEn(ops, h), h, real);
  // otros activos apuntados a mano (Trade Republic, acciones…)
  const vo = typeof valorOtros === "function" ? valorOtros() : 0;
  if (vo) { porActivo.otros = vo; nombres.otros = "Otros"; serieInv = serieInv.map((v) => v + vo); }
  inv = suma(porActivo);
  // cambio del último cierre: unidades de hoy × (último precio − el anterior)
  const fs = Object.values(P).map((p) => p.f[p.f.length - 1]).sort();
  fechaPrecios = fs.length ? fs[0] : "";
  const st = estadoEn(ops, h);
  for (const [id, p] of Object.entries(P)) {
    if (p.v.length < 2) continue;
    const u = id === "btc" && real != null ? real : (st[id] || {}).u || 0;
    invAyer += u * (p.v[p.v.length - 1] - p.v[p.v.length - 2]);
  }
} catch (e) { error = "No se han podido leer los precios de Panoja."; }

if (datos.nueveb) {
  try { const c = await J(datos.nueveb); if (typeof c.valor === "number") cartas = c; } catch (e) { /* 9B aún sin datos */ }
}

const liq = liquidez(), comun = liquidezComun(), conCartas = !!cartas && cartasSuman();
const total = inv + liq + (conCartas ? cartas.valor : 0);
const cambio = invAyer + (conCartas ? cartas.cambio || 0 : 0);
const serie = serieInv.map((v, i) => {
  const cs = cartas && Array.isArray(cartas.serie) ? cartas.serie : [];
  const j = cs.length - (serieInv.length - i);
  return v + liq + (conCartas && cs.length ? (j >= 0 ? cs[j] : cs[0]) : 0);
});

// Mes en curso (de nómina a nómina, igual que la app)
let mes = null;
try {
  const h = hoy(), ym = mesDe(h), t = totalesMes(ym), [ini, fin] = periodoMes(ym);
  const porCat = {};
  t.a.filter((x) => x.tipo === "gasto" && x.cat !== NO_CUENTA).forEach((x) => { porCat[x.cat] = (porCat[x.cat] || 0) + x.importe; });
  const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  const ultimos = t.a.filter((x) => x.cat !== NO_CUENTA && x.fecha <= h).slice(0, 4);
  const dt = Math.max(1, Math.round((Date.parse(h) - Date.parse(ini)) / 864e5) + 1), dias = Math.round((Date.parse(fin) - Date.parse(ini)) / 864e5) + 1;
  mes = { ...t, ym, ini, fin, cats, ultimos, dt, dias, hoyGas: t.a.filter((x) => x.fecha === h && x.tipo === "gasto" && x.cat !== NO_CUENTA).reduce((s, x) => s + x.importe, 0) };
} catch (e) { /* sin apuntes */ }

// ---- dibujar
const fam = config.widgetFamily || "large";
const w = new ListWidget();
w.backgroundColor = FONDO;
w.setPadding(fam === "large" ? 16 : 13, 16, 12, 16);
w.url = D.base;
w.refreshAfterDate = new Date(Date.now() + 2 * 3600 * 1000);

function txt(st, s, size, color = TEXTO, peso = "regular") {
  const t = st.addText(s);
  t.font = peso === "bold" ? Font.boldSystemFont(size) : peso === "semi" ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  t.textColor = color; t.minimumScaleFactor = 0.6; t.lineLimit = 1;
  return t;
}
function fila(st, izq, der, colorDer = TEXTO, size = 11) {
  const r = st.addStack(); r.centerAlignContent();
  txt(r, izq, size, GRIS); r.addSpacer(); txt(r, der, size, colorDer, "semi");
  return r;
}
function linea(st, W, H) {
  if (serie.length < 2) return;
  const dc = new DrawContext(); dc.size = new Size(W, H); dc.opaque = false; dc.respectScreenScale = true;
  const mn = Math.min(...serie), mx = Math.max(...serie), path = new Path();
  serie.forEach((v, i) => {
    const p = new Point((i * W) / (serie.length - 1), H - 3 - (mx > mn ? (v - mn) / (mx - mn) : 0.5) * (H - 6));
    i ? path.addLine(p) : path.move(p);
  });
  dc.addPath(path); dc.setStrokeColor(ORO); dc.setLineWidth(2.5); dc.strokePath();
  st.addImage(dc.getImage()).imageSize = new Size(W, H);
}
function barraMes(st, W) {
  // gasto + ahorro sobre lo que ha entrado este mes
  if (!mes || !mes.ing) return;
  const H = 6, dc = new DrawContext(); dc.size = new Size(W, H); dc.opaque = false; dc.respectScreenScale = true;
  const g = Math.min(1, mes.gas / mes.ing), a = Math.min(1 - g, Math.max(0, mes.aho) / mes.ing);
  const rect = (x, wd, c) => { if (wd <= 0) return; const p = new Path(); p.addRoundedRect(new Rect(x, 0, wd, H), 3, 3); dc.addPath(p); dc.setFillColor(c); dc.fillPath(); };
  rect(0, W, new Color("#24332C")); rect(0, W * g, ROJO); rect(W * g, W * a, AZUL);
  st.addImage(dc.getImage()).imageSize = new Size(W, H);
}
const corto = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const fCorta = (f) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;

const cab = w.addStack(); cab.centerAlignContent();
txt(cab, "Panoja", 12, ORO, "bold"); cab.addSpacer();
if (fam !== "small" && mes) txt(cab, `${fCorta(mes.ini)} – ${fCorta(mes.fin)}`, 10, GRIS);
w.addSpacer(3);

if (error) {
  txt(w, error, 12, ROJO).lineLimit = 3;
} else if (fam === "small") {
  txt(w, eurW(total), 22, TEXTO, "bold");
  txt(w, signoW(cambio) + " hoy", 11, cambio >= 0 ? VERDE : ROJO, "semi");
  w.addSpacer(6);
  linea(w, 130, 28);
  w.addSpacer();
  if (mes) { txt(w, `Gastado ${eurW(mes.gas)}`, 10, GRIS); txt(w, `Ahorrado ${eurW(mes.aho)}`, 10, AZUL); }
} else {
  // Patrimonio
  const top = w.addStack(); top.bottomAlignContent();
  txt(top, eurW(total), fam === "large" ? 30 : 26, TEXTO, "bold"); top.addSpacer(8);
  txt(top, signoW(cambio) + " hoy", 11, cambio >= 0 ? VERDE : ROJO, "semi"); top.addSpacer();
  w.addSpacer(4);

  if (fam === "medium") {
    const cuerpo = w.addStack(); cuerpo.topAlignContent();
    const iz = cuerpo.addStack(); iz.layoutVertically(); iz.size = new Size(150, 0);
    fila(iz, "Inversiones", eurW(inv), TEXTO, 10);
    fila(iz, "Liquidez", eurW(liq), TEXTO, 10);
    if (cartas) fila(iz, conCartas ? "Cartas" : "Cartas (aparte)", eurW(cartas.valor), conCartas ? TEXTO : GRIS, 10);
    if (comun) fila(iz, "En común (tu parte suma)", eurW(comun), GRIS, 10);
    iz.addSpacer(3); linea(iz, 150, 22);
    cuerpo.addSpacer(14);
    const de = cuerpo.addStack(); de.layoutVertically();
    if (mes) {
      txt(de, "Este mes", 10, ORO, "semi"); de.addSpacer(2);
      fila(de, "Gastado", eurW(mes.gas), ROJO, 10);
      fila(de, "Ahorrado", eurW(mes.aho), AZUL, 10);
      fila(de, "Te queda", eurW(mes.libre), mes.libre >= 0 ? VERDE : ROJO, 10);
      de.addSpacer(3); barraMes(de, 130);
    }
  } else {
    linea(w, 310, 40);
    w.addSpacer(8);
    // Reparto
    const ids = Object.keys(porActivo).filter((id) => porActivo[id] > 0.5).sort((a, b) => porActivo[b] - porActivo[a]);
    const partes = ids.map((id) => [nombres[id] || id, porActivo[id], true]).concat([["Liquidez", liq, true]])
      .concat(cartas ? [[conCartas ? "Cartas Pokémon" : "Cartas (aparte)", cartas.valor, conCartas]] : [])
      .concat(comun ? [["En común (tu parte suma)", comun, false]] : []);
    const rep = w.addStack();
    const c1 = rep.addStack(); c1.layoutVertically(); rep.addSpacer(16); const c2 = rep.addStack(); c2.layoutVertically();
    partes.forEach(([n, v, suma], i) => { const c = i < Math.ceil(partes.length / 2) ? c1 : c2; c.size = new Size(147, 0); fila(c, n, suma ? `${eurW(v)} · ${total ? Math.round((v / total) * 100) : 0}%` : eurW(v), suma ? TEXTO : GRIS, 10); c.addSpacer(1); });
    w.addSpacer(10);
    // Mes
    if (mes) {
      const m = w.addStack(); m.centerAlignContent();
      txt(m, "Este mes", 12, ORO, "bold"); m.addSpacer();
      txt(m, `día ${mes.dt} de ${mes.dias} · hoy ${eurW(mes.hoyGas)}`, 10, GRIS);
      w.addSpacer(4);
      const k = w.addStack();
      const kpi = (n, v, c) => { const s = k.addStack(); s.layoutVertically(); s.size = new Size(77, 0); txt(s, n, 9, GRIS); txt(s, eurW(v), 13, c, "bold"); };
      kpi("Ingresos", mes.ing, VERDE); kpi("Gastado", mes.gas, ROJO); kpi("Ahorrado", mes.aho, AZUL); kpi("Te queda", mes.libre, mes.libre >= 0 ? TEXTO : ROJO);
      w.addSpacer(5); barraMes(w, 310);
      if (mes.cats.length) {
        w.addSpacer(6);
        txt(w, mes.cats.slice(0, 3).map(([c, v]) => `${c} ${eurW(v)}`).join(" · "), 10, GRIS);
      }
      if (mes.ultimos.length) {
        w.addSpacer(6);
        for (const x of mes.ultimos) {
          const s = x.tipo === "ingreso" ? "+" : x.tipo === "ahorro" ? (x.retiro ? "←" : "→") : "−";
          fila(w, `${fCorta(x.fecha)}  ${corto(x.nota || x.cat, 26)}`, `${s}${eurW(x.importe, 2)}`, x.tipo === "ingreso" ? VERDE : x.tipo === "ahorro" ? AZUL : TEXTO, 10);
        }
      }
    }
  }
}

w.addSpacer();
const pie = [fechaPrecios ? "Fondos a " + fCorta(fechaPrecios) : "", sinConexion ? "sin conexión: datos guardados" : ""].filter(Boolean).join(" · ");
txt(w, pie, 8, GRIS);

if (config.runsInWidget) Script.setWidget(w);
else if (fam === "small") await w.presentSmall(); else if (fam === "medium") await w.presentMedium(); else await w.presentLarge();
Script.complete();
