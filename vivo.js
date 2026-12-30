"use strict";
/* Dinero — lo que se mueve: «¿Y si…?», sucesos, comparar, historias del año y el puerto de Ventas.
   Se carga antes que app.js: aquí arriba no se toca nada de app.js hasta que se llama. */

const HITOS = [1000, 2500, 5000, 7500, 10000, 15000, 20000, 25000, 30000, 40000, 50000, 75000, 100000, 150000, 200000, 250000, 300000, 400000, 500000, 750000, 1000000];
const memo = { get(k) { try { return JSON.parse(localStorage.getItem("dinero:" + k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem("dinero:" + k, JSON.stringify(v)); } catch (e) {} } };
const total = (c) => c.valor + liquidez() + (cartasSuman() && NB9 ? NB9.valor : 0);
const mayus = (t) => t[0].toUpperCase() + t.slice(1);
const vistaActiva = (v) => $("#v-" + v).classList.contains("activa");

// ------------------------------------------------------------ sucesos

let tRotulo = 0;
function rotulo(grande, chico, ms = 3200) {
  const el = $("#rotulo"); el.innerHTML = `<b>${esc(grande)}</b>${chico ? `<span>${esc(chico)}</span>` : ""}`; el.classList.add("on");
  clearTimeout(tRotulo); tRotulo = setTimeout(() => el.classList.remove("on"), ms);
}
let sucesosListos = false;
// Al abrir, con los datos ya al día: aportaciones nuevas y cifras redondas desde la última vez
function revisarSucesos() {
  sucesosListos = true;
  if (!vistaActiva("resumen") || viajando) return;
  const c = cartera(), h = hoy(), T = total(c), visto = memo.get("visto") || {}, hito = HITOS.filter((x) => x <= T).pop() || 0;
  const nuevas = visto.dia ? opsPlan().filter((o) => o.fechaPlan > visto.dia && o.fechaPlan <= h) : [];
  memo.set("visto", { dia: h, hito: Math.max(hito, visto.hito || 0) });
  let espera = 600;
  if (nuevas.length) { setTimeout(() => choque(nuevas, "Tu aportación ha llegado"), espera); espera += 3600; }
  if (visto.hito != null && hito > visto.hito) setTimeout(() => { Cosmos.supernova(); rotulo(eur0.format(hito), "Has cruzado esta cifra por primera vez", 4200); }, espera);
  else { const l = estrellasNuevas(); if (l) setTimeout(() => { Cosmos.supernova(); rotulo(l, "Nueva estrella en tu constelación", 4200); }, espera); }
}
function choque(ops, titulo) {
  if (cosmosFoco) enfocarPlaneta(null);
  const por = {}; for (const o of ops) por[o.activo] = (por[o.activo] || 0) + Number(o.importe);
  const ids = Object.keys(por).filter((id) => Cosmos.ids().includes(id)); if (!ids.length) return;
  ids.forEach((id, i) => Cosmos.impacto(id, i ? null : () => rotulo(`+${eur0.format(ids.reduce((t, k) => t + por[k], 0))}`, `${titulo} · ${ids.map(corto).join(" y ")}`), i * 0.45));
}
// Tocar el cometa enseña cómo llegará la próxima aportación
function verCometa() {
  const h = hoy(), prox = proximaAportacion(); if (!prox) return;
  const f = sumarDias(h, prox.dias), ops = datos.plan.filter((r) => Number(f.slice(8, 10)) === Number(r.dia) && f >= r.desde && (!r.hasta || f <= r.hasta) && !(r.omitidas || []).includes(f));
  choque(ops, `Así llegará el ${fechaCorta(f)}`);
}

// ------------------------------------------------------------ comparar dos planetas

let cmpA = null, cmpB = null;
function abrirComparar(a, b) { cmpA = a; cmpB = b || Cosmos.ids().filter((x) => x !== a).pop(); if (!cmpB) return; pintarComparar(); const d = $("#d-comparar"); if (!d.open) d.showModal(); }
function pintarComparar() {
  const c = cartera(), ps = planetasDe(c), T = total(c);
  const info = (id) => { const p = ps.find((x) => x.id === id), x = c.filas.find((f) => f.id === id), ops = x ? c.ops.filter((o) => o.activo === id) : []; return { p, valor: p.valor, peso: p.aparte ? null : p.valor / T, gan: x ? x.gan : null, rent: x && x.coste ? x.gan / x.coste : null, dia: x && x.ul ? p.cambio : null, inv: x ? x.coste : null, tir: x && anosDesde(ops) >= 0.25 ? tir(ops, x.valor, c.h) : null }; };
  if (![cmpA, cmpB].every((id) => ps.some((p) => p.id === id))) { cmpA = ps[ps.length - 1].id; cmpB = ps[0].id; }
  const A = info(cmpA), B = info(cmpB), mx = Math.max(A.valor, B.valor), sel = (id, k) => `<select data-cmp="${k}" aria-label="Planeta ${k === "a" ? 1 : 2}">${ps.map((p) => `<option value="${esc(p.id)}"${p.id === id ? " selected" : ""}>${esc(p.nombre)}</option>`).join("")}</select>`;
  const disco = (o) => { const r = 50 * Math.sqrt(o.valor / mx); return `<svg viewBox="0 0 120 120" aria-hidden="true"><defs><radialGradient id="g-${esc(o.p.id)}" cx=".34" cy=".3" r=".85"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".3" stop-color="${o.p.color}"/><stop offset="1" stop-color="#0A0C1C"/></radialGradient></defs><circle cx="60" cy="60" r="${r + 6}" fill="${o.p.color}" opacity=".16"/><circle cx="60" cy="60" r="${r}" fill="url(#g-${esc(o.p.id)})"/></svg>`; };
  const fila = (n, k, f, color) => { const a = A[k], b = B[k]; if (a == null && b == null) return ""; const gana = a != null && b != null && Math.abs(a - b) > 1e-9 ? (a > b ? "a" : "b") : ""; const cel = (v, l) => `<b class="${gana === l ? "gana" : ""} ${color && v != null ? claseSigno(v * (Math.abs(v) < 1 ? 100 : 1)) : ""}">${v == null ? "—" : f(v)}</b>`; return `<div class="cmp-fila">${cel(a, "a")}<span>${n}</span>${cel(b, "b")}</div>`; };
  const veces = mx / Math.max(0.01, Math.min(A.valor, B.valor)), gr = A.valor >= B.valor ? A : B, pq = gr === A ? B : A;
  $("#comparar").innerHTML = `<div class="cmp-cab"><div>${disco(A)}${sel(cmpA, "a")}</div><div>${disco(B)}${sel(cmpB, "b")}</div></div>
    <p class="cmp-frase">${cmpA === cmpB ? "Elige dos distintos" : veces < 1.05 ? "Pesan casi lo mismo" : `${esc(gr.p.nombre)} vale <b>${veces.toLocaleString("es-ES", { maximumFractionDigits: veces < 10 ? 1 : 0 })} veces</b> lo que ${esc(pq.p.nombre)}`}</p>
    ${fila("Valor", "valor", eur0.format)}${fila("De tu patrimonio", "peso", pct.format)}${fila("Invertido", "inv", eur0.format)}${fila("Ganancia", "gan", (v) => signo(v, eur0), 1)}${fila("Rentabilidad", "rent", (v) => signo(v, pct), 1)}${fila("TIR anual", "tir", (v) => signo(v, pct), 1)}${fila("Último cierre", "dia", (v) => signo(v, pct), 1)}`;
}
document.addEventListener("change", (e) => { const s = e.target.closest("[data-cmp]"); if (!s) return; if (s.dataset.cmp === "a") cmpA = s.value; else cmpB = s.value; pintarComparar(); });

// ------------------------------------------------------------ inclinar el móvil

function alInclinar(e) { if (e.gamma == null) return; const g = Math.abs(screen.orientation ? screen.orientation.angle : 0) === 90 ? e.beta : e.gamma; alInclinar.b = alInclinar.b == null ? e.beta : alInclinar.b * 0.98 + e.beta * 0.02; Cosmos.inclinar(g / 28, (e.beta - alInclinar.b) / 22); }
async function activarInclinar(on) {
  removeEventListener("deviceorientation", alInclinar); Cosmos.inclinar(0, 0);
  if (on) {
    try { if (typeof DeviceOrientationEvent === "undefined") throw new Error("no"); if (DeviceOrientationEvent.requestPermission && (await DeviceOrientationEvent.requestPermission()) !== "granted") throw new Error("permiso"); addEventListener("deviceorientation", alInclinar); }
    catch (e) { on = false; }
  }
  memo.set("inclinar", on); const i = $("#i-inclinar"); if (i) i.checked = on; return on;
}
document.addEventListener("change", async (e) => { if (e.target.id !== "i-inclinar") return; const q = e.target.checked, ok = await activarInclinar(q); if (q && !ok) alert("El móvil no ha dado permiso para usar el movimiento. Cierra la app del todo, ábrela y vuelve a marcarlo."); });
// iPhone pide el permiso con un toque: si ya lo activaste, se recupera en el primero
document.addEventListener("click", () => { if (memo.get("inclinar")) activarInclinar(true); }, { once: true, capture: true });

// ------------------------------------------------------------ ¿Y si…? en el cosmos

let futuro = null; // { anos, mes, r }
const planVigente = () => { const h = hoy(); return datos.plan.filter((r) => !r.hasta || r.hasta >= h); };
function abrirFuturo(on) {
  if (tor) abrirTormenta(false); if (verdad) abrirVerdad(false);
  if (cosmosFoco) enfocarPlaneta(null);
  const base = Math.round(planVigente().reduce((t, r) => t + Number(r.importe), 0)), r0 = datos.proy && datos.proy.r != null ? datos.proy.r : 7;
  futuro = on ? { anos: 5, mes: base, base, r: r0, r0 } : null; viajando = on;
  $("#ysi").classList.toggle("hidden", !on); $("#tiempo-pasado").classList.toggle("hidden", on); $("#cosmos").classList.toggle("viaje", on);
  $("#cosmos").classList.toggle("futuro", on);
  if (!on) { Cosmos.viaje(null); pintar(); return; }
  const f = $("#ysi"); f.anos.value = futuro.anos; f.mes.max = Math.max(1500, base * 3); f.mes.value = base; pintarFuturo();
}
function pintarFuturo() {
  if (!futuro) return;
  const c = cartera(), { anos, mes, r } = futuro, vig = planVigente(), T0 = vig.reduce((t, x) => t + Number(x.importe), 0), peso = {}, infl = datos.proy && datos.proy.infl != null ? datos.proy.infl : 2;
  if (T0) vig.forEach((x) => { peso[x.activo] = (peso[x.activo] || 0) + Number(x.importe) / T0; }); else peso["msci-world"] = 1;
  const rm = Math.pow(1 + r / 100, 1 / 12) - 1, n = anos * 12, ff = Math.pow(1 + rm, n), fa = rm ? (ff - 1) / rm : n, v = {}; let inv = 0;
  for (const p of planetasDe(c)) {
    let x = p.valor; if (p.id !== "liq" && p.id !== "cartas") { x = p.valor * ff + (peso[p.id] || 0) * mes * fa; inv += x; }
    v[p.id] = { valor: x, texto: eur0.format(x) };
  }
  const quieto = liquidez() + (cartasSuman() && NB9 ? NB9.valor : 0), tot = inv + quieto, puesto = mes * n, merc = inv - c.valor - puesto;
  Cosmos.viaje(v);
  $("#total-tit").textContent = anos ? `¿Y si…? · ${mayus(fechaEnMeses(n))}` : "Hoy"; $("#total").textContent = eur0.format(tot);
  $("#ysi-anos").textContent = anos === 0 ? "hoy" : `${anos} año${anos === 1 ? "" : "s"}`; $("#ysi-mes").textContent = `${eur0.format(mes)}/mes`;
  $("#ysi-r").innerHTML = [...new Set([3, 5, 7, futuro.r0])].sort((a, b) => a - b).map((x) => `<button type="button" data-ysi-r="${x}" class="${x === r ? "on" : ""}" aria-pressed="${x === r}">${String(x).replace(".", ",")} %</button>`).join("");
  const dif = mes - futuro.base, extra = dif * fa;
  $("#ysi-txt").innerHTML = anos ? `<div><span>Pondrías</span><b>${eur0.format(puesto)}</b></div><div><span>El mercado</span><b class="${claseSigno(merc)}">${signo(merc, eur0)}</b></div><div><span>En euros de hoy</span><b>${eur0.format(tot / Math.pow(1 + infl / 100, anos))}</b></div>` : "";
  $("#ysi-nota").textContent = anos && Math.abs(dif) >= 1 && Math.abs(extra) >= 1 ? `Con ${eur0.format(Math.abs(dif))} ${dif > 0 ? "más" : "menos"} al mes tendrías ${eur0.format(Math.abs(extra))} ${dif > 0 ? "más" : "menos"} que con tu plan.` : "Es una simulación: usa la misma rentabilidad todos los años y en todo lo invertido, y la real sube y baja.";
}
document.addEventListener("input", (e) => {
  if (futuro && e.target.closest("#ysi") && e.target.type === "range") { futuro[e.target.name] = Number(e.target.value); pintarFuturo(); }
  if (e.target.id === "ysi-piso-mes" || e.target.id === "ysi-piso-n") pintarPisoFuturo();
});

// ------------------------------------------------------------ ¿Y si…? en la isla

let pisoAhora = null, pisoFut = false;
function abrirPisoFuturo(on) {
  pisoFut = on; $("#ysi-piso").classList.toggle("hidden", !on); $("#b-ysi-piso").classList.toggle("hidden", on);
  if (!on) { pintarPiso(cartera()); return; }
  const m = $("#ysi-piso-mes"); m.max = Math.max(1500, pisoAhora.mes * 3); m.value = pisoAhora.mes; $("#ysi-piso-n").value = 12; pintarPisoFuturo();
}
function pintarPisoFuturo() {
  if (!pisoFut || !pisoAhora) return;
  const mes = Number($("#ysi-piso-mes").value), n = Number($("#ysi-piso-n").value), { ahorro } = pisoAhora, meta = metaEn(pisoAhora.meta, n * DIAS_MES), x = ahorro + mes * n, p = Math.min(1, x / meta), faltan = Math.max(0, pisoAhora.meta - ahorro), llega = !faltan ? 0 : mesesPiso(pisoAhora.meta, { ahorro, ahorroMes: mes }), antes = mesesPiso(pisoAhora.meta, { ahorro, ahorroMes: pisoAhora.mes });
  Isla.datos({ p });
  $("#isla-tit").textContent = `¿Y si…? · ${n ? mayus(fechaEnMeses(n)) : "Hoy"}`; $("#isla-pct").textContent = `${Math.floor(p * 100)} %`; $("#isla-sub").innerHTML = `<b>${eur0.format(x)}</b> de ${eur0.format(meta)}`;
  $("#ysi-piso-mes-t").textContent = `${eur0.format(mes)}/mes`; $("#ysi-piso-n-t").textContent = n ? (n % 12 ? `${n} mes${n === 1 ? "" : "es"}` : `${n / 12} año${n === 12 ? "" : "s"}`) : "hoy";
  $("#ysi-piso-txt").innerHTML = !faltan ? "Ya tienes lo que necesitas." : llega == null ? "Así no llegarías." : `Terminarías el edificio en <b>${fechaEnMeses(llega)}</b>${antes && antes !== llega ? `, ${Math.abs(antes - llega)} ${Math.abs(antes - llega) === 1 ? "mes" : "meses"} ${llega < antes ? "antes" : "después"} que con tu ritmo` : ""}.`;
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-ysi],[data-ysi-r],[data-comparar],[data-historias],[data-hist],[data-ver-nave]"); if (!t) return;
  const d = t.dataset;
  if (d.ysi === "cosmos") abrirFuturo(true); else if (d.ysi === "cosmos-no") abrirFuturo(false); else if (d.ysi === "piso") abrirPisoFuturo(true); else if (d.ysi === "piso-no") abrirPisoFuturo(false);
  else if (d.ysiR) { futuro.r = Number(d.ysiR); pintarFuturo(); } else if (d.comparar != null) abrirComparar(cosmosFoco);
  else if (d.historias) abrirHistorias(Number(d.historias)); else if (d.hist) pasarHistoria(Number(d.hist)); else if (d.verNave) abrirVenta(d.verNave);
});

