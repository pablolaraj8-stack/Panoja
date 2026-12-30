"use strict";
/* Dinero — «Euros de verdad», el piso que se mueve, las cifras que ruedan, el cielo según la hora y el paso entre pestañas.
   Se carga antes que app.js: aquí arriba no se toca nada de app.js hasta que se llama. */

const SIN_MOV = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ------------------------------------------------------------ cifras que ruedan, como un cuentakilómetros

function rodar(el, txt) {
  const antes = el._va || el.textContent; if (antes === txt) return;
  if (SIN_MOV || !el.offsetParent || !/\d/.test(antes + txt)) { el._va = null; el.textContent = txt; return; }
  const a = [...antes], b = [...txt], n = b.length, ver = (el._ver = (el._ver || 0) + 1); el._va = txt;
  el.innerHTML = `<span class="rueda" role="text" aria-label="${esc(txt)}">${b.map((ch, i) => { if (!/\d/.test(ch)) return `<span>${ch === " " || ch === "\u00a0" ? "&nbsp;" : esc(ch)}</span>`; const v = a[a.length - n + i], de = /\d/.test(v || "") ? Number(v) : 0; return `<span class="rd"><i>${ch}</i><i class="rt" style="--de:${-de}lh;--a:${-Number(ch)}lh;animation-delay:${(n - i) * 25}ms">0<br>1<br>2<br>3<br>4<br>5<br>6<br>7<br>8<br>9</i></span>`; }).join("")}</span>`;
  setTimeout(() => { if (el._ver === ver && el.querySelector(".rueda")) el.textContent = txt; if (el._ver === ver) el._va = null; }, 760 + n * 25);
}

// ------------------------------------------------------------ inflación (INE)

let INE = null; // { ipc: { "2025-06": 118.867 }, anual: 4, vivienda: { madrid, cuando } }
const mesIPC = () => Object.keys(INE.ipc).sort().pop();
// cuánto hay que multiplicar un euro de aquel día para tener lo mismo hoy
function factorIPC(f) { const ks = Object.keys(INE.ipc).sort(), m = f.slice(0, 7), k = ks.filter((x) => x <= m).pop() || ks[0]; return INE.ipc[ks[ks.length - 1]] / INE.ipc[k]; }

function calcVerdad(c) {
  const inf = {}, st = {};
  for (const o of c.ops) { const s = (st[o.activo] ||= { u: 0, coste: 0, real: 0 }); if (o.tipo === "venta") { const q = s.u > 0 ? Math.min(1, o.u / s.u) : 0; s.u -= s.u * q; s.coste -= s.coste * q; s.real -= s.real * q; } else { s.u += o.u || 0; s.coste += Number(o.importe); s.real += Number(o.importe) * factorIPC(o.fecha); } }
  for (const x of c.filas) inf[x.id] = x.otro ? x.coste * (factorIPC(x.otro.fecha || c.h) - 1) : st[x.id] ? st[x.id].real - st[x.id].coste : 0;
  const antes = c.coste ? ganadoAntes() : 0, G = c.valor - c.coste + antes, I = Object.values(inf).reduce((t, v) => t + v, 0), T = G > 0 ? impuestoAhorro(G) : 0, pos = c.filas.reduce((t, x) => t + Math.max(0, x.gan), 0), v = {};
  for (const x of c.filas) v[x.id] = Math.max(0, x.valor - inf[x.id] - (pos ? T * Math.max(0, x.gan) / pos : 0));
  // dinero parado: lo que se come la inflación en un año menos el interés que te dan (ya sin el 19 % de Hacienda)
  const liq = liquidez(), cs = todasLasCuentas(), inter = cs.reduce((t, k) => t + (Number(k.saldo) || 0) * (esCompartida(k) ? parteMia(k) / 100 : 1) * (Number(k.tae) || 0) / 100 * 0.81, 0), come = liq * INE.anual / 100;
  if (liq > 0) v.liq = Math.max(0, liq - come + inter);
  return { G, I, T, Z: G - I - T, v, liq, come, inter, parado: come - inter };
}

