"use strict";
/* Panoja — seguimiento personal del portfolio.
   Precios: data/precios/<id>.json (los descarga la Action cada día).
   Tus datos (movimientos, plan, liquidez): solo en este dispositivo (localStorage). */

const CLAVE = "panoja:v1";
const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" });
const eur0 = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" });
const pct = new Intl.NumberFormat("es-ES", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
const num = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 6, useGrouping: "always" });
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

let ACTIVOS = [];        // de config/activos.json
let PRECIOS = {};        // id -> { f: [fechas], v: [valores] }
let ESTADO = null;       // data/estado.json
let NB9 = null;          // valor de la colección de 9Bolsillos (widget)
let datos = cargar();
let rango = 0;

// ------------------------------------------------------------ utilidades

function hoy() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function sumarDias(f, n) {
  const d = new Date(f + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function fechaCorta(f) {
  const [y, m, d] = f.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: y === new Date().getFullYear() ? undefined : "2-digit" });
}
function uid() { return Math.random().toString(36).slice(2, 10); }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function signo(n, fmt = eur) { return (n > 0 ? "+" : n < 0 ? "−" : "") + fmt.format(Math.abs(n)); }
function claseSigno(n) { return n > 0.005 ? "pos" : n < -0.005 ? "neg" : ""; }
function corto(id) { const a = ACTIVOS.find((x) => x.id === id); return a ? (a.corto || a.nombre) : id; }

function cargar() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE));
    if (d && typeof d === "object") return { movimientos: [], plan: [], liquidez: 0, ...d };
  } catch (e) { /* sin almacenamiento */ }
  return { movimientos: [], plan: [], liquidez: 0 };
}
function guardar(repintar = true) {
  datos.actualizado = Date.now();
  try { localStorage.setItem(CLAVE, JSON.stringify(datos)); }
  catch (e) { alert("No se han podido guardar los datos en este dispositivo."); }
  subirPronto();
  if (repintar) pintar();
}

// ------------------------------------------------------------ nube (Supabase, con clave secreta)

