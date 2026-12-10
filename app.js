"use strict";
// index.html antiguo en caché sin nucleo.js: recarga una vez para coger la versión nueva
if (typeof totalesMes !== "function") {
  if (!sessionStorage.getItem("panoja:recarga")) { sessionStorage.setItem("panoja:recarga", "1"); location.reload(); }
  throw new Error("Falta nucleo.js");
}
sessionStorage.removeItem("panoja:recarga");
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

function uid() { return Math.random().toString(36).slice(2, 10); }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function signo(n, fmt = eur) { return (n > 0 ? "+" : n < 0 ? "−" : "") + fmt.format(Math.abs(n)); }
function claseSigno(n) { return n > 0.005 ? "pos" : n < -0.005 ? "neg" : ""; }
// Cada activo con su color, igual en el reparto, la lista y los movimientos
const COLOR_ACT = { "msci-world": "#E9C46A", emergentes: "#B388EB", btc: "#F7931A" };
const PALETA_ACT = ["#5BC0BE", "#E07A5F", "#9BC53D", "#5FA8D3", "#FF99C8"];
function colorAct(id) {
  if (COLOR_ACT[id]) return COLOR_ACT[id];
  let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETA_ACT[h % PALETA_ACT.length];
}
function corto(id) { const a = ACTIVOS.find((x) => x.id === id); return a ? (a.corto || a.nombre) : id; }

function migrar(d) {
  if (!Array.isArray(d.cuentas)) d.cuentas = Number(d.liquidez) ? [{ id: "liq", nombre: "Liquidez", saldo: Number(d.liquidez), tae: 0 }] : [];
  d.dinero ||= []; d.recurrentes ||= [];
  return d;
}
function cargar() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE));
    if (d && typeof d === "object") return migrar({ movimientos: [], plan: [], liquidez: 0, ...d });
  } catch (e) { /* sin almacenamiento */ }
  return { movimientos: [], plan: [], liquidez: 0 };
}
function sumaCuentas() { return (datos.cuentas || []).reduce((t, c) => t + (Number(c.saldo) || 0), 0); }
function guardar(repintar = true) {
  if (Array.isArray(datos.cuentas)) datos.liquidez = liquidez();
  datos.actualizado = Date.now();
  try { localStorage.setItem(CLAVE, JSON.stringify(datos)); }
  catch (e) { alert("No se han podido guardar los datos en este dispositivo."); }
  subirPronto();
  if (repintar) pintar();
}

// Cambios automáticos (al abrir la app): solo en este dispositivo, sin marcar la hora ni subir a la nube.
// Si marcaran la hora, la copia de este móvil parecería la más nueva y pisaría en la nube
// lo que hayan añadido el banco o Apple Pay desde la última vez.
function guardarLocal() { try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) {} }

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
      const fotos = unirFotos(d.fotos, datos.fotos);
      datos = migrar({ movimientos: [], plan: [], liquidez: 0, ...d, nube: datos.nube });
      datos.fotos = fotos;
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

// Saldo real de bitcoin que deja la Action (Kraken por API, Ledger por xpub)
function criptoReal() {
  const c = datos.banco && datos.banco.cripto; if (!c) return null;
  const fuentes = Object.entries(c).filter(([, v]) => v && typeof v.btc === "number");
  if (!fuentes.length) return null;
  return { total: fuentes.reduce((t, [, v]) => t + v.btc, 0), fuentes, fecha: fuentes.map(([, v]) => v.fecha).sort()[0], eur: c.kraken && c.kraken.eur };
}
const NOMBRE_FUENTE = { kraken: "Kraken", ledger: "Ledger" };
function cartera() {
  const ops = operaciones(), st = {};
  for (const o of ops) aplicar(st, o);
  const h = hoy(), cr = criptoReal();
  const filas = ACTIVOS.map((a) => {
    let s = st[a.id] || { u: 0, coste: 0, pend: 0 };
    if (cr && a.id === "btc") s = { ...s, uCalc: s.u, u: cr.total, real: cr };
    const ul = ultimo(a.id);
    const valor = (ul ? s.u * ul.precio : 0) + s.pend;
    const cambio = ul && ul.previo != null ? s.u * (ul.precio - ul.previo) : 0;
    return { ...a, ...s, valor, ul, cambio, gan: valor - s.coste };
  });
  for (const o of datos.otros || []) {
    const v = Number(o.valor) || 0, inv = Number(o.invertido) || 0;
    filas.push({ id: "otro:" + o.id, otro: o, nombre: o.nombre, corto: o.nombre, tipo: "otro", u: 0, coste: inv, pend: 0, valor: v, ul: null, cambio: 0, gan: v - inv });
  }
  const valor = filas.reduce((t, x) => t + x.valor, 0);
  const coste = filas.reduce((t, x) => t + x.coste, 0);
  return { ops, filas, valor, coste, h };
}

function serie(ops) {
  if (!ops.length && (datos.otros || []).length) ops = [{ fecha: (datos.otros || []).map((o) => o.fecha || hoy()).sort()[0], activo: "_", tipo: "compra", importe: 0, u: 0 }];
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
  for (const o of datos.otros || []) {
    const v = Number(o.valor) || 0, inv = Number(o.invertido) || 0, desde = o.fecha || hoy();
    for (const p of out) if (p.f >= desde) { p.valor += v; p.coste += inv; p.neto += inv; }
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

function sumTxt(id, html) { const el = document.getElementById(id); if (el) el.innerHTML = html; }
// Explicación diaria de por qué se ha movido cada activo (la escribe una tarea programada de Claude)
let EXPLICA = null;
function pintarPorque(c) {
  const e = EXPLICA, card = $("#c-porque");
  if (!e || !e.activos || !e.generado || Date.now() - Date.parse(e.generado) > 5 * 864e5) { card.classList.add("hidden"); return; }
  const filas = c.filas.filter((x) => e.activos[x.id] && (x.u > 0 || x.valor > 0)).map((x) => {
    const a = e.activos[x.id], pct = Number(a.cambio_pct) || 0;
    const tuyo = x.ul && x.ul.fecha === a.fecha ? x.cambio : null;
    return `<div class="porque-fila"><div class="rep-cab"><span class="con-punto"><i class="punto" style="background:${colorAct(x.id)}"></i><b>${esc(x.corto || x.nombre)}</b> <span class="muted small">${esc(fechaCorta(a.fecha))}</span></span>
      <span><b class="${pct >= 0 ? "pos" : "neg"}">${pct >= 0 ? "+" : "−"}${Math.abs(pct).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 2 })} %</b>${tuyo != null && Math.abs(tuyo) >= 0.5 ? ` <span class="muted small">(${signo(tuyo, eur)})</span>` : ""}</span></div>
      <p class="small" style="margin:4px 0 0">${esc(a.por_que || "")}</p></div>`;
  });
  if (!filas.length) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");
  sumTxt("sum-porque", c.filas.filter((x) => e.activos[x.id] && (x.u > 0 || x.valor > 0)).map((x) => {
    const v = Number(e.activos[x.id].cambio_pct) || 0;
    return `<span class="${v >= 0 ? "pos" : "neg"}">${v >= 0 ? "+" : "−"}${Math.abs(v).toLocaleString("es-ES", { maximumFractionDigits: 1 })} %</span>`;
  }).join(" · "));
  const fu = (e.fuentes || []).filter((f) => /^https?:\/\//.test(f.url || "")).slice(0, 5);
  $("#porque").innerHTML = (e.general ? `<p class="small" style="margin:0 0 8px">${esc(e.general)}</p>` : "") + filas.join("")
    + (fu.length ? `<details class="fuentes"><summary class="small">Fuentes (${fu.length})</summary><ul class="small">${fu.map((f) => `<li><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.titulo)}</a></li>`).join("")}</ul></details>` : "");
}
function pintar() {
  const c = cartera();
  hacerFoto(c);
  pintarResumen(c);
  { const s = serie(c.ops); pintarPatrimonio(c, s); pintarAno(c, s); }
  pintarAlertaPresu();
  pintarOtros();
  pintarPorque(c);
  pintarObjetivos(c);
  pintarEmergencia();
  pintarCaida(c);
  pintarActivos(c);
  pintarRenta(c);
  pintarMovs(c);
  pintarGastos(c);
  pintarBench(c);
  pintarMes(c);
  pintarPiso(c);
  pintarAjustes();
  pintarListaObjetivos();
  pintarAvisos();
}

function pintarResumen(c) {
  const vacio = !datos.movimientos.length && !datos.plan.length;
  $("#vacio").classList.toggle("hidden", !vacio);
  const liq = liquidez();
  const cartas = NB9 ? NB9.valor : 0, comun = liquidezComun();
  $("#total").textContent = eur.format(c.valor + liq + (cartasSuman() ? cartas : 0));
  const g = c.valor - c.coste;
  $("#ganancia").className = "ganancia " + claseSigno(g);
  $("#ganancia").innerHTML = c.coste ? `${signo(g)} (${signo(g / c.coste, pct)}) <span class="muted" style="font-weight:400">· invertido ${eur0.format(c.coste)}</span>` : "";
  const cambio = c.filas.reduce((t, x) => t + x.cambio, 0);
  const partes = [];
  if (c.coste) partes.push(`Último cierre: <span class="${claseSigno(cambio)}">${signo(cambio)}</span>`);
  if (liq) partes.push(`Liquidez ${eur0.format(liq)}`);
  if (NB9) partes.push(`Cartas ${eur0.format(cartas)}${cartasSuman() ? "" : " aparte"}`);
  if (comun) partes.push(`En común ${eur0.format(comun)} (tu parte ya suma)`);
  $("#dia").innerHTML = partes.join(" · ");
  const t = tir(c.ops, c.valor - valorOtros(), c.h), anos = anosDesde(c.ops);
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
  const liqR = liquidez(), cartasR = NB9 ? NB9.valor : 0, comunR = liquidezComun();
  const totalR = c.valor + liqR + (cartasSuman() ? cartasR : 0);
  const filasR = c.filas.filter((x) => x.valor || obj[x.id]).map((x) => ({ nombre: x.corto || x.nombre, v: x.valor, o: obj[x.id], inv: true, color: colorAct(x.id) }));
  if (cartasR && cartasSuman()) filasR.push({ nombre: "Cartas Pokémon", v: cartasR, color: "#7FD1A8" });
  if (liqR) filasR.push({ nombre: "Liquidez", v: liqR, color: "#8FA399" });
  // Aparte: se ven, pero no forman parte del total
  const aparte = [];
  if (cartasR && !cartasSuman()) aparte.push(["Cartas Pokémon", cartasR, "valor de mercado en 9B"]);
  if (comunR) aparte.push(["Ahorro en común", comunR, `tu parte (${eur0.format(comunR - liquidezAjena())}) ya está en Liquidez`]);
  $("#reparto").innerHTML = totalR ? filasR.map((x) => {
    const parte = x.v / totalR, enInv = c.valor ? x.v / c.valor : 0;
    const marca = x.o != null ? x.o * (c.valor / totalR) : null;
    const sub = x.inv && (cartasR || liqR)
      ? `${pct.format(enInv)} de las inversiones${x.o != null ? ` · obj. ${pct.format(x.o)}` : ""}`
      : x.o != null ? `obj. ${pct.format(x.o)}` : "";
    return `<div class="rep">
      <div class="rep-cab"><span class="con-punto"><i class="punto" style="background:${x.color || "#8FA399"}"></i>${esc(x.nombre)}</span><span><b>${eur0.format(x.v)}</b> <span class="muted">· ${pct.format(parte)}</span></span></div>
      <div class="barra"><i style="width:${(parte * 100).toFixed(1)}%${x.color ? `;background:${x.color}` : ""}"></i>${marca != null ? `<b style="left:calc(${(marca * 100).toFixed(1)}% - 1px)"></b>` : ""}</div>
      ${sub ? `<div class="muted small" style="margin-top:3px">${sub}</div>` : ""}
    </div>`;
  }).join("")
    + (aparte.length ? `<p class="muted small" style="margin:12px 0 4px">Aparte (no suman al total)</p>` + aparte.map(([n, v, d]) => `<div class="rep-cab" style="margin-bottom:6px"><span>${esc(n)} <span class="muted small">· ${esc(d)}</span></span><b>${eur0.format(v)}</b></div>`).join("") : "")
    + (totPlan ? `<p class="muted small">Los % son sobre todo tu patrimonio. La rayita blanca marca dónde debería estar cada fondo según tu aportación mensual.</p>` : "")
    : `<p class="muted small">Sin datos todavía.</p>`;
}

function pintarRebal(c, vig) {
  const rb = rebalanceo(c, vig);
  $("#c-rebal").classList.toggle("hidden", !rb || !c.valor);
  if (!rb || !c.valor) return;
  const cambia = rb.ids.some((id) => Math.abs(rb.sug[id] - rb.plan[id]) >= 5);
  sumTxt("sum-rebal", cambia ? "Reparte distinto este mes" : "Sigue tu plan");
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
  sumTxt("sum-irpf", G > 0 ? `IRPF ≈ ${eur0.format(imp)}` : "Sin impuestos");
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
  sumTxt("sum-proy", `${eur0.format(fin.v)} en ${anos} años`);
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
  const conCartas = cartasSuman() && datos.graficoCartas !== false && Object.keys(datos.cartas || {}).length > 0;
  const cEn = cartasEn();
  s = s.map((p) => { const ca = conCartas ? cEn(p.f) : 0; return { ...p, cartas: ca, total: p.valor + ca }; });
  const hayCartas = s.some((p) => p.cartas > 0);
  $("#l-cartas").classList.toggle("hidden", !cartasSuman() || !Object.keys(datos.cartas || {}).length);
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
  const enPlan = new Set(datos.plan.map((r) => r.activo));
  const filas = c.filas.filter((x) => !x.otro && (x.u > 1e-9 || x.pend || x.coste || enPlan.has(x.id))).map((x) => {
    const pr = x.ul ? `${eur.format(x.ul.precio)} <small class="muted">${fechaCorta(x.ul.fecha)}</small>` : "sin precio";
    const gp = x.coste ? signo(x.gan / x.coste, pct) : "";
    const ops = c.ops.filter((o) => o.activo === x.id), t = tir(ops, x.valor, c.h);
    return `<details class="fila-act"><summary><div class="con-punto"><i class="punto" style="background:${colorAct(x.id)}"></i><div><div class="t" style="font-weight:600">${esc(x.corto || x.nombre)}</div><div class="muted small">${esc(x.isin || (x.real ? x.real.fuentes.map(([k]) => NOMBRE_FUENTE[k] || k).join(" + ") : x.tipo === "cripto" ? "Kraken" : ""))}${x.ul && x.ul.fecha < sumarDias(hoy(), -1) ? ` · valor del ${esc(fechaCorta(x.ul.fecha))}` : ""}</div></div></div>
      <div class="der"><b>${eur0.format(x.valor)}</b><span class="small ${claseSigno(x.gan)}">${signo(x.gan, eur0)}${gp ? ` · ${gp}` : ""}</span></div></summary>
      <div class="grid">
        <div><span>Unidades</span>${num.format(x.u)}</div>
        ${x.real ? `<div style="grid-column:1/-1"><span>Saldo real · ${esc(fechaCorta(x.real.fecha))}</span>${x.real.fuentes.map(([k, v]) => `${NOMBRE_FUENTE[k] || esc(k)} ${num.format(v.btc)}${v.error ? ' <em class="neg">(sin actualizar)</em>' : ""}`).join(" · ")}${x.real.eur ? ` · ${eur.format(x.real.eur)} en euros en Kraken` : ""}
          ${Math.abs(x.uCalc - x.u) > Math.max(1e-8, x.u * 0.01) ? `<div class="muted small" style="margin-top:4px">Según tus compras tendrías ${num.format(x.uCalc)}. Panoja usa el saldo real; la diferencia suelen ser comisiones de retirada o recompensas.</div>` : ""}</div>` : ""}
        <div><span>Precio</span>${pr}</div>
        <div><span>Invertido</span>${eur.format(x.coste)}</div>
        <div><span>Ganancia</span><em class="${claseSigno(x.gan)}">${signo(x.gan)}</em></div>
        ${t != null && anosDesde(ops) >= 0.25 ? `<div><span>TIR anual</span><em class="${claseSigno(t)}">${signo(t, pct)}</em></div>` : ""}
        ${x.pend ? `<div><span>Pendiente de precio</span>${eur.format(x.pend)}</div>` : ""}
      </div></details>`;
  });
  for (const x of c.filas.filter((f) => f.otro)) {
    const o = x.otro, dias = diasEntre(o.act || o.fecha || hoy(), hoy());
    filas.push(`<details class="fila-act"><summary><div class="con-punto"><i class="punto" style="background:${colorAct(x.id)}"></i><div><div class="t" style="font-weight:600">${esc(x.nombre)}</div><div class="muted small">${esc(o.donde || "A mano")}</div></div></div>
      <div class="der"><b>${eur0.format(x.valor)}</b><span class="small ${claseSigno(x.gan)}">${signo(x.gan, eur0)}${x.coste ? ` · ${signo(x.gan / x.coste, pct)}` : ""}</span></div></summary>
      <div class="grid"><div><span>Invertido</span>${eur.format(x.coste)}</div><div><span>Actualizado</span>${fechaCorta(o.act || o.fecha)}${dias > 35 ? ' <em class="neg">(revísalo)</em>' : ""}</div>
      <div style="grid-column:1/-1"><button class="btn btn-sec" type="button" data-valor-otro="${esc(o.id)}">Actualizar valor</button></div></div></details>`);
  }
  if (NB9) filas.push(`<details class="fila-act"><summary><div><div class="t" style="font-weight:600">Cartas Pokémon</div><div class="muted small">9Bolsillos · ${esc(NB9.fecha_txt || "")}</div></div>
      <div class="der"><b>${eur0.format(NB9.valor)}</b><span class="small ${claseSigno(NB9.mes)}">${signo(NB9.mes || 0, eur0)} en un mes</span></div></summary>
      <div class="grid"><div><span>Último cambio</span><em class="${claseSigno(NB9.cambio)}">${signo(NB9.cambio || 0)}</em></div></div></details>`);
  $("#lista-activos").innerHTML = filas.join("") || `<p class="muted small">Aún no tienes inversiones. Empieza en Ajustes → Posición actual.</p>`;
}

let verTodosMovs = false, movAbierto = null;
function pintarMovs(c) {
  const todos = [...c.ops].reverse(), ops = verTodosMovs ? todos : todos.slice(0, 6);
  $("#lista-movs").innerHTML = ops.length ? `<div class="card">${ops.map((o) => `
    <div class="mov mov-inv${movAbierto === o.id ? " abierto" : ""}" data-mov-abrir="${esc(o.id)}">
      <span class="ico-mov" style="--c:${colorAct(o.activo)}">${o.tipo === "venta" ? "↑" : "↓"}</span>
      <div class="izq">
        <div class="t">${esc(corto(o.activo))}${o.tipo === "venta" ? '<span class="tag neg-tag">venta</span>' : ""}${o.plan ? `<span class="tag">${o.ajustado ? "plan ✓" : "plan"}</span>` : ""}${o.pendiente ? '<span class="tag">sin precio</span>' : ""}</div>
        <div class="muted small">${fechaCorta(o.fecha)}${o.pendiente ? "" : ` · ${num.format(Math.round(o.u * 100) / 100)} u.`}${o.precio ? ` a ${eur.format(o.precio)}` : ""}</div>
      </div>
      <b class="${o.tipo === "venta" ? "pos" : ""}">${o.tipo === "venta" ? "+" : ""}${eur.format(o.importe)}</b>
    </div>
    ${movAbierto === o.id ? `<div class="mov-acciones">${o.plan ? `<button class="btn btn-sec" type="button" data-ajustar="${esc(o.id)}">Ajustar a la orden</button>` : ""}<button class="btn btn-sec btn-borrar" type="button" data-borrar="${esc(o.id)}">${o.plan ? "Omitir este mes" : "Borrar"}</button></div>` : ""}`).join("")}${todos.length > 6 ? `<button class="ver-mas" type="button" data-ver-movs>${verTodosMovs ? "Ver menos" : `Ver los ${todos.length}`}</button>` : ""}</div>` : `<p class="muted small" style="text-align:center">Aún no hay movimientos.</p>`;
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
  pintarCuentas();
}

// ------------------------------------------------------------ eventos

function ir(v) {
  $$(".vista").forEach((s) => s.classList.toggle("activa", s.id === "v-" + v));
  $$(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.ir === v));
  window.scrollTo(0, 0);
  if (v === "resumen") pintar(); // el gráfico necesita el ancho visible
  if (v === "ventas") pintarVentas();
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
$("#d-ajustar")?.addEventListener("close", () => {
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
  if (cambia) { datos.cartas = h; guardarLocal(); }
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
$("#f-9b")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const u = urlDe9b(e.target.url.value);
  if (!u) { alert("No encuentro la dirección del widget en lo que has pegado."); return; }
  datos.nueveb = u; e.target.url.value = ""; e.target.url.blur();
  guardar(); await cargar9b(); pintar();
});
$("#b-quitar-9b")?.addEventListener("click", () => { delete datos.nueveb; NB9 = null; $("#estado-9b").textContent = ""; guardar(); });

// ---- proyección
$("#c-proy")?.addEventListener("input", (e) => {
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
$("#b-sql")?.addEventListener("click", () => { if (SQL_SRC) copiar(SQL_SRC, "SQL copiado. Pégalo en Supabase → SQL Editor y dale a Run."); });
$("#b-nube-on")?.addEventListener("click", async () => {
  if (!NUBE) { alert("No se ha podido leer la configuración de la nube."); return; }
  datos.nube = { token: nuevaClave() };
  if (await subir()) { guardar(); } else { delete datos.nube; alert("No se ha podido guardar en Supabase. ¿Has ejecutado el SQL? Si sí, inténtalo de nuevo en un momento."); }
});
$("#b-clave")?.addEventListener("click", async () => {
  const k = ($("#i-clave").value || "").trim().toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(k)) { alert("La clave tiene 32 caracteres (números y letras a–f)."); return; }
  try {
    const d = await rpc("panoja_get", { p_token: k });
    if (!d) { alert("No hay datos con esa clave."); return; }
    if (!confirm("Se cargarán los datos de la nube y sustituirán los de este dispositivo. ¿Seguir?")) return;
    datos = migrar({ movimientos: [], plan: [], liquidez: 0, ...d, nube: { token: k } });
    $("#i-clave").value = "";
    try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) {}
    await cargar9b(); pintar(); ponEstado(`<span class="pos">● Sincronizado</span>`);
  } catch (e) { alert(e.message === "falta el SQL" ? "Falta ejecutar el SQL en Supabase." : "No se ha podido conectar con la nube."); }
});
$("#b-copiar-clave")?.addEventListener("click", () => { if (datos.nube) copiar(datos.nube.token, "Clave copiada."); });
$("#b-nube-off")?.addEventListener("click", () => {
  if (!confirm("Este dispositivo dejará de sincronizar (tus datos siguen aquí y en la nube). El widget dejará de actualizarse hasta que vuelvas a copiar su código. ¿Seguir?")) return;
  delete datos.nube; guardar();
});
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") bajar(); });

// ---- hojas (formularios que salen desde abajo)
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-abrir]");
  if (a) { const d = document.getElementById(a.dataset.abrir); d.showModal(); const i = d.querySelector('input[name="importe"]'); if (i) setTimeout(() => i.focus(), 50); return; }
  const c = e.target.closest("[data-cerrar]");
  if (c) { c.closest("dialog").close(); return; }
  if (e.target.matches("dialog.hoja")) e.target.close(); // tocar fuera cierra
  if (e.target.closest("[data-ver-movs]")) { verTodosMovs = !verTodosMovs; pintarMovs(cartera()); }
  const mv = e.target.closest("[data-mov-abrir]");
  if (mv) { movAbierto = movAbierto === mv.dataset.movAbrir ? null : mv.dataset.movAbrir; pintarMovs(cartera()); }
});

