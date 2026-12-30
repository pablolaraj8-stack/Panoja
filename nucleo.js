"use strict";
/* Dinero — núcleo: fechas, cuentas y liquidez.
   Lo usan la app (index.html) y el widget de Scriptable, para que los dos cuenten igual.
   Todo lee la variable global "datos". Sin DOM. */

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
function mesTexto(ym) { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" }); }
function mesMas(ym, n) { let [y, m] = ym.split("-").map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, "0")}`; }
function finMes(ym) { const [y, m] = ym.split("-").map(Number); return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; }

const normCom = (c) => String(c || "").toLowerCase().replace(/\s+/g, " ").trim();
// ---- liquidez: cuentas que apuntas tú + los euros que tengas en Kraken
function cuentasAuto() {
  const b = datos.banco || {}, out = [];
  const k = b.cripto && b.cripto.kraken;
  if (k && Number(k.eur)) out.push({ id: "auto:kraken", nombre: "Kraken · euros", saldo: Number(k.eur), fecha: k.fecha, fuente: "kraken" });
  return out;
}
// Una cuenta tuya con el nombre de Kraken la sustituye el saldo automático (para no contarla dos veces)
function cuentaSustituida(c, auto = cuentasAuto()) {
  const n = normCom(c.nombre);
  return auto.some((a) => a.fuente && n.includes(a.fuente.split(" ")[0]));
}
// Cuentas compartidas (p. ej. el ahorro con tu pareja): van aparte, no suman a tu liquidez ni a tu patrimonio
const esCompartida = (c) => (datos.cuentasCompartidas || []).includes(c.id);
function todasLasCuentas() {
  const auto = cuentasAuto();
  return auto.concat((datos.cuentas || []).filter((c) => !cuentaSustituida(c, auto)).map((c) => ({ ...c, saldo: Number(c.saldo) || 0 })));
}
// Tu parte de una cuenta compartida (50 % si no dices otra cosa): esa parte sí es tuya y suma
function parteMia(c) { const v = Number((datos.partesCompartidas || {})[c.id]); return Number.isFinite(v) && v >= 0 && v <= 100 ? v : 50; }
function liquidez() {
  if (!Array.isArray(datos.cuentas) && !cuentasAuto().length) return Number(datos.liquidez) || 0;
  return Math.round(todasLasCuentas().reduce((t, c) => t + (esCompartida(c) ? c.saldo * parteMia(c) / 100 : c.saldo), 0) * 100) / 100;
}
// Lo que es de tu pareja en las cuentas compartidas (no suma)
function liquidezAjena() {
  return Math.round(todasLasCuentas().filter(esCompartida).reduce((t, c) => t + c.saldo * (100 - parteMia(c)) / 100, 0) * 100) / 100;
}
function liquidezComun() {
  return Math.round(todasLasCuentas().filter(esCompartida).reduce((t, c) => t + c.saldo, 0) * 100) / 100;
}
const cartasSuman = () => datos.cartasSuman === true;

// ---- otros activos que apuntas a mano (Trade Republic, acciones, un depósito…): valor actual
function valorOtros() { return (datos.otros || []).reduce((t, x) => t + (Number(x.valor) || 0), 0); }

// ---- fecha efectiva de las compras de fondos
// Pides la compra un día (solicitud) pero cuenta con el precio de otro (fecha efectiva, la del valor liquidativo).
// Hasta que pones los datos de la orden, la fecha efectiva se estima con los días hábiles que tardaron tus otras compras.
// scripts/avisos.py repite esta lógica en Python.
const RETARDO_INICIAL = 1;
const seAplaza = (id) => id !== "btc";
function esHabil(f) { const d = new Date(f + "T12:00:00Z").getUTCDay(); return d !== 0 && d !== 6; }
function aHabil(f) { while (!esHabil(f)) f = sumarDias(f, 1); return f; }
function sumarHabiles(f, n) { f = aHabil(f); while (n > 0) { f = aHabil(sumarDias(f, 1)); n--; } return f; }
function habilesEntre(a, b) { let n = 0; a = aHabil(a); while (a < b && n < 60) { a = aHabil(sumarDias(a, 1)); n++; } return n; }
// Por activo: días hábiles (mediana de las últimas 6 órdenes confirmadas) y en cuántas se basa
function retardos() {
  const m = {}, pon = (id, sol, ef) => { if (seAplaza(id) && ef >= sol) { const n = habilesEntre(sol, ef); if (n <= 15) (m[id] ||= []).push([ef, n]); } };
  for (const r of datos.plan || []) for (const [f, a] of Object.entries(r.ajustes || {})) if (a && a.fecha && a.unidades) pon(r.activo, f, a.fecha);
  for (const o of datos.movimientos || []) if (o.solicitud && !o.porConfirmar) pon(o.activo, o.solicitud, o.fecha);
  const out = {};
  for (const [id, xs] of Object.entries(m)) {
    const v = xs.sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 6).map((x) => x[1]).sort((a, b) => a - b);
    out[id] = { dias: v[(v.length - 1) >> 1], n: v.length };
  }
  return out;
}
const retardoDe = (ret, id) => (seAplaza(id) ? (ret[id] ? ret[id].dias : RETARDO_INICIAL) : 0);
// Pone precio, participaciones y estado a una compra o venta. desde(id, f) da el primer precio { fecha, precio } a partir de f.
//   camino: pedida pero aún sin ejecutar · estimada: ya cuenta, con fecha y participaciones estimadas
function resolverOrden(o, ret, desde, h) {
  if (o.porConfirmar && o.tipo !== "venta" && seAplaza(o.activo)) {
    const sol = o.solicitud || o.fecha, prevista = sumarHabiles(sol, retardoDe(ret, o.activo)), p = prevista <= h ? desde(o.activo, prevista) : null;
    if (!p) return { ...o, solicitud: sol, fecha: sol, prevista, u: 0, precio: null, pendiente: true, camino: true };
    return { ...o, solicitud: sol, fecha: p.fecha, u: o.importe / p.precio, precio: p.precio, pendiente: false, estimada: true };
  }
  if (o.unidades == null || o.unidades === "") {
    const p = desde(o.activo, o.fecha);
    return p ? { ...o, u: o.importe / p.precio, precio: p.precio, pendiente: false } : { ...o, u: 0, precio: null, pendiente: true };
  }
  const u = Number(o.unidades); return { ...o, u, precio: u ? o.importe / u : null, pendiente: false };
}