let verdad = false;
function abrirVerdad(on) {
  if (on) { if (tor) abrirTormenta(false); if (futuro) abrirFuturo(false); if (cosmosFoco) enfocarPlaneta(null); }
  verdad = on; viajando = on; Cosmos.sombra(on);
  $("#verdad").classList.toggle("hidden", !on); $("#tiempo-pasado").classList.toggle("hidden", on); $("#cosmos").classList.toggle("viaje", on); $("#cosmos").classList.toggle("futuro", on);
  if (!on) { Cosmos.viaje(null); pintar(); return; }
  const c = cartera(), D = calcVerdad(c), ps = planetasDe(c), v = {};
  for (const p of ps) { const n = D.v[p.id] ?? p.valor; v[p.id] = { valor: n, texto: n < p.valor - 0.5 ? `−${eur0.format(p.valor - n)}` : eur0.format(n) }; }
  Cosmos.viaje(v); $("#total-tit").textContent = D.Z >= 0 ? "Lo que has ganado de verdad" : "Lo que has perdido de verdad"; rodar($("#total"), signo(D.Z, eur0));
  const pt = [D.G, D.G - D.I, D.Z, 0], lo = Math.min(...pt), hi = Math.max(...pt), k = 100 / (hi - lo || 1), barra = (a, b, col) => `<i class="vd-b"><u style="left:${((Math.min(a, b) - lo) * k).toFixed(1)}%;width:${Math.max(0.8, Math.abs(a - b) * k).toFixed(1)}%;background:${col}"></u></i>`;
  const fila = (n, s, val, cls, b, i) => `<div class="vd" style="animation-delay:${0.15 + i * 0.16}s"><span>${n}<small>${s}</small></span><b class="${cls}">${val}</b>${b}</div>`;
  $("#verdad-d").innerHTML = fila(D.G >= 0 ? "Has ganado" : "Has perdido", "lo que ves siempre", signo(D.G, eur0), claseSigno(D.G), barra(0, D.G, D.G >= 0 ? "#4CC38A" : "#F2766B"), 0)
    + fila("La inflación", D.I >= 0 ? "lo que han subido los precios desde cada compra" : "los precios han bajado desde tus compras", signo(-D.I, eur0), claseSigno(-D.I), barra(D.G, D.G - D.I, "#F2A65A"), 1)
    + fila("Hacienda", D.T ? "si lo vendieras todo hoy" : "sin ganancias no pagas", D.T ? signo(-D.T, eur0) : "0 €", D.T ? "neg" : "", barra(D.G - D.I, D.Z, "#B388EB"), 2)
    + `<div class="vd fin" style="animation-delay:.63s"><span>${D.Z >= 0 ? "Te queda limpio" : "En realidad pierdes"}</span><b class="${claseSigno(D.Z)}">${signo(D.Z, eur0)}</b>${barra(0, D.Z, D.Z >= 0 ? "#E9C46A" : "#F2766B")}</div>`
    + (D.liq > 0.5 ? `<div class="vd-liq"><b>${D.parado > 0.5 ? `Tus ${eur0.format(D.liq)} en cuentas pierden unos ${eur0.format(D.parado)} al año` : `Tus ${eur0.format(D.liq)} en cuentas aguantan a la inflación`}</b><span>${D.inter > 0.5 ? `La inflación se lleva ${eur0.format(D.come)} y los intereses te devuelven ${eur0.format(D.inter)}, ya sin impuestos.` : "No te dan intereses, según lo que tienes puesto en Ajustes."} Es lo que cuesta tenerlos siempre a mano.</span></div>` : "");
  $("#verdad-n").textContent = `Inflación del INE hasta ${mesTexto(mesIPC())}: ${INE.anual.toLocaleString("es-ES")} % en un año. La línea de puntos es el tamaño de siempre. El impuesto es una estimación.`;
  window.scrollTo({ top: 0, behavior: SIN_MOV ? "auto" : "smooth" });
}
document.addEventListener("click", (e) => { const t = e.target.closest("[data-verdad]"); if (t) abrirVerdad(t.dataset.verdad === "si"); });

// ------------------------------------------------------------ el piso también se mueve