// ---- Movimientos del banco (Open Banking con Enable Banking)
let SQL_BANCO = null, tBanco = null;
fetch("banco.sql", { cache: "no-store" }).then((r) => (r.ok ? r.text() : null)).then((t) => { SQL_BANCO = t; }).catch(() => {});
function pintarBanco() {
  const b = datos.banco || {}, el = $("#banco-estado"); if (!el) return;
  const fmt = (iso) => iso ? new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" }) : "";
  const esperando = b.estado === "esperando" && b.auth_url && b.auth_at && Date.now() - Date.parse(b.auth_at) < 12 * 60000;
  let h = "";
  if (b.estado === "conectado") {
    const quedan = b.valid_until ? Math.ceil((Date.parse(b.valid_until) - Date.now()) / 864e5) : null;
    h = `<div class="kv"><span>Estado</span><span class="pos">● ${esc(b.banco || "Banco")} conectado</span></div>
      ${b.ultima ? `<div class="kv"><span>Última lectura</span><span>${new Date(b.ultima).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></div>` : ""}
      ${quedan != null ? `<div class="kv"><span>Permiso hasta</span><span class="${quedan <= 7 ? "neg" : ""}">${fmt(b.valid_until)} (${quedan} días)</span></div>` : ""}`;
    sumTxt("sum-banco", `<span class="pos">● Conectado</span>`);
  } else if (esperando) {
    h = `<a class="btn" href="${esc(b.auth_url)}" target="_blank" rel="noopener" style="display:block;text-decoration:none">Autorizar en ${esc(b.banco || "tu banco")}</a>
      <p class="nota">Tienes unos minutos. Al terminar, el banco te devuelve a Panoja y la conexión se completa sola.</p>`;
    sumTxt("sum-banco", `<span style="color:var(--oro)">Esperando autorización</span>`);
  } else if (b.estado === "autorizado") {
    h = `<p class="small" style="color:var(--oro)">Autorizado. Terminando la conexión…</p>`;
    sumTxt("sum-banco", "Conectando…");
  } else {
    sumTxt("sum-banco", b.estado === "caducado" ? `<span class="neg">Permiso caducado</span>` : "");
  }
  if (b.error) h += `<p class="nota neg">${esc(b.error)}</p>`;
  el.innerHTML = h;
  // mientras esperamos al banco, refrescamos solos
  clearInterval(tBanco);
  if (esperando || b.estado === "autorizado") tBanco = setInterval(() => { if (document.visibilityState === "visible") bajar(); }, 4000);
}
$("#b-sql-banco")?.addEventListener("click", () => { if (SQL_BANCO) copiar(SQL_BANCO, "SQL copiado. Pégalo en Supabase → SQL Editor y dale a Run."); });
$("#b-redirect")?.addEventListener("click", () => copiar(location.origin + location.pathname.replace(/[^/]*$/, ""), "Dirección copiada."));
$("#b-comprobar-banco")?.addEventListener("click", () => bajar());

// ---- Apple Pay
let SQL_AP = null;
fetch("gastos-auto.sql", { cache: "no-store" }).then((r) => (r.ok ? r.text() : null)).then((t) => { SQL_AP = t; }).catch(() => {});
$("#b-sql-ap")?.addEventListener("click", () => { if (SQL_AP) copiar(SQL_AP, "SQL copiado. Pégalo en Supabase → SQL Editor y dale a Run."); });
$("#b-url-ap")?.addEventListener("click", () => { if (NUBE) copiar(`${NUBE.url}/rest/v1/rpc/panoja_add_gasto`, "URL copiada."); });
$("#b-key-ap")?.addEventListener("click", () => { if (NUBE) copiar(NUBE.key, "apikey copiada."); });
$("#b-clave-ap")?.addEventListener("click", () => { if (datos.nube) copiar(datos.nube.token, "Clave copiada."); else alert("Primero activa la sincronización en la nube."); });

// ---- widget de Scriptable
// El widget es un cargador pequeño: lleva tus claves y descarga nucleo.js + widget.js de la web en cada actualización.
// Así, cuando Panoja mejora el widget, no tienes que volver a copiar nada.
function codigoWidget() {
  const base = location.origin + location.pathname.replace(/[^/]*$/, "");
  const { vapid, push, nube, ...resto } = datos;
  const D = NUBE && datos.nube ? { base, nube: { url: NUBE.url, key: NUBE.key, token: datos.nube.token } } : { base, datos: resto };
  return `// Panoja — widget (se actualiza solo). Generado ${hoy()}. No compartas este código: lleva tu clave.
const D = ${JSON.stringify(D)};
const fmP = FileManager.local();
async function codigoP(n) {
  const ruta = fmP.joinPath(fmP.documentsDirectory(), "panoja-" + n);
  try {
    const r = new Request(D.base + n + "?t=" + Date.now()); r.timeoutInterval = 15;
    const t = await r.loadString();
    if (r.response.statusCode === 200 && t.length > 200) { fmP.writeString(ruta, t); return t; }
  } catch (e) {}
  return fmP.fileExists(ruta) ? fmP.readString(ruta) : "";
}
const NP = await codigoP("nucleo.js"), WP = await codigoP("widget.js");
if (!NP || !WP) { const w = new ListWidget(); w.addText("Panoja: sin conexión"); Script.setWidget(w); Script.complete(); }
else await new (Object.getPrototypeOf(async function () {}).constructor)("D", NP + "\\n" + WP)(D);
`;
}
$("#b-widget")?.addEventListener("click", () => {
  const code = codigoWidget(), ta = $("#t-widget");
  const mostrar = () => { ta.value = code; ta.classList.remove("hidden"); ta.focus(); ta.select(); alert("No se ha podido copiar solo: el código está seleccionado en el recuadro, cópialo a mano."); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(code).then(() => { ta.classList.add("hidden"); alert("Código copiado. Pégalo en Scriptable (sustituye al anterior)."); }, mostrar);
  } else mostrar();
});

function leerNum(v) { const n = parseFloat(String(v).replace(",", ".")); return isFinite(n) ? n : null; }

$("#f-mov")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const importe = leerNum(f.importe.value), unidades = leerNum(f.unidades.value);
  if (!importe) return;
  datos.movimientos.push({ id: uid(), fecha: f.fecha.value, activo: f.activo.value, tipo: f.tipo.value, importe, unidades });
  f.importe.value = ""; f.unidades.value = "";
  $("#d-mov").close();
  guardar();
});

$("#f-inicial")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const importe = leerNum(f.importe.value), unidades = leerNum(f.unidades.value);
  if (importe == null || !unidades) return;
  datos.movimientos.push({ id: uid(), fecha: f.fecha.value, activo: f.activo.value, tipo: "compra", importe, unidades, inicial: true });
  f.importe.value = ""; f.unidades.value = "";
  guardar();
  alert(`Añadido: ${num.format(unidades)} u. de ${corto(f.activo.value)}.`);
});

$("#f-plan")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const importe = leerNum(f.importe.value);
  if (!importe) return;
  datos.plan.push({ id: uid(), activo: f.activo.value, importe, dia: Math.min(28, Math.max(1, parseInt(f.dia.value, 10) || 1)), desde: f.desde.value, hasta: f.hasta.value || null, omitidas: [] });
  f.importe.value = ""; f.hasta.value = "";
  guardar();
});



$("#b-exportar")?.addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(sinClave(datos), null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `panoja-${hoy()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

$("#i-importar")?.addEventListener("change", async (e) => {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.movimientos) || !Array.isArray(d.plan)) throw new Error("formato");
    if (confirm("Esto sustituye los datos actuales por los de la copia. ¿Seguir?")) { datos = migrar({ liquidez: 0, ...d, nube: datos.nube }); guardar(); cargar9b().then(pintar); }
  } catch (err) { alert("Ese archivo no es una copia válida de Panoja."); }
});

$("#b-borrar")?.addEventListener("click", () => {
  if (confirm("¿Borrar todos tus movimientos, plan y liquidez de este dispositivo?") && confirm("Seguro? No se puede deshacer (salvo que tengas una copia).")) {
    datos = migrar({ movimientos: [], plan: [], liquidez: 0, nube: datos.nube }); guardar();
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

let rentaAno = null;
const RE_INTERES = /inter[eé]s|interest|remunera|rendimiento/i;
// Intereses cobrados en tus cuentas (movimientos del banco o apuntes con "interés" en el nombre)
function interesesAno(y) {
  return (datos.dinero || []).concat(externos())
    .filter((x) => x.fecha.startsWith(y) && sentidoDe(x) === "in" && RE_INTERES.test(`${x.comercio || ""} ${x.nota || ""}`));
}
function datosRenta(c, y) {
  const ventas = informeRenta(c.ops).filter((v) => v.fecha.startsWith(y));
  const tipoDe = (id) => (ACTIVOS.find((a) => a.id === id) || {}).tipo;
  const fondos = ventas.filter((v) => tipoDe(v.activo) !== "cripto"), cripto = ventas.filter((v) => tipoDe(v.activo) === "cripto");
  const Gf = fondos.reduce((t, v) => t + v.gan, 0), Gc = cripto.reduce((t, v) => t + v.gan, 0);
  const ints = interesesAno(y), I = ints.reduce((t, x) => t + x.importe, 0);
  // Ganancias y pérdidas se compensan entre sí; si salen negativas, compensan hasta el 25 % de los intereses
  // Ventas de objetos (cartas, relojes…): solo cuentan las ganancias, y las pérdidas de lo comprado para vender
  const Gv = (datos.ventas || []).filter((v) => v.fecha.startsWith(y)).reduce((t, v) => t + calcVenta(v).cuenta, 0);
  const baseDe = (g) => { const cp = g < 0 ? Math.min(-g, 0.25 * I) : 0; return Math.max(0, g) + I - cp; };
  const gp = Gf + Gc + Gv, comp = gp < 0 ? Math.min(-gp, 0.25 * I) : 0;
  const base = Math.max(0, gp) + I - comp, perdida = gp < 0 ? -gp - comp : 0;
  return { y, ventas, fondos, cripto, Gf, Gc, Gv, ints, I, base, baseSinVentas: baseDe(Gf + Gc), perdida, imp: impuestoAhorro(base) };
}
function pintarRenta(c) {
  const h = hoy(), yAct = Number(h.slice(0, 4));
  const anos = new Set([String(yAct), String(yAct - 1)]);
  informeRenta(c.ops).forEach((v) => anos.add(v.fecha.slice(0, 4)));
  const lista = [...anos].sort().slice(-4);
  if (!rentaAno) rentaAno = String(Number(h.slice(5, 7)) <= 6 ? yAct - 1 : yAct); // de enero a junio se declara el año pasado
  const d = datosRenta(c, rentaAno), y = Number(rentaAno);
  sumTxt("sum-renta", d.base ? `${rentaAno}: ≈ ${eur0.format(d.imp)}` : `${rentaAno}: nada que pagar`);
  const cr = criptoReal(), ulB = ultimo("btc"), kr = cr && cr.fuentes.find(([k]) => k === "kraken"), vKr = kr && ulB ? kr[1].btc * ulB.precio : 0;
  const linea = (t, cas, v) => `<div class="kv"><span>${t}<br><em class="muted small">${cas}</em></span><span class="${claseSigno(v)}">${signo(v)}</span></div>`;
  const detalle = (vs) => vs.map((v) => `<div class="mov"><div class="izq"><div class="t">${esc(corto(v.activo))} · ${fechaCorta(v.fecha)}</div>
      <div class="muted small">${num.format(v.u)} u. · transmisión ${eur.format(v.transm)} · adquisición ${eur.format(v.adq)}</div></div>
      <b class="${claseSigno(v.gan)}">${signo(v.gan)}</b></div>`).join("");
  $("#renta").innerHTML = `<div class="rangos">${lista.map((a) => `<button type="button" data-renta-ano="${a}" class="${a === rentaAno ? "on" : ""}">${a}</button>`).join("")}</div>
    <p class="muted small" style="margin:0 0 8px">La Renta ${y} se presenta de abril a junio de ${y + 1}.${y === yAct ? " Año en curso: puede cambiar." : ""}</p>
    ${linea("Venta de fondos", "Ganancias y pérdidas · casillas 0310–0316", d.Gf)}
    ${linea("Venta de bitcoin", "Monedas virtuales · casilla 1800 y siguientes", d.Gc)}
    ${linea("Intereses de cuentas", "Capital mobiliario · casilla 0027", d.I)}
    ${d.Gv || (datos.ventas || []).some((v) => v.fecha.startsWith(rentaAno)) ? linea("Ventas de cartas, relojes…", "Otros elementos patrimoniales · casilla 1624 y siguientes", d.Gv) : ""}
    <div class="kv fuerte"><span>Base del ahorro</span><span>${eur.format(d.base)}</span></div>
    <div class="kv"><span>Impuesto aprox. (19–30 %)</span><span><b>${eur.format(d.imp)}</b></span></div>
    ${d.perdida ? `<p class="nota">Te quedan <b>${eur.format(d.perdida)}</b> de pérdidas para compensar con ganancias de los 4 años siguientes (casillas 0391–0396). Declara la venta aunque pierdas, o las perderás.</p>` : ""}
    ${d.ventas.length ? `<p class="muted small" style="margin:12px 0 2px">Ventas (FIFO)</p>${detalle(d.ventas)}` : `<p class="muted small" style="margin-top:10px">No vendiste nada en ${y}: tus fondos y tu bitcoin no tributan mientras no vendas.</p>`}
    ${d.ints.length ? `<p class="muted small" style="margin:12px 0 2px">Intereses encontrados</p>` + d.ints.map((x) => `<div class="kv"><span>${fechaCorta(x.fecha)} · ${esc(x.comercio || x.nota || "")}</span><span>${eur.format(x.importe)}</span></div>`).join("") : ""}
    <p class="muted small" style="margin:14px 0 4px">Qué revisar</p>
    <ul class="pasos small">
      <li><b>Fondos (MyInvestor):</b> en el borrador suelen venir ya los reembolsos y la retención del 19 %. Compara con esta cifra y con el informe fiscal que te manda MyInvestor en enero. Un <b>traspaso</b> entre fondos no tributa: no lo declares como venta.</li>
      <li><b>Bitcoin:</b> Hacienda no lo pone en el borrador. Si vendiste a euros o cambiaste por otra cripto, mételo tú. Comprar y mover a tu Ledger no tributa.</li>
      <li><b>Intereses:</b> los de Revolut y Trade Republic (bancos extranjeros) muchas veces no salen en el borrador: súmalos tú. Busca su informe fiscal anual en cada app.</li>
      <li><b>Modelo 721</b> (cripto en el extranjero): solo si a 31 de diciembre tienes más de 50.000 € en exchanges como Kraken. Ahora tienes ${eur0.format(vKr)} ahí${vKr > 50000 ? ': <b class="neg">tendrías que presentarlo</b>' : ": no te toca"}. Lo que está en tu Ledger no cuenta.</li>
    </ul>
    <button class="btn btn-sec" type="button" data-copiar-renta style="margin-top:6px">Copiar resumen para la Renta</button>
    <p class="nota">FIFO: las primeras participaciones que compraste son las primeras que vendes, como pide Hacienda. Los intereses salen de tus movimientos con «interés» en el nombre; si falta alguno, apúntalo como ingreso con esa palabra en la nota. Casillas de la Renta 2025: Hacienda puede renumerarlas. Es una estimación, no asesoramiento fiscal.</p>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-renta-ano]");
  if (b) { rentaAno = b.dataset.rentaAno; pintarRenta(cartera()); return; }
  if (e.target.closest("[data-copiar-renta]")) {
    const d = datosRenta(cartera(), rentaAno);
    const t = [`Renta ${d.y} — datos de Panoja`,
      `Fondos (0310–0316): ${signo(d.Gf)}`, ...d.fondos.map((v) => `  · ${corto(v.activo)} ${v.fecha}: transmisión ${eur.format(v.transm)}, adquisición ${eur.format(v.adq)}`),
      `Bitcoin (1800…): ${signo(d.Gc)}`, ...d.cripto.map((v) => `  · ${v.fecha}: transmisión ${eur.format(v.transm)}, adquisición ${eur.format(v.adq)}`),
      `Intereses (0027): ${eur.format(d.I)}`,
      `Base del ahorro: ${eur.format(d.base)} · impuesto aprox. ${eur.format(d.imp)}`,
      d.perdida ? `Pérdidas a compensar en años siguientes: ${eur.format(d.perdida)}` : ""].filter(Boolean).join("\n");
    copiar(t, "Resumen copiado");
  }
});

