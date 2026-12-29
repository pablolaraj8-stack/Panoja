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
