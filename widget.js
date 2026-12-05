// Panoja — widget para Scriptable (iOS).
// Panoja antepone a este archivo una línea `const D = {...}` con tus datos (solo en tu móvil)
// y la dirección de la web. Los precios se descargan de la web de Panoja; las cartas, del widget de 9Bolsillos.

const ORO = new Color("#E9C46A"), FONDO = new Color("#0E1512"), TEXTO = new Color("#EEF2EF"),
  GRIS = new Color("#8FA399"), VERDE = new Color("#4CC38A"), ROJO = new Color("#F2766B");

const eur = (n, dec = 0) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: dec, minimumFractionDigits: dec, useGrouping: true }).format(n);
const signo = (n) => (n >= 0 ? "+" : "−") + eur(Math.abs(n));
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const sumarDias = (f, n) => { const d = new Date(f + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

async function J(url) { const r = new Request(url); r.timeoutInterval = 20; return await r.loadJSON(); }

// Datos: de la nube (si está activada en Panoja) o la copia incluida en el código.
// Si la nube falla, se usa la última copia buena guardada en Scriptable.
const fm = FileManager.local(), CACHE = fm.joinPath(fm.documentsDirectory(), "panoja-datos.json");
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
    if (fm.fileExists(CACHE)) D.datos = JSON.parse(fm.readString(CACHE));
  }
}
if (!D.datos) D.datos = { movimientos: [], plan: [], liquidez: 0 };