// ------------------------------------------------------------ objetivos, emergencia, caída

function baseObjetivo(c, base) {
  const liq = liquidez();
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
  const med = mediasMensuales();
  const g = Number(datos.gastosMes) || (med ? Math.round(med.gas) : 0), mo = Number(datos.mesesEmergencia) || 6, liq = liquidez();
  const ig = f.querySelector("[name=gastos]");
  if (document.activeElement !== ig) { ig.value = Number(datos.gastosMes) || ""; ig.placeholder = med ? `${Math.round(med.gas)} (tu media)` : ""; }
  if (document.activeElement !== f.querySelector("[name=meses]")) f.querySelector("[name=meses]").value = mo;
  if (!g) { sumTxt("sum-emerg", ""); $("#emerg").innerHTML = `<p class="muted small">Pon tus gastos mensuales y te digo cuántos meses te cubre tu liquidez (${eur0.format(liq)}).</p>`; return; }
  const meses = liq / g, meta = g * mo, p = Math.min(1, liq / meta);
  sumTxt("sum-emerg", `<span class="${p >= 1 ? "pos" : ""}">${num.format(Math.floor(meses * 10) / 10)} meses</span>`);
  $("#emerg").innerHTML = `<div class="rep"><div class="rep-cab"><span>Cubres <b>${num.format(Math.floor(meses * 10) / 10)} meses</b></span><span class="muted">objetivo ${mo} meses (${eur0.format(meta)})</span></div>
    <div class="barra"><i style="width:${(p * 100).toFixed(1)}%;background:${p >= 1 ? "var(--verde)" : "var(--oro)"}"></i></div></div>
    <p class="nota">${p >= 1 ? `Tienes el colchón completo${liq > meta ? `; ${eur0.format(liq - meta)} por encima del objetivo` : ""}.` : `Te faltan ${eur0.format(meta - liq)} para llegar a ${mo} meses.`} Lo habitual es entre 3 y 6 meses de gastos, en algo que puedas sacar en el día.</p>`;
}
$("#c-emerg")?.addEventListener("input", (e) => {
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
  sumTxt("sum-caida", ahora < -0.0005 ? `<span class="neg">${signo(ahora, pct)}</span>` : "En máximos");
  $("#caida").innerHTML = `<div class="kv"><span>Ahora</span><span class="${ahora < -0.005 ? "neg" : "pos"}"><b>${ahora < -0.0005 ? signo(ahora, pct) : "En máximos"}</b></span></div>
    <div class="kv"><span>Peor caída en tu historial</span><span class="neg">${signo(peor, pct)}${fPeor ? ` <span class="muted small">(${fechaCorta(fPeor)})</span>` : ""}</span></div>
    ${ahora < -0.0005 ? `<div class="kv"><span>Último máximo</span><span>${fechaCorta(fMax)}</span></div>` : ""}
    <p class="nota">Medido sin tus aportaciones, solo lo que se mueve el mercado. Para ponerlo en contexto: en EE. UU. ha habido una caída de al menos el 10 % en 28 de los últimos 50 años, y los mercados bajistas por ciclo económico han bajado de media alrededor del 30 % (<a href="https://www.ocu.org/inversiones/invertir/acciones/articulos/2026/05/como-sobrevivir-crac-bursatil" target="_blank">OCU</a>). El índice mundial MSCI ACWI llegó a caer un 43,6 % en 2008 (<a href="https://www.revistaeyn.com/finanzas/se-evaporan-us-12-billones-de-las-bolsas-mundiales-por-las-tensiones-geopoliticas-MC6532907" target="_blank">Bloomberg vía Cinco Días</a>), y en abril de 2025 cayó casi un 20 % antes de volver a máximos (<a href="https://www.schroders.com/es-es/es/inversores-particulares/visi%C3%B3n-de-mercado/cinco-graficos-que-te-ayudaran-a-mantener-la-calma-ante-el-nerviosismo-de-los-mercados" target="_blank">Schroders</a>). Vender en plena caída convierte una pérdida temporal en definitiva.</p>`;
}

$("#f-objetivo")?.addEventListener("submit", (e) => {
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
  const ahorroAuto = Math.round(c.valor + liquidez()), mesAuto = aportacionMensual();
  for (const k of ["precio", "edad", "brutos", "netos", "interes", "plazo"]) if (document.activeElement !== f[k]) f[k].value = p[k];
  f.tipo.value = p.tipo; f.compradores.value = String(p.compradores);
  if (document.activeElement !== f.ahorro) { f.ahorro.value = p.ahorro ?? ""; f.ahorro.placeholder = `${ahorroAuto} (Panoja)`; }
  if (document.activeElement !== f.ahorroMes) { f.ahorroMes.value = p.ahorroMes ?? ""; f.ahorroMes.placeholder = `${mesAuto} (plan)`; }
  f.residencia.checked = !!p.residencia; f.primera.checked = !!p.primera; f.rebaja2027.checked = !!p.rebaja2027;
  const pp = { ...p, ahorro: p.ahorro ?? ahorroAuto, ahorroMes: p.ahorroMes ?? mesAuto };
  const medI = mediasMensuales();
  if (medI && medI.ing && !(datos.piso && datos.piso.netos)) { pp.netos = Math.round(medI.ing); if (document.activeElement !== f.netos) f.netos.value = pp.netos; }
  const { E, imp, gas } = escenariosPiso(pp);
  sumTxt("sum-piso", `${eur0.format(pp.precio)} · ${pp.tipo === "nueva" ? "obra nueva" : "segunda mano"}`);
  if (!datos.piso && !pintarPiso.abierto) { $("#c-pisodatos").open = true; pintarPiso.abierto = true; }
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

$("#f-piso")?.addEventListener("input", (e) => {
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
  const pp = { ...p, ahorro: p.ahorro ?? Math.round(c.valor + liquidez()) };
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


// ------------------------------------------------------------ cuentas y liquidez

function pintarCuentas() {
  const cs = datos.cuentas || [], auto = cuentasAuto();
  if ($("#i-cartas-suman")) $("#i-cartas-suman").checked = cartasSuman();
  const inputParte = (c) => `Tuyo: <input class="parte-comp" type="number" min="0" max="100" step="1" inputmode="numeric" value="${parteMia(c)}" data-parte="${esc(c.id)}"> % = ${eur.format(c.saldo * parteMia(c) / 100)}`;
  const btnComp = (c) => `<button type="button" class="chip-comp${esCompartida(c) ? " on" : ""}" data-compartida="${esc(c.id)}">${esCompartida(c) ? "Compartida ✓" : "Compartida"}</button>`;
  const filasAuto = auto.map((c) => `<div class="mov"><div class="izq"><div class="t">${esc(c.nombre)}<span class="tag" style="color:var(--verde)">automático</span></div>
      <div class="muted small">${esCompartida(c) ? `${inputParte(c)} · sus gastos no cuentan` : `Se actualiza solo cada mañana${c.fecha ? ` · ${esc(fechaCorta(c.fecha.slice(0, 10)))}` : ""}`}</div></div>
      <div style="display:flex;align-items:center;gap:8px">${btnComp(c)}<b>${eur.format(c.saldo)}</b></div></div>`).join("");
  $("#lista-cuentas").innerHTML = filasAuto + cs.map((c) => { const sust = cuentaSustituida(c, auto);
    return `<div class="mov"${sust ? ' style="opacity:.45"' : ""}><div class="izq"><div class="t">${esc(c.nombre)}</div>
      <div class="muted small">${sust ? "No se suma: la sustituye el saldo automático" : esCompartida(c) ? inputParte(c) : Number(c.tae) ? `${String(c.tae).replace(".", ",")} % TAE · ≈ ${eur.format(c.saldo * c.tae / 100 / 12)}/mes` : "sin intereses"}</div></div>
      <div style="display:flex;align-items:center">${sust ? "" : btnComp(c)}<input class="cuenta-saldo" type="number" step="0.01" inputmode="decimal" value="${c.saldo}" data-saldo="${esc(c.id)}"> <span class="muted" style="margin-left:4px">€</span>
      <button class="x" type="button" data-quitar-cuenta="${esc(c.id)}">✕</button></div></div>`; }).join("");
  const anual = cs.filter((c) => !cuentaSustituida(c, auto)).reduce((t, c) => t + (Number(c.saldo) || 0) * (Number(c.tae) || 0) / 100, 0);
  const comun = liquidezComun();
  $("#intereses").innerHTML = cs.length || auto.length ? `Tuya: <b>${eur.format(liquidez())}</b>${comun ? ` (incluye tu parte de lo común) · de tu pareja: ${eur.format(liquidezAjena())}` : ""}${anual ? ` · intereses ≈ ${eur.format(anual)}/año (te retienen un 19 % y van a la base del ahorro de la Renta)` : ""}` : "";
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-compartida]"); if (!b) return;
  e.preventDefault();
  const id = b.dataset.compartida, l = new Set(datos.cuentasCompartidas || []);
  l.has(id) ? l.delete(id) : l.add(id);
  datos.cuentasCompartidas = [...l];
  guardar();
});
document.addEventListener("change", (e) => {
  const i = e.target.closest("[data-parte]"); if (!i) return;
  const v = Math.max(0, Math.min(100, Math.round(Number(i.value))));
  datos.partesCompartidas = { ...(datos.partesCompartidas || {}), [i.dataset.parte]: Number.isFinite(v) ? v : 50 };
  guardar();
});
$("#i-cartas-suman")?.addEventListener("change", (e) => { datos.cartasSuman = e.target.checked; guardar(); });
$("#f-cuenta")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, saldo = leerNum(f.saldo.value);
  if (saldo == null || !f.nombre.value.trim()) return;
  datos.cuentas.push({ id: uid(), nombre: f.nombre.value.trim(), saldo, tae: leerNum(f.tae.value) || 0 });
  f.nombre.value = ""; f.saldo.value = ""; f.tae.value = "";
  guardar();
});
document.addEventListener("change", (e) => {
  const t = e.target.closest("[data-saldo]");
  if (!t) return;
  const c = datos.cuentas.find((x) => x.id === t.dataset.saldo);
  if (c) { c.saldo = leerNum(t.value) || 0; c.revisado = hoy(); guardar(); }
});
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-quitar-cuenta]");
  if (t && confirm("¿Quitar esta cuenta?")) { datos.cuentas = datos.cuentas.filter((c) => c.id !== t.dataset.quitarCuenta); guardar(); }
});

// ------------------------------------------------------------ gastos e ingresos

const NOMBRE_TIPO = { gasto: "Gastos", ingreso: "Ingresos", ahorro: "Ahorro" };
const PALETA = ["#E07A5F", "#3D9970", "#C9A227", "#6C8EBF", "#D16BA5", "#8E7DBE", "#5BC0BE", "#E4A672", "#9BC53D", "#FF8C61"];
function colorCat(k) { if (COLOR_CAT[k]) return COLOR_CAT[k]; let h = 0; for (const ch of k) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PALETA[h % PALETA.length]; }
function nuevaCategoria(tipo) {
  const n = (prompt(`Nombre de la nueva categoría de ${tipo}:`) || "").trim();
  if (!n) return null;
  const nombre = n[0].toUpperCase() + n.slice(1);
  if (CATS[tipo].some((k) => k.toLowerCase() === nombre.toLowerCase())) return CATS[tipo].find((k) => k.toLowerCase() === nombre.toLowerCase());
  datos.catsPropias = datos.catsPropias || {};
  (datos.catsPropias[tipo] ||= []).push(nombre);
  // si era una de serie que habías ocultado, vuelve a aparecer
  if (datos.catsOcultas && datos.catsOcultas[tipo]) datos.catsOcultas[tipo] = datos.catsOcultas[tipo].filter((k) => k !== nombre);
  return nombre;
}
let gMes = hoy().slice(0, 7), gTipo = "gasto", gCat = null, verRecFin = false;

// Media de los últimos meses completos con apuntes (para el fondo de emergencia y el piso)
function mediasMensuales(n = 3) {
  const ms = [];
  for (let i = 1; i <= 12 && ms.length < n; i++) { const ym = mesMas(hoy().slice(0, 7), -i), t = totalesMes(ym); if (t.a.length) ms.push(t); }
  if (!ms.length) return null;
  return { gas: ms.reduce((t, x) => t + x.gas, 0) / ms.length, ing: ms.reduce((t, x) => t + x.ing, 0) / ms.length, meses: ms.length };
}
function invertidoMes(ops, ym) {
  return ops.filter((o) => o.fecha.startsWith(ym)).reduce((t, o) => t + (o.tipo === "venta" ? -o.importe : o.importe), 0);
}