const subePiso = () => { const v = Number((datos.piso || {}).sube); return datos.piso && datos.piso.sube != null && Number.isFinite(v) ? v : 5; };
const metaEn = (meta, dias, s = subePiso()) => meta * Math.pow(1 + s / 100, dias / 365);
// Días hasta que lo ahorrado alcance a lo que pide el piso, si ese piso sube cada año. null = no llega en 40 años
function diasPiso(meta, ahorro, mes, s = subePiso()) { if (ahorro >= meta) return 0; for (let d = 1; d <= 14610; d++) if (ahorro + mes * d / DIAS_MES >= metaEn(meta, d, s)) return d; return null; }
const mesesPiso = (meta, pp) => { const d = diasPiso(meta, pp.ahorro, pp.ahorroMes || 0); return d ? Math.ceil(d / DIAS_MES) : null; };
function graficaPiso(q) {
  const fin = Math.min(3650, q.dias != null ? Math.max(120, q.dias * 1.22) : 3650), W = 354, H = 150, ab = 20, N = 40, A = (d) => q.ahorro + q.mes * d / DIAS_MES, B = (d) => metaEn(q.meta, d), mx = Math.max(A(fin), B(fin)) * 1.08, X = (d) => d / fin * W, Y = (v) => H - ab - v / mx * (H - ab - 12), lin = (f) => Array.from({ length: N + 1 }, (_, i) => `${i ? "L" : "M"}${X(i / N * fin).toFixed(1)},${Y(f(i / N * fin)).toFixed(1)}`).join("");
  const cx = q.dias != null && q.dias <= fin ? X(q.dias) : null;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Tu ahorro frente a lo que pide el piso"><path d="${lin(A)}L${W},${H - ab}L0,${H - ab}Z" fill="#4CC38A" opacity=".16"/><path d="${lin(B)}" fill="none" stroke="#F2A65A" stroke-width="2.4" stroke-dasharray="5 4"/><path d="${lin(A)}" fill="none" stroke="#4CC38A" stroke-width="2.6"/>${cx != null ? `<path d="M${cx.toFixed(1)},${Y(B(q.dias)).toFixed(1)}V${H - ab}" stroke="#E9C46A" stroke-dasharray="2 3"/><circle cx="${cx.toFixed(1)}" cy="${Y(B(q.dias)).toFixed(1)}" r="6" fill="#E9C46A" stroke="#0A0B1A" stroke-width="2"/>` : ""}<text x="0" y="${H - 4}">hoy</text><text x="${W}" y="${H - 4}" text-anchor="end">${esc(fechaLarga(fin))}</text></svg>
    <div class="tuyo-l"><span><i style="background:#4CC38A"></i>Lo que tienes</span><span><i style="background:#F2A65A"></i>Lo que necesitas</span></div>`;
}
document.addEventListener("input", (e) => { if (e.target.id !== "piso-sube") return; datos.piso = { ...pisoDef(), sube: Number(e.target.value) }; pintarPiso(cartera()); });
document.addEventListener("change", (e) => { if (e.target.id === "piso-sube") guardar(); });
document.addEventListener("click", (e) => { const t = e.target.closest("[data-sube]"); if (!t) return; datos.piso = { ...pisoDef(), sube: Number(t.dataset.sube) }; guardar(); });

// ------------------------------------------------------------ el cielo según tu hora

function ponHora() { document.body.dataset.hora = Isla.hora().fase; }
ponHora(); setInterval(ponHora, 60000); document.addEventListener("visibilitychange", ponHora);

// ------------------------------------------------------------ pasar de pestaña deslizando

const PESTANAS = ["resumen", "activos", "ventas", "piso", "ajustes"];
function viajaPestana(v, ant) {
  const a = PESTANAS.indexOf(ant), b = PESTANAS.indexOf(v); document.body.style.setProperty("--tab", b); if (a < 0 || a === b || SIN_MOV) return;
  const el = $("#v-" + v), s = b > a ? 1 : -1; document.body.classList.add("pasando");
  const an = el.animate([{ transform: `translateX(${s * 46}%) scale(.94)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" }); an.onfinish = an.oncancel = () => document.body.classList.remove("pasando");
}
// Las gráficas, los planetas y las barras ya usan el dedo en horizontal: ahí no se cambia de pestaña
const NO_DESLIZA = "canvas, .etiquetas, .ficha, svg[role=img], #grafico, #carrera, input, select, textarea, .filtros, .tabs, .constela";
let dz = null;
document.addEventListener("touchstart", (e) => { dz = null; if (e.touches.length !== 1 || document.querySelector("dialog[open]") || e.target.closest(NO_DESLIZA) || !e.target.closest("main") || viajando || pisoFut) return; const t = e.touches[0]; dz = { x: t.clientX, y: t.clientY, dx: 0, si: false, t: Date.now(), el: $(".vista.activa"), i: PESTANAS.indexOf(document.body.dataset.vista) }; }, { passive: true });
document.addEventListener("touchmove", (e) => {
  if (!dz) return; if (e.touches.length !== 1) { sueltaDz(false); return; } const t = e.touches[0], dx = t.clientX - dz.x, dy = t.clientY - dz.y;
  if (!dz.si) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx) * 0.7) { dz = null; return; } if (Math.abs(dx) < 16) return; dz.si = true; document.body.classList.add("pasando"); }
  if (e.cancelable) e.preventDefault(); const hay = PESTANAS[dz.i + (dx < 0 ? 1 : -1)]; dz.dx = hay ? dx : dx * 0.25; dz.hay = hay;
  dz.el.style.transform = `translateX(${dz.dx.toFixed(0)}px) scale(${(1 - Math.min(0.05, Math.abs(dz.dx) / 4000)).toFixed(3)})`; dz.el.style.opacity = 1 - Math.min(0.6, Math.abs(dz.dx) / 500); document.body.style.setProperty("--tab", dz.i - dz.dx / innerWidth);
}, { passive: false });
function sueltaDz(vale) {
  if (!dz) return; const d = dz; dz = null; if (!d.si) return; const pasa = vale && d.hay && (Math.abs(d.dx) > innerWidth * 0.26 || (Math.abs(d.dx) > 40 && Date.now() - d.t < 260)), de = d.el.style.transform, op = d.el.style.opacity; d.el.style.transform = d.el.style.opacity = "";
  if (pasa) { ir(d.hay); return; } document.body.style.setProperty("--tab", d.i); const fin = () => document.body.classList.remove("pasando"); if (SIN_MOV) return fin(); const an = d.el.animate([{ transform: de, opacity: op }, { transform: "none", opacity: 1 }], { duration: 220, easing: "ease-out" }); an.onfinish = an.oncancel = fin;
}
document.addEventListener("touchend", () => sueltaDz(true)); document.addEventListener("touchcancel", () => sueltaDz(false));