let NUBE = null, nubeEstado = "", tSubir = null;
async function rpc(fn, body) {
  const r = await fetch(`${NUBE.url}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { apikey: NUBE.key, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const t = await r.text();
  if (!r.ok) {
    if (r.status === 404 || /panoja_(get|set)/.test(t)) throw new Error("falta el SQL");
    throw new Error(`${r.status} ${t.slice(0, 120)}`);
  }
  return t ? JSON.parse(t) : null;
}
function sinClave(d) { const c = { ...d }; delete c.nube; return c; }
function ponEstado(t) { nubeEstado = t; const el = $("#estado-nube"); if (el) el.innerHTML = t; }
function subirPronto() {
  if (!NUBE || !datos.nube) return;
  clearTimeout(tSubir);
  tSubir = setTimeout(subir, 800);
}
async function subir() {
  if (!NUBE || !datos.nube) return false;
  try {
    await rpc("panoja_set", { p_token: datos.nube.token, p_data: sinClave(datos) });
    ponEstado(`<span class="pos">● Sincronizado</span> <span class="muted">${new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}</span>`);
    return true;
  } catch (e) {
    ponEstado(e.message === "falta el SQL"
      ? `<span class="neg">Falta ejecutar el SQL en Supabase.</span>`
      : `<span class="neg">Sin conexión con la nube.</span> <span class="muted">Se reintentará al guardar.</span>`);
    return false;
  }
}
async function bajar() {
  if (!NUBE || !datos.nube) return;
  try {
    const d = await rpc("panoja_get", { p_token: datos.nube.token });
    if (d && (d.actualizado || 0) > (datos.actualizado || 0)) {
      datos = { movimientos: [], plan: [], liquidez: 0, ...d, nube: datos.nube };
      try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) {}
      await cargar9b();
      pintar();
    } else if (!d || (d.actualizado || 0) < (datos.actualizado || 0)) {
      await subir(); return;
    }
    ponEstado(`<span class="pos">● Sincronizado</span>`);
  } catch (e) {
    ponEstado(e.message === "falta el SQL" ? `<span class="neg">Falta ejecutar el SQL en Supabase.</span>` : `<span class="neg">Sin conexión con la nube.</span>`);
  }
}
function nuevaClave() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""); }

// ------------------------------------------------------------ precios

function idxHasta(p, f) { // último índice con fecha <= f
  let lo = 0, hi = p.f.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (p.f[m] <= f) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}
function precioEn(id, f) { const p = PRECIOS[id]; if (!p) return null; const i = idxHasta(p, f); return i < 0 ? null : p.v[i]; }
function precioDesde(id, f) { // primer precio con fecha >= f (fecha de ejecución)
  const p = PRECIOS[id]; if (!p) return null;
  const i = idxHasta(p, sumarDias(f, -1)) + 1;
  return i < p.f.length ? { fecha: p.f[i], precio: p.v[i] } : null;
}
function ultimo(id) { const p = PRECIOS[id]; if (!p || !p.f.length) return null; const n = p.f.length; return { fecha: p.f[n - 1], precio: p.v[n - 1], previo: n > 1 ? p.v[n - 2] : null }; }

// ------------------------------------------------------------ operaciones

function opsPlan() {
  const out = [], h = hoy();
  for (const r of datos.plan) {
    if (!r.desde) continue;
    let [y, m] = r.desde.split("-").map(Number);
    for (let k = 0; k < 600; k++) {
      const f = `${y}-${String(m).padStart(2, "0")}-${String(r.dia).padStart(2, "0")}`;
      if (f > h || (r.hasta && f > r.hasta)) break;
      if (f >= r.desde && !(r.omitidas || []).includes(f)) {
        const aj = (r.ajustes || {})[f];
        out.push({
          id: `plan:${r.id}:${f}`, plan: r.id, fechaPlan: f, ajustado: !!aj,
          fecha: aj ? aj.fecha : f, activo: r.activo, tipo: "compra",
          importe: aj ? aj.importe : r.importe, unidades: aj ? aj.unidades : null,
        });
      }
      if (++m > 12) { m = 1; y++; }
    }
  }
  return out;
}

function operaciones() {
  const ops = [...datos.movimientos, ...opsPlan()].map((o) => {
    let u = o.unidades, precio = null, pendiente = false;
    if (u == null || u === "") {
      const p = precioDesde(o.activo, o.fecha);
      if (p) { precio = p.precio; u = o.importe / p.precio; } else { pendiente = true; u = 0; }
    } else { u = Number(u); precio = u ? o.importe / u : null; }
    return { ...o, u, precio, pendiente };
  });
  ops.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  return ops;
}

// Estado de cartera aplicando operaciones hasta una fecha (coste medio).
function aplicar(st, o) {
  const s = st[o.activo] || (st[o.activo] = { u: 0, coste: 0, pend: 0 });
  if (o.tipo === "venta") {
    const medio = s.u > 0 ? s.coste / s.u : 0;
    const uv = Math.min(o.u, s.u);
    s.u -= uv; s.coste -= medio * uv;
  } else if (o.pendiente) {
    s.pend += o.importe; s.coste += o.importe;
  } else {
    s.u += o.u; s.coste += o.importe;
  }
}
function valorar(st, f) {
  let valor = 0, coste = 0;
  for (const [id, s] of Object.entries(st)) {
    const p = precioEn(id, f);
    valor += (p != null ? s.u * p : (s.coste - s.pend)) + s.pend;
    coste += s.coste;
  }
  return { valor, coste };
}

function cartera() {
  const ops = operaciones(), st = {};
  for (const o of ops) aplicar(st, o);
  const h = hoy();
  const filas = ACTIVOS.map((a) => {
    const s = st[a.id] || { u: 0, coste: 0, pend: 0 };
    const ul = ultimo(a.id);
    const valor = (ul ? s.u * ul.precio : 0) + s.pend;
    const cambio = ul && ul.previo != null ? s.u * (ul.precio - ul.previo) : 0;
    return { ...a, ...s, valor, ul, cambio, gan: valor - s.coste };
  });
  const valor = filas.reduce((t, x) => t + x.valor, 0);
  const coste = filas.reduce((t, x) => t + x.coste, 0);
  return { ops, filas, valor, coste, h };
}

function serie(ops) {
  if (!ops.length) return [];
  const st = {}, out = [];
  let i = 0, f = ops[0].fecha;
  const h = hoy();
  while (f <= h) {
    while (i < ops.length && ops[i].fecha <= f) aplicar(st, ops[i++]);
    out.push({ f, ...valorar(st, f) });
    f = sumarDias(f, 1);
  }
  return out;
}

// ------------------------------------------------------------ cálculos

// TIR anual (XIRR): compras = salidas de dinero, ventas y valor actual = entradas.
function tir(ops, valorFinal, fFinal) {
  const flujos = ops.map((o) => ({ f: o.fecha, v: o.tipo === "venta" ? o.importe : -o.importe }));
  if (!flujos.length || valorFinal <= 0) return null;
  flujos.push({ f: fFinal, v: valorFinal });
  const t0 = Date.parse(flujos[0].f);
  const ts = flujos.map((x) => (Date.parse(x.f) - t0) / (365.25 * 864e5));
  if (ts[ts.length - 1] < 0.08) return null; // menos de ~1 mes: no tiene sentido
  const vpn = (r) => flujos.reduce((s, x, i) => s + x.v / Math.pow(1 + r, ts[i]), 0);
  let lo = -0.99, hi = 10, flo = vpn(lo), fhi = vpn(hi);
  if (flo * fhi > 0) return null;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2, fm = vpn(mid);
    if (Math.abs(fm) < 1e-7) return mid;
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}
function anosDesde(ops) { return ops.length ? (Date.now() - Date.parse(ops[0].fecha)) / (365.25 * 864e5) : 0; }

// Escala estatal del ahorro (IRPF 2026, uniforme en territorio común)
const TRAMOS_AHORRO = [[6000, 0.19], [50000, 0.21], [200000, 0.23], [300000, 0.27], [Infinity, 0.30]];
function impuestoAhorro(base) {
  let imp = 0, prev = 0;
  for (const [hasta, tipo] of TRAMOS_AHORRO) {
    if (base <= prev) break;
    imp += (Math.min(base, hasta) - prev) * tipo; prev = hasta;
  }
  return imp;
}

// Reparte la aportación mensual para acercarse al objetivo sin vender nada.
function rebalanceo(c, vig) {
  const T = vig.reduce((t, r) => t + Number(r.importe), 0);
  if (!T) return null;
  const obj = {};
  vig.forEach((r) => { obj[r.activo] = (obj[r.activo] || 0) + Number(r.importe) / T; });
  const ids = Object.keys(obj);
  const V = Object.fromEntries(ids.map((id) => [id, (c.filas.find((x) => x.id === id) || {}).valor || 0]));
  const total = ids.reduce((t, id) => t + V[id], 0) + T;
  const falta = Object.fromEntries(ids.map((id) => [id, Math.max(0, obj[id] * total - V[id])]));
  const sumF = ids.reduce((t, id) => t + falta[id], 0);
  const sug = {};
  ids.forEach((id) => { sug[id] = sumF > 0 ? T * falta[id] / sumF : T * obj[id]; });
  // redondeo a euros manteniendo el total
  const r = {}; let acc = 0;
  ids.forEach((id, i) => { r[id] = i < ids.length - 1 ? Math.round(sug[id]) : 0; acc += r[id]; });
  r[ids[ids.length - 1]] = Math.round(T - acc);
  const plan = {};
  vig.forEach((x) => { plan[x.activo] = (plan[x.activo] || 0) + Number(x.importe); });
  return { T, ids, sug: r, plan, obj };
}

function proyectar(V0, C, R, anos) {
  const rm = Math.pow(1 + R, 1 / 12) - 1, pts = [{ m: 0, v: V0, a: V0 }];
  let v = V0, a = V0;
  for (let m = 1; m <= anos * 12; m++) { v = v * (1 + rm) + C; a += C; if (m % 3 === 0 || m === anos * 12) pts.push({ m, v, a }); }
  return pts;
}

// ------------------------------------------------------------ pintar

function pintar() {
  const c = cartera();
  pintarResumen(c);
  pintarActivos(c);
  pintarMovs(c);
  pintarAjustes();
}

function pintarResumen(c) {
  const vacio = !datos.movimientos.length && !datos.plan.length;
  $("#vacio").classList.toggle("hidden", !vacio);
  const liq = Number(datos.liquidez) || 0;
  const cartas = NB9 ? NB9.valor : 0;
  $("#total").textContent = eur.format(c.valor + liq + cartas);
  const g = c.valor - c.coste;
  $("#ganancia").className = "ganancia " + claseSigno(g);
  $("#ganancia").innerHTML = c.coste ? `${signo(g)} (${signo(g / c.coste, pct)}) <span class="muted" style="font-weight:400">· invertido ${eur0.format(c.coste)}</span>` : "";
  const cambio = c.filas.reduce((t, x) => t + x.cambio, 0);
  const partes = [];
  if (c.coste) partes.push(`Último cierre: <span class="${claseSigno(cambio)}">${signo(cambio)}</span>`);
  if (liq) partes.push(`Liquidez ${eur0.format(liq)}`);
  if (NB9) partes.push(`Cartas ${eur0.format(cartas)}`);
  $("#dia").innerHTML = partes.join(" · ");
  const t = tir(c.ops, c.valor, c.h), anos = anosDesde(c.ops);
  $("#tir").innerHTML = t != null && anos >= 0.25
    ? `Rentabilidad anualizada (TIR): <span class="${claseSigno(t)}">${signo(t, pct)}</span>${anos < 1 ? " · menos de 1 año, orientativa" : ""}`
    : "";
  pintarGrafico(serie(c.ops));

  // Reparto actual vs objetivo (sale del plan vigente)
  const h = hoy();
  const vig = datos.plan.filter((r) => !r.hasta || r.hasta >= h);
  pintarRebal(c, vig);
  pintarIrpf(c);
  pintarProy(c, vig);
  const totPlan = vig.reduce((t, r) => t + Number(r.importe), 0);
  const obj = {};
  vig.forEach((r) => { obj[r.activo] = (obj[r.activo] || 0) + Number(r.importe) / totPlan; });
  $("#reparto").innerHTML = c.valor ? c.filas.filter((x) => x.valor || obj[x.id]).map((x) => {
    const actual = x.valor / c.valor, o = obj[x.id];
    return `<div class="rep">
      <div class="rep-cab"><span>${esc(x.corto || x.nombre)}</span><span>${pct.format(actual)}${o != null ? ` <span class="muted">/ obj. ${pct.format(o)}</span>` : ""}</span></div>
      <div class="barra"><i style="width:${(actual * 100).toFixed(1)}%"></i>${o != null ? `<b style="left:calc(${(o * 100).toFixed(1)}% - 1px)"></b>` : ""}</div>
    </div>`;
  }).join("") + (totPlan ? `<p class="muted small">La rayita blanca es el objetivo según tu aportación mensual.</p>` : "")
    : `<p class="muted small">Sin datos todavía.</p>`;
}

function pintarRebal(c, vig) {
  const rb = rebalanceo(c, vig);
  $("#c-rebal").classList.toggle("hidden", !rb || !c.valor);
  if (!rb || !c.valor) return;
  const cambia = rb.ids.some((id) => Math.abs(rb.sug[id] - rb.plan[id]) >= 5);
  $("#rebal").innerHTML = rb.ids.map((id) => {
    const d = rb.sug[id] - rb.plan[id];
    return `<div class="kv"><span>${esc(corto(id))}</span><span><b>${eur0.format(rb.sug[id])}</b>${Math.abs(d) >= 5 ? ` <span class="${d > 0 ? "pos" : "neg"} small">(${d > 0 ? "+" : "−"}${eur0.format(Math.abs(d))})</span>` : ""}</span></div>`;
  }).join("") + `<p class="nota">${cambia
    ? `Reparto sugerido de tus ${eur0.format(rb.T)} del mes para acercarte al objetivo sin vender. Entre paréntesis, la diferencia con tu plan.`
    : `Vas bien: aporta según tu plan (${eur0.format(rb.T)}).`}</p>`;
}

function pintarIrpf(c) {
  const conPrecio = c.filas.filter((x) => x.coste > 0);
  if (!conPrecio.length) { $("#irpf").innerHTML = `<p class="muted small">Sin datos todavía.</p>`; return; }
  const G = conPrecio.reduce((t, x) => t + x.gan, 0);
  const imp = G > 0 ? impuestoAhorro(G) : 0;
  $("#irpf").innerHTML = conPrecio.map((x) => `<div class="kv"><span>${esc(x.corto || x.nombre)}</span><span class="${claseSigno(x.gan)}">${signo(x.gan)}</span></div>`).join("")
    + `<div class="kv fuerte"><span>Ganancia total</span><span class="${claseSigno(G)}">${signo(G)}</span></div>`
    + (G > 0
      ? `<div class="kv"><span>IRPF aprox.</span><span>${eur.format(imp)} <span class="muted small">(${pct.format(imp / G)})</span></span></div>
         <div class="kv"><span>Te quedaría</span><span><b>${eur.format(c.valor - imp)}</b></span></div>`
      : `<div class="kv"><span>IRPF</span><span>0 €</span></div><p class="nota">Las pérdidas se pueden compensar con ganancias de los 4 años siguientes.</p>`)
    + `<p class="nota">Escala del ahorro 2026 (19–30 %). No incluye otras ganancias o intereses que tengas ese año. Entre fondos puedes traspasar sin pagar: solo se tributa al vender. Hacienda usa FIFO; si vendes solo una parte, la cifra real puede variar. Es una estimación, no asesoramiento fiscal.</p>`;
}

function pintarProy(c, vig) {
  const f = $("#c-proy");
  const p = Object.assign({ r: 7, anos: 20, aport: null, infl: 2 }, datos.proy || {});
  const plan = vig.reduce((t, r) => t + Number(r.importe), 0);
  const C = p.aport != null ? p.aport : plan;
  for (const k of ["r", "anos", "infl"]) if (document.activeElement !== f.querySelector(`[name=${k}]`)) f.querySelector(`[name=${k}]`).value = p[k];
  const ia = f.querySelector("[name=aport]");
  if (document.activeElement !== ia) { ia.value = p.aport != null ? p.aport : ""; ia.placeholder = plan ? `${plan} (plan)` : "0"; }
  const anos = Math.max(1, Math.min(50, p.anos | 0));
  const pts = proyectar(c.valor, C, p.r / 100, anos);
  const fin = pts[pts.length - 1];
  const real = fin.v / Math.pow(1 + p.infl / 100, anos);
  const W = 340, H = 90, mx = fin.v || 1;
  const X = (m) => (m / (anos * 12)) * W, Y = (v) => H - 2 - (v / mx) * (H - 6);
  const pv = pts.map((q, i) => `${i ? "L" : "M"}${X(q.m).toFixed(1)},${Y(q.v).toFixed(1)}`).join("");
  const pa = pts.map((q, i) => `${i ? "L" : "M"}${X(q.m).toFixed(1)},${Y(q.a).toFixed(1)}`).join("");
  $("#proy").innerHTML = `<div class="mini"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <path d="${pv}L${W},${H}L0,${H}Z" fill="#E9C46A" opacity=".12"/><path d="${pa}" fill="none" stroke="#6E8379" stroke-width="1.5" stroke-dasharray="4 4"/>
      <path d="${pv}" fill="none" stroke="#E9C46A" stroke-width="2"/></svg></div>
    <div class="kv fuerte"><span>En ${anos} años</span><span>${eur0.format(fin.v)}</span></div>
    <div class="kv"><span>En euros de hoy</span><span>${eur0.format(real)}</span></div>
    <div class="kv"><span>Habrás aportado</span><span>${eur0.format(fin.a)}</span></div>
    <div class="kv"><span>Intereses generados</span><span class="pos">${signo(fin.v - fin.a, eur0)}</span></div>
    <p class="nota">Supone una rentabilidad constante; la real sube y baja cada año. Antes de impuestos.</p>`;
}

function pintarGrafico(s) {
  const el = $("#grafico");
  if (rango) { const desde = sumarDias(hoy(), -rango); s = s.filter((p) => p.f >= desde); }
  if (s.length < 2) { el.innerHTML = `<p class="muted small" style="padding-top:70px;text-align:center">El gráfico aparecerá cuando haya movimientos.</p>`; return; }
  const W = el.clientWidth || 340, H = el.clientHeight || 190, pad = 6;
  let mn = Infinity, mx = -Infinity;
  for (const p of s) { mn = Math.min(mn, p.valor, p.coste); mx = Math.max(mx, p.valor, p.coste); }
  if (mx === mn) { mx += 1; mn -= 1; }
  const m = (mx - mn) * 0.08; mn -= m; mx += m;
  const X = (i) => (i / (s.length - 1)) * W;
  const Y = (v) => pad + (1 - (v - mn) / (mx - mn)) * (H - 2 * pad);
  const linea = (k) => s.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p[k]).toFixed(1)}`).join("");
  const area = linea("valor") + `L${W},${H}L0,${H}Z`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="gv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9C46A" stop-opacity=".22"/><stop offset="1" stop-color="#E9C46A" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#gv)"/>
    <path d="${linea("coste")}" fill="none" stroke="#6E8379" stroke-width="1.5" stroke-dasharray="4 4"/>
    <path d="${linea("valor")}" fill="none" stroke="#E9C46A" stroke-width="2" stroke-linejoin="round"/>
    <line id="cursor" y1="0" y2="${H}" stroke="#8FA399" stroke-width="1" visibility="hidden"/>
    <circle id="punto" r="4" fill="#E9C46A" visibility="hidden"/>
  </svg><div class="tip hidden"></div>`;
  const svg = $("svg", el), tip = $(".tip", el), cur = $("#cursor", el), pt = $("#punto", el);
  const mover = (ev) => {
    const r = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(s.length - 1, Math.round(((ev.clientX - r.left) / r.width) * (s.length - 1))));
    const p = s[i], x = X(i);
    cur.setAttribute("x1", x); cur.setAttribute("x2", x); cur.setAttribute("visibility", "visible");
    pt.setAttribute("cx", x); pt.setAttribute("cy", Y(p.valor)); pt.setAttribute("visibility", "visible");
    tip.classList.remove("hidden");
    tip.innerHTML = `${fechaCorta(p.f)} · <b>${eur0.format(p.valor)}</b> <span class="muted">/ ${eur0.format(p.coste)}</span>`;
    const px = (x / W) * r.width;
    tip.style.left = Math.max(tip.offsetWidth / 2, Math.min(r.width - tip.offsetWidth / 2, px)) + "px";
  };
  const salir = () => { cur.setAttribute("visibility", "hidden"); pt.setAttribute("visibility", "hidden"); tip.classList.add("hidden"); };
  svg.addEventListener("pointerdown", mover);
  svg.addEventListener("pointermove", mover);
  svg.addEventListener("pointerleave", salir);
  svg.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") setTimeout(salir, 1500); });
}

function pintarActivos(c) {
  $("#lista-activos").innerHTML = c.filas.map((x) => {
    const pr = x.ul ? `${eur.format(x.ul.precio)} <small class="muted">${fechaCorta(x.ul.fecha)}</small>` : "sin precio";
    const gp = x.coste ? ` (${signo(x.gan / x.coste, pct)})` : "";
    return `<div class="card activo">
      <div class="cab"><div><div class="nombre">${esc(x.corto || x.nombre)}</div><div class="muted small">${esc(x.isin || (x.tipo === "cripto" ? "Kraken" : ""))}</div></div>
      <div class="valor">${eur.format(x.valor)}</div></div>
      <div class="grid">
        <div><span>Unidades</span>${num.format(x.u)}</div>
        <div><span>Precio</span>${pr}</div>
        <div><span>Invertido</span>${eur.format(x.coste)}</div>
        <div><span>Ganancia</span><em class="${claseSigno(x.gan)}">${signo(x.gan)}${gp}</em></div>
        ${(() => { const ops = c.ops.filter((o) => o.activo === x.id), t = tir(ops, x.valor, c.h); return t != null && anosDesde(ops) >= 0.25 ? `<div><span>TIR anual</span><em class="${claseSigno(t)}">${signo(t, pct)}</em></div>` : ""; })()}
        ${x.pend ? `<div><span>Pendiente de precio</span>${eur.format(x.pend)}</div>` : ""}
      </div></div>`;
  }).join("") + (NB9 ? `<div class="card activo">
      <div class="cab"><div><div class="nombre">Cartas Pokémon</div><div class="muted small">9Bolsillos · ${esc(NB9.fecha_txt || "")}</div></div>
      <div class="valor">${eur.format(NB9.valor)}</div></div>
      <div class="grid"><div><span>Último cambio</span><em class="${claseSigno(NB9.cambio)}">${signo(NB9.cambio || 0)}</em></div>
      <div><span>Último mes</span><em class="${claseSigno(NB9.mes)}">${signo(NB9.mes || 0)}</em></div></div></div>` : "");
}

function pintarMovs(c) {
  const ops = [...c.ops].reverse();
  $("#lista-movs").innerHTML = ops.length ? `<div class="card">${ops.map((o) => `
    <div class="mov">
      <div class="izq">
        <div class="t">${o.tipo === "venta" ? "Venta" : "Compra"} · ${esc(corto(o.activo))}${o.plan ? `<span class="tag">${o.ajustado ? "plan · ajustado" : "plan"}</span>` : ""}${o.pendiente ? '<span class="tag">sin precio aún</span>' : ""}</div>
        <div class="muted small">${fechaCorta(o.fecha)} · ${o.pendiente ? "—" : num.format(o.u) + " u."}${o.precio ? " a " + eur.format(o.precio) : ""}</div>
      </div>
      <div style="display:flex;align-items:center"><b>${eur.format(o.importe)}</b>${o.plan ? `<button class="pill" data-ajustar="${esc(o.id)}">Ajustar</button>` : ""}<button class="x" data-borrar="${esc(o.id)}" title="${o.plan ? "Omitir este mes" : "Borrar"}">✕</button></div>
    </div>`).join("")}</div>` : `<p class="muted small" style="text-align:center">Aún no hay movimientos.</p>`;
}

function pintarAjustes() {
  $("#lista-plan").innerHTML = datos.plan.map((r) => `
    <div class="mov"><div class="izq"><div class="t">${eur.format(r.importe)}/mes · ${esc(corto(r.activo))}</div>
    <div class="muted small">Día ${r.dia} · desde ${fechaCorta(r.desde)}${r.hasta ? " hasta " + fechaCorta(r.hasta) : ""}${(r.omitidas || []).length ? ` · ${r.omitidas.length} omitido(s)` : ""}</div></div>
    <button class="x" data-quitar-plan="${esc(r.id)}" title="Quitar">✕</button></div>`).join("");
  const on = !!(NUBE && datos.nube);
  $("#nube-on").classList.toggle("hidden", !on);
  $("#nube-off").classList.toggle("hidden", on);
  if (on && !nubeEstado) ponEstado(`<span class="muted">Conectando…</span>`); else ponEstado(nubeEstado);
  $("#nota-widget").textContent = on
    ? "Con la nube activada, el widget lee tus datos cada vez que se actualiza: no hace falta volver a copiar el código."
    : "Sin la nube, el código lleva una copia de tus datos: las aportaciones del plan se suman solas, pero si cambias algo a mano tendrás que volver a copiarlo. Activa la nube para que se actualice todo solo.";
  const f = $("#f-liquidez").liquidez;
  if (document.activeElement !== f) f.value = datos.liquidez || "";
}

// ------------------------------------------------------------ eventos

function ir(v) {
  $$(".vista").forEach((s) => s.classList.toggle("activa", s.id === "v-" + v));
  $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.ir === v));
  window.scrollTo(0, 0);
  if (v === "resumen") pintar(); // el gráfico necesita el ancho visible
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-ir],[data-r],[data-borrar],[data-quitar-plan],[data-ajustar]");
  if (!t) return;
  if (t.dataset.ajustar) abrirAjuste(t.dataset.ajustar);
  else if (t.dataset.ir) ir(t.dataset.ir);
  else if (t.dataset.r != null) {
    rango = Number(t.dataset.r);
    $$("#rangos button").forEach((b) => b.classList.toggle("on", b === t));
    pintarGrafico(serie(operaciones()));
  } else if (t.dataset.borrar) {
    const id = t.dataset.borrar;
    if (id.startsWith("plan:")) {
      const [, rid, f] = id.split(":");
      const r = datos.plan.find((x) => x.id === rid);
      if (r && confirm(`¿Omitir la aportación del ${fechaCorta(f)}? (por ejemplo, si ese mes no se hizo)`)) {
        (r.omitidas = r.omitidas || []).push(f); guardar();
      }
    } else if (confirm("¿Borrar este movimiento?")) {
      datos.movimientos = datos.movimientos.filter((m) => m.id !== id); guardar();
    }
  } else if (t.dataset.quitarPlan) {
    if (confirm("¿Quitar esta aportación del plan? Se borrarán también las compras automáticas que generó. Si solo ha cambiado el importe, mejor pon fecha 'hasta' y añade otra.")) {
      datos.plan = datos.plan.filter((r) => r.id !== t.dataset.quitarPlan); guardar();
    }
  }
});

// ---- ajustar una compra del plan con los datos reales de la orden
let AJ = null;
function abrirAjuste(id) {
  const [, rid, fPlan] = id.split(":");
  const r = datos.plan.find((x) => x.id === rid);
  if (!r) return;
  const aj = (r.ajustes || {})[fPlan];
  AJ = { r, fPlan };
  const f = $("#f-ajustar");
  $("#aj-info").textContent = `${corto(r.activo)} · aportación del plan del ${fechaCorta(fPlan)}`;
  f.fecha.value = aj ? aj.fecha : fPlan;
  f.importe.value = aj ? aj.importe : r.importe;
  f.unidades.value = aj && aj.unidades != null ? aj.unidades : "";
  $("#d-ajustar").showModal();
}
$("#d-ajustar").addEventListener("close", () => {
  const d = $("#d-ajustar"), f = $("#f-ajustar");
  if (!AJ) return;
  const { r, fPlan } = AJ; AJ = null;
  if (d.returnValue === "ok") {
    const importe = leerNum(f.importe.value);
    if (!importe || !f.fecha.value) return;
    (r.ajustes = r.ajustes || {})[fPlan] = { fecha: f.fecha.value, importe, unidades: leerNum(f.unidades.value) };
    guardar();
  } else if (d.returnValue === "reset") {
    if (r.ajustes) { delete r.ajustes[fPlan]; guardar(); }
  }
});

// ---- 9Bolsillos (widget JSON en la misma web de GitHub Pages)
function urlDe9b(txt) {
  const m = String(txt || "").match(/https?:\/\/[^\s"'`]+\/w\/[0-9a-f]{32}\.json/);
  return m ? m[0] : null;
}
async function cargar9b() {
  NB9 = null;
  const est = $("#estado-9b");
  if (!datos.nueveb) { est.textContent = ""; return; }
  try {
    const d = await getJSON(datos.nueveb);
    if (typeof d.valor !== "number") throw new Error("formato");
    const serie = Array.isArray(d.serie) ? d.serie : [];
    NB9 = { ...d, mes: serie.length > 1 ? serie[serie.length - 1] - serie[0] : 0 };
    est.textContent = `Conectado · ${eur.format(d.valor)} · ${d.fecha_txt || ""}`;
  } catch (e) {
    est.textContent = "No se ha podido leer. Si acabas de activar el widget en 9B, los datos aparecen tras su próxima actualización diaria.";
  }
}
$("#f-9b").addEventListener("submit", async (e) => {
  e.preventDefault();
  const u = urlDe9b(e.target.url.value);
  if (!u) { alert("No encuentro la dirección del widget en lo que has pegado."); return; }
  datos.nueveb = u; e.target.url.value = ""; e.target.url.blur();
  guardar(); await cargar9b(); pintar();
});
$("#b-quitar-9b").addEventListener("click", () => { delete datos.nueveb; NB9 = null; $("#estado-9b").textContent = ""; guardar(); });