// Una vez: lo que antes marcaste como Traspasos hacia inversiones o hucha pasa a Ahorro
function migrarAhorro() {
  if (datos.migAhorro) return;
  const esAhorro = (c) => { const t = normCom(c) + " "; return Object.values(PALABRAS_AHORRO).flat().some((p) => t.includes(p)); };
  for (const [k, v] of Object.entries(datos.reglasCat || {})) if (v === NO_CUENTA && esAhorro(k.replace(/^\+/, ""))) delete datos.reglasCat[k];
  const porId = Object.fromEntries((datos.externos || []).filter(Boolean).map((x) => [x.id, x.comercio]));
  for (const [id, v] of Object.entries(datos.extCats || {})) if (v === NO_CUENTA && esAhorro(porId[id])) delete datos.extCats[id];
  datos.migAhorro = 1;
  guardarLocal();
}
function categorizarAuto() {
  migrarAhorro();
  let cambio = false;
  for (const x of datos.dinero || []) {
    if (!x.auto || x.revisado) continue;
    const g = clasificar(x.comercio, sentidoDe(x));
    if (g && (g.cat !== x.cat || g.tipo !== x.tipo)) { x.cat = g.cat; x.tipo = g.tipo; cambio = true; }
  }
  if (cambio) guardarLocal();
}
let catEdit = null;
function abrirCat(id) {
  const x = (datos.dinero || []).find((a) => a.id === id) || externos().find((a) => a.id === id);
  if (!x) return;
  catEdit = x;
  $("#cat-tit").textContent = `${eur.format(x.importe)}${x.comercio ? " · " + x.comercio : ""}`;
  $("#cat-info").textContent = `${fechaCorta(x.fecha)} · ahora en ${x.cat}`;
  $("#f-cat-importe").importe.value = x.importe;
  $("#cat-orig").innerHTML = x.importeBanco != null ? `El banco dice ${eur.format(x.importeBanco)}. <a href="#" data-importe-banco>Volver a ese importe</a>` : "";
  const sent = sentidoDe(x), tipos = [tipoBase(sent), "ahorro"];
  const tit = { gasto: "Gasto", ingreso: "Ingreso", ahorro: sent === "in" ? "Sacado de tus ahorros" : "Ahorro (lo apartas)" };
  $("#cat-chips").innerHTML = tipos.map((tp) => `<p class="muted small" style="margin:6px 0;width:100%">${tit[tp]}</p>`
    + CATS[tp].map((k) => `<button type="button" data-setcat="${tp}|${esc(k)}" class="${tp === x.tipo && k === x.cat ? "on" : ""}">${esc(k)}</button>`).join("")
    + `<button type="button" class="chip-nueva" data-nueva-cat-edit="${tp}">＋ Nueva</button>`).join("");
  $("#d-cat").showModal();
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-setcat]");
  if (t && catEdit) {
    const [tipo, cat] = t.dataset.setcat.split("|"), n = normCom(catEdit.comercio), sent = sentidoDe(catEdit);
    if (catEdit.ext) { datos.extCats = { ...(datos.extCats || {}), [catEdit.id]: cat }; datos.extTipos = { ...(datos.extTipos || {}), [catEdit.id]: tipo }; }
    else {
      catEdit.cat = cat; catEdit.tipo = tipo; catEdit.revisado = true;
      if (tipo === "ahorro" && sent === "in") catEdit.retiro = true; else delete catEdit.retiro;
    }
    if (n) {
      datos.reglasCat = { ...(datos.reglasCat || {}), [claveRegla(n, sent)]: valorRegla(tipo, cat) };
      (datos.dinero || []).forEach((x) => { if (x.auto && !x.revisado && sentidoDe(x) === sent && normCom(x.comercio) === n) { x.cat = cat; x.tipo = tipo; } });
    }
    $("#d-cat").close(); catEdit = null; guardar(); return;
  }
  if (e.target.closest("[data-importe-banco]") && catEdit) {
    e.preventDefault();
    delete (datos.extImportes || {})[catEdit.id];
    $("#d-cat").close(); catEdit = null; guardar(); return;
  }
  const r = e.target.closest("[data-editar-ap]");
  if (r && !e.target.closest("[data-borrar-ap]")) abrirCat(r.dataset.editarAp);
});

const COLOR_CAT = { Vivienda: "#E07A5F", Comida: "#F2CC8F", Transporte: "#81B29A", Ocio: "#B388EB", Suscripciones: "#5FA8D3", Compras: "#F28482",
  Cartas: "#7FD1A8", Salud: "#F6BD60", Formación: "#84A59D", Viajes: "#4CC9F0", Regalos: "#FF99C8", Otros: "#8FA399",
  Inversión: "#6C8EBF", Hucha: "#5BC0BE", "Fondo de emergencia": "#8E7DBE", Piso: "#E4A672" };
const COL = { ing: "#4CC38A", gas: "#F2766B", aho: "#6CA6E0" };
// Barras de ingresos y gastos de los últimos 6 meses (toca un mes para verlo)
function graficoMeses() {
  const ms = []; for (let i = 5; i >= 0; i--) { const ym = mesMas(hoy().slice(0, 7), -i), t = totalesMes(ym); ms.push({ ym, ...t }); }
  const mx = Math.max(1, ...ms.map((m) => Math.max(m.ing, m.gas, m.aho)));
  const W = 320, H = 120, base = H - 18, bw = 11, paso = W / 6;
  const barras = ms.map((m, i) => {
    const x = i * paso + paso / 2, hi = (m.ing / mx) * (base - 6), hg = (m.gas / mx) * (base - 6), ha = (Math.max(m.aho, 0) / mx) * (base - 6), sel = m.ym === gMes;
    const mes = mesTexto(m.ym).slice(0, 3);
    return `<g data-ir-mes="${m.ym}" style="cursor:pointer" opacity="${sel ? 1 : 0.55}">
      <rect x="${x - paso / 2 + 2}" y="0" width="${paso - 4}" height="${H}" fill="transparent"/>
      <rect x="${x - bw * 1.5 - 2}" y="${base - hi}" width="${bw}" height="${Math.max(hi, m.ing ? 2 : 0)}" rx="3" fill="${COL.ing}"/>
      <rect x="${x - bw / 2}" y="${base - hg}" width="${bw}" height="${Math.max(hg, m.gas ? 2 : 0)}" rx="3" fill="${COL.gas}"/>
      <rect x="${x + bw / 2 + 2}" y="${base - ha}" width="${bw}" height="${Math.max(ha, m.aho > 0 ? 2 : 0)}" rx="3" fill="${COL.aho}"/>
      <text x="${x}" y="${H - 3}" text-anchor="middle" font-size="11" fill="${sel ? "#EEF2EF" : "#8FA399"}" font-weight="${sel ? 700 : 400}">${mes}</text>
    </g>`;
  }).join("");
  return `<svg class="g-barras" viewBox="0 0 ${W} ${H}">${barras}</svg>
    <div class="leyenda small" style="margin:2px 0 10px"><span class="l-ing">Ingresos</span><span class="l-gas">Gastos</span><span class="l-aho">Ahorro</span></div>`;
}
// Dona de gastos por categoría con el total en el centro
function donaCategorias(cats, total) {
  const R = 46, L = 2 * Math.PI * R; let off = 0;
  const arcos = cats.map(([k, v]) => {
    const len = (v / total) * L, hueco = cats.length > 1 ? Math.min(1.5, len / 3) : 0;
    const c = `<circle cx="64" cy="64" r="${R}" fill="none" stroke="${colorCat(k)}" stroke-width="18" stroke-dasharray="${Math.max(len - hueco, 0.01).toFixed(2)} ${L.toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 64 64)"/>`;
    off += len; return c;
  }).join("");
  return `<div class="dona">
    <svg viewBox="0 0 128 128">${arcos}<text x="64" y="60" text-anchor="middle" font-size="10" fill="#8FA399">gastos</text><text x="64" y="76" text-anchor="middle" font-size="14" font-weight="700" fill="#EEF2EF">${eur0.format(total)}</text></svg>
    <div class="dona-ley">${cats.map(([k, v]) => `<div><i style="background:${colorCat(k)}"></i><span>${esc(k)}</span><b>${eur0.format(v)}</b><em>${pct.format(v / total)}</em></div>`).join("")}</div>
  </div>`;
}
document.addEventListener("click", (e) => {
  const n = e.target.closest("[data-nueva-cat]");
  if (n) { const k = nuevaCategoria(n.dataset.nuevaCat); if (k) { gCat = k; guardar(false); pintarChips(); pintarCategorias(); } return; }
  const m = e.target.closest("[data-nueva-cat-edit]");
  if (m && catEdit) { const k = nuevaCategoria(m.dataset.nuevaCatEdit); if (k) { guardar(false); const id = catEdit.id; abrirCat(id); } return; }
  const q = e.target.closest("[data-quitar-cat]");
  if (q) {
    const [tipo, k] = q.dataset.quitarCat.split("|");
    const usos = (datos.dinero || []).filter((x) => x.tipo === tipo && x.cat === k).length + (datos.recurrentes || []).filter((x) => x.tipo === tipo && x.cat === k).length;
    if (!confirm(`¿Quitar "${k}"?${usos ? ` Sus ${usos} apuntes pasarán a "Otros".` : ""}`)) return;
    datos.dinero.forEach((x) => { if (x.tipo === tipo && x.cat === k) x.cat = "Otros"; });
    datos.recurrentes.forEach((x) => { if (x.tipo === tipo && x.cat === k) x.cat = "Otros"; });
    Object.keys(datos.reglasCat || {}).forEach((c) => { if (datos.reglasCat[c] === valorRegla(tipo, k)) delete datos.reglasCat[c]; });
    if (((datos.catsPropias || {})[tipo] || []).includes(k)) datos.catsPropias[tipo] = datos.catsPropias[tipo].filter((x) => x !== k);
    else { datos.catsOcultas = datos.catsOcultas || {}; (datos.catsOcultas[tipo] ||= []).push(k); }
    guardar(); return;
  }
  const r = e.target.closest("[data-ver-rec-fin]");
  if (r) { verRecFin = !verRecFin; pintarGastos(cartera()); return; }
});
document.addEventListener("change", (e) => {
  if (e.target.id !== "i-dia-nomina") return;
  const v = parseInt(e.target.value, 10);
  datos.diaNomina = v >= 1 && v <= 31 ? v : 0;
  guardar();
});
function pintarCategorias() {
  const el = $("#g-cats-lista"); if (!el) return;
  el.innerHTML = ["gasto", "ingreso", "ahorro"].map((tipo) => `<p class="muted small" style="margin:6px 0">${NOMBRE_TIPO[tipo]}</p>
    <div class="chips">${CATS[tipo].map((k) => `<span class="chip-cat"><i style="background:${colorCat(k)}"></i>${esc(k)}${k === "Otros" ? "" : `<button type="button" data-quitar-cat="${tipo}|${esc(k)}" aria-label="Quitar">✕</button>`}</span>`).join("")}
    <button type="button" class="chip-nueva" data-nueva-cat="${tipo}">＋ Nueva</button></div>`).join("")
    + `<div class="fila-nomina"><span>La nómina cobrada a partir del día</span><input type="number" min="0" max="31" inputmode="numeric" id="i-dia-nomina" value="${diaNomina() || ""}" placeholder="—"><span>empieza el mes siguiente</span></div>
       <p class="nota" style="margin-top:4px">La nómina y todo lo que apuntes desde el día en que llega cuentan para el mes siguiente. Déjalo vacío o en 0 para usar meses normales. Se aplica a los ingresos de la categoría Nómina.</p>`
    + `<p class="nota">Si quitas una categoría, sus apuntes pasan a "Otros". Las de serie que quites se pueden recuperar creando otra con el mismo nombre.</p>`;
  sumTxt("sum-cats", `${CATS.gasto.length + CATS.ingreso.length + CATS.ahorro.length}`);
}
document.addEventListener("click", (e) => { const g = e.target.closest("[data-ir-mes]"); if (g) { gMes = g.dataset.irMes; pintarGastos(cartera()); } });