// ------------------------------------------------------------ tu año en historias

let HS = null;
const cielo = (n, s = 3) => Array.from({ length: n }, (_, i) => { const a = Math.sin((i + s) * 12.9898) * 43758.5453, b = Math.sin((i + s) * 78.233) * 12543.123, c = Math.sin((i + s) * 39.4) * 9631.7; return [a - Math.floor(a), b - Math.floor(b), c - Math.floor(c)]; });
function datosHistorias(y) {
  const c = cartera(), s = serie(c.ops), d = datosAno(y, c, s), act = d.actual, fin = act ? hoy() : `${y}-12-31`, ini = `${y - 1}-12-31`, meses = [];
  for (let m = 1; m <= 12; m++) { const ym = `${y}-${String(m).padStart(2, "0")}`, f = finMes(ym) < fin ? finMes(ym) : fin; if (`${ym}-01` > fin) break; const a = enSerie(s, sumarDias(`${ym}-01`, -1)), b = enSerie(s, f); if (!b) continue; const inv = b.neto - (a ? a.neto : 0); meses.push({ ym, inv, merc: b.valor - (a ? a.valor : 0) - inv }); }
  const en = (f) => { const st = {}; for (const o of c.ops) { if (o.fecha > f) break; aplicar(st, o); } return Object.fromEntries(Object.entries(st).map(([id, x]) => [id, valorar({ [id]: x }, f).valor])); };
  const v0 = en(ini), v1 = act ? Object.fromEntries(c.filas.filter((x) => !x.otro).map((x) => [x.id, x.valor])) : en(fin), ap = c.ops.filter((o) => o.tipo !== "venta" && !o.inicial && o.fecha > ini && o.fecha <= fin);
  const vs = ventasAno(y).map((v) => ({ v, g: calcVenta(v) }));
  return { y, act, d, meses, v0, v1, ap, vs, benef: vs.reduce((t, x) => t + x.g.gan, 0), T: total(c), c };
}
function abrirHistorias(y) {
  const D = datosHistorias(y), H = [], nomMes = (m) => mayus(mesTexto(m.ym).split(" ")[0]);
  const est = (n, s) => `<svg class="h-cielo" viewBox="0 0 390 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${cielo(n, s).map(([a, b, c]) => `<circle cx="${(a * 390).toFixed(0)}" cy="${(b * 700).toFixed(0)}" r="${(0.5 + c * 1.2).toFixed(1)}" fill="${c > 0.8 ? "#FFE3A3" : "#fff"}" opacity="${(0.25 + c * 0.6).toFixed(2)}"/>`).join("")}</svg>`;
  H.push({ bg: "#2A1F5C", html: `${est(90, 1)}<div class="h-orb"></div><p>Tu año en Dinero</p><h2 class="h-anio">${y}</h2><p class="muted">${D.act ? `Hasta hoy, ${esc(fechaCorta(hoy()))}` : "El año completo"}</p>` });
  if (D.d.invertido > 0.5) H.push({ bg: "#12305C", html: `${est(40, 2)}<div class="h-lluvia" aria-hidden="true">${D.ap.slice(-40).map((o, i) => `<i style="left:${(8 + cielo(1, i + 5)[0][0] * 82).toFixed(0)}%;animation-delay:${(i * 0.12).toFixed(2)}s;background:${colorAct(o.activo)};bottom:${(9 + cielo(1, i + 9)[0][1] * 20).toFixed(0)}%"></i>`).join("")}</div><p>Has metido</p><h2>${eur0.format(D.d.invertido)}</h2><p>${D.ap.length ? `en ${D.ap.length} ${D.ap.length === 1 ? "compra" : "compras"}. Cada bola de luz es una.` : ""}</p>${D.c.ops.some((o) => o.tipo === "venta" && o.fecha.startsWith(String(y))) ? `<p class="muted small">Descontando lo que vendiste.</p>` : ""}` });
  if (Math.abs(D.d.mercado) > 0.5) H.push({ bg: D.d.mercado >= 0 ? "#0F4238" : "#4A1D2C", html: `${est(50, 3)}<p>El mercado te ha ${D.d.mercado >= 0 ? "dado" : "quitado"}</p><h2 class="${claseSigno(D.d.mercado)}">${signo(D.d.mercado, eur0)}</h2><p>${D.d.mercado >= 0 ? "sin que hicieras nada más que esperar." : "Los años malos también forman parte del camino."}</p>` });
  if (D.meses.length > 1) {
    const mx = Math.max(1, ...D.meses.map((m) => Math.abs(m.merc))), best = D.meses.reduce((a, b) => (b.merc > a.merc ? b : a)), peor = D.meses.reduce((a, b) => (b.merc < a.merc ? b : a)), w = 330 / D.meses.length;
    H.push({ bg: "#3B2A12", html: `${est(40, 4)}<p>Tu mejor mes fue</p><h2>${nomMes(best)}</h2><p class="${claseSigno(best.merc)}"><b>${signo(best.merc, eur0)}</b></p><svg class="h-barras" viewBox="0 0 330 200" role="img" aria-label="Resultado del mercado mes a mes">${D.meses.map((m, i) => { const h = Math.max(2, Math.abs(m.merc) / mx * 82), up = m.merc >= 0; return `<rect x="${(i * w + w * 0.18).toFixed(1)}" y="${(up ? 92 - h : 92).toFixed(1)}" width="${(w * 0.64).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${m === best ? "#E9C46A" : up ? "#4CC38A" : "#F2766B"}" opacity="${m === best || m === peor ? 1 : 0.6}" style="animation-delay:${i * 0.06}s"/><text x="${(i * w + w / 2).toFixed(1)}" y="196" text-anchor="middle" font-size="12" fill="#C9CDE6">${nomMes(m)[0]}</text>`; }).join("")}</svg>${peor.merc < 0 ? `<p class="muted">El más duro, ${nomMes(peor).toLowerCase()}: ${signo(peor.merc, eur0)}</p>` : ""}` });
  }
  const ps = Object.keys(D.v1).filter((id) => D.v1[id] > 0.5).sort((a, b) => D.v1[b] - D.v1[a]);
  if (ps.length) { const mx = Math.max(...ps.map((id) => Math.max(D.v1[id], D.v0[id] || 0))); H.push({ bg: "#351C52", html: `${est(40, 5)}<p>Así han crecido tus planetas</p><div class="h-planetas">${ps.slice(0, 4).map((id, i) => { const R = (v) => Math.max(3, 62 * Math.sqrt(v / mx)), a = R(D.v0[id] || 0), b = R(D.v1[id]), k = colorAct(id); return `<div><svg viewBox="0 0 130 130" aria-hidden="true"><circle class="crece" cx="65" cy="65" r="${b.toFixed(1)}" fill="${k}" opacity=".9" style="--de:${((D.v0[id] || 0) > 0.5 ? a / b : 0.05).toFixed(3)};animation-delay:${0.3 + i * 0.2}s"/>${(D.v0[id] || 0) > 0.5 ? `<circle cx="65" cy="65" r="${a.toFixed(1)}" fill="none" stroke="#fff" stroke-dasharray="3 4" opacity=".8"/>` : ""}</svg><div><b>${esc(corto(id))}</b><span>${(D.v0[id] || 0) > 0.5 ? `${eur0.format(D.v0[id])} → ` : "Nuevo · "}${eur0.format(D.v1[id])}</span></div></div>`; }).join("")}</div><p class="muted small">La línea de puntos es su tamaño al empezar el año. Incluye lo que has ido metiendo.</p>` }); }
  if (D.vs.length) { const top = D.vs.reduce((a, b) => (b.g.gan > a.g.gan ? b : a)); H.push({ bg: "#123F4A", html: `${est(50, 6)}<div class="h-nave" aria-hidden="true">🚀</div><p>${D.vs.length === 1 ? "Ha despegado 1 venta" : `Han despegado ${D.vs.length} ventas`}</p><h2 class="${claseSigno(D.benef)}">${signo(D.benef, eur0)}</h2><p>de beneficio. La mejor: <b>${esc(top.v.articulo)}</b> (${signo(top.g.gan, eur0)}).</p>` }); }
  H.push({ bg: "#1B2468", html: `${est(110, 7)}<div class="h-orb sol"></div><p>${D.act ? "Y así cierras el año" : "Hoy tienes"}</p><h2>${eur0.format(D.T)}</h2><p>${D.d.patri != null && D.d.patri > 0 ? `${signo(D.d.patri, eur0)} más que al empezar. ` : ""}Nos vemos en ${y + 1}.</p>` });
  HS = { H, i: 0, t: 0, pausa: false }; const d = $("#d-historias"); $("#hist-barras").innerHTML = H.map(() => "<i><b></b></i>").join(""); d.showModal(); pintarHistoria(); cancelAnimationFrame(HS.raf); HS.ult = performance.now(); HS.raf = requestAnimationFrame(latidoHistoria);
}
function pintarHistoria() { const h = HS.H[HS.i]; HS.t = 0; const el = $("#historia"); el.style.setProperty("--fondo", h.bg); el.innerHTML = `<div class="h-cont">${h.html}</div>`; $$("#hist-barras i").forEach((b, k) => { b.firstChild.style.width = k < HS.i ? "100%" : "0"; }); }
function pasarHistoria(n) { if (!HS) return; const j = HS.i + n; if (j >= HS.H.length) { $("#d-historias").close(); return; } HS.i = Math.max(0, j); pintarHistoria(); }
function latidoHistoria(ms) {
  if (!HS || !$("#d-historias").open) { HS = null; return; } const dt = Math.min(0.1, (ms - HS.ult) / 1000); HS.ult = ms;
  // con «reducir movimiento» no avanza sola
  if (!HS.pausa && !document.hidden && !matchMedia("(prefers-reduced-motion: reduce)").matches) { HS.t += dt / 6.5; const b = $$("#hist-barras i")[HS.i]; if (b) b.firstChild.style.width = `${Math.min(100, HS.t * 100)}%`; if (HS.t >= 1) { if (HS.i < HS.H.length - 1) pasarHistoria(1); else HS.pausa = true; } }
  if (HS) HS.raf = requestAnimationFrame(latidoHistoria);
}
for (const [ev, v] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false]]) document.addEventListener(ev, (e) => { if (HS && e.target.closest("#d-historias")) HS.pausa = v; });
document.addEventListener("keydown", (e) => { if (HS && (e.key === "ArrowRight" || e.key === "ArrowLeft")) pasarHistoria(e.key === "ArrowRight" ? 1 : -1); });
// Del 15 de diciembre al 31 de enero, la invitación sale arriba en Resumen
function pintarInvitacion(c) {
  const h = hoy(), m = h.slice(5), y = m >= "12-15" ? Number(h.slice(0, 4)) : m <= "01-31" ? Number(h.slice(0, 4)) - 1 : null, el = $("#c-historias"), hay = y && c.ops.some((o) => o.fecha <= `${y}-12-31`);
  el.classList.toggle("hidden", !hay); if (hay) el.innerHTML = `<button type="button" data-historias="${y}"><i aria-hidden="true"></i><span><b>Tu ${y} en historias</b><small>Tu mejor mes, tus planetas y lo que has crecido</small></span><em aria-hidden="true">›</em></button>`;
}