// ---- proyección
$("#c-proy").addEventListener("input", (e) => {
  const k = e.target.name; if (!k) return;
  datos.proy = Object.assign({ r: 7, anos: 20, aport: null, infl: 2 }, datos.proy || {});
  const v = leerNum(e.target.value);
  if (k === "aport") datos.proy.aport = v; else if (v != null) datos.proy[k] = v;
  guardar(false);
  const h = hoy();
  pintarProy(cartera(), datos.plan.filter((r) => !r.hasta || r.hasta >= h));
});

// ---- botones de la nube
let SQL_SRC = null;
fetch("nube.sql", { cache: "no-store" }).then((r) => (r.ok ? r.text() : null)).then((t) => { SQL_SRC = t; }).catch(() => {});
function copiar(texto, ok) {
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(() => alert(ok), () => prompt("Cópialo:", texto));
  else prompt("Cópialo:", texto);
}
$("#b-sql").addEventListener("click", () => { if (SQL_SRC) copiar(SQL_SRC, "SQL copiado. Pégalo en Supabase → SQL Editor y dale a Run."); });
$("#b-nube-on").addEventListener("click", async () => {
  if (!NUBE) { alert("No se ha podido leer la configuración de la nube."); return; }
  datos.nube = { token: nuevaClave() };
  if (await subir()) { guardar(); } else { delete datos.nube; alert("No se ha podido guardar en Supabase. ¿Has ejecutado el SQL? Si sí, inténtalo de nuevo en un momento."); }
});
$("#b-clave").addEventListener("click", async () => {
  const k = ($("#i-clave").value || "").trim().toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(k)) { alert("La clave tiene 32 caracteres (números y letras a–f)."); return; }
  try {
    const d = await rpc("panoja_get", { p_token: k });
    if (!d) { alert("No hay datos con esa clave."); return; }
    if (!confirm("Se cargarán los datos de la nube y sustituirán los de este dispositivo. ¿Seguir?")) return;
    datos = { movimientos: [], plan: [], liquidez: 0, ...d, nube: { token: k } };
    $("#i-clave").value = "";
    try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) {}
    await cargar9b(); pintar(); ponEstado(`<span class="pos">● Sincronizado</span>`);
  } catch (e) { alert(e.message === "falta el SQL" ? "Falta ejecutar el SQL en Supabase." : "No se ha podido conectar con la nube."); }
});
$("#b-copiar-clave").addEventListener("click", () => { if (datos.nube) copiar(datos.nube.token, "Clave copiada."); });
$("#b-nube-off").addEventListener("click", () => {
  if (!confirm("Este dispositivo dejará de sincronizar (tus datos siguen aquí y en la nube). El widget dejará de actualizarse hasta que vuelvas a copiar su código. ¿Seguir?")) return;
  delete datos.nube; guardar();
});
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") bajar(); });