// Fijos detectados solos: mismo comercio, importe parecido, 1–2 veces al mes y en meses seguidos
let _fijosCache = null;
function detectarFijos() {
  const desde = mesMas(hoy().slice(0, 7), -5), ign = new Set(datos.fijosIgnorados || []);
  const firma = JSON.stringify([(datos.externos || []).length, (datos.dinero || []).length, [...ign], datos.extCats, hoy()]);
  if (_fijosCache && _fijosCache.firma === firma) return _fijosCache.v;
  const yaRec = new Set((datos.recurrentes || []).filter((r) => !r.hasta || r.hasta >= hoy()).map((r) => claveFijo(r.nota)).filter(Boolean));
  const grupos = {};
  externos().concat((datos.dinero || []).filter((x) => x.comercio || x.nota))
    .filter((x) => (x.tipo === "gasto" || x.tipo === "ingreso") && x.cat !== NO_CUENTA && x.fecha.slice(0, 7) >= desde)
    .forEach((x) => { const c = claveFijo(x.comercio || x.nota); if (c.length < 3 || ign.has(c) || yaRec.has(c)) return; (grupos[x.tipo + "|" + c] ||= []).push(x); });
  const out = [];
  for (const [g, a] of Object.entries(grupos)) {
    const porMes = {}; a.forEach((x) => { (porMes[x.fecha.slice(0, 7)] ||= []).push(x); });
    const meses = Object.keys(porMes).sort();
    if (meses.length < 2 || Object.values(porMes).some((l) => l.length > 2)) continue;
    let seguidos = 1, mejor = 1;
    for (let i = 1; i < meses.length; i++) { seguidos = meses[i] === mesMas(meses[i - 1], 1) ? seguidos + 1 : 1; mejor = Math.max(mejor, seguidos); }
    if (mejor < 2) continue;
    const imp = a.map((x) => x.importe).sort((p, q) => p - q), med = imp[Math.floor(imp.length / 2)];
    if (!med || imp.some((v) => Math.abs(v - med) > Math.max(2, med * 0.2))) continue;
    const ult = a.reduce((u, x) => (x.fecha > u.fecha ? x : u));
    if (ult.fecha < sumarDias(hoy(), -45)) continue; // ya no se cobra
    const dias = a.map((x) => Number(x.fecha.slice(8, 10))).sort((p, q) => p - q);
    out.push({ clave: g.split("|").slice(1).join("|"), tipo: ult.tipo, nombre: ult.comercio || ult.nota, cat: ult.cat, importe: med, dia: dias[Math.floor(dias.length / 2)], meses: meses.length, ids: new Set(a.map((x) => x.id)) });
  }
  out.sort((p, q) => (p.tipo === q.tipo ? q.importe - p.importe : p.tipo === "ingreso" ? -1 : 1));
  _fijosCache = { firma, v: out };
  return out;
}
function idsFijos() { const s = new Set(); detectarFijos().forEach((f) => f.ids.forEach((i) => s.add(i))); return s; }
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-ignorar-fijo]"); if (!b) return;
  e.stopPropagation();
  datos.fijosIgnorados = [...new Set([...(datos.fijosIgnorados || []), b.dataset.ignorarFijo])];
  guardar(); pintarGastos(cartera());
});
function filaApunte(x) {
  const titulo = x.nota || x.cat;
  const tags = `${x.tipo === "ahorro" ? `<span class="tag" style="color:${COL.aho}">${x.retiro ? "sacas de ahorro" : "ahorro"}</span>` : ""}${x.rec || x.fijoAuto ? '<span class="tag">fijo</span>' : ""}${x.adelantada ? '<span class="tag" style="color:var(--verde)">para este mes</span>' : ""}${x.origen === "banco" ? `<span class="tag">${esc((datos.banco && datos.banco.banco) || "Banco")}</span>` : x.auto ? '<span class="tag">Apple Pay</span>' : ""}${x.auto && !x.revisado && x.cat === "Otros" ? '<span class="tag" style="color:var(--oro)">elige categoría</span>' : ""}`;
  return `<div class="mov"${x.rec ? ` data-editar-rec="${esc(x.rec)}" style="cursor:pointer"` : ` data-editar-ap="${esc(x.id)}" style="cursor:pointer${x.cat === NO_CUENTA ? ";opacity:.55" : ""}"`}>
    <i class="punto" style="background:${colorCat(x.cat)}"></i>
    <div class="izq"><div class="t">${esc(titulo)}</div><div class="muted small">${x.nota ? esc(x.cat) : ""}${tags}</div></div>
    <div style="display:flex;align-items:center;margin-left:auto">${importeAp(x)}
    <button class="x" type="button" data-borrar-ap="${esc(x.id)}">✕</button></div></div>`;
}
function diaLargo(f) {
  const [y, m, d] = f.split("-").map(Number), dt = new Date(y, m - 1, d);
  if (f === hoy()) return "Hoy";
  if (f === sumarDias(hoy(), -1)) return "Ayer";
  const s = dt.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short" });
  return s[0].toUpperCase() + s.slice(1);
}
function listaPorDia(a) {
  const fj = idsFijos(); a = a.map((x) => (fj.has(x.id) ? { ...x, fijoAuto: true } : x));
  const dias = [];
  a.forEach((x) => { const u = dias[dias.length - 1]; if (u && u.f === x.fecha) u.a.push(x); else dias.push({ f: x.fecha, a: [x] }); });
  return dias.map((d) => {
    const g = d.a.filter((x) => x.tipo === "gasto" && x.cat !== NO_CUENTA).reduce((t, x) => t + x.importe, 0);
    const i = d.a.filter((x) => x.tipo === "ingreso" && x.cat !== NO_CUENTA).reduce((t, x) => t + x.importe, 0);
    const ah = d.a.filter((x) => x.tipo === "ahorro").reduce((t, x) => t + (x.retiro ? -x.importe : x.importe), 0);
    return `<div class="dia" id="dia-${d.f}"><div class="dia-cab"><span>${diaLargo(d.f)}</span><span>${i ? `<b class="pos">+${eur.format(i)}</b> ` : ""}${Math.round(ah) ? `<b class="aho">→${eur.format(ah)}</b> ` : ""}${g ? `<b>−${eur.format(g)}</b>` : ""}</span></div>${d.a.map(filaApunte).join("")}</div>`;
  }).join("");
}
function barrasDias(a, ym) {
  // El periodo puede ir de nómina a nómina (p. ej. 27 nov – 26 dic)
  const [y, m] = ym.split("-").map(Number), finMes = `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  const corte = corteNomina(apuntesDelCalendario(ym));
  const ini = a.reduce((mn, x) => (x.fecha < mn ? x.fecha : mn), `${ym}-01`), fin = corte ? sumarDias(corte, -1) : finMes;
  const dias = []; for (let f = ini; f <= fin; f = sumarDias(f, 1)) dias.push(f);
  const por = {}; a.forEach((x) => { if (x.tipo === "gasto" && x.cat !== NO_CUENTA) por[x.fecha] = (por[x.fecha] || 0) + x.importe; });
  const vals = dias.map((f) => por[f] || 0), max = Math.max(...vals, 1), h = hoy(), total = vals.reduce((t, v) => t + v, 0);
  const pasados = dias.filter((f) => f <= h).length;
  const barras = dias.map((f, k) => `<button type="button" class="bd${f === h ? " hoy" : ""}${f > h ? " fut" : ""}" data-ir-dia="${f}" title="${fechaCorta(f)}: ${eur.format(vals[k])}"><i style="height:${vals[k] ? Math.max(4, vals[k] / max * 100) : 0}%"></i></button>`).join("");
  const et = (f) => esc(fechaCorta(f));
  return `<div class="barras-dias">${barras}</div><div class="bd-eje"><span>${et(dias[0])}</span><span>${et(dias[Math.floor(dias.length / 2)])}</span><span>${et(dias[dias.length - 1])}</span></div>
    ${pasados && total ? `<p class="muted small" style="margin:4px 0 8px">Media ${eur.format(total / pasados)}/día · día más caro ${eur.format(Math.max(...vals))}</p>` : ""}`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-ir-dia]"); if (!b) return;
  const el = document.getElementById("dia-" + b.dataset.irDia);
  if (el) { el.scrollIntoView({ behavior: "smooth", block: "start" }); el.classList.add("brilla"); setTimeout(() => el.classList.remove("brilla"), 1200); }
});
function pintarGastos(c) {
  categorizarAuto();
  const mt = mesTexto(gMes), per = textoPeriodo(gMes);
  $("#g-mes").innerHTML = esc(mt[0].toUpperCase() + mt.slice(1)) + (per ? `<small class="muted" style="display:block;font-size:12px;font-weight:500">${esc(per)}</small>` : "");
  const t = totalesMes(gMes), inv = invertidoMes(c.ops, gMes);
  const porCat = {};
  t.a.filter((x) => x.tipo === "gasto" && x.cat !== NO_CUENTA).forEach((x) => { porCat[x.cat] = (porCat[x.cat] || 0) + x.importe; });
  const cats = Object.entries(porCat).sort((a, b) => b[1] - a[1]);
  $("#g-resumen").innerHTML = `
    ${graficoMeses()}
    <div class="g-kpis">
      <div><span>Ingresos</span><b class="pos">${eur0.format(t.ing)}</b></div>
      <div><span>Gastos</span><b class="neg">${eur0.format(t.gas)}</b></div>
      <div><span>Ahorro${t.tasa != null && t.aho > 0 ? ` · ${pct.format(t.tasa)}` : ""}</span><b class="${t.aho < 0 ? "neg" : "aho"}">${eur0.format(t.aho)}</b></div>
    </div>
    ${t.a.length && Math.round(t.libre) ? `<p class="muted small" style="margin:6px 0 0">${t.libre > 0 ? `Te quedan <b>${eur0.format(t.libre)}</b> en la cuenta sin gastar ni apartar.` : `Has gastado y apartado <b class="neg">${eur0.format(-t.libre)}</b> más de lo que ha entrado.`}</p>` : ""}
    ${inv ? `<p class="muted small" style="margin:6px 0 0">Has invertido ${eur0.format(inv)} este mes.</p>` : ""}
    ${htmlPrevision(prevision(gMes))}
    ${cats.length ? donaCategorias(cats, t.gas) : `<p class="muted small" style="margin-top:10px">Aún no hay gastos este mes.</p>`}`;
  if (gBuscar.length >= 2) pintarBusqueda();
  else $("#g-lista").innerHTML = t.a.length ? barrasDias(t.a, gMes) + listaPorDia(t.a) : `<p class="muted small">Nada apuntado.</p>`;
  pintarRarezas();
  { const rs = (datos.recurrentes || []).filter((r) => !r.hasta || r.hasta >= hoy()); const det = detectarFijos(), n = rs.length + det.length;
    const tot = rs.reduce((t, r) => t + (r.tipo === "ingreso" ? r.importe : -r.importe), 0) + det.reduce((t, f) => t + (f.tipo === "ingreso" ? f.importe : -f.importe), 0);
    sumTxt("sum-rec", n ? `${n} · ${signo(tot, eur0)}/mes` : ""); }
  const recAct = (datos.recurrentes || []).filter((r) => !r.hasta || r.hasta >= hoy()), recFin = (datos.recurrentes || []).filter((r) => r.hasta && r.hasta < hoy());
  const recVer = verRecFin ? recAct.concat(recFin) : recAct;
  $("#g-rec").innerHTML = (recVer.length ? recVer.map((r) => `<div class="mov"${r.hasta && r.hasta < hoy() ? ' style="opacity:.5"' : ` data-editar-rec="${esc(r.id)}" style="cursor:pointer"`}><div class="izq"><div class="t">${esc(r.cat)}${r.nota ? " · " + esc(r.nota) : ""}</div>
      <div class="muted small">Día ${r.dia} · desde ${fechaCorta(r.desde)}${r.hasta ? " hasta " + fechaCorta(r.hasta) : ""}</div></div>
      <div style="display:flex;align-items:center">${importeAp(r)}
      ${r.hasta && r.hasta < hoy() ? "" : `<button class="x" type="button" data-fin-rec="${esc(r.id)}" title="Dejar de repetir">✕</button>`}</div></div>`).join("")
    : `<p class="muted small">Marca "Se repite cada mes" al apuntar la nómina, el alquiler o una suscripción y se apuntará sola.</p>`)
    + (() => { const det = detectarFijos(); if (!det.length) return "";
        const tot = det.reduce((t, f) => t + (f.tipo === "ingreso" ? f.importe : -f.importe), 0);
        return `<p class="muted small" style="margin:14px 0 2px"><b>Detectados en tu banco</b> · se repiten cada mes · ${signo(tot, eur0)}/mes</p>`
          + det.map((f) => `<div class="mov"><i class="punto" style="background:${colorCat(f.cat)}"></i><div class="izq" style="margin-left:10px"><div class="t">${esc(f.nombre)}</div>
            <div class="muted small">${esc(f.cat)} · hacia el día ${f.dia} · ${f.meses} meses</div></div>
            <div style="display:flex;align-items:center;margin-left:auto"><b class="${f.tipo === "ingreso" ? "pos" : ""}">${f.tipo === "ingreso" ? "+" : "−"}${eur.format(f.importe)}</b>
            <button class="x" type="button" data-ignorar-fijo="${esc(f.clave)}" title="No es un fijo">✕</button></div></div>`).join("")
          + `<p class="nota">Salen solos de tus movimientos: mismo comercio e importe parecido en meses seguidos. Toca ✕ si alguno no es un fijo.</p>`; })()
    + (recFin.length ? `<button class="ver-mas" type="button" data-ver-rec-fin>${verRecFin ? "Ocultar los que ya terminaron" : `Ver los que ya terminaron (${recFin.length})`}</button>` : "");
  pintarChips();
  pintarCategorias();
  pintarPresupuesto();
}
// Ingreso +, gasto −, ahorro → (lo apartas) o ← (lo sacas)
function importeAp(x) {
  if (x.tipo === "ahorro") return `<b class="aho">${x.retiro ? "← " : "→ "}${eur.format(x.importe)}</b>`;
  return `<b class="${x.tipo === "ingreso" ? "pos" : ""}">${x.tipo === "ingreso" ? "+" : "−"}${eur.format(x.importe)}</b>`;
}
function pintarChips() {
  if (!CATS[gTipo].includes(gCat)) gCat = CATS[gTipo][0];
  $("#g-cats").innerHTML = CATS[gTipo].map((k) => `<button type="button" data-gcat="${esc(k)}" class="${k === gCat ? "on" : ""}">${esc(k)}</button>`).join("") + `<button type="button" class="chip-nueva" data-nueva-cat="${gTipo}">＋ Nueva</button>`;
  $$("[data-gtipo]").forEach((b) => b.classList.toggle("on", b.dataset.gtipo === gTipo));
}
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-mes],[data-gtipo],[data-gcat],[data-borrar-ap],[data-fin-rec]");
  if (!t) return;
  if (t.dataset.mes) { gMes = mesMas(gMes, Number(t.dataset.mes)); pintarGastos(cartera()); }
  else if (t.dataset.gtipo) { gTipo = t.dataset.gtipo; pintarChips(); }
  else if (t.dataset.gcat) { gCat = t.dataset.gcat; pintarChips(); }
  else if (t.dataset.borrarAp) {
    const id = t.dataset.borrarAp;
    if (id.startsWith("rec:")) {
      const [, rid, f] = id.split(":"), r = datos.recurrentes.find((x) => x.id === rid);
      if (r && confirm("¿Quitar este apunte solo de este mes?")) { (r.omitidas ||= []).push(f); guardar(); }
    } else if (confirm("¿Borrar este apunte?")) {
      if ((datos.dinero || []).some((x) => x.id === id)) datos.dinero = datos.dinero.filter((x) => x.id !== id);
      else datos.extBorrados = [...(datos.extBorrados || []), id];
      guardar();
    }
  } else if (t.dataset.finRec) {
    const r = datos.recurrentes.find((x) => x.id === t.dataset.finRec);
    if (r && confirm("¿Dejar de repetirlo? Los meses pasados se mantienen.")) { r.hasta = sumarDias(hoy(), -1); if (r.hasta < r.desde) datos.recurrentes = datos.recurrentes.filter((x) => x !== r); guardar(); }
  }
});
// Cambiar el importe de un apunte (los del banco guardan el original aparte)
$("#f-cat-importe")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = leerNum(e.target.importe.value);
  if (!v || !catEdit) return;
  if (catEdit.ext) {
    const orig = catEdit.importeBanco ?? catEdit.importe;
    datos.extImportes = { ...(datos.extImportes || {}) };
    if (Math.abs(v - orig) < 0.005) delete datos.extImportes[catEdit.id]; else datos.extImportes[catEdit.id] = v;
  } else catEdit.importe = v;
  $("#d-cat").close(); catEdit = null; guardar();
});
// Cambiar el importe de un fijo: desde el mes que estás viendo en adelante; los meses anteriores no se tocan
function editarFijo(id) {
  const r = (datos.recurrentes || []).find((x) => x.id === id);
  if (!r) return;
  const ini = `${gMes}-01`, txt = prompt(`Nuevo importe de ${r.cat}${r.nota ? " · " + r.nota : ""} (€).\nSe aplica desde ${mesTexto(gMes)}; los meses anteriores no cambian.`, String(r.importe).replace(".", ","));
  if (txt == null) return;
  const v = leerNum(txt);
  if (!v || v === r.importe) return;
  if (r.desde >= ini) r.importe = v;
  else {
    const nuevo = { ...r, id: uid(), importe: v, desde: ini, omitidas: (r.omitidas || []).filter((f) => f >= ini) };
    r.hasta = sumarDias(ini, -1); r.omitidas = (r.omitidas || []).filter((f) => f < ini);
    datos.recurrentes.push(nuevo);
  }
  guardar();
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-fin-rec],[data-borrar-ap]")) return;
  const r = e.target.closest("[data-editar-rec]");
  if (r) editarFijo(r.dataset.editarRec);
});
$("#f-gasto")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, importe = leerNum(f.importe.value);
  if (!importe) return;
  const base = { tipo: gTipo, importe, cat: gCat, nota: f.nota.value.trim() };
  if (f.repetir.checked) datos.recurrentes.push({ id: uid(), ...base, dia: Number(f.fecha.value.slice(8, 10)), desde: f.fecha.value, hasta: null, omitidas: [] });
  else datos.dinero.push({ id: uid(), fecha: f.fecha.value, ...base });
  gMes = mesDe(f.fecha.value);
  f.importe.value = ""; f.nota.value = ""; f.repetir.checked = false;
  $("#d-gasto").close();
  guardar();
});

// ------------------------------------------------------------ frente al MSCI World

function pintarBench(c) {
  const idx = "msci-world";
  if (!PRECIOS[idx] || !c.ops.length) { $("#c-bench").classList.add("hidden"); return; }
  // Mismo dinero, mismas fechas, todo al MSCI World
  let u = 0;
  const flujos = [];
  for (const o of c.ops) {
    const p = precioDesde(idx, o.fecha);
    if (!p) continue;
    if (o.tipo === "venta") u -= Math.min(u, o.importe / p.precio); else u += o.importe / p.precio;
    flujos.push(o);
  }
  const ul = ultimo(idx); if (!ul) return;
  const vIdx = u * ul.precio + c.filas.reduce((t, x) => t + x.pend, 0);
  const tReal = tir(c.ops, c.valor, c.h), tIdx = tir(flujos, vIdx, c.h), dif = c.valor - vIdx;
  $("#c-bench").classList.remove("hidden");
  sumTxt("sum-bench", `<span class="${claseSigno(dif)}">${signo(dif, eur0)}</span>`);
  $("#bench").innerHTML = `<div class="kv"><span>Tu cartera</span><span><b>${eur0.format(c.valor)}</b>${tReal != null ? ` <span class="muted small">TIR ${signo(tReal, pct)}</span>` : ""}</span></div>
    <div class="kv"><span>Todo en MSCI World</span><span><b>${eur0.format(vIdx)}</b>${tIdx != null ? ` <span class="muted small">TIR ${signo(tIdx, pct)}</span>` : ""}</span></div>
    <div class="kv fuerte"><span>Diferencia</span><span class="${claseSigno(dif)}">${signo(dif)}</span></div>
    <p class="nota">Simula que cada euro que has metido (en las mismas fechas) hubiera ido al MSCI World. ${dif >= 0 ? "Tus otras apuestas (emergentes, BTC…) te están sumando." : "Por ahora, diversificar fuera del MSCI World te está restando."} En plazos cortos es normal que cambie de signo.</p>`;
}

// ------------------------------------------------------------ resumen del mes

function pintarMes(c) {
  const ym = mesMas(hoy().slice(0, 7), -1), [pIni, pFin] = periodoMes(ym), ini = sumarDias(pIni, -1), fin = pFin;
  const s = serie(c.ops), at = (f) => { let r = null; for (const p of s) { if (p.f <= f) r = p; else break; } return r; };
  const a = at(ini), b = at(fin);
  const g = totalesMes(ym);
  if (!b && !g.a.length) { $("#c-mes").classList.add("hidden"); return; }
  $("#c-mes").classList.remove("hidden");
  const per = textoPeriodo(ym);
  $("#mes-tit").innerHTML = `Resumen de ${esc(mesTexto(ym).split(" ")[0])}${per ? ` <small class="muted" style="font-size:12px;font-weight:500">· ${esc(per)}</small>` : ""}`;
  const aport = b ? b.neto - (a ? a.neto : 0) : 0, mercado = b ? (b.valor - (a ? a.valor : 0)) - aport : 0;
  const rows = [];
  if (b) {
    rows.push(`<div class="kv"><span>Has invertido</span><span>${eur0.format(aport)}</span></div>`);
    rows.push(`<div class="kv"><span>El mercado te ha dado</span><span class="${claseSigno(mercado)}">${signo(mercado, eur0)}</span></div>`);
    rows.push(`<div class="kv"><span>Inversiones a fin de mes</span><span>${eur0.format(b.valor)}</span></div>`);
  }
  if (g.a.length) {
    rows.push(`<div class="kv"><span>Ingresos / gastos</span><span>${eur0.format(g.ing)} / ${eur0.format(g.gas)}</span></div>`);
    rows.push(`<div class="kv"><span>Has apartado</span><span class="${g.aho < 0 ? "neg" : "aho"}">${eur0.format(g.aho)}</span></div>`);
    if (g.tasa != null) rows.push(`<div class="kv"><span>Tasa de ahorro</span><span class="${claseSigno(g.tasa)}">${pct.format(g.tasa)}</span></div>`);
  }
  const viejas = (datos.cuentas || []).filter((x) => !cuentaSustituida(x)).filter((x) => !x.revisado || x.revisado < `${hoy().slice(0, 7)}-01`);
  if (viejas.length) rows.push(`<p class="nota">¿Siguen igual tus saldos? Revisa ${viejas.map((x) => esc(x.nombre)).join(", ")} en Ajustes.</p>`);
  $("#mes-res").innerHTML = rows.join("");
}

// ------------------------------------------------------------ avisos (Web Push)

function b64aUint8(s) { const p = "=".repeat((4 - (s.length % 4)) % 4), b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, (ch) => ch.charCodeAt(0)); }
const PUSH_OK = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
function pintarApplePay() {
  pintarBanco();
  const n = (datos.dinero || []).filter((x) => x.auto).length;
  sumTxt("sum-applepay", n ? `<span class="pos">● ${n} pagos apuntados</span>` : "");
}
function pintarAvisos() {
  pintarApplePay();
  const est = $("#avisos-estado"), b = $("#b-avisos"), pr = $("#b-aviso-prueba");
  const prefs = datos.avisos || {};
  $$("[data-aviso]").forEach((x) => { x.checked = prefs[x.dataset.aviso] !== false; });
  if (!PUSH_OK) { est.innerHTML = `<span class="neg">Este navegador no admite avisos. En iPhone, abre Panoja desde el icono de la pantalla de inicio.</span>`; b.classList.add("hidden"); return; }
  if (!(NUBE && datos.nube)) { est.innerHTML = `<span class="muted">Primero activa la sincronización en la nube (más abajo).</span>`; b.classList.add("hidden"); return; }
  const on = !!datos.push && Notification.permission === "granted";
  est.innerHTML = on ? `<span class="pos">● Avisos activados en este dispositivo</span>` : Notification.permission === "denied" ? `<span class="neg">Los avisos están bloqueados en los ajustes del móvil para Panoja.</span>` : "";
  b.classList.remove("hidden"); b.textContent = on ? "Desactivar avisos" : "Activar avisos";
  b.classList.toggle("btn-sec", on); pr.classList.toggle("hidden", !on);
}
$("#b-avisos")?.addEventListener("click", async () => {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (datos.push && Notification.permission === "granted") {
      const sub = await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe();
      delete datos.push; guardar(); return;
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") { pintarAvisos(); return; }
    // Claves para firmar los avisos: se crean aquí y se guardan con tus datos (solo tú y tu Action las leéis con tu clave)
    if (!datos.vapid) {
      const k = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
      const raw = new Uint8Array(await crypto.subtle.exportKey("raw", k.publicKey));
      const jwk = await crypto.subtle.exportKey("jwk", k.privateKey);
      datos.vapid = { pub: btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), priv: jwk.d };
    }
    const vieja = await reg.pushManager.getSubscription(); if (vieja) await vieja.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aUint8(datos.vapid.pub) });
    datos.push = sub.toJSON();
    datos.avisos = datos.avisos || {};
    guardar();
    reg.showNotification("Panoja", { body: "Avisos activados. Te escribiré solo cuando haga falta.", icon: "icons/icon-192.png?v=2" });
  } catch (err) { alert("No se han podido activar los avisos: " + (err.message || err)); }
});
$("#b-aviso-prueba")?.addEventListener("click", async () => {
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification("Panoja", { body: "Así se ven los avisos.", icon: "icons/icon-192.png?v=2" });
});
document.addEventListener("change", (e) => {
  const t = e.target.closest("[data-aviso]");
  if (!t) return;
  datos.avisos = { ...(datos.avisos || {}), [t.dataset.aviso]: t.checked };
  guardar(false);
});

// ------------------------------------------------------------ presupuesto por categoría

let editPresu = false;
function diasEntre(a, b) { return Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5); }
// Gasto medio por categoría en los últimos meses con apuntes (para proponer topes)
function mediaPorCat(n = 3) {
  const out = {}, base = mesDe(hoy()); let k = 0;
  for (let i = 1; i <= 12 && k < n; i++) {
    const ym = mesMas(base, -i); if (!totalesMes(ym).a.length) continue; k++;
    for (const [c, v] of Object.entries(gastoPorCat(ym))) out[c] = (out[c] || 0) + v;
  }
  for (const c in out) out[c] /= k || 1;
  return out;
}
const colorPresu = (p) => (p >= 1 ? "#F2766B" : p >= 0.8 ? "#E9C46A" : "#4CC38A");
function finEstimado(ym) {
  const [, b] = periodoMes(ym), dn = diaNomina();
  if (b !== finMes(ym) || !dn || dn <= 1) return b;
  return `${ym}-${String(Math.min(dn - 1, Number(finMes(ym).slice(8)))).padStart(2, "0")}`;
}
function filaPresu(x, ym) {
  const queda = x.tope - x.gastado;
  let ritmo = "";
  if (ym === mesDe(hoy()) && x.p < 1 && x.gastado > 0) {
    const [a] = periodoMes(ym), b = finEstimado(ym), tot = diasEntre(a, b) + 1, van = diasEntre(a, hoy()) + 1;
    if (van >= 5 && van < tot) { const proy = (x.gastado / van) * tot; if (proy > x.tope * 1.05) ritmo = ` · <span class="neg">a este ritmo acabarás en ${eur0.format(proy)}</span>`; }
  }
  return `<div class="rep"><div class="rep-cab"><span style="display:flex;align-items:center;gap:7px"><i class="punto" style="background:${colorCat(x.cat)}"></i>${esc(x.cat)}</span>
      <span><b class="${x.p >= 1 ? "neg" : ""}">${eur0.format(x.gastado)}</b> <span class="muted">/ ${eur0.format(x.tope)}</span></span></div>
    <div class="barra"><i style="width:${Math.min(100, x.p * 100).toFixed(1)}%;background:${colorPresu(x.p)}"></i></div>
    <div class="muted small" style="margin-top:3px">${queda >= 0 ? `Te quedan ${eur0.format(queda)}` : `<span class="neg">Te has pasado ${eur0.format(-queda)}</span>`} · ${Math.round(x.p * 100)} %${ritmo}</div></div>`;
}
function pintarPresupuesto() {
  const el = $("#presu"); if (!el) return;
  const ym = gMes, est = estadoPresupuestos(ym), P = datos.presupuestos || {};
  const totT = est.reduce((t, x) => t + x.tope, 0), totG = est.reduce((t, x) => t + x.gastado, 0);
  sumTxt("sum-presu", est.length ? `<span class="${totG > totT ? "neg" : ""}">${eur0.format(totG)}</span> / ${eur0.format(totT)}` : "");
  if (editPresu) {
    const med = mediaPorCat();
    el.innerHTML = `<p class="muted small">Lo máximo que quieres gastar al mes (de nómina a nómina) en cada categoría. Vacío = sin tope. Al lado, tu media de los últimos meses.</p>`
      + CATS.gasto.filter((k) => k !== NO_CUENTA).map((k) => `<div class="fila-presu"><span><i class="punto" style="background:${colorCat(k)}"></i>${esc(k)}${med[k] ? ` <em class="muted small">media ${eur0.format(med[k])}</em>` : ""}</span>
        <input type="number" min="0" step="10" inputmode="decimal" data-presu="${esc(k)}" value="${P[k] || ""}" placeholder="—"></div>`).join("")
      + `<div class="fila" style="margin-top:12px"><button class="btn btn-sec" type="button" data-presu-media>Usar mi media</button><button class="btn" type="button" data-presu-ok>Hecho</button></div>`;
    return;
  }
  if (!est.length) {
    el.innerHTML = `<p class="muted small">Ponle un tope al mes a lo que quieras controlar (comida fuera, compras, cartas…). Verás cuánto llevas y te aviso al móvil al llegar al 80 % y al pasarte.</p>
      <button class="btn btn-sec" type="button" data-presu-editar>Poner topes</button>`;
    return;
  }
  el.innerHTML = est.map((x) => filaPresu(x, ym)).join("")
    + (est.length > 1 ? `<div class="kv fuerte"><span>Total con tope</span><span class="${totG > totT ? "neg" : ""}">${eur0.format(totG)} / ${eur0.format(totT)}</span></div>` : "")
    + `<button class="ver-mas" type="button" data-presu-editar>Cambiar topes</button>`;
}
// En Resumen: solo lo que está al 80 % o más este mes
function pintarAlertaPresu() {
  const card = $("#c-presu-alerta"); if (!card) return;
  const ym = mesDe(hoy()), est = estadoPresupuestos(ym).filter((x) => x.p >= 0.8);
  card.classList.toggle("hidden", !est.length);
  if (!est.length) return;
  $("#presu-alerta").innerHTML = est.map((x) => filaPresu(x, ym)).join("");
}
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-presu-editar]")) { editPresu = true; $("#c-presu").open = true; pintarPresupuesto(); return; }
  if (e.target.closest("[data-presu-ok]")) { editPresu = false; guardar(); return; }
  if (e.target.closest("[data-presu-media]")) {
    const med = mediaPorCat(), P = (datos.presupuestos ||= {});
    for (const [k, v] of Object.entries(med)) if (v >= 10 && k !== NO_CUENTA && !(Number(P[k]) > 0)) P[k] = Math.ceil(v / 10) * 10;
    guardar(false); pintarPresupuesto(); return;
  }
  if (e.target.closest("#c-presu-alerta")) ir("gastos");
});
document.addEventListener("change", (e) => {
  const t = e.target.closest("[data-presu]"); if (!t) return;
  const v = parseFloat(String(t.value).replace(",", ".")), P = (datos.presupuestos ||= {});
  if (v > 0) P[t.dataset.presu] = Math.round(v * 100) / 100; else delete P[t.dataset.presu];
  guardar(false);
});

// ------------------------------------------------------------ patrimonio mes a mes

// Cada vez que abres la app se guarda la foto del mes en curso: la última del mes queda como su cierre.
function hacerFoto(c) {
  const ym = hoy().slice(0, 7), f = { inv: Math.round(c.valor), liq: Math.round(liquidez()), cartas: NB9 ? Math.round(NB9.valor) : 0 };
  const v = (datos.fotos ||= {})[ym];
  if (v && v.inv === f.inv && v.liq === f.liq && v.cartas === f.cartas) return;
  datos.fotos[ym] = { ...f, ts: Date.now() };
  guardarLocal();
}
// Al bajar de la nube no se pierden las fotos de este dispositivo
function unirFotos(a, b) {
  const o = { ...(a || {}) };
  for (const [k, v] of Object.entries(b || {})) if (!o[k] || (v.ts || 0) > (o[k].ts || 0)) o[k] = v;
  return o;
}
function enSerie(s, f) { let r = null; for (const p of s) { if (p.f <= f) r = p; else break; } return r; }
function mesesPatrimonio(c, s) {
  const ymHoy = hoy().slice(0, 7), fotos = datos.fotos || {}, cEn = cartasEn();
  const ini = [s.length ? s[0].f.slice(0, 7) : null, ...Object.keys(fotos)].filter(Boolean).sort()[0];
  if (!ini) return [];
  const out = [];
  for (let ym = ini; ym <= ymHoy; ym = mesMas(ym, 1)) {
    const fin = ym === ymHoy ? hoy() : finMes(ym), foto = fotos[ym], p = enSerie(s, fin);
    const inv = ym === ymHoy ? c.valor : foto ? foto.inv : p ? p.valor : 0;
    const liq = ym === ymHoy ? liquidez() : foto ? foto.liq : null;
    const cartas = !cartasSuman() ? 0 : ym === ymHoy ? (NB9 ? NB9.valor : 0) : foto && foto.cartas ? foto.cartas : cEn(fin) || 0;
    out.push({ ym, inv, liq, cartas, total: inv + (liq || 0) + cartas });
  }
  return out;
}
let ULT_PATRI = [];
function tipPatri(m) {
  const mt = mesTexto(m.ym);
  return `<b>${esc(mt[0].toUpperCase() + mt.slice(1))}</b> · ${eur0.format(m.total)}<br><span class="muted">inversiones ${eur0.format(m.inv)}${m.liq != null ? ` · liquidez ${eur0.format(m.liq)}` : " · liquidez sin datos"}${m.cartas ? ` · cartas ${eur0.format(m.cartas)}` : ""}</span>`;
}
document.addEventListener("click", (e) => {
  const g = e.target.closest("[data-patri-i]"); if (!g) return;
  const m = ULT_PATRI[Number(g.dataset.patriI)]; if (!m) return;
  $$("#patri [data-patri-i]").forEach((x) => x.classList.toggle("sel", x === g));
  $("#tip-patri").innerHTML = tipPatri(m);
});
function pintarPatrimonio(c, s) {
  const card = $("#c-patri"); if (!card) return;
  const ms = mesesPatrimonio(c, s);
  if (ms.length < 1) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");
  const ult = ms.slice(-12); ULT_PATRI = ult; const conLiq = ult.filter((m) => m.liq != null);
  const W = 320, H = 130, base = H - 18, paso = W / ult.length, bw = Math.min(18, paso * 0.6);
  const mx = Math.max(1, ...ult.map((m) => m.total));
  const barras = ult.map((m, i) => {
    const x = i * paso + paso / 2, k = (base - 6) / mx;
    const hi = m.inv * k, hl = (m.liq || 0) * k, hc = m.cartas * k;
    return `<g data-patri-i="${i}" class="${i === ult.length - 1 ? "sel" : ""}"><rect x="${x - paso / 2}" y="0" width="${paso}" height="${H}" fill="transparent"/><rect x="${x - bw / 2}" y="${base - hi}" width="${bw}" height="${Math.max(hi, 0)}" fill="#E9C46A" rx="2"/>
      <rect x="${x - bw / 2}" y="${base - hi - hl}" width="${bw}" height="${Math.max(hl, 0)}" fill="#8FA399" rx="2"/>
      ${hc ? `<rect x="${x - bw / 2}" y="${base - hi - hl - hc}" width="${bw}" height="${hc}" fill="#7FD1A8" rx="2"/>` : ""}
      <text x="${x}" y="${H - 3}" text-anchor="middle" font-size="10" fill="#8FA399">${mesTexto(m.ym).slice(0, 1).toUpperCase()}</text></g>`;
  }).join("");
  const filas = ms.slice(-7).reverse().map((m, i, a) => {
    const prev = ms[ms.length - 2 - i], comparable = prev && (prev.liq != null) === (m.liq != null);
    const d = comparable ? m.total - prev.total : null;
    const mt = mesTexto(m.ym);
    return `<div class="kv"><span>${esc(mt[0].toUpperCase() + mt.slice(1))}${m.ym === hoy().slice(0, 7) ? " · hoy" : ""}</span>
      <span><b>${eur0.format(m.total)}</b>${d != null ? ` <span class="small ${claseSigno(d)}">${signo(d, eur0)}</span>` : m.liq == null ? ` <span class="muted small">solo inversiones</span>` : ""}</span></div>`;
  }).join("");
  const a = ms.find((m) => m.ym === `${hoy().slice(0, 4)}-01`) ? ms[ms.findIndex((m) => m.ym === `${hoy().slice(0, 4)}-01`) - 1] : null, z = ms[ms.length - 1];
  const ytd = a && a.liq != null ? z.total - a.total : null;
  sumTxt("sum-patri", ytd != null ? `este año <span class="${claseSigno(ytd)}">${signo(ytd, eur0)}</span>` : eur0.format(z.total));
  $("#patri").innerHTML = `<svg class="g-barras" viewBox="0 0 ${W} ${H}">${barras}</svg>
    <div class="tip-patri small" id="tip-patri">${tipPatri(ult[ult.length - 1])}</div>
    <div class="leyenda small" style="margin:2px 0 10px"><span class="l-valor">Inversiones</span><span class="l-liq">Liquidez</span>${ult.some((m) => m.cartas) ? `<span class="l-cartas">Cartas</span>` : ""}</div>
    ${filas}
    ${conLiq.length < ult.length ? `<p class="nota">La liquidez de cada mes se guarda desde ${esc(mesTexto((ms.find((m) => m.liq != null) || z).ym))}; antes solo se ven las inversiones. Cada mes queda guardado el último valor que vio Panoja.</p>` : `<p class="nota">Cada mes guarda el último valor que vio Panoja (inversiones + liquidez${cartasSuman() ? " + cartas" : ""}).</p>`}`;
}

// ------------------------------------------------------------ tu año

let anoSel = null;
function datosAno(y, c, s) {
  const ymHoy = mesDe(hoy()), meses = [];
  for (let m = 1; m <= 12; m++) { const ym = `${y}-${String(m).padStart(2, "0")}`; if (ym > ymHoy) break; meses.push({ ym, ...totalesMes(ym) }); }
  const con = meses.filter((m) => m.a.length);
  const sum = (k) => con.reduce((t, m) => t + m[k], 0);
  const ing = sum("ing"), gas = sum("gas"), aho = sum("aho");
  const porCat = {}, porCom = {};
  let nGastos = 0;
  for (const m of con) for (const x of m.a) {
    if (x.tipo !== "gasto" || x.cat === NO_CUENTA) continue;
    nGastos++;
    porCat[x.cat] = (porCat[x.cat] || 0) + x.importe;
    const k = claveFijo(x.comercio || x.nota || "");
    if (k.length >= 3) { const o = (porCom[k] ||= { n: 0, v: 0, nombre: x.comercio || x.nota }); o.n++; o.v += x.importe; }
  }
  const caro = con.reduce((r, m) => (!r || m.gas > r.gas ? m : r), null);
  const ahorrador = con.reduce((r, m) => (!r || m.aho > r.aho ? m : r), null);
  const finY = String(y) === hoy().slice(0, 4) ? hoy() : `${y}-12-31`;
  const a = enSerie(s, `${y - 1}-12-31`), b = enSerie(s, finY);
  const invertido = b ? b.neto - (a ? a.neto : 0) : 0, mercado = b ? b.valor - (a ? a.valor : 0) - invertido : 0;
  const fotos = datos.fotos || {}, ini = fotos[`${y - 1}-12`], fin = String(y) === hoy().slice(0, 4) ? { inv: c.valor, liq: liquidez() } : fotos[`${y}-12`];
  const patri = ini && fin && ini.liq != null ? (fin.inv + fin.liq) - (ini.inv + ini.liq) : null;
  // mismo tramo del año anterior, para comparar
  const prevGas = con.reduce((t, m) => t + totalesMes(`${y - 1}${m.ym.slice(4)}`).gas, 0);
  const dias = con.length ? diasEntre(periodoMes(con[0].ym)[0], String(y) === hoy().slice(0, 4) ? hoy() : periodoMes(con[con.length - 1].ym)[1]) + 1 : 0;
  return { y, con, ing, gas, aho, tasa: ing ? aho / ing : null, cats: Object.entries(porCat).sort((p, q) => q[1] - p[1]), coms: Object.values(porCom).sort((p, q) => q.v - p.v).slice(0, 3),
    caro, ahorrador, invertido, mercado, patri, prevGas, dias, nGastos, actual: String(y) === hoy().slice(0, 4) };
}
function pintarAno(c, s) {
  const card = $("#c-ano"); if (!card) return;
  const anos = new Set();
  (datos.dinero || []).concat(externos()).forEach((x) => anos.add(x.fecha.slice(0, 4)));
  c.ops.forEach((o) => anos.add(o.fecha.slice(0, 4)));
  const lista = [...anos].filter((y) => y <= hoy().slice(0, 4)).sort();
  if (!lista.length) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");
  if (!anoSel || !lista.includes(anoSel)) anoSel = lista[lista.length - 1];
  const d = datosAno(Number(anoSel), c, s);
  $("#ano-tit").textContent = `Tu ${anoSel}`;
  sumTxt("sum-ano", d.aho ? `ahorrado <span class="aho">${eur0.format(d.aho)}</span>` : "");
  const mesN = (m) => { const t = mesTexto(m.ym).split(" ")[0]; return t[0].toUpperCase() + t.slice(1); };
  const topG = d.cats.slice(0, 6), mxC = topG.length ? topG[0][1] : 1;
  const varGas = d.prevGas > 0 ? d.gas / d.prevGas - 1 : null;
  $("#ano").innerHTML = (lista.length > 1 ? `<div class="rangos">${lista.slice(-4).map((y) => `<button type="button" data-ano="${y}" class="${y === anoSel ? "on" : ""}">${y}</button>`).join("")}</div>` : "")
    + (d.actual ? `<p class="muted small" style="margin:0 0 8px">Año en curso: hasta hoy, de nómina a nómina.</p>` : "")
    + `<div class="g-kpis" style="margin-bottom:10px">
        <div><span>Ingresado</span><b class="pos">${eur0.format(d.ing)}</b></div>
        <div><span>Gastado</span><b class="neg">${eur0.format(d.gas)}</b></div>
        <div><span>Ahorrado${d.tasa != null && d.aho > 0 ? ` · ${pct.format(d.tasa)}` : ""}</span><b class="aho">${eur0.format(d.aho)}</b></div>
      </div>`
    + (d.invertido || d.mercado ? `<div class="kv"><span>Has invertido</span><span>${eur0.format(d.invertido)}</span></div>
       <div class="kv"><span>El mercado te ha dado</span><span class="${claseSigno(d.mercado)}">${signo(d.mercado, eur0)}</span></div>` : "")
    + (d.patri != null ? `<div class="kv fuerte"><span>Tu patrimonio ha crecido</span><span class="${claseSigno(d.patri)}">${signo(d.patri, eur0)}</span></div>` : "")
    + (topG.length ? `<p class="muted small" style="margin:14px 0 6px">En qué se te fue</p>` + topG.map(([k, v]) => `<div class="rep"><div class="rep-cab"><span>${esc(k)}</span><span><b>${eur0.format(v)}</b> <span class="muted">· ${pct.format(v / d.gas)}</span></span></div>
        <div class="barra"><i style="width:${((v / mxC) * 100).toFixed(1)}%;background:${colorCat(k)}"></i></div></div>`).join("") : "")
    + (d.coms.length ? `<p class="muted small" style="margin:14px 0 4px">Donde más has gastado</p>` + d.coms.map((o, i) => `<div class="kv"><span>${i + 1}. ${esc(o.nombre)} <span class="small">· ${o.n} ${o.n === 1 ? "vez" : "veces"}</span></span><span>${eur0.format(o.v)}</span></div>`).join("") : "")
    + `<p class="muted small" style="margin:14px 0 4px">Datos curiosos</p>`
    + (d.caro ? `<div class="kv"><span>Mes más caro</span><span>${esc(mesN(d.caro))} · ${eur0.format(d.caro.gas)}</span></div>` : "")
    + (d.ahorrador && d.ahorrador.aho > 0 ? `<div class="kv"><span>Mes que más ahorraste</span><span>${esc(mesN(d.ahorrador))} · ${eur0.format(d.ahorrador.aho)}</span></div>` : "")
    + (d.dias ? `<div class="kv"><span>Gasto medio al día</span><span>${eur.format(d.gas / d.dias)}</span></div>` : "")
    + (d.nGastos ? `<div class="kv"><span>Pagos apuntados</span><span>${d.nGastos}</span></div>` : "")
    + (varGas != null ? `<div class="kv"><span>Frente a ${d.y - 1} (mismos meses)</span><span class="${varGas > 0 ? "neg" : "pos"}">${varGas > 0 ? "+" : "−"}${pct.format(Math.abs(varGas))} de gasto</span></div>` : "")
    + `<button class="btn btn-sec" type="button" data-copiar-ano style="margin-top:12px">Copiar resumen</button>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-ano]");
  if (b) { anoSel = b.dataset.ano; const c = cartera(); pintarAno(c, serie(c.ops)); return; }
  if (e.target.closest("[data-copiar-ano]")) {
    const c = cartera(), d = datosAno(Number(anoSel), c, serie(c.ops));
    const t = [`Mi ${d.y} en Panoja${d.actual ? " (hasta hoy)" : ""}`,
      `Ingresado ${eur0.format(d.ing)} · Gastado ${eur0.format(d.gas)} · Ahorrado ${eur0.format(d.aho)}${d.tasa != null ? ` (${pct.format(d.tasa)})` : ""}`,
      d.invertido ? `Invertido ${eur0.format(d.invertido)} · Mercado ${signo(d.mercado, eur0)}` : "",
      d.patri != null ? `Patrimonio ${signo(d.patri, eur0)}` : "",
      d.cats.length ? `Top gasto: ${d.cats.slice(0, 3).map(([k, v]) => `${k} ${eur0.format(v)}`).join(", ")}` : ""].filter(Boolean).join("\n");
    copiar(t, "Resumen copiado");
  }
});

