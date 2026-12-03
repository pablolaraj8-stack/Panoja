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
  let neto = 0; // dinero metido menos dinero sacado (para medir rentabilidad sin aportaciones)
  while (f <= h) {
    while (i < ops.length && ops[i].fecha <= f) { const o = ops[i++]; neto += o.tipo === "venta" ? -o.importe : o.importe; aplicar(st, o); }
    out.push({ f, neto, ...valorar(st, f) });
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
  pintarObjetivos(c);
  pintarEmergencia();
  pintarCaida(c);
  pintarActivos(c);
  pintarRenta(c);
  pintarMovs(c);
  pintarPiso(c);
  pintarAjustes();
  pintarListaObjetivos();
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
  // Reparto de todo el patrimonio: cada parte en € y en % del total.
  // El objetivo (del plan) es sobre las inversiones: la rayita se coloca en su sitio equivalente del total.
  const liqR = Number(datos.liquidez) || 0, cartasR = NB9 ? NB9.valor : 0;
  const totalR = c.valor + liqR + cartasR;
  const filasR = c.filas.filter((x) => x.valor || obj[x.id]).map((x) => ({ nombre: x.corto || x.nombre, v: x.valor, o: obj[x.id], inv: true }));
  if (cartasR) filasR.push({ nombre: "Cartas Pokémon", v: cartasR, color: "#7FD1A8" });
  if (liqR) filasR.push({ nombre: "Liquidez", v: liqR, color: "#8FA399" });
  $("#reparto").innerHTML = totalR ? filasR.map((x) => {
    const parte = x.v / totalR, enInv = c.valor ? x.v / c.valor : 0;
    const marca = x.o != null ? x.o * (c.valor / totalR) : null;
    const sub = x.inv && (cartasR || liqR)
      ? `${pct.format(enInv)} de las inversiones${x.o != null ? ` · obj. ${pct.format(x.o)}` : ""}`
      : x.o != null ? `obj. ${pct.format(x.o)}` : "";
    return `<div class="rep">
      <div class="rep-cab"><span>${esc(x.nombre)}</span><span><b>${eur0.format(x.v)}</b> <span class="muted">· ${pct.format(parte)}</span></span></div>
      <div class="barra"><i style="width:${(parte * 100).toFixed(1)}%${x.color ? `;background:${x.color}` : ""}"></i>${marca != null ? `<b style="left:calc(${(marca * 100).toFixed(1)}% - 1px)"></b>` : ""}</div>
      ${sub ? `<div class="muted small" style="margin-top:3px">${sub}</div>` : ""}
    </div>`;
  }).join("") + (totPlan ? `<p class="muted small">Los % son sobre todo tu patrimonio. La rayita blanca marca dónde debería estar cada fondo según tu aportación mensual.</p>` : "")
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

// Valor de las cartas en cada fecha (historial que Panoja va guardando a partir del widget de 9B)
function cartasEn() {
  const h = datos.cartas || {}, fs = Object.keys(h).sort();
  return (f) => { if (!fs.length || f < fs[0]) return 0; let lo = 0, hi = fs.length - 1, r = 0; while (lo <= hi) { const m = (lo + hi) >> 1; if (fs[m] <= f) { r = m; lo = m + 1; } else hi = m - 1; } return h[fs[r]]; };
}
function pintarGrafico(s) {
  const el = $("#grafico");
  if (rango) { const desde = sumarDias(hoy(), -rango); s = s.filter((p) => p.f >= desde); }
  const conCartas = datos.graficoCartas !== false && Object.keys(datos.cartas || {}).length > 0;
  const cEn = cartasEn();
  s = s.map((p) => { const ca = conCartas ? cEn(p.f) : 0; return { ...p, cartas: ca, total: p.valor + ca }; });
  const hayCartas = s.some((p) => p.cartas > 0);
  $("#l-cartas").classList.toggle("hidden", !Object.keys(datos.cartas || {}).length);
  $("#l-cartas").classList.toggle("off", !conCartas);
  if (s.length < 2) { el.innerHTML = `<p class="muted small" style="padding-top:70px;text-align:center">El gráfico aparecerá cuando haya movimientos.</p>`; return; }
  const W = el.clientWidth || 340, H = el.clientHeight || 190, pad = 6;
  let mn = Infinity, mx = -Infinity;
  for (const p of s) { mn = Math.min(mn, p.valor, p.coste); mx = Math.max(mx, p.total, p.coste); }
  if (mx === mn) { mx += 1; mn -= 1; }
  const m = (mx - mn) * 0.08; mn -= m; mx += m;
  const X = (i) => (i / (s.length - 1)) * W;
  const Y = (v) => pad + (1 - (v - mn) / (mx - mn)) * (H - 2 * pad);
  const linea = (k) => s.map((p, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(p[k]).toFixed(1)}`).join("");
  const area = linea("valor") + `L${W},${H}L0,${H}Z`;
  const banda = hayCartas ? linea("total") + s.map((p, i) => `L${X(s.length - 1 - i).toFixed(1)},${Y(s[s.length - 1 - i].valor).toFixed(1)}`).join("") + "Z" : "";
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <defs><linearGradient id="gv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9C46A" stop-opacity=".22"/><stop offset="1" stop-color="#E9C46A" stop-opacity="0"/></linearGradient></defs>
    <path d="${area}" fill="url(#gv)"/>
    ${hayCartas ? `<path d="${banda}" fill="#7FD1A8" opacity=".22"/><path d="${linea("total")}" fill="none" stroke="#7FD1A8" stroke-width="1.6" stroke-linejoin="round"/>` : ""}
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
    pt.setAttribute("cx", x); pt.setAttribute("cy", Y(p.total)); pt.setAttribute("visibility", "visible");
    tip.classList.remove("hidden");
    tip.innerHTML = `${fechaCorta(p.f)} · <b>${eur0.format(p.total)}</b>` + (p.cartas ? `<br><span class="muted">inversiones ${eur0.format(p.valor)} · cartas ${eur0.format(p.cartas)}</span>` : ` <span class="muted">/ ${eur0.format(p.coste)}</span>`);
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
  if (e.target.closest("#l-cartas")) { datos.graficoCartas = datos.graficoCartas === false; guardar(false); pintarGrafico(serie(operaciones())); return; }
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
// El widget de 9B trae el valor del último mes, día a día, hasta la fecha de sus precios.
// Panoja lo va guardando para tener el historial de las cartas en el gráfico.
function guardarHistCartas(d) {
  const m = /(\d{1,2})\/(\d{1,2})/.exec(d.fecha_txt || "");
  const serie = Array.isArray(d.serie) ? d.serie : [];
  if (!serie.length) return;
  let fin;
  if (m) {
    const ahora = new Date(); let y = ahora.getFullYear();
    fin = `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (fin > hoy()) fin = `${y - 1}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  } else fin = hoy();
  const h = { ...(datos.cartas || {}) };
  let cambia = false;
  serie.forEach((v, i) => {
    const f = sumarDias(fin, i - (serie.length - 1));
    if (typeof v === "number" && h[f] !== v) { h[f] = Math.round(v * 100) / 100; cambia = true; }
  });
  if (cambia) { datos.cartas = h; guardar(false); }
}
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
    guardarHistCartas(d);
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


// ------------------------------------------------------------ Renta (FIFO)

function informeRenta(ops) {
  const lotes = {}, ventas = [];
  for (const o of ops) {
    if (o.pendiente) continue;
    const L = lotes[o.activo] || (lotes[o.activo] = []);
    if (o.tipo !== "venta") { if (o.u > 0) L.push({ u: o.u, cu: o.importe / o.u, fecha: o.fecha }); continue; }
    let quedan = o.u, adq = 0;
    while (quedan > 1e-9 && L.length) {
      const l = L[0], t = Math.min(l.u, quedan);
      adq += t * l.cu; l.u -= t; quedan -= t;
      if (l.u <= 1e-9) L.shift();
    }
    ventas.push({ fecha: o.fecha, activo: o.activo, u: o.u, transm: o.importe, adq, gan: o.importe - adq });
  }
  return ventas;
}

function pintarRenta(c) {
  const ventas = informeRenta(c.ops);
  if (!ventas.length) { $("#renta").innerHTML = `<p class="muted small">No has vendido nada: no hay ganancias que declarar por tus fondos ni por BTC.</p>`; return; }
  const porAno = {};
  ventas.forEach((v) => (porAno[v.fecha.slice(0, 4)] ||= []).push(v));
  $("#renta").innerHTML = Object.keys(porAno).sort().reverse().map((y) => {
    const vs = porAno[y], tot = vs.reduce((t, v) => t + v.gan, 0);
    return `<div class="kv fuerte" style="border-top:0;margin-top:0"><span>Renta ${y}</span><span class="${claseSigno(tot)}">${signo(tot)}</span></div>
      ${vs.map((v) => `<div class="mov"><div class="izq"><div class="t">${esc(corto(v.activo))} · ${fechaCorta(v.fecha)}</div>
        <div class="muted small">${num.format(v.u)} u. · transmisión ${eur.format(v.transm)} · adquisición ${eur.format(v.adq)}</div></div>
        <b class="${claseSigno(v.gan)}">${signo(v.gan)}</b></div>`).join("")}`;
  }).join("") + `<p class="nota">Calculado con FIFO (las primeras participaciones que compraste son las primeras que vendes), como pide Hacienda. Va en la base del ahorro. Si alguna de estas "ventas" fue en realidad un <b>traspaso</b> entre fondos, no tributa: no la declares como venta. Compara siempre con los datos fiscales que te envía tu bróker.</p>`;
}

// ------------------------------------------------------------ objetivos, emergencia, caída

function baseObjetivo(c, base) {
  const liq = Number(datos.liquidez) || 0;
  return base === "inversiones" ? c.valor : base === "liquidez" ? liq : c.valor + liq;
}
function mesesHasta(actual, meta, C, R) {
  if (actual >= meta) return 0;
  const rm = Math.pow(1 + R, 1 / 12) - 1;
  let v = actual;
  for (let m = 1; m <= 600; m++) { v = v * (1 + rm) + C; if (v >= meta) return m; }
  return null;
}
function fechaEnMeses(m) { const d = new Date(); d.setMonth(d.getMonth() + m); return d.toLocaleDateString("es-ES", { month: "long", year: "numeric" }); }
function aportacionMensual() {
  const h = hoy();
  return datos.plan.filter((r) => !r.hasta || r.hasta >= h).reduce((t, r) => t + Number(r.importe), 0);
}

function pintarObjetivos(c) {
  const obs = datos.objetivos || [];
  $("#c-objetivos").classList.toggle("hidden", !obs.length);
  const R = ((datos.proy && datos.proy.r) ?? 7) / 100, C = aportacionMensual();
  $("#objetivos").innerHTML = obs.map((o) => {
    const v = baseObjetivo(c, o.base), p = Math.min(1, v / o.importe);
    const m = o.base === "liquidez" ? null : mesesHasta(v, o.importe, C, o.base === "liquidez" ? 0 : R);
    const eta = v >= o.importe ? `<span class="pos">¡Conseguido!</span>`
      : m != null ? `Al ritmo actual: <b>${fechaEnMeses(m)}</b>` : `Te faltan ${eur0.format(o.importe - v)}`;
    return `<div class="rep"><div class="rep-cab"><span>${esc(o.nombre)}</span><span>${eur0.format(v)} <span class="muted">/ ${eur0.format(o.importe)}</span></span></div>
      <div class="barra"><i style="width:${(p * 100).toFixed(1)}%"></i></div>
      <div class="muted small" style="margin-top:4px">${pct.format(p)} · ${eta}</div></div>`;
  }).join("") + (obs.length ? `<p class="nota">La fecha estimada usa tu aportación mensual (${eur0.format(C)}) y la rentabilidad de la proyección (${pct.format(R)}).</p>` : "");
}

function pintarEmergencia() {
  const f = $("#c-emerg");
  const g = Number(datos.gastosMes) || 0, mo = Number(datos.mesesEmergencia) || 6, liq = Number(datos.liquidez) || 0;
  if (document.activeElement !== f.querySelector("[name=gastos]")) f.querySelector("[name=gastos]").value = g || "";
  if (document.activeElement !== f.querySelector("[name=meses]")) f.querySelector("[name=meses]").value = mo;
  if (!g) { $("#emerg").innerHTML = `<p class="muted small">Pon tus gastos mensuales y te digo cuántos meses te cubre tu liquidez (${eur0.format(liq)}).</p>`; return; }
  const meses = liq / g, meta = g * mo, p = Math.min(1, liq / meta);
  $("#emerg").innerHTML = `<div class="rep"><div class="rep-cab"><span>Cubres <b>${num.format(Math.floor(meses * 10) / 10)} meses</b></span><span class="muted">objetivo ${mo} meses (${eur0.format(meta)})</span></div>
    <div class="barra"><i style="width:${(p * 100).toFixed(1)}%;background:${p >= 1 ? "var(--verde)" : "var(--oro)"}"></i></div></div>
    <p class="nota">${p >= 1 ? `Tienes el colchón completo${liq > meta ? `; ${eur0.format(liq - meta)} por encima del objetivo` : ""}.` : `Te faltan ${eur0.format(meta - liq)} para llegar a ${mo} meses.`} Lo habitual es entre 3 y 6 meses de gastos, en algo que puedas sacar en el día.</p>`;
}
$("#c-emerg").addEventListener("input", (e) => {
  const v = leerNum(e.target.value);
  if (e.target.name === "gastos") datos.gastosMes = v || 0;
  if (e.target.name === "meses") datos.mesesEmergencia = v || 6;
  guardar(false); pintarEmergencia();
});

function pintarCaida(c) {
  const s = serie(c.ops);
  if (s.length < 30) { $("#caida").innerHTML = `<p class="muted small">Necesito al menos un mes de historial.</p>`; return; }
  // índice sin aportaciones: rentabilidad diaria quitando el dinero que entra o sale
  let idx = 1, max = 1, peor = 0, fPeor = null, fMax = s[0].f;
  for (let i = 1; i < s.length; i++) {
    const prev = s[i - 1], cur = s[i];
    if (prev.valor > 0) idx *= (cur.valor - (cur.neto - prev.neto)) / prev.valor;
    if (idx > max) { max = idx; fMax = cur.f; }
    const dd = idx / max - 1;
    if (dd < peor) { peor = dd; fPeor = cur.f; }
  }
  const ahora = idx / max - 1;
  $("#caida").innerHTML = `<div class="kv"><span>Ahora</span><span class="${ahora < -0.005 ? "neg" : "pos"}"><b>${ahora < -0.0005 ? signo(ahora, pct) : "En máximos"}</b></span></div>
    <div class="kv"><span>Peor caída en tu historial</span><span class="neg">${signo(peor, pct)}${fPeor ? ` <span class="muted small">(${fechaCorta(fPeor)})</span>` : ""}</span></div>
    ${ahora < -0.0005 ? `<div class="kv"><span>Último máximo</span><span>${fechaCorta(fMax)}</span></div>` : ""}
    <p class="nota">Medido sin tus aportaciones, solo lo que se mueve el mercado. Para ponerlo en contexto: en EE. UU. ha habido una caída de al menos el 10 % en 28 de los últimos 50 años, y los mercados bajistas por ciclo económico han bajado de media alrededor del 30 % (<a href="https://www.ocu.org/inversiones/invertir/acciones/articulos/2026/05/como-sobrevivir-crac-bursatil" target="_blank">OCU</a>). El índice mundial MSCI ACWI llegó a caer un 43,6 % en 2008 (<a href="https://www.revistaeyn.com/finanzas/se-evaporan-us-12-billones-de-las-bolsas-mundiales-por-las-tensiones-geopoliticas-MC6532907" target="_blank">Bloomberg vía Cinco Días</a>), y en abril de 2025 cayó casi un 20 % antes de volver a máximos (<a href="https://www.schroders.com/es-es/es/inversores-particulares/visi%C3%B3n-de-mercado/cinco-graficos-que-te-ayudaran-a-mantener-la-calma-ante-el-nerviosismo-de-los-mercados" target="_blank">Schroders</a>). Vender en plena caída convierte una pérdida temporal en definitiva.</p>`;
}

$("#f-objetivo").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, importe = leerNum(f.importe.value);
  if (!importe || !f.nombre.value.trim()) return;
  (datos.objetivos ||= []).push({ id: uid(), nombre: f.nombre.value.trim(), importe, base: f.base.value });
  f.nombre.value = ""; f.importe.value = "";
  guardar();
});
function pintarListaObjetivos() {
  $("#lista-objetivos").innerHTML = (datos.objetivos || []).map((o) => `<div class="mov"><div class="izq"><div class="t">${esc(o.nombre)}</div>
    <div class="muted small">${eur0.format(o.importe)} · ${o.base === "total" ? "inversiones + liquidez" : o.base === "inversiones" ? "solo inversiones" : "solo liquidez"}</div></div>
    <button class="x" type="button" data-quitar-obj="${esc(o.id)}">✕</button></div>`).join("");
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-quitar-obj]");
  if (t && confirm("¿Quitar este objetivo?")) { datos.objetivos = (datos.objetivos || []).filter((o) => o.id !== t.dataset.quitarObj); guardar(); }
});

// ------------------------------------------------------------ Piso: comparador
// Datos verificados el 2 de diciembre de 2026 (ver fuentes en "Todas las ayudas").
const PISO = {
  mpv: { precioMax: 425000, edadMax: 50 },                      // Mi Primera Vivienda (Orden 27/07/2026)
  ico: { precioMax: 325000, edadMax: 35, ingresosMadrid: 63000, patrimonioMax: 150000 }, // aval ICO (Madrid)
  itp: 0.06, itp2027: 0.04, itp2027PrecioMax: 450000, bonif10Max: 250000,
  ivaNueva: 0.10, ajd2027: 0.004,
};
function ajdNueva(precio) { return precio <= 120000 ? 0.004 : precio <= 180000 ? 0.005 : 0.0075; }
function cuotaHipoteca(P, i, anos) { const r = i / 12, n = anos * 12; return r ? P * r / (1 - Math.pow(1 + r, -n)) : P / n; }
function prestamoMax(cuota, i, anos) { const r = i / 12, n = anos * 12; return r ? cuota * (1 - Math.pow(1 + r, -n)) / r : cuota * n; }
function interesesAno1(P, i, anos) { const q = cuotaHipoteca(P, i, anos), r = i / 12; let s = P, t = 0; for (let k = 0; k < 12; k++) { const it = s * r; t += it; s -= q - it; } return t; }

function pisoDef() {
  return Object.assign({ precio: 250000, tipo: "usada", edad: 30, compradores: 1, brutos: 30000, netos: 1900, interes: 3.0, plazo: 30, ahorro: null, ahorroMes: null, residencia: true, primera: true, rebaja2027: false }, datos.piso || {});
}

function impuestosCompra(p) {
  const x = [], precio = p.precio, joven40 = p.rebaja2027 && p.edad < 40;
  if (p.tipo === "nueva") {
    x.push(["IVA (10 %)", precio * PISO.ivaNueva]);
    let ajd = precio * (joven40 ? PISO.ajd2027 : ajdNueva(precio)), nota = joven40 ? "AJD (0,4 %, rebaja 2027)" : `AJD (${String(ajdNueva(precio) * 100).replace(".", ",")} %)`;
    if (!joven40 && precio <= PISO.bonif10Max) { ajd *= 0.9; nota += " con bonificación del 10 %"; }
    x.push([nota, ajd]);
  } else {
    if (joven40 && precio < PISO.itp2027PrecioMax) x.push(["ITP (4 %, rebaja 2027 para menores de 40)", precio * PISO.itp2027]);
    else if (precio <= PISO.bonif10Max) x.push(["ITP (6 % con bonificación del 10 % → 5,4 %)", precio * PISO.itp * 0.9]);
    else x.push(["ITP (6 %)", precio * PISO.itp]);
  }
  return x;
}
function gastosCompra(precio) {
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  return [["Notaría (compraventa)", cl(precio * 0.003, 600, 1200)], ["Registro de la Propiedad", cl(precio * 0.0018, 300, 700)], ["Gestoría", 350], ["Tasación", 400]];
}

function escenariosPiso(p) {
  const fMPV = p.edad < 40 ? 1 : p.edad <= 45 ? 0.95 : p.edad <= 50 ? 0.9 : 0;
  const patr = (p.ahorro || 0) / p.compradores;
  const E = [
    { id: "normal", nombre: "Hipoteca normal", fin: 0.8, motivos: [] },
    { id: "mpv", nombre: "Mi Primera Vivienda", sub: "Comunidad de Madrid", fin: fMPV, motivos: [] },
    { id: "ico", nombre: "Aval ICO", sub: "Estado", fin: 1, motivos: [] },
  ];
  const m = E[1].motivos;
  if (p.edad > PISO.mpv.edadMax) m.push(`Edad máxima ${PISO.mpv.edadMax} años (salvo familias con hijos)`);
  if (p.precio > PISO.mpv.precioMax) m.push(`Precio máximo ${eur0.format(PISO.mpv.precioMax)}`);
  if (!p.residencia) m.push("Hacen falta 2 años de residencia legal continuada en la Comunidad de Madrid");
  if (!p.primera) m.push("Tiene que ser tu primera vivienda");
  const k = E[2].motivos;
  if (p.edad > PISO.ico.edadMax) k.push(`Hasta ${PISO.ico.edadMax} años al firmar (salvo familias con menores)`);
  if (p.precio > PISO.ico.precioMax) k.push(`Precio máximo en Madrid ${eur0.format(PISO.ico.precioMax)}`);
  if (p.brutos > PISO.ico.ingresosMadrid * p.compradores) k.push(`Ingresos brutos máximos ${eur0.format(PISO.ico.ingresosMadrid * p.compradores)}/año`);
  if (patr > PISO.ico.patrimonioMax) k.push(`Patrimonio máximo ${eur0.format(PISO.ico.patrimonioMax)} por comprador`);
  if (!p.primera) k.push("Tiene que ser tu primera vivienda");
  const imp = impuestosCompra(p), gas = gastosCompra(p.precio);
  const tImp = imp.reduce((t, x) => t + x[1], 0), tGas = gas.reduce((t, x) => t + x[1], 0);
  const i = p.interes / 100;
  for (const e of E) {
    e.ok = !e.motivos.length && e.fin > 0;
    e.prestamo = p.precio * e.fin;
    e.entrada = p.precio - e.prestamo;
    e.impuestos = tImp; e.gastos = tGas;
    e.aportar = e.entrada + tImp + tGas;
    e.cuota = cuotaHipoteca(e.prestamo, i, p.plazo);
    e.ratio = p.netos ? e.cuota / p.netos : null;
    e.intereses = e.cuota * p.plazo * 12 - e.prestamo;
    e.deduccion = p.edad < 30 ? Math.min(1031, 0.25 * interesesAno1(e.prestamo, i, p.plazo)) : 0;
    // precio máximo con cuota ≤ 35 % del neto
    const pm = p.netos ? prestamoMax(p.netos * 0.35, i, p.plazo) / e.fin : 0;
    e.precioMax = e.id === "mpv" ? Math.min(pm, PISO.mpv.precioMax) : e.id === "ico" ? Math.min(pm, PISO.ico.precioMax) : pm;
  }
  return { E, imp, gas };
}

function pintarPiso(c) {
  const p = pisoDef(), f = $("#f-piso");
  const ahorroAuto = Math.round(c.valor + (Number(datos.liquidez) || 0)), mesAuto = aportacionMensual();
  for (const k of ["precio", "edad", "brutos", "netos", "interes", "plazo"]) if (document.activeElement !== f[k]) f[k].value = p[k];
  f.tipo.value = p.tipo; f.compradores.value = String(p.compradores);
  if (document.activeElement !== f.ahorro) { f.ahorro.value = p.ahorro ?? ""; f.ahorro.placeholder = `${ahorroAuto} (Panoja)`; }
  if (document.activeElement !== f.ahorroMes) { f.ahorroMes.value = p.ahorroMes ?? ""; f.ahorroMes.placeholder = `${mesAuto} (plan)`; }
  f.residencia.checked = !!p.residencia; f.primera.checked = !!p.primera; f.rebaja2027.checked = !!p.rebaja2027;
  const pp = { ...p, ahorro: p.ahorro ?? ahorroAuto, ahorroMes: p.ahorroMes ?? mesAuto };
  const { E, imp, gas } = escenariosPiso(pp);
  const viable = (e) => e.ok && (e.ratio == null || e.ratio <= 0.35);
  const mejor = E.filter(viable).sort((a, b) => a.aportar - b.aportar)[0];
  $("#piso-res").innerHTML = E.map((e) => {
    const falta = Math.max(0, e.aportar - pp.ahorro);
    const meses = falta && pp.ahorroMes ? Math.ceil(falta / pp.ahorroMes) : null;
    const ratioTxt = e.ratio == null ? "" : `<span class="${e.ratio > 0.35 ? "neg" : e.ratio > 0.3 ? "" : "pos"}">${pct.format(e.ratio)} de tu sueldo neto</span>`;
    return `<div class="card esc">
      <div class="cab"><div><h3>${e.nombre}${e === mejor ? ' <span class="estado-tag vigor">menos ahorro</span>' : ""}</h3>${e.sub ? `<div class="muted small">${e.sub}</div>` : ""}</div>
        <span class="badge ${viable(e) ? "ok" : "no"}">${!e.ok ? "No cumples" : viable(e) ? "Cumples" : "Cuota alta"}</span></div>
      ${e.motivos.length ? `<ul class="motivos">${e.motivos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
      ${e.ok && !viable(e) ? `<ul class="motivos"><li>Cumples los requisitos, pero la cuota supera el 35 % de tu sueldo neto: lo normal es que el banco no la apruebe. Baja el precio (máx. ${eur0.format(e.precioMax)}), alarga el plazo o compra en pareja.</li></ul>` : ""}
      <div class="kv"><span>Financiación</span><span>${pct.format(e.fin)} · ${eur0.format(e.prestamo)}</span></div>
      <div class="kv"><span>Entrada</span><span>${eur0.format(e.entrada)}</span></div>
      <div class="kv"><span>Impuestos + gastos</span><span>${eur0.format(e.impuestos + e.gastos)}</span></div>
      <div class="kv fuerte"><span>Necesitas ahorrado</span><span>${eur0.format(e.aportar)}</span></div>
      <div class="kv"><span>${falta ? "Te faltan" : "Te sobran"}</span><span class="${falta ? "neg" : "pos"}">${eur0.format(falta || pp.ahorro - e.aportar)}${meses ? ` <span class="muted small">≈ ${meses} meses (${fechaEnMeses(meses)})</span>` : ""}</span></div>
      <div class="kv"><span>Cuota (${p.plazo} años al ${String(p.interes).replace(".", ",")} %)</span><span><b>${eur.format(e.cuota)}/mes</b></span></div>
      ${ratioTxt ? `<div class="kv"><span>Esfuerzo</span><span>${ratioTxt}</span></div>` : ""}
      <div class="kv"><span>Intereses totales</span><span>${eur0.format(e.intereses)}</span></div>
      ${e.deduccion ? `<div class="kv"><span>Deducción IRPF &lt;30 años (1.er año)</span><span class="pos">−${eur0.format(e.deduccion)}</span></div>` : ""}
      ${p.netos ? `<div class="kv"><span>Precio máx. con tu sueldo</span><span>${eur0.format(e.precioMax)}</span></div>` : ""}
      <button class="btn btn-sec" type="button" data-obj-piso="${e.id}" style="margin-top:10px">Usar como objetivo de ahorro</button>
    </div>`;
  }).join("") + `<div class="card"><h3>Desglose de impuestos y gastos</h3>
      ${imp.concat(gas).map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><span>${eur0.format(v)}</span></div>`).join("")}
      <p class="nota">Notaría, registro, gestoría y tasación son aproximados. Los gastos de la <b>hipoteca</b> (su notaría, registro, gestoría y el AJD del préstamo) los paga el banco por ley. Los bancos suelen pedir que la cuota no pase del 30–35 % de tus ingresos netos. Los dos avales públicos cubren el mismo tramo de la entrada: normalmente se usa uno u otro, pregunta en el banco. Esto es una simulación, no una oferta: cada banco decide.</p></div>`;
  pintarAyudas();
}

$("#f-piso").addEventListener("input", (e) => {
  const f = e.currentTarget, p = pisoDef();
  for (const k of ["precio", "edad", "brutos", "netos", "interes", "plazo"]) { const v = leerNum(f[k].value); if (v != null) p[k] = v; }
  p.ahorro = f.ahorro.value === "" ? null : leerNum(f.ahorro.value);
  p.ahorroMes = f.ahorroMes.value === "" ? null : leerNum(f.ahorroMes.value);
  p.tipo = f.tipo.value; p.compradores = Number(f.compradores.value) || 1;
  p.residencia = f.residencia.checked; p.primera = f.primera.checked; p.rebaja2027 = f.rebaja2027.checked;
  datos.piso = p; guardar(false); pintarPiso(cartera());
});
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-obj-piso]");
  if (!t) return;
  const c = cartera(), p = pisoDef();
  const pp = { ...p, ahorro: p.ahorro ?? Math.round(c.valor + (Number(datos.liquidez) || 0)) };
  const esc1 = escenariosPiso(pp).E.find((x) => x.id === t.dataset.objPiso);
  const nombre = `Piso · ${esc1.nombre}`;
  datos.objetivos = (datos.objetivos || []).filter((o) => !o.nombre.startsWith("Piso · "));
  datos.objetivos.push({ id: uid(), nombre, importe: Math.round(esc1.aportar), base: "total" });
  guardar(); alert(`Objetivo "${nombre}" de ${eur0.format(esc1.aportar)} añadido. Lo verás en Resumen.`);
});

const AYUDAS = [
  { t: "Mi Primera Vivienda (Comunidad de Madrid)", e: "vigor", p: [
    "La Comunidad avala la parte que el banco no suele financiar: hipoteca de hasta el <b>100 %</b> si tienes menos de 40 años, el 95 % hasta 45 y el 90 % hasta 50 (sobre el menor entre tasación y precio).",
    "Requisitos: hasta 50 años (sin límite con hijos), vivienda de como máximo <b>425.000 €</b> sin gastos, 2 años de residencia legal continuada en la Comunidad, que sea tu primera vivienda y vivir en ella al menos 5 años (si vendes antes, precio máximo = el de compra + IPC). No hay límite de ingresos: el banco valora tu solvencia.",
    "Se pide en el banco. Entidades adheridas: Abanca, Sabadell, Santander, Bankinter, CaixaBank, Cajamar, Eurocaja Rural, Ibercaja, ING, Kutxabank, Unicaja y UCI.",
  ], f: [["comunidad.madrid", "https://www.comunidad.madrid/servicios/vivienda/mi-primera-vivienda"]] },
  { t: "Aval ICO para jóvenes", e: "vigor", p: [
    "El Estado avala el 20 % del préstamo (25 % si la vivienda tiene certificado energético D o mejor), así que el banco puede financiar hasta el <b>100 %</b>. Se puede firmar hasta el <b>31 de diciembre de 2027</b>.",
    "Requisitos en Madrid: hasta 35 años al firmar, ingresos de hasta <b>63.000 € brutos/año</b> por comprador (en pareja se suman), patrimonio de hasta 150.000 €, vivienda de como máximo <b>325.000 €</b> y que sea tu primera vivienda.",
  ], f: [["BOE (prórroga 2027)", "https://www.boe.es/boe/dias/2026/07/02/pdfs/BOE-A-2026-14404.pdf"], ["Límites por provincia", "https://roams.es/actualidad/finanzas/gobierno-sube-limite-renta-avales-ico-jovenes-63000-euros-madrid-barcelona-malaga/"], ["Precio máximo", "https://www.rastreator.com/noticias/hipotecas/precio-vivienda-aval-ico"]] },
  { t: "Impuestos al comprar en Madrid", e: "vigor", p: [
    "Segunda mano: ITP del <b>6 %</b>. Si es tu vivienda habitual y vale hasta 250.000 €, tienes una <b>bonificación del 10 %</b> de la cuota (te queda en un 5,4 %), sin límite de edad ni de renta. En municipios de menos de 2.500 habitantes, los menores de 35 no pagan ITP (bonificación del 100 %).",
    "Obra nueva: IVA del 10 % + AJD del 0,4 % (hasta 120.000 €), 0,5 % (hasta 180.000 €) o 0,75 % (más), con la misma bonificación del 10 % hasta 250.000 €.",
  ], f: [["TaxDown (ITP Madrid)", "https://taxdown.es/informacion-impuestos/itp-madrid"]] },
  { t: "Rebaja anunciada para 2027 (menores de 40)", e: "prox", p: [
    "La Comunidad ha anunciado que desde el <b>1 de enero de 2027</b> el ITP de la vivienda habitual de segunda mano bajará al <b>4 %</b> para menores de 40 años, y el AJD de obra nueva al <b>0,4 %</b>. El borrador de presupuestos limita el ITP reducido a viviendas de menos de 450.000 €.",
    "Va en los presupuestos de 2027, que aún tienen que aprobarse: compruébalo antes de firmar.",
  ], f: [["Anuncio", "https://vivirediciones.es/?p=1130800"], ["Presupuestos 2027", "https://www.que.es/2026/10/28/presupuestos-madrid-2027-record/"]] },
  { t: "Deducción en la Renta por la hipoteca (menores de 30)", e: "vigor", p: [
    "En Madrid, si tienes menos de 30 años te deduces el <b>25 % de los intereses</b> de la hipoteca de tu vivienda habitual, con un máximo de <b>1.031 € al año</b>, hasta el mes antes de cumplir los 30.",
  ], f: [["Agencia Tributaria", "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/irpf-2025-deducciones-autonomicas/comunidad-madrid/pago-intereses-prestamos-adquisicion-vivienda-jovenes.html"]] },
  { t: "Si tus padres te ayudan con la entrada", e: "vigor", p: [
    "En Madrid, las donaciones de padres a hijos tienen una <b>bonificación del 99 %</b> en el impuesto de donaciones: se paga en torno al 1 % de la cuota. Si el dinero es para tu primera vivienda habitual hay además una reducción de hasta 250.000 €.",
    "Hay que hacerlo ante notario, diciendo en la escritura que el dinero es para la vivienda, y comprarla en el plazo de un año.",
  ], f: [["TaxDown (donaciones Madrid)", "https://taxdown.es/informacion-impuestos/impuesto-donaciones-madrid"], ["Consulta DG Tributos", "https://www.comunidad.madrid/sites/default/files/cte_09-24-r_0.pdf"]] },
  { t: "Pueblos pequeños de la Comunidad", e: "vigor", p: [
    "Si compras tu vivienda habitual en un municipio madrileño en riesgo de despoblación, puedes deducirte el <b>10 % del precio</b> en el IRPF, con un límite anual de 1.546 € durante diez años, además del ITP/AJD al 0 % si tienes menos de 35.",
    "El Plan Estatal de Vivienda 2026-2030 añade hasta <b>15.000 €</b> para jóvenes que compren en municipios de hasta 10.000 habitantes (depende de la convocatoria de la Comunidad).",
  ], f: [["Agencia Tributaria", "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/irpf-2025-deducciones-autonomicas/comunidad-madrid/adquisicion-vivienda-habitual-municipios-riesgo-despoblacion.html"], ["Comunidad de Madrid", "https://www.comunidad.madrid/file/414896/download"], ["Plan Estatal", "https://roams.es/actualidad/finanzas/aval-ico-hipoteca-joven-2026-10453-operaciones-prorroga-2027-pausa-conviene-entender/"]] },
  { t: "Quién paga qué y tipos de interés", e: "vigor", p: [
    "El banco paga la notaría, el registro, la gestoría y el impuesto de la hipoteca. Tú pagas los impuestos de la compra, la notaría y el registro de la compraventa, la gestoría si la usas y la tasación (unos 250–600 €).",
    "Referencia de noviembre de 2026: el Euríbor estaba en torno al 3,2–3,3 %, y las hipotecas fijas bonificadas de los grandes bancos rondaban el 2,75–2,85 % TIN. Compara siempre la TAE y lo que te piden vincular.",
  ], f: [["Comunidad de Madrid (gastos)", "https://www.comunidad.madrid/node/91483"], ["Rankia (Euríbor y fijas)", "https://www.rankia.com/blog/mejores-hipotecas/7540804-euribor-hoy-6-noviembre-2026"]] },
];
function pintarAyudas() {
  $("#ayudas").innerHTML = AYUDAS.map((a) => `<div class="ayuda"><h4>${a.t}<span class="estado-tag ${a.e}">${a.e === "vigor" ? "en vigor" : "anunciada"}</span></h4>
    ${a.p.map((x) => `<p>${x}</p>`).join("")}
    <p class="small">Fuentes: ${a.f.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n}</a>`).join(" · ")}</p></div>`).join("")
    + `<p class="nota">Revisado el 2 de diciembre de 2026. Las condiciones cambian: antes de firmar, confírmalas en el banco o en la web oficial. No es asesoramiento financiero ni fiscal.</p>`;
}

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
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then((reg) => {
      reg.update().catch(() => {});
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
    }).catch(() => {});
    // Cuando se instala una versión nueva de la app, se recarga una vez para usarla
    let recargado = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (!recargado && navigator.serviceWorker.controller) { recargado = true; location.reload(); } });
  });
}