// ---- precios
const P = {};
function idxHasta(p, f) { let lo = 0, hi = p.f.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (p.f[m] <= f) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
function precioEn(id, f) { const p = P[id]; if (!p) return null; const i = idxHasta(p, f); return i < 0 ? null : p.v[i]; }
function precioDesde(id, f) { const p = P[id]; if (!p) return null; const i = idxHasta(p, sumarDias(f, -1)) + 1; return i < p.f.length ? p.v[i] : null; }

// ---- operaciones (misma lógica que la app)
function operaciones() {
  const h = hoy(), ops = [...(D.datos.movimientos || [])];
  for (const r of D.datos.plan || []) {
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
function valorEn(ops, f) {
  const st = {};
  for (const o of ops) {
    if (o.fecha > f) break;
    const s = st[o.activo] || (st[o.activo] = { u: 0, coste: 0, pend: 0 });
    if (o.tipo === "venta") { const med = s.u > 0 ? s.coste / s.u : 0, uv = Math.min(o.u, s.u); s.u -= uv; s.coste -= med * uv; }
    else if (o.pend) { s.pend += o.importe; s.coste += o.importe; }
    else { s.u += o.u; s.coste += o.importe; }
  }
  let v = 0;
  for (const [id, s] of Object.entries(st)) { const p = precioEn(id, f); v += (p != null ? s.u * p : s.coste - s.pend) + s.pend; }
  return v;
}

// ---- datos
let error = null, inv = 0, invAyer = 0, serieInv = [], cartas = null, fechaPrecios = "";
try {
  const conf = await J(D.base + "config/activos.json");
  for (const a of conf.activos) {
    try {
      const d = await J(D.base + "data/precios/" + a.id + ".json");
      const f = Object.keys(d.historial).sort();
      P[a.id] = { f, v: f.map((k) => d.historial[k]) };
    } catch (e) { /* activo sin precios */ }
  }
  const ops = operaciones(), h = hoy();
  for (let i = 30; i >= 0; i--) serieInv.push(valorEn(ops, sumarDias(h, -i)));
  inv = serieInv[serieInv.length - 1];
  // cambio del último cierre: valor de hoy con los precios previos de cada activo
  invAyer = (() => {
    const fs = Object.values(P).map((p) => p.f[p.f.length - 1]).sort();
    fechaPrecios = fs.length ? fs[0] : "";
    const prev = fechaPrecios ? sumarDias(fechaPrecios, -1) : h;
    // unidades de hoy valoradas con el precio del cierre anterior
    let v = 0; const st = {};
    for (const o of ops) { const s = st[o.activo] || (st[o.activo] = { u: 0 }); s.u += o.tipo === "venta" ? -o.u : o.u; }
    for (const [id, s] of Object.entries(st)) {
      const p = P[id]; if (!p || p.f.length < 2) continue;
      v += s.u * (p.v[p.v.length - 1] - p.v[p.v.length - 2]);
    }
    return v;
  })();
  // Saldo real de bitcoin (Kraken + Ledger) en vez del calculado con tus compras
  const cr = (D.datos.banco || {}).cripto;
  const real = cr ? Object.values(cr).filter((v) => v && typeof v.btc === "number").reduce((t, v) => t + v.btc, 0) : null;
  if (real != null && Object.values(cr).some((v) => v && typeof v.btc === "number") && P.btc) {
    let uCalc = 0; for (const o of ops) if (o.activo === "btc") uCalc += o.tipo === "venta" ? -o.u : o.u;
    const dif = real - uCalc;
    serieInv = serieInv.map((v, i) => v + dif * (precioEn("btc", sumarDias(h, i - 30)) || 0));
    inv = serieInv[serieInv.length - 1];
    const pb = P.btc; if (pb.v.length >= 2) invAyer += dif * (pb.v[pb.v.length - 1] - pb.v[pb.v.length - 2]);
  }
} catch (e) { error = "No se han podido leer los precios de Panoja."; }

if (D.datos.nueveb) {
  try { const c = await J(D.datos.nueveb); if (typeof c.valor === "number") cartas = c; } catch (e) { /* 9B aún sin datos */ }
}

const liq = Number(D.datos.liquidez) || 0;
const total = inv + liq + (cartas ? cartas.valor : 0);
const cambio = invAyer + (cartas ? cartas.cambio || 0 : 0);
const serie = serieInv.map((v, i) => {
  const cs = cartas && Array.isArray(cartas.serie) ? cartas.serie : [];
  const j = cs.length - (serieInv.length - i);
  return v + liq + (cs.length ? (j >= 0 ? cs[j] : cs[0]) : 0);
});

// ---- dibujar
const fam = config.widgetFamily || "medium";
const w = new ListWidget();
w.backgroundColor = FONDO;
w.setPadding(14, 16, 12, 16);
w.url = D.base;
w.refreshAfterDate = new Date(Date.now() + 3 * 3600 * 1000);

const t = w.addText("Panoja");
t.font = Font.boldSystemFont(12); t.textColor = ORO;
w.addSpacer(4);

if (error) {
  const e = w.addText(error); e.font = Font.systemFont(12); e.textColor = ROJO;
} else {
  const tot = w.addText(eur(total));
  tot.font = Font.boldSystemFont(fam === "small" ? 22 : 28); tot.textColor = TEXTO; tot.minimumScaleFactor = 0.6;
  const c = w.addText(signo(cambio) + " último cierre");
  c.font = Font.mediumSystemFont(11); c.textColor = cambio >= 0 ? VERDE : ROJO;

  if (fam !== "small") {
    w.addSpacer(3);
    const partes = [`Inversiones ${eur(inv)}`];
    if (cartas) partes.push(`Cartas ${eur(cartas.valor)}`);
    if (liq) partes.push(`Liquidez ${eur(liq)}`);
    const d = w.addText(partes.join(" · "));
    d.font = Font.systemFont(10); d.textColor = GRIS; d.minimumScaleFactor = 0.7; d.lineLimit = 1;
  }

  if (serie.length > 1) {
    w.addSpacer(6);
    const W = fam === "small" ? 140 : 300, H = fam === "small" ? 34 : 44;
    const dc = new DrawContext(); dc.size = new Size(W, H); dc.opaque = false; dc.respectScreenScale = true;
    const mn = Math.min(...serie), mx = Math.max(...serie), path = new Path();
    serie.forEach((v, i) => {
      const p = new Point((i * W) / (serie.length - 1), H - 3 - (mx > mn ? (v - mn) / (mx - mn) : 0.5) * (H - 6));
      i ? path.addLine(p) : path.move(p);
    });
    dc.addPath(path); dc.setStrokeColor(ORO); dc.setLineWidth(2.5); dc.strokePath();
    w.addImage(dc.getImage()).imageSize = new Size(W, H);
  }
}

w.addSpacer();
const pie = w.addText(fechaPrecios ? "Fondos a " + fechaPrecios.split("-").reverse().slice(0, 2).join("/") : "");
pie.font = Font.systemFont(9); pie.textColor = GRIS;

if (config.runsInWidget) Script.setWidget(w); else await w.presentMedium();
Script.complete();