// ------------------------------------------------------------ otros activos (Trade Republic, acciones…)

function pintarOtros() {
  const el = $("#lista-otros"); if (!el) return;
  el.innerHTML = (datos.otros || []).map((o) => `<div class="mov"><div class="izq"><div class="t">${esc(o.nombre)}${o.donde ? ` · ${esc(o.donde)}` : ""}</div>
    <div class="muted small">${eur.format(o.valor)} · invertido ${eur.format(o.invertido || 0)} · actualizado ${fechaCorta(o.act || o.fecha)}</div></div>
    <div style="display:flex;align-items:center"><button class="pill" type="button" data-valor-otro="${esc(o.id)}">Valor</button><button class="x" type="button" data-quitar-otro="${esc(o.id)}" title="Quitar">✕</button></div></div>`).join("");
}
function actualizarOtro(id) {
  const o = (datos.otros || []).find((x) => x.id === id); if (!o) return;
  const v = leerNum(prompt(`Valor actual de ${o.nombre} (€):`, String(o.valor).replace(".", ",")) ?? "");
  if (v == null || v < 0) return;
  const inv = leerNum(prompt(`Dinero invertido en total (€). Cámbialo si has comprado o vendido:`, String(o.invertido || 0).replace(".", ",")) ?? "");
  o.valor = v; if (inv != null && inv >= 0) o.invertido = inv; o.act = hoy();
  guardar();
}
$("#f-otro")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target, valor = leerNum(f.valor.value), inv = leerNum(f.invertido.value);
  if (valor == null) return;
  (datos.otros ||= []).push({ id: uid(), nombre: f.nombre.value.trim(), donde: f.donde.value.trim(), valor, invertido: inv ?? valor, fecha: f.fecha.value || hoy(), act: hoy() });
  f.reset(); f.donde.value = "Trade Republic"; f.fecha.value = hoy();
  guardar();
});
document.addEventListener("click", (e) => {
  const v = e.target.closest("[data-valor-otro]");
  if (v) { e.preventDefault(); e.stopPropagation(); actualizarOtro(v.dataset.valorOtro); return; }
  const q = e.target.closest("[data-quitar-otro]");
  if (q && confirm("¿Quitar este activo?")) { datos.otros = (datos.otros || []).filter((x) => x.id !== q.dataset.quitarOtro); guardar(); }
});