// ---- widget de Scriptable
let WIDGET_SRC = null;
fetch("widget.js", { cache: "no-store" }).then((r) => (r.ok ? r.text() : null)).then((t) => { WIDGET_SRC = t; }).catch(() => {});
function codigoWidget() {
  const base = location.origin + location.pathname.replace(/[^/]*$/, "");
  const { movimientos, plan, liquidez, nueveb } = datos;
  const D = NUBE && datos.nube
    ? { base, nube: { url: NUBE.url, key: NUBE.key, token: datos.nube.token } }
    : { base, datos: { movimientos, plan, liquidez, nueveb: nueveb || null } };
  return `// Panoja — generado ${hoy()}\nconst D = ${JSON.stringify(D)};\n\n${WIDGET_SRC}`;
}
$("#b-widget").addEventListener("click", () => {
  if (!WIDGET_SRC) { alert("Aún no se ha descargado el widget. Comprueba la conexión y vuelve a intentarlo."); return; }
  const code = codigoWidget(), ta = $("#t-widget");
  const mostrar = () => { ta.value = code; ta.classList.remove("hidden"); ta.focus(); ta.select(); alert("No se ha podido copiar solo: el código está seleccionado en el recuadro, cópialo a mano."); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(code).then(() => { ta.classList.add("hidden"); alert("Código copiado. Pégalo en Scriptable."); }, mostrar);
  } else mostrar();
});