// ------------------------------------------------------------ el puerto espacial de Ventas

let puertoListo = false, naveSel = null, puertoAno = null;
function pintarPuerto(vs, benef) {
  if (!puertoListo) { puertoListo = true; Puerto.iniciar($("#puerto"), elegirNave); }
  const orden = vs.slice().sort((a, b) => (a.fecha < b.fecha ? -1 : 1)).slice(-60);
  Puerto.datos(orden.map((v) => ({ id: v.id, gan: calcVenta(v).gan, precio: Number(v.precio) || 1, dia: (Date.parse(v.fecha) - Date.parse(`${v.fecha.slice(0, 4)}-01-01`)) / (366 * 864e5), color: colorVenta(v.cat) })), puertoAno !== vtAno);
  puertoAno = vtAno; $("#puerto-tot").className = "total " + claseSigno(benef); $("#puerto-tot").textContent = signo(benef, eur0);
  $("#puerto-tit").textContent = vs.length ? `Beneficio de ${vs.length} venta${vs.length === 1 ? "" : "s"} en ${vtAno}` : `Aún no hay despegues en ${vtAno}`; elegirNave(vs.some((v) => v.id === naveSel) ? naveSel : null);
}
function elegirNave(id) {
  naveSel = id; Puerto.elegir(id); const v = id && (datos.ventas || []).find((x) => x.id === id), g = v && calcVenta(v).gan;
  $("#puerto-pie").innerHTML = v ? `<button type="button" data-ver-nave="${esc(v.id)}"><b>${esc(v.articulo)}</b> ${eur0.format(v.precio)} · <span class="${claseSigno(g)}">${signo(g, eur0)}</span> ›</button>` : ventasAno(vtAno).length ? "Más alta, más beneficio. Toca una nave para ver la venta" : "Apunta una venta con ＋ y despegará tu primera nave";
}