// El botón ＋ se aparta al bajar y vuelve al subir
{ let yAnt = 0; addEventListener("scroll", () => { const y = scrollY; $$(".fab").forEach((f) => f.classList.toggle("oculto", y > yAnt + 4 && y > 80)); if (Math.abs(y - yAnt) > 4) yAnt = y; }, { passive: true }); }

// ------------------------------------------------------------ previsión de fin de mes

// Fechas de un día del mes que caen dentro de tu periodo (de nómina a nómina puede abarcar dos meses)
function fechasDia(dia, ini, fin) {
  const out = [];
  for (const ym of [...new Set([ini.slice(0, 7), fin.slice(0, 7)])]) {
    const f = `${ym}-${String(Math.min(Number(dia) || 1, Number(finMes(ym).slice(8)))).padStart(2, "0")}`;
    if (f >= ini && f <= fin) out.push(f);
  }
  return out;
}
function prevision(ym) {
  if (ym !== mesDe(hoy())) return null;
  const h = hoy(), [ini] = periodoMes(ym), fin = finEstimado(ym);
  if (h >= fin) return null;
  const t = totalesMes(ym), pend = [], idsMes = new Set(t.a.map((x) => x.id));
  for (const r of datos.recurrentes || []) {
    if (r.tipo === "ingreso" && r.cat === "Nómina") continue;
    for (const f of fechasDia(r.dia, ini, fin)) if (f > h && f >= r.desde && (!r.hasta || f <= r.hasta) && !(r.omitidas || []).includes(f)) pend.push({ nombre: r.nota || r.cat, tipo: r.tipo, cat: r.cat, importe: Number(r.importe) || 0, fecha: f });
  }
  for (const fj of detectarFijos()) {
    if (fj.cat === "Nómina" || [...fj.ids].some((i) => idsMes.has(i))) continue;
    const f = fechasDia(fj.dia, ini, fin).find((x) => x > h);
    if (f) pend.push({ nombre: fj.nombre, tipo: fj.tipo, cat: fj.cat, importe: fj.importe, fecha: f });
  }
  pend.sort((a, b) => (a.fecha < b.fecha ? -1 : 1));
  const fij = idsFijos();
  const varGas = t.a.filter((x) => x.tipo === "gasto" && x.cat !== NO_CUENTA && !x.rec && !fij.has(x.id)).reduce((s, x) => s + x.importe, 0);
  const van = diasEntre(ini, h) + 1, quedan = diasEntre(h, fin);
  let ritmo = van >= 4 ? varGas / van : null;
  if (ritmo == null) { const m = mediasMensuales(); ritmo = m ? m.gas / 30 * 0.6 : 0; } // al principio de mes: tu media (sin fijos, aprox.)
  const pg = pend.filter((x) => x.tipo === "gasto").reduce((s, x) => s + x.importe, 0);
  const pa = pend.filter((x) => x.tipo === "ahorro").reduce((s, x) => s + x.importe, 0);
  const pi = pend.filter((x) => x.tipo === "ingreso").reduce((s, x) => s + x.importe, 0);
  const gasVar = ritmo * quedan;
  return { final: t.libre - pg - pa + pi - gasVar, ahora: t.libre, pend, pg, pa, pi, gasVar, ritmo, quedan, fin };
}
function htmlPrevision(p) {
  if (!p) return "";
  return `<details class="prevision"><summary><span>Previsión a fin de mes <em class="muted">(${esc(fechaCorta(p.fin))})</em></span><b class="${p.final >= 0 ? "pos" : "neg"}">${p.final >= 0 ? "" : "−"}${eur0.format(Math.abs(p.final))}</b></summary>
    <div class="kv"><span>Te quedan hoy</span><span>${eur0.format(p.ahora)}</span></div>
    ${p.pg ? `<div class="kv"><span>Fijos que faltan</span><span class="neg">−${eur0.format(p.pg)}</span></div>` : ""}
    ${p.pa ? `<div class="kv"><span>Ahorro que falta</span><span class="aho">−${eur0.format(p.pa)}</span></div>` : ""}
    ${p.pi ? `<div class="kv"><span>Ingresos que faltan</span><span class="pos">+${eur0.format(p.pi)}</span></div>` : ""}
    <div class="kv"><span>Día a día (${eur.format(p.ritmo)}/día × ${p.quedan} días)</span><span class="neg">−${eur0.format(p.gasVar)}</span></div>
    ${p.pend.length ? `<p class="muted small" style="margin:8px 0 2px">Fijos pendientes</p>` + p.pend.map((x) => `<div class="kv small"><span>${esc(fechaCorta(x.fecha))} · ${esc(x.nombre)}</span><span>${x.tipo === "ingreso" ? "+" : "−"}${eur.format(x.importe)}</span></div>`).join("") : ""}
    <p class="nota">Lo que te quedaría en la cuenta sin gastar ni apartar al cobrar la próxima nómina, si sigues al ritmo de este mes (sin contar los fijos).</p></details>`;
}

// ------------------------------------------------------------ buscador de apuntes

let gBuscar = "";
function todosLosApuntes() {
  const fechas = (datos.dinero || []).concat(externos()).map((x) => x.fecha).concat((datos.recurrentes || []).map((r) => r.desde)).filter(Boolean).sort();
  if (!fechas.length) return [];
  const out = [];
  for (let ym = fechas[0].slice(0, 7), fin = hoy().slice(0, 7); ym <= fin; ym = mesMas(ym, 1)) out.push(...apuntesDelCalendario(ym));
  return out;
}
function pintarBusqueda() {
  const q = normCom(gBuscar).normalize("NFD").replace(/[̀-ͯ]/g, "");
  const sinTilde = (t) => normCom(t).normalize("NFD").replace(/[̀-ͯ]/g, "");
  const a = todosLosApuntes().filter((x) => sinTilde(`${x.nota || ""} ${x.comercio || ""} ${x.cat}`).includes(q)).sort((p, r) => (p.fecha < r.fecha ? 1 : -1));
  const gas = a.filter((x) => x.tipo === "gasto" && x.cat !== NO_CUENTA), y = hoy().slice(0, 4);
  const tot = gas.reduce((s, x) => s + x.importe, 0), totY = gas.filter((x) => x.fecha.startsWith(y)).reduce((s, x) => s + x.importe, 0);
  const meses = gas.length ? diasEntre(gas[gas.length - 1].fecha.slice(0, 7) + "-01", hoy()) / 30.44 : 0;
  const ing = a.filter((x) => x.tipo === "ingreso" && x.cat !== NO_CUENTA).reduce((s, x) => s + x.importe, 0);
  $("#g-lista").innerHTML = a.length ? `<div class="g-kpis" style="margin-bottom:10px">
      <div><span>${gas.length} pago${gas.length === 1 ? "" : "s"}</span><b class="neg">${eur0.format(tot)}</b></div>
      <div><span>En ${y}</span><b>${eur0.format(totY)}</b></div>
      <div><span>Al mes</span><b>${eur0.format(meses >= 1 ? tot / meses : tot)}</b></div></div>
      ${ing ? `<p class="muted small" style="margin:0 0 8px">Además, ${eur0.format(ing)} de ingresos con «${esc(gBuscar)}».</p>` : ""}
      ${listaPorDia(a.slice(0, 80))}${a.length > 80 ? `<p class="nota">Se ven los 80 más recientes de ${a.length}.</p>` : ""}`
    : `<p class="muted small">Nada con «${esc(gBuscar)}».</p>`;
}
document.addEventListener("input", (e) => {
  if (e.target.id !== "g-buscar") return;
  gBuscar = e.target.value.trim();
  if (gBuscar.length >= 2) pintarBusqueda(); else pintarGastos(cartera());
});

// ------------------------------------------------------------ cargos raros