// ------------------------------------------------------------ el planeta crece hacia ti (y vuelve a su sitio)

let atOrigen = null;
function salidaPlaneta(d) { const p = atOrigen && atOrigen.isConnected && (atOrigen.querySelector(".planeta") || atOrigen), r = p && p.getBoundingClientRect(); if (!r || !r.width || r.bottom < 0 || r.top > innerHeight) return null; const img = d.querySelector(".at-planeta img, .at-planeta .planeta"), f = img.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { img, x, y, lado: Math.min(r.width, r.height), mueve: `translate(${(x - f.left - f.width / 2).toFixed(1)}px, ${(y - f.top - f.height / 2).toFixed(1)}px) scale(${(Math.min(r.width, r.height) / f.width).toFixed(3)})`, lejos: Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) }; }
function crecePlaneta(d, el) {
  atOrigen = el || null; if (SIN_MOV) return; const s = salidaPlaneta(d); if (!s) return; const o = { duration: 560, easing: "cubic-bezier(.3,.8,.2,1)" };
  d.animate([{ clipPath: `circle(${s.lado * 0.45}px at ${s.x}px ${s.y}px)` }, { clipPath: `circle(${s.lejos}px at ${s.x}px ${s.y}px)` }], o); s.img.animate([{ transform: s.mueve }, { transform: "none" }], o);
}
function cierraPlaneta(d) {
  if (d._cierra) return; d.scrollTop = 0; const s = SIN_MOV ? null : salidaPlaneta(d); if (!s) { d.close(); return; } d._cierra = true; const o = { duration: 340, easing: "cubic-bezier(.5,0,.4,1)", fill: "forwards" };
  const a = d.animate([{ clipPath: `circle(${s.lejos}px at ${s.x}px ${s.y}px)` }, { clipPath: `circle(${s.lado * 0.4}px at ${s.x}px ${s.y}px)` }], o), b = s.img.animate([{ transform: "none" }, { transform: s.mueve }], o); a.onfinish = () => { d.close(); a.cancel(); b.cancel(); d._cierra = false; };
}
document.addEventListener("click", (e) => { const b = e.target.closest("#d-planeta [data-cerrar]"); if (b) { e.stopImmediatePropagation(); cierraPlaneta($("#d-planeta")); } }, true);
