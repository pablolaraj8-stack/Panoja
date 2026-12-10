"use strict";
/* Panoja — núcleo del dinero: categorías, meses de nómina a nómina y totales.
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
const CATS_BASE = {
  gasto: ["Vivienda", "Comida", "Transporte", "Ocio", "Suscripciones", "Compras", "Cartas", "Salud", "Formación", "Viajes", "Regalos", "Traspasos", "Otros"],
  ingreso: ["Nómina", "Ventas", "Extra", "Traspasos", "Otros"],
  ahorro: ["Inversión", "Hucha", "Fondo de emergencia", "Piso", "Otros"],
};
// "Traspasos": dinero que mueves entre tus propias cuentas; no cuenta como gasto, ingreso ni ahorro.
// "Ahorro": lo que apartas (inversiones, hucha, fondo de emergencia). Si vuelve a tu cuenta, es una retirada y resta.
const NO_CUENTA = "Traspasos";
// Categorías = las de serie (menos las que ocultes) + las tuyas. "Otros" siempre queda, al final.
function catsDe(tipo) {
  const ocultas = (datos.catsOcultas || {})[tipo] || [], propias = (datos.catsPropias || {})[tipo] || [];
  const l = CATS_BASE[tipo].filter((k) => k !== "Otros" && !ocultas.includes(k)).concat(propias.filter((k) => k !== "Otros"));
  return [...new Set(l), "Otros"];
}
const CATS = { get gasto() { return catsDe("gasto"); }, get ingreso() { return catsDe("ingreso"); }, get ahorro() { return catsDe("ahorro"); } };
// Sentido del dinero: "out" sale de tu cuenta (gasto o apartas), "in" entra (ingreso o retiras ahorro)
const sentidoDe = (x) => (x.sentido || (x.tipo === "ingreso" || x.retiro ? "in" : "out"));
const tipoBase = (sent) => (sent === "in" ? "ingreso" : "gasto");
function mesTexto(ym) { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("es-ES", { month: "long", year: "numeric" }); }
function mesMas(ym, n) { let [y, m] = ym.split("-").map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, "0")}`; }
function finMes(ym) { const [y, m] = ym.split("-").map(Number); return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; }

// Apuntes de un mes: los sueltos + los fijos que tocan ese mes (hasta hoy)
// Apuntes que llegan de fuera (banco y Apple Pay): no se tocan; tus cambios van aparte
function externos() {
  const borr = new Set(datos.extBorrados || []), cats = datos.extCats || {}, comp = idsCompartidos();
  const compCuenta = new Set((datos.cuentasCompartidas || []).filter((id) => id.startsWith("auto:")).map((id) => id.slice(5)));
  return (datos.externos || []).filter((x) => x && x.fecha && !borr.has(x.id) && !comp.has(x.id) && !(x.cuenta && compCuenta.has(x.cuenta))).map((x) => {
    const c = cats[x.id], sent = x.tipo === "ingreso" ? "in" : "out";
    let tipo = tipoBase(sent), cat = "Otros";
    if (c) { tipo = (datos.extTipos || {})[x.id] || tipo; cat = c; }
    else { const g = clasificar(x.comercio, sent); if (g) ({ tipo, cat } = g); }
    const imp = (datos.extImportes || {})[x.id];
    return { ...x, importe: imp ?? x.importe, importeBanco: imp != null ? x.importe : null, tipo, sentido: sent, retiro: tipo === "ahorro" && sent === "in", ext: true, auto: true, revisado: !!c, cat, nota: x.comercio || "" };
  });
}
// Tu mes va de nómina a nómina: si la nómina llega a final de mes (a partir del día que elijas),
// ella y todo lo que apuntes desde ese día cuentan para el mes siguiente
function diaNomina() { const d = datos.diaNomina; return d === 0 ? 0 : Number(d) || 25; }
function corteNomina(lista) {
  const dn = diaNomina(); if (!dn) return null;
  return lista.filter((x) => x.tipo === "ingreso" && x.cat === "Nómina" && Number(x.fecha.slice(8, 10)) >= dn).map((x) => x.fecha).sort()[0] || null;
}
// Mes en el que cuenta una fecha (para saltar al mes correcto al apuntar)
function mesDe(fecha) {
  const ym = fecha.slice(0, 7), c = corteNomina(apuntesDelCalendario(ym));
  return c && fecha >= c ? mesMas(ym, 1) : ym;
}
function apuntesMes(ym) {
  const cal = apuntesDelCalendario(ym), prev = apuntesDelCalendario(mesMas(ym, -1));
  const corte = corteNomina(cal), cortePrev = corteNomina(prev);
  return cal.filter((x) => !corte || x.fecha < corte)
    .concat(cortePrev ? prev.filter((x) => x.fecha >= cortePrev).map((x) => ({ ...x, adelantada: true })) : [])
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
}
// Días que abarca tu mes (de nómina a nómina si está activado)
function periodoMes(ym) {
  const corte = corteNomina(apuntesDelCalendario(ym)), cortePrev = corteNomina(apuntesDelCalendario(mesMas(ym, -1)));
  return [cortePrev || `${ym}-01`, corte ? sumarDias(corte, -1) : finMes(ym)];
}
function textoPeriodo(ym) {
  const [a, b] = periodoMes(ym);
  return a === `${ym}-01` && b === finMes(ym) ? "" : `${fechaCorta(a)} – ${fechaCorta(b)}`;
}
function apuntesDelCalendario(ym) {
  const h = hoy(), out = (datos.dinero || []).filter((x) => x.fecha.startsWith(ym)).concat(externos().filter((x) => x.fecha.startsWith(ym)));
  for (const r of datos.recurrentes || []) {
    const [y, m] = ym.split("-").map(Number);
    const dia = Math.min(Number(r.dia) || 1, new Date(y, m, 0).getDate());
    const f = `${ym}-${String(dia).padStart(2, "0")}`;
    if (f < r.desde || (r.hasta && f > r.hasta) || f > h || (r.omitidas || []).includes(f)) continue;
    out.push({ id: `rec:${r.id}:${f}`, rec: r.id, fecha: f, tipo: r.tipo, importe: r.importe, cat: r.cat, nota: r.nota });
  }
  return out;
}
function totalesMes(ym) {
  const a = apuntesMes(ym);
  const suma = (tipo) => a.filter((x) => x.tipo === tipo && x.cat !== NO_CUENTA).reduce((t, x) => t + (x.retiro ? -x.importe : x.importe), 0);
  const ing = suma("ingreso"), gas = suma("gasto"), aho = suma("ahorro");
  // aho: lo que has apartado de verdad; libre: lo que te ha sobrado y sigue en la cuenta
  return { a, ing, gas, aho, libre: ing - gas - aho, tasa: ing ? aho / ing : null };
}
// ---- categorías automáticas para los pagos con Apple Pay
const PALABRAS = {
  Comida: ["mercadona", "carrefour", "lidl", "aldi", "alcampo", "eroski", "hipercor", "supercor", "ahorramas", "ahorramás", "dia ", "dia%", "consum", "bm ", "glovo", "just eat", "uber eats", "mcdonald", "burger king", "kfc", "telepizza", "domino", "starbucks", "foster", "goiko", "100 montaditos", "vips", "restaurante", "cafeter", "panader", "bar ", "taberna"],
  Transporte: ["renfe", "metro de madrid", "metro ", "emt", "crtm", "cabify", "uber", "bolt", "freenow", "free now", "repsol", "cepsa", "galp", "shell", "bp ", "parking", "aparcamiento", "iryo", "ouigo", "blablacar", "alsa", "taxi"],
  Suscripciones: ["netflix", "spotify", "apple.com", "icloud", "hbo", "disney", "prime video", "amazon prime", "youtube", "chatgpt", "openai", "anthropic", "claude", "playstation", "xbox", "nintendo", "dazn", "movistar plus"],
  Compras: ["amazon", "zara", "primark", "decathlon", "ikea", "mediamarkt", "media markt", "fnac", "aliexpress", "shein", "el corte ingl", "pull&bear", "bershka", "h&m", "leroy merlin", "action ", "tiger"],
  Cartas: ["cardmarket", "pokemon", "pokémon", "tcg", "game ", "juegos de mesa", "tcgplayer"],
  Salud: ["farmacia", "dentist", "clinica", "clínica", "fisio", "gimnasio", "basic fit", "basic-fit", "altafit", "mcfit", "sanitas", "adeslas"],
  Ocio: ["cine", "yelmo", "cinesa", "kinepolis", "ticketmaster", "entradas", "steam", "teatro", "museo", "bowling", "escape"],
  Viajes: ["ryanair", "iberia", "vueling", "air europa", "easyjet", "booking", "airbnb", "hotel", "hostal"],
  Formación: ["uoc", "udemy", "coursera", "domestika", "libreria", "librería", "casa del libro"],
  Vivienda: ["endesa", "iberdrola", "naturgy", "totalenergies", "movistar", "vodafone", "orange", "digi", "yoigo", "pepephone", "canal de isabel", "lowi", "o2 "],
};
const PALABRAS_ING = {
  Nómina: ["nomina", "nómina", "salary", "salario", "swatch", "payroll"],
  Ventas: ["vinted", "wallapop", "cardmarket", "ebay", "milanuncios"],
};
const PALABRAS_AHORRO = {
  Inversión: ["myinvestor", "trade republic", "kraken", "indexa", "finizens", "degiro", "interactive brokers", "bitpanda", "coinbase", "binance"],
  Hucha: ["pocket", "hucha", "savings", "vault", "flexible cash", "cuenta remunerada"],
};
const PALABRAS_TRASPASO = ["top-up", "top up", "recarga", "to eur", "exchanged to", "transferencia propia", "traspaso"];
const normCom = (c) => String(c || "").toLowerCase().replace(/\s+/g, " ").trim();
// Reglas: "comercio" → "Cat" o "ahorro|Cat" (las de dinero que entra llevan "+" delante)
const claveRegla = (n, sent) => (sent === "in" ? "+" : "") + n;
const valorRegla = (tipo, cat) => (tipo === "ahorro" ? "ahorro|" + cat : cat);
function leerRegla(v, sent) { if (!v) return null; const [a, b] = v.split("|"); return b ? { tipo: a, cat: b } : { tipo: tipoBase(sent), cat: a }; }
// Devuelve { tipo, cat } para un movimiento según el comercio y si entra o sale dinero
function clasificar(comercio, sent = "out") {
  const n = normCom(comercio);
  if (!n) return null;
  const r = leerRegla((datos.reglasCat || {})[claveRegla(n, sent)], sent);
  if (r && CATS[r.tipo] && CATS[r.tipo].includes(r.cat)) return r;
  const t = n + " ";
  for (const [cat, ps] of Object.entries(PALABRAS_AHORRO)) if (ps.some((p) => t.includes(p)) && CATS.ahorro.includes(cat)) return { tipo: "ahorro", cat };
  const base = tipoBase(sent);
  if (PALABRAS_TRASPASO.some((p) => t.includes(p)) && CATS[base].includes(NO_CUENTA)) return { tipo: base, cat: NO_CUENTA };
  for (const [cat, ps] of Object.entries(sent === "in" ? PALABRAS_ING : PALABRAS)) if (ps.some((p) => t.includes(p)) && CATS[base].includes(cat)) return { tipo: base, cat };
  return null;
}

// ---- liquidez: cuentas que apuntas tú + saldos automáticos (banco por Open Banking, euros en Kraken)
function cuentasAuto() {
  const b = datos.banco || {}, out = [];
  const nb = b.banco || "Banco";
  for (const c of (b.saldos && b.saldos.cuentas) || []) {
    if ((c.moneda || "EUR") !== "EUR") continue;
    out.push({ id: "auto:" + c.uid, nombre: c.nombre ? `${nb} · ${c.nombre}` : nb, saldo: Number(c.saldo) || 0, fecha: b.saldos.fecha, fuente: normCom(nb) });
  }
  const k = b.cripto && b.cripto.kraken;
  if (k && Number(k.eur)) out.push({ id: "auto:kraken", nombre: "Kraken · euros", saldo: Number(k.eur), fecha: k.fecha, fuente: "kraken" });
  return out;
}
// Una cuenta tuya con el nombre del banco o de Kraken la sustituye el saldo automático (para no contarla dos veces)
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
// Movimientos del banco que son de una cuenta compartida: no cuentan en tus gastos e ingresos
function idsCompartidos() {
  const b = datos.banco || {}, s = new Set();
  for (const id of datos.cuentasCompartidas || []) {
    if (!id.startsWith("auto:") || id === "auto:kraken") continue;
    for (const x of (b.idsCuenta || {})[id.slice(5)] || []) s.add(x);
  }
  return s;
}
const cartasSuman = () => datos.cartasSuman === true;

// ---- presupuesto por categoría: tope de gasto al mes (de nómina a nómina)
function gastoPorCat(ym, hasta) {
  const o = {};
  for (const x of totalesMes(ym).a) {
    if (x.tipo !== "gasto" || x.cat === NO_CUENTA || (hasta && x.fecha > hasta)) continue;
    o[x.cat] = (o[x.cat] || 0) + (Number(x.importe) || 0);
  }
  return o;
}
function estadoPresupuestos(ym, hasta) {
  const P = datos.presupuestos || {}, g = gastoPorCat(ym, hasta);
  return Object.entries(P).filter(([, v]) => Number(v) > 0)
    .map(([cat, tope]) => ({ cat, tope: Number(tope), gastado: g[cat] || 0, p: (g[cat] || 0) / Number(tope) }))
    .sort((a, b) => b.p - a.p);
}
// ---- otros activos que apuntas a mano (Trade Republic, acciones, un depósito…): valor actual
function valorOtros() { return (datos.otros || []).reduce((t, x) => t + (Number(x.valor) || 0), 0); }
// ---- cargos raros: un fijo que sube, un fijo nuevo o un pago mucho más grande de lo normal
const claveFijo = (c) => normCom(c).replace(/[*#].*$/, "").replace(/\d+/g, "").replace(/[^a-zñáéíóúü ]/g, " ").replace(/\s+/g, " ").trim();
function mediana(a) { const s = [...a].sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : 0; }
function rarezas(dias = 30) {
  const h = hoy(), desde = sumarDias(h, -dias), ini = sumarDias(h, -200), ign = new Set(datos.rarezasIgnoradas || []);
  const gastos = externos().concat((datos.dinero || []).filter((x) => x.comercio || x.nota))
    .filter((x) => x.tipo === "gasto" && x.cat !== NO_CUENTA && x.fecha >= ini && x.fecha <= h);
  const grupos = {};
  for (const x of gastos) { const k = claveFijo(x.comercio || x.nota); if (k.length >= 3) (grupos[k] ||= []).push(x); }
  const out = [], enFijo = new Set();
  for (const [k, a] of Object.entries(grupos)) {
    a.sort((p, q) => (p.fecha < q.fecha ? -1 : 1));
    const ult = a[a.length - 1], prev = a.slice(0, -1);
    const mesesPrev = [...new Set(prev.map((x) => x.fecha.slice(0, 7)))];
    const estable = (l) => { const m = mediana(l.map((x) => x.importe)); return m > 0 && l.every((x) => Math.abs(x.importe - m) <= Math.max(0.3, m * 0.03)); };
    // Fijo que sube: al menos 2 meses con el mismo importe y el último cargo es más caro
    if (mesesPrev.length >= 2 && prev.length <= mesesPrev.length * 2 && estable(prev) && ult.fecha.slice(0, 7) !== prev[prev.length - 1].fecha.slice(0, 7)) {
      prev.forEach((x) => enFijo.add(x.id)); enFijo.add(ult.id);
      const antes = mediana(prev.map((x) => x.importe));
      if (ult.importe > antes + Math.max(0.5, antes * 0.03) && ult.fecha >= desde)
        out.push({ tipo: "subida", id: ult.id, fecha: ult.fecha, nombre: ult.comercio || ult.nota, cat: ult.cat, importe: ult.importe, antes });
      continue;
    }
    // Fijo nuevo: justo dos cargos parecidos en dos meses seguidos y nada antes
    if (a.length === 2 && mesMas(a[0].fecha.slice(0, 7), 1) === ult.fecha.slice(0, 7) && Math.abs(ult.importe - a[0].importe) <= Math.max(1, a[0].importe * 0.1)) {
      a.forEach((x) => enFijo.add(x.id));
      if (ult.fecha >= desde) out.push({ tipo: "nuevo", id: ult.id, fecha: ult.fecha, nombre: ult.comercio || ult.nota, cat: ult.cat, importe: ult.importe });
    }
  }
  // Pago grande: si ya has pagado antes en ese sitio, 3 veces lo normal allí; si no, 5 veces tu pago típico (mínimo 100–150 €)
  const tipico = mediana(gastos.filter((x) => x.fecha >= sumarDias(h, -120)).map((x) => x.importe));
  for (const x of gastos) {
    if (x.fecha < desde || enFijo.has(x.id) || x.rec || x.cat === "Vivienda") continue;
    const k = claveFijo(x.comercio || x.nota), otros = (grupos[k] || []).filter((y) => y.id !== x.id);
    const umbral = otros.length >= 2 ? Math.max(100, mediana(otros.map((y) => y.importe)) * 3) : Math.max(150, tipico * 5);
    if (x.importe < umbral) continue;
    out.push({ tipo: "grande", id: x.id, fecha: x.fecha, nombre: x.comercio || x.nota || x.cat, cat: x.cat, importe: x.importe, tipico });
  }
  return out.filter((r) => !ign.has(r.id)).sort((p, q) => (p.fecha < q.fecha ? 1 : -1));
}