function pintarRarezas() {
  const card = $("#c-raro"); if (!card) return;
  const rs = rarezas(45);
  card.classList.toggle("hidden", !rs.length);
  if (!rs.length) return;
  const txt = (r) => (r.tipo === "subida" ? `Antes ${eur.format(r.antes)} · <span class="neg">+${eur.format(r.importe - r.antes)}</span>`
    : r.tipo === "nuevo" ? "Fijo nuevo: dos meses seguidos" : `Mucho más de lo normal (sueles pagar ${eur0.format(r.tipico)})`);
  $("#raro").innerHTML = rs.map((r) => `<div class="mov" data-editar-ap="${esc(r.id)}" style="cursor:pointer">
      <span class="ico-raro ${r.tipo}">${r.tipo === "subida" ? "↗" : r.tipo === "nuevo" ? "＋" : "!"}</span>
      <div class="izq"><div class="t">${esc(r.nombre)}</div><div class="muted small">${esc(fechaCorta(r.fecha))} · ${txt(r)}</div></div>
      <div style="display:flex;align-items:center;margin-left:auto"><b>−${eur.format(r.importe)}</b><button class="x" type="button" data-ok-raro="${esc(r.id)}" title="Está bien">✓</button></div></div>`).join("")
    + `<p class="nota">Toca ✓ si está bien y desaparece. Si tienes los avisos activados, te llegan al móvil en cuanto los ve el banco.</p>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-ok-raro]"); if (!b) return;
  e.stopPropagation();
  datos.rarezasIgnoradas = [...new Set([...(datos.rarezasIgnoradas || []), b.dataset.okRaro])].slice(-300);
  guardar(false); pintarRarezas();
}, true);

// ------------------------------------------------------------ modo privado (solo en este dispositivo)

function ponPrivado(on) {
  document.body.classList.toggle("privado", on);
  try { localStorage.setItem("panoja:privado", on ? "1" : ""); } catch (e) {}
  const b = $("#b-privado"); if (b) { b.setAttribute("aria-pressed", on); b.innerHTML = on ? OJO_NO : OJO; }
}
const OJO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
const OJO_NO = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7c1.9 0 3.6-.6 5-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`;
$("#b-privado")?.addEventListener("click", () => ponPrivado(!document.body.classList.contains("privado")));
try { ponPrivado(localStorage.getItem("panoja:privado") === "1"); } catch (e) { ponPrivado(false); }

// ------------------------------------------------------------ ventas (cartas, relojes, ropa…) y Hacienda

// Ganancia de una venta para Hacienda: (precio − gastos de venta) − (coste + gastos de compra).
// Si era para ti y pierdes, Hacienda no deja restar esa pérdida (es "consumo"); si lo compraste para vender o invertir, sí.
function calcVenta(v) {
  const transm = (Number(v.precio) || 0) - (Number(v.gastosVenta) || 0);
  const sinCoste = v.coste === "" || v.coste == null;
  const adq = sinCoste ? 0 : (Number(v.coste) || 0) + (Number(v.gastosCompra) || 0);
  const gan = transm - adq;
  const cuenta = gan > 0 ? gan : v.uso === "reventa" ? gan : 0;
  return { transm, adq, gan, cuenta, sinCoste };
}
function ventasAno(y) { return (datos.ventas || []).filter((v) => v.fecha.startsWith(String(y))); }
// Lo que añaden tus ventas al impuesto: impuesto con ventas − impuesto sin ellas (el resto de tu Renta igual)
function impuestoVentas(y) {
  const c = cartera(), d = datosRenta(c, String(y));
  return { base: d.base, conVentas: d.imp, sinVentas: impuestoAhorro(d.baseSinVentas), extra: d.imp - impuestoAhorro(d.baseSinVentas), Gv: d.Gv };
}

let vtAno = null, vtBuscar = "", vtEdit = null, vtUso = "personal", vtTickets = [];
function pintarVentas() {
  if (!$("#v-ventas")) return;
  const todas = datos.ventas || [], yAct = hoy().slice(0, 4);
  const anos = [...new Set(todas.map((v) => v.fecha.slice(0, 4)).concat(yAct))].sort().slice(-4);
  if (!vtAno || !anos.includes(vtAno)) vtAno = yAct;
  const vs = ventasAno(vtAno), cs = vs.map(calcVenta);
  const vendido = vs.reduce((s, v) => s + (Number(v.precio) || 0), 0), benef = cs.reduce((s, c) => s + c.gan, 0);
  const iv = impuestoVentas(vtAno);
  $("#vt-anos").innerHTML = anos.map((a) => `<button type="button" data-vt-ano="${a}" class="${a === vtAno ? "on" : ""}">${a}</button>`).join("");
  $("#vt-kpis").innerHTML = `<div><span>${vs.length} venta${vs.length === 1 ? "" : "s"}</span><b>${eur0.format(vendido)}</b></div>
    <div><span>Beneficio</span><b class="${claseSigno(benef)}">${signo(benef, eur0)}</b></div>
    <div><span>A Hacienda</span><b class="${iv.extra > 0.5 ? "neg" : ""}">${eur0.format(Math.max(0, iv.extra))}</b></div>`;
  const sin = vs.filter((v) => calcVenta(v).sinCoste), sinTicket = vs.filter((v) => calcVenta(v).gan > 0 && !(v.tickets || []).length);
  const perdNo = cs.filter((c, i) => c.gan < 0 && vs[i].uso !== "reventa").reduce((s, c) => s + c.gan, 0);
  $("#vt-hacienda").innerHTML = `<div class="kv"><span>Ganancias que declaras<br><em class="muted small">Casilla 1624 y siguientes (otros elementos patrimoniales)</em></span><span class="${claseSigno(iv.Gv)}">${signo(iv.Gv)}</span></div>
    ${perdNo ? `<div class="kv"><span>Pérdidas que no cuentan<br><em class="muted small">Cosas tuyas vendidas por menos de lo que costaron</em></span><span class="muted">${eur.format(perdNo)}</span></div>` : ""}
    <div class="kv"><span>Te pedirán por tus ventas<br><em class="muted small">${iv.Gv > 0 ? `Del ${pct.format(iv.extra / iv.Gv)} de media, según el resto de tu Renta del ahorro` : "Solo tributa lo que ganas"}</em></span><span><b>${eur.format(Math.max(0, iv.extra))}</b></span></div>
    ${sin.length ? `<p class="nota neg">⚠️ ${sin.length} venta${sin.length > 1 ? "s" : ""} sin precio de compra: cuentan enteras como ganancia. Apunta lo que te costaron.</p>` : ""}
    ${sinTicket.length ? `<p class="nota">📷 ${sinTicket.length} venta${sinTicket.length > 1 ? "s" : ""} con ganancia sin justificante. Si Hacienda pregunta, el ticket de compra demuestra cuánto pagaste.</p>` : ""}
    <div class="fila" style="margin-top:10px"><button class="btn btn-sec" type="button" data-copiar-ventas>Copiar para la Renta</button><button class="btn btn-sec" type="button" data-compartir-tickets>Justificantes</button></div>`;
  pintarDac7(vs);
  pintarListaVentas();
  $("#c-tickets-sql").classList.toggle("hidden", !(NUBE && datos.nube) || datos.ticketsNube !== false);
}
// DAC7: las plataformas informan a Hacienda de quien hace 30 ventas o más, o vende 2.000 € o más, en un año
function pintarDac7(vs) {
  const por = {};
  for (const v of vs) { if (["En mano", "Otra"].includes(v.plataforma)) continue; const o = (por[v.plataforma] ||= { n: 0, v: 0 }); o.n++; o.v += Number(v.precio) || 0; }
  const ent = Object.entries(por).sort((a, b) => b[1].v - a[1].v);
  const avisan = ent.filter(([, o]) => o.n >= 30 || o.v >= 2000);
  sumTxt("sum-dac7", avisan.length ? `<span class="neg">${avisan.map(([k]) => esc(k)).join(", ")} informa${avisan.length > 1 ? "n" : ""}</span>` : ent.length ? "nadie informa aún" : "");
  $("#dac7").innerHTML = (ent.length ? ent.map(([k, o]) => {
    const p = Math.max(o.n / 30, o.v / 2000), on = p >= 1;
    return `<div class="rep"><div class="rep-cab"><span>${esc(k)}</span><span><b>${o.n}</b> <span class="muted">/ 30 ventas · </span><b>${eur0.format(o.v)}</b> <span class="muted">/ 2.000 €</span></span></div>
      <div class="barra"><i style="width:${Math.min(100, p * 100).toFixed(1)}%;background:${on ? "#F2766B" : p >= 0.7 ? "#E9C46A" : "#4CC38A"}"></i></div>
      <div class="muted small" style="margin-top:3px">${on ? `<span class="neg">${esc(k)} enviará tus ventas de ${vtAno} a Hacienda</span> (modelo 238, en enero).` : `Informará si llegas a 30 ventas o a 2.000 €.`}</div></div>`;
  }).join("") : `<p class="muted small">Aún no hay ventas en plataformas este año.</p>`)
    + `<p class="nota">Desde 2024, Vinted, Wallapop, eBay y compañía avisan a Hacienda de quien vende <b>30 veces o más, o 2.000 € o más</b> al año en su plataforma (norma DAC7). Que informen no significa que debas pagar: solo tributa lo que ganas. Pero Hacienda verá tus ventas y puede pedirte que justifiques lo que pagaste.</p>`
    + (vs.filter((v) => v.uso === "reventa" && calcVenta(v).gan > 0).length >= 25 ? `<p class="nota neg">Muchas ventas con beneficio de cosas compradas para vender: si es habitual, Hacienda puede considerarlo una actividad económica (alta de autónomo e IVA). Consúltalo con un asesor.</p>` : "");
}
function pintarListaVentas() {
  const q = normCom(vtBuscar);
  let vs = (vtBuscar.length >= 2 ? datos.ventas || [] : ventasAno(vtAno)).slice().sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  if (q.length >= 2) vs = vs.filter((v) => normCom(`${v.articulo} ${v.cat} ${v.plataforma} ${v.nota || ""}`).includes(q));
  $("#vt-lista").innerHTML = vs.length ? vs.map((v) => {
    const c = calcVenta(v), nt = (v.tickets || []).length;
    return `<div class="mov mov-inv" data-ver-venta="${esc(v.id)}">
      <span class="ico-mov" style="--c:${colorVenta(v.cat)}">${ICO_CAT[v.cat] || "•"}</span>
      <div class="izq"><div class="t">${esc(v.articulo)}</div>
        <div class="muted small">${esc(fechaCorta(v.fecha))} · ${esc(v.plataforma)}${nt ? ` · 📎${nt}` : c.gan > 0 ? ' · <span class="neg">sin ticket</span>' : ""}${c.sinCoste ? ' · <span class="neg">sin coste</span>' : ""}</div></div>
      <div class="der" style="text-align:right"><b>${eur.format(v.precio)}</b><div class="small ${claseSigno(c.gan)}">${signo(c.gan)}</div></div></div>`;
  }).join("") : `<p class="muted small">${vtBuscar.length >= 2 ? "Nada con esa búsqueda." : "Aún no has apuntado ventas este año. Toca ＋ al vender algo: lo que vendes, lo que te costó y la foto del ticket."}</p>`;
}
const ICO_CAT = { Cartas: "🃏", Sellado: "📦", Relojes: "⌚", Ropa: "👕", "Electrónica": "📱", Otros: "•" };
const colorVenta = (k) => ({ Cartas: "#F7931A", Sellado: "#B388EB", Relojes: "#E9C46A", Ropa: "#5BC0BE", "Electrónica": "#5FA8D3" })[k] || "#8FA399";

// ---- formulario
function abrirVenta(id) {
  const f = $("#f-venta"), v = (datos.ventas || []).find((x) => x.id === id);
  vtEdit = v ? v.id : null; f.reset();
  $("#vt-tit").textContent = v ? "Venta" : "Nueva venta";
  $("#vt-borrar").classList.toggle("hidden", !v);
  f.fecha.value = hoy();
  if (v) for (const k of ["articulo", "cat", "plataforma", "fecha", "precio", "gastosVenta", "fechaCompra", "coste", "gastosCompra", "nota"]) if (f[k] && v[k] != null) f[k].value = v[k];
  vtUso = v ? v.uso || "personal" : "personal"; vtTickets = v ? [...(v.tickets || [])] : [];
  pintarUso(); pintarTicketsForm(); calcForm();
  $("#d-venta").showModal();
}
function pintarUso() {
  $$("#vt-uso [data-uso]").forEach((b) => b.classList.toggle("on", b.dataset.uso === vtUso));
  $("#vt-uso-txt").textContent = vtUso === "personal" ? "Cosas que compraste para usar tú. Si las vendes con pérdida, esa pérdida no se puede restar en la Renta." : "Cartas, relojes o sellado comprados para vender o como inversión. Las pérdidas sí se restan de tus ganancias.";
}
function leerForm() {
  const f = $("#f-venta"), n = (x) => (x.value === "" ? "" : Math.round(parseFloat(x.value.replace(",", ".")) * 100) / 100);
  return { articulo: f.articulo.value.trim(), cat: f.cat.value, plataforma: f.plataforma.value, fecha: f.fecha.value, precio: n(f.precio) || 0, gastosVenta: n(f.gastosVenta) || 0,
    fechaCompra: f.fechaCompra.value, coste: n(f.coste), gastosCompra: n(f.gastosCompra) || 0, uso: vtUso, nota: f.nota.value.trim(), tickets: vtTickets };
}
function calcForm() {
  const v = leerForm(), c = calcVenta(v);
  $("#vt-calc").innerHTML = !v.precio ? "" : c.sinCoste ? `<span>Sin precio de compra</span><span class="neg">todo cuenta: ${eur.format(c.transm)}</span>`
    : `<span>${c.gan >= 0 ? "Ganas" : "Pierdes"}</span><span class="${claseSigno(c.gan)}">${signo(c.gan)}${c.gan < 0 && v.uso !== "reventa" ? ' <em class="muted small">(no cuenta)</em>' : ""}</span>`;
}
async function pintarTicketsForm() {
  const el = $("#vt-tickets");
  el.innerHTML = vtTickets.map((t) => `<button type="button" class="mini-ticket" data-ver-ticket="${esc(t)}"><img alt="" data-tk="${esc(t)}"></button>`).join("");
  for (const t of vtTickets) { const src = await leerTicket(t); const im = el.querySelector(`img[data-tk="${CSS.escape(t)}"]`); if (im && src) im.src = src; }
}
$("#f-venta")?.addEventListener("input", calcForm);
$("#f-venta")?.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = leerForm(); if (!v.articulo || !v.fecha) return;
  datos.ventas ||= [];
  if (vtEdit) Object.assign(datos.ventas.find((x) => x.id === vtEdit), v); else datos.ventas.push({ id: uid(), ...v });
  vtAno = v.fecha.slice(0, 4);
  $("#d-venta").close(); guardar(); pintarVentas();
});
$("#vt-borrar")?.addEventListener("click", async () => {
  if (!vtEdit || !confirm("¿Borrar esta venta y sus justificantes?")) return;
  const v = datos.ventas.find((x) => x.id === vtEdit);
  for (const t of v.tickets || []) borrarTicket(t);
  datos.ventas = datos.ventas.filter((x) => x.id !== vtEdit);
  $("#d-venta").close(); guardar(); pintarVentas();
});
$("#vt-foto")?.addEventListener("change", async (e) => {
  for (const file of e.target.files) {
    try { const id = "tk" + uid(); await guardarTicket(id, await comprimirImagen(file)); vtTickets.push(id); } catch (err) { alert("No se pudo leer la foto"); }
  }
  e.target.value = ""; pintarTicketsForm();
  if (vtEdit) { const v = datos.ventas.find((x) => x.id === vtEdit); v.tickets = [...vtTickets]; guardar(false); }
});
document.addEventListener("click", async (e) => {
  if (e.target.closest("[data-nueva-venta]")) { abrirVenta(null); return; }
  const vv = e.target.closest("[data-ver-venta]"); if (vv) { abrirVenta(vv.dataset.verVenta); return; }
  const u = e.target.closest("[data-uso]"); if (u) { vtUso = u.dataset.uso; pintarUso(); calcForm(); return; }
  const a = e.target.closest("[data-vt-ano]"); if (a) { vtAno = a.dataset.vtAno; pintarVentas(); return; }
  const t = e.target.closest("[data-ver-ticket]"); if (t) { verTicket(t.dataset.verTicket); return; }
  if (e.target.closest("[data-copiar-ventas]")) copiarVentas();
  if (e.target.closest("[data-compartir-tickets]")) compartirTickets();
});
document.addEventListener("input", (e) => { if (e.target.id === "vt-buscar") { vtBuscar = e.target.value.trim(); pintarListaVentas(); } });

function copiarVentas() {
  const vs = ventasAno(vtAno).filter((v) => calcVenta(v).cuenta !== 0).sort((a, b) => (a.fecha < b.fecha ? -1 : 1)), iv = impuestoVentas(vtAno);
  const t = [`Ventas ${vtAno} — Renta, casilla 1624 y siguientes (otros elementos patrimoniales)`,
    ...vs.map((v) => { const c = calcVenta(v); return `· ${v.articulo}: transmisión ${v.fecha} por ${eur.format(c.transm)}; adquisición ${v.fechaCompra || "¿?"} por ${eur.format(c.adq)} → ${signo(c.cuenta)}`; }),
    `Total ganancias: ${signo(iv.Gv)} · impuesto aprox. por las ventas: ${eur.format(Math.max(0, iv.extra))}`].join("\n");
  copiar(t, "Copiado");
}
async function compartirTickets() {
  const vs = ventasAno(vtAno).filter((v) => (v.tickets || []).length);
  if (!vs.length) { alert(`No hay justificantes en ${vtAno}`); return; }
  const files = [];
  for (const v of vs) for (const [i, t] of (v.tickets || []).entries()) {
    const src = await leerTicket(t); if (!src) continue;
    const b = await (await fetch(src)).blob();
    files.push(new File([b], `${v.fecha} ${v.articulo.replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 40)}${i ? ` ${i + 1}` : ""}.jpg`, { type: "image/jpeg" }));
  }
  if (navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files, title: `Justificantes ${vtAno}` }); } catch (e) {} return; }
  for (const f of files) { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); }
}

// ---- fotos de tickets: comprimidas en el móvil, guardadas en este dispositivo (IndexedDB) y en tu Supabase si está tickets.sql
function comprimirImagen(file) {
  return new Promise((ok, mal) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      ok(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = mal; img.src = url;
  });
}
let _idb;
function idb() {
  return (_idb ||= new Promise((ok, mal) => {
    const r = indexedDB.open("panoja", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("tickets");
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  }));
}
async function idbOp(modo, fn) { const db = await idb(); return new Promise((ok, mal) => { const tx = db.transaction("tickets", modo), r = fn(tx.objectStore("tickets")); tx.oncomplete = () => ok(r && r.result); tx.onerror = () => mal(tx.error); }); }
async function guardarTicket(id, data) {
  await idbOp("readwrite", (s) => s.put(data, id));
  if (NUBE && datos.nube) {
    try { await rpc("panoja_ticket_set", { p_token: datos.nube.token, p_id: id, p_data: data }); if (datos.ticketsNube === false) { datos.ticketsNube = true; guardarLocal(); } }
    catch (e) { datos.ticketsNube = false; guardarLocal(); }
  }
}
async function leerTicket(id) {
  try { const v = await idbOp("readonly", (s) => s.get(id)); if (v) return v; } catch (e) {}
  if (NUBE && datos.nube) { try { const d = await rpc("panoja_ticket_get", { p_token: datos.nube.token, p_id: id }); if (d) { idbOp("readwrite", (s) => s.put(d, id)).catch(() => {}); return d; } } catch (e) {} }
  return null;
}
async function borrarTicket(id) {
  try { await idbOp("readwrite", (s) => s.delete(id)); } catch (e) {}
  if (NUBE && datos.nube) rpc("panoja_ticket_del", { p_token: datos.nube.token, p_id: id }).catch(() => {});
}
let tkVisto = null;
async function verTicket(id) {
  tkVisto = id; $("#ticket-img").src = ""; $("#d-ticket").showModal();
  const src = await leerTicket(id); $("#ticket-img").src = src || "";
  if (!src) alert("No encuentro esta foto en este dispositivo ni en la nube");
}
$("#ticket-compartir")?.addEventListener("click", async () => {
  const src = $("#ticket-img").src; if (!src) return;
  const f = new File([await (await fetch(src)).blob()], "justificante.jpg", { type: "image/jpeg" });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch (e) {} }
  else { const a = document.createElement("a"); a.href = src; a.download = f.name; a.click(); }
});
$("#ticket-quitar")?.addEventListener("click", () => {
  if (!tkVisto || !confirm("¿Quitar este justificante?")) return;
  vtTickets = vtTickets.filter((t) => t !== tkVisto); borrarTicket(tkVisto);
  if (vtEdit) { const v = datos.ventas.find((x) => x.id === vtEdit); v.tickets = [...vtTickets]; guardar(false); }
  $("#d-ticket").close(); pintarTicketsForm();
});

// ------------------------------------------------------------ arranque

async function getJSON(url) {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
}

// Vuelta desde el banco (?code=…&state=…): se guarda el código para que la Action termine la conexión
async function vueltaBanco() {
  const q = new URLSearchParams(location.search);
  if (!q.get("state") || !(q.get("code") || q.get("error"))) return false;
  const caja = document.createElement("div");
  caja.className = "vuelta";
  caja.innerHTML = `<div><h2>Conectando tu banco…</h2><p class="muted">Un momento.</p></div>`;
  document.body.appendChild(caja);
  let ok = false;
  try {
    const nube = await getJSON("config/nube.json");
    if (q.get("code")) {
      const ctl = new AbortController(); setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(`${nube.url}/rest/v1/rpc/panoja_banco_code`, { signal: ctl.signal, method: "POST", headers: { apikey: nube.key, "Content-Type": "application/json" }, body: JSON.stringify({ p_state: q.get("state"), p_code: q.get("code") }) });
      ok = r.ok && (await r.json()) === true;
    }
  } catch (e) { ok = false; }
  caja.innerHTML = ok
    ? `<div><h2>✅ Banco autorizado</h2><p class="muted">En menos de un minuto verás tus movimientos en Panoja → Gastos. Ya puedes cerrar esta pestaña y volver a la app.</p><a class="btn" href="./">Abrir Panoja</a></div>`
    : `<div><h2>No se ha podido completar</h2><p class="muted">${q.get("error") ? "El banco no dio permiso." : "El enlace ha caducado."} Vuelve a lanzar «Conectar banco» en GitHub y autoriza en los 12 minutos siguientes.</p><a class="btn" href="./">Abrir Panoja</a></div>`;
  history.replaceState(null, "", location.pathname);
  return true;
}

async function iniciar() {
  await vueltaBanco();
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
  try { EXPLICA = await getJSON("data/explicacion.json"); } catch (e) { EXPLICA = null; }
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