function leerNum(v) { const n = parseFloat(String(v).replace(",", ".")); return isFinite(n) ? n : null; }

$("#f-mov").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const importe = leerNum(f.importe.value), unidades = leerNum(f.unidades.value);
  if (!importe) return;
  datos.movimientos.push({ id: uid(), fecha: f.fecha.value, activo: f.activo.value, tipo: f.tipo.value, importe, unidades });
  f.importe.value = ""; f.unidades.value = "";
  guardar();
});

$("#f-inicial").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const importe = leerNum(f.importe.value), unidades = leerNum(f.unidades.value);
  if (importe == null || !unidades) return;
  datos.movimientos.push({ id: uid(), fecha: f.fecha.value, activo: f.activo.value, tipo: "compra", importe, unidades, inicial: true });
  f.importe.value = ""; f.unidades.value = "";
  guardar();
  alert(`Añadido: ${num.format(unidades)} u. de ${corto(f.activo.value)}.`);
});

$("#f-plan").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const importe = leerNum(f.importe.value);
  if (!importe) return;
  datos.plan.push({ id: uid(), activo: f.activo.value, importe, dia: Math.min(28, Math.max(1, parseInt(f.dia.value, 10) || 1)), desde: f.desde.value, hasta: f.hasta.value || null, omitidas: [] });
  f.importe.value = ""; f.hasta.value = "";
  guardar();
});

$("#f-liquidez").addEventListener("submit", (e) => {
  e.preventDefault();
  datos.liquidez = leerNum(e.target.liquidez.value) || 0;
  e.target.liquidez.blur();
  guardar();
});

$("#b-exportar").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(sinClave(datos), null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `panoja-${hoy()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

$("#i-importar").addEventListener("change", async (e) => {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.movimientos) || !Array.isArray(d.plan)) throw new Error("formato");
    if (confirm("Esto sustituye los datos actuales por los de la copia. ¿Seguir?")) { datos = { liquidez: 0, ...d, nube: datos.nube }; guardar(); cargar9b().then(pintar); }
  } catch (err) { alert("Ese archivo no es una copia válida de Panoja."); }
});

$("#b-borrar").addEventListener("click", () => {
  if (confirm("¿Borrar todos tus movimientos, plan y liquidez de este dispositivo?") && confirm("Seguro? No se puede deshacer (salvo que tengas una copia).")) {
    datos = { movimientos: [], plan: [], liquidez: 0, nube: datos.nube }; guardar();
  }
});

let tRes;
window.addEventListener("resize", () => { clearTimeout(tRes); tRes = setTimeout(() => pintarGrafico(serie(operaciones())), 150); });

// ------------------------------------------------------------ arranque

async function getJSON(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
}

async function iniciar() {
  $$('input[type="date"]').forEach((i) => { if (i.name !== "hasta") i.value = hoy(); });
  try {
    ACTIVOS = (await getJSON("config/activos.json")).activos;
  } catch (e) {
    $("#estado-precios").textContent = "Sin conexión";
    return;
  }
  const opts = ACTIVOS.map((a) => `<option value="${esc(a.id)}">${esc(a.corto || a.nombre)}</option>`).join("");
  $$(".sel-activo").forEach((s) => (s.innerHTML = opts));
  await Promise.all(ACTIVOS.map(async (a) => {
    try {
      const d = await getJSON(`data/precios/${a.id}.json`);
      const f = Object.keys(d.historial).sort();
      PRECIOS[a.id] = { f, v: f.map((k) => d.historial[k]) };
    } catch (e) { /* sin precios para este activo */ }
  }));
  try {
    ESTADO = await getJSON("data/estado.json");
    const d = new Date(ESTADO.ejecutado);
    const fallos = Object.entries(ESTADO.activos).filter(([, v]) => !v.ok).map(([k]) => corto(k));
    $("#estado-precios").textContent = `Precios ${d.toLocaleDateString("es-ES", { day: "numeric", month: "short" })}${fallos.length ? " · fallo: " + fallos.join(", ") : ""}`;
  } catch (e) { /* opcional */ }
  try { NUBE = await getJSON("config/nube.json"); } catch (e) { NUBE = null; }
  await cargar9b();
  pintar();
  bajar();
}

iniciar();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
