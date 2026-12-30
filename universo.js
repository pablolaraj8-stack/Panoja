"use strict";
/* Dinero — aterrizar en un planeta, lo tuyo y lo del mercado, la cuenta atrás del piso y la constelación de logros.
   Se carga antes que app.js: aquí arriba no se toca nada de app.js hasta que se llama. */

// ------------------------------------------------------------ aterrizar en un planeta

let atId = null, atDias = 0, atSel = null, atVista = null;
const comprasDe = (c, id) => c.ops.filter((o) => o.activo === id && o.u > 0 && o.importe > 0).map((o) => ({ ...o, p: o.importe / o.u }));
function aterrizar(id, el) {
  const c = cartera(), x = c.filas.find((f) => f.id === id), pl = planetasDe(c).find((p) => p.id === id); if (!x) return;
  atId = id; atDias = 0; atSel = null; const d = $("#d-planeta"); d.style.setProperty("--c", colorAct(id));
  let img = RETRATOS[id]; try { if (pl) img = Cosmos.retrato(pl, 440); } catch (e) {}
  $("#at-planeta").innerHTML = img ? `<img src="${img}" alt="">` : planeta(id, colorAct(id));
  pintarAterrizaje(); if (!d.open) d.showModal(); d.scrollTop = 0; crecePlaneta(d, el && el.classList.contains("fila-act") ? el : null);
}
function pintarAterrizaje() {
  const c = cartera(), x = c.filas.find((f) => f.id === atId); if (!x) return;
  $("#at-cab").innerHTML = `<h2>${esc(x.corto || x.nombre)}</h2><div class="total">${eur.format(x.valor)}</div><div class="${claseSigno(x.gan)}">${signo(x.gan, eur0)}${x.coste ? ` · ${signo(x.gan / x.coste, pct)}` : ""}</div>`;
  $("#at-datos").innerHTML = datosActivo(c, x); pintarCompras(c, x);
}
function pintarCompras(c, x) {
  const el = $("#at-graf"), ops = comprasDe(c, x.id), h = c.h, W = 390, H = 240, m = 14, arr = 16, aba = 24, media = x.coste && (x.uCalc || x.u) ? x.coste / (x.uCalc || x.u) : null;
  $$("#at-rangos button").forEach((b) => { const on = Number(b.dataset.at) === atDias; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  const dias = atDias || Math.max(30, ops.length ? diasEntre(ops[0].fecha, h) + 5 : 365), ini = sumarDias(h, -dias), N = Math.min(130, dias), pr = [];
  for (let i = 0; i <= N; i++) { const p = precioEn(x.id, sumarDias(ini, Math.round(i / N * dias))); if (p) pr.push([i / N, p]); }
  atVista = null; $("#at-hist").classList.toggle("hidden", pr.length < 2); if (pr.length < 2) return;
  const vis = ops.filter((o) => o.fecha >= ini), ps = [...pr.map((q) => q[1]), ...vis.map((o) => o.p)]; let lo = Math.min(...ps), hi = Math.max(...ps); if (media && !atDias) { lo = Math.min(lo, media); hi = Math.max(hi, media); }
  const k = hi - lo || 1, X = (t) => m + t * (W - 2 * m), Y = (p) => arr + (hi - p) / k * (H - arr - aba), mx = Math.max(1, ...vis.map((o) => o.importe)), col = colorAct(x.id);
  const d = pr.map(([t, p], i) => `${i ? "L" : "M"}${X(t).toFixed(1)},${Y(p).toFixed(1)}`).join(""), conMedia = media && media >= lo && media <= hi;
  const pt = vis.map((o) => ({ o, x: X(diasEntre(ini, o.fecha) / dias), y: Y(o.p), r: 4.5 + 4 * Math.sqrt(o.importe / mx) })), sel = atSel && pt.find((q) => q.o.id === atSel.id && q.o.fecha === atSel.fecha);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Precio de ${esc(x.corto || x.nombre)} con tus compras y ventas"><defs><linearGradient id="at-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".3"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    <path d="${d}L${X(pr[pr.length - 1][0]).toFixed(1)},${H - aba}L${X(pr[0][0]).toFixed(1)},${H - aba}Z" fill="url(#at-g)"/><path d="${d}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linejoin="round"/>
    ${conMedia ? `<path d="M${m},${Y(media).toFixed(1)}H${W - m}" stroke="#D5D8EE" stroke-opacity=".55" stroke-dasharray="3 5"/><text x="${m}" y="${(Y(media) - 6).toFixed(1)}" class="eje media">tu precio medio</text>` : ""}
    ${sel ? `<path d="M${sel.x.toFixed(1)},${arr - 8}V${H - aba}" stroke="#fff" stroke-opacity=".45"/>` : ""}
    ${pt.map((q) => { const v = q.o.tipo === "venta", on = q === sel, f = q.o.p <= media ? "#4CC38A" : "#F2866B"; return v ? `<rect x="${(q.x - 6).toFixed(1)}" y="${(q.y - 6).toFixed(1)}" width="12" height="12" transform="rotate(45 ${q.x.toFixed(1)} ${q.y.toFixed(1)})" fill="#0A0B1A" stroke="#fff" stroke-width="${on ? 3 : 1.8}"/>` : `<circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="${(q.r + (on ? 3 : 0)).toFixed(1)}" fill="${f}" stroke="${on ? "#fff" : "#0A0B1A"}" stroke-width="${on ? 2.5 : 1.5}"/>`; }).join("")}
    <text x="${m}" y="${H - 5}" class="eje">${esc(fechaCorta(ini))}</text><text x="${W - m}" y="${H - 5}" class="eje" text-anchor="end">hoy</text></svg>`;
  atVista = { pt, W };
  const com = ops.filter((o) => o.tipo !== "venta"), bajo = com.filter((o) => o.p <= media).length, ahora = x.ul && x.ul.precio, mejor = com.length && com.reduce((a, b) => (b.p < a.p ? b : a)), hayV = ops.some((o) => o.tipo === "venta");
  $("#at-ley").innerHTML = `<span><i style="background:#4CC38A"></i>Más barata que tu media</span><span><i style="background:#F2866B"></i>Más cara</span>${hayV ? `<span><i class="venta"></i>Venta</span>` : ""}`; $("#at-ley").classList.toggle("hidden", !vis.length);
  const s = atSel, v = s && s.tipo === "venta", hoyV = s && ahora ? s.u * ahora : null;
  $("#at-sel").innerHTML = !vis.length ? `<p>${ops.length ? "No compraste nada en este tiempo." : "Aún no tienes compras apuntadas."}</p>` : `<button type="button" data-at-paso="-1" aria-label="Movimiento anterior">‹</button><div>${s ? `<small>${esc(fechaCorta(s.fecha))} · ${v ? "Venta" : s.inicial ? "Posición inicial" : "Compra"}</small><b>${eur0.format(s.importe)} a ${eur.format(s.p)}</b><span>${hoyV == null ? "" : v ? `Hoy eso valdría ${eur0.format(hoyV)}` : `Hoy vale ${eur0.format(hoyV)} <em class="${claseSigno(hoyV - s.importe)}">${signo(hoyV / s.importe - 1, pct)}</em>`}</span>`
    : `<b>${com.length === 1 ? "Una compra" : `${bajo} de tus ${com.length} compras, más baratas que tu media`}</b><span>${mejor && ahora && com.length > 1 ? `La mejor, el ${esc(fechaCorta(mejor.fecha))}: <em class="${claseSigno(ahora - mejor.p)}">${signo(ahora / mejor.p - 1, pct)}</em> desde entonces` : "Toca un punto para verla"}</span>`}</div><button type="button" data-at-paso="1" aria-label="Movimiento siguiente">›</button>`;
}
let atToca = false;
function eligeCompra(ev) {
  const svg = $("#at-graf svg"); if (!atVista || !atVista.pt.length || !svg) return; const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * atVista.W, y = (ev.clientY - r.top) / r.width * atVista.W;
  const q = atVista.pt.reduce((a, b) => (Math.hypot(b.x - x, (b.y - y) / 6) < Math.hypot(a.x - x, (a.y - y) / 6) ? b : a)); if (atSel && atSel.id === q.o.id && atSel.fecha === q.o.fecha) return; atSel = q.o; const c = cartera(); pintarCompras(c, c.filas.find((f) => f.id === atId));
}
document.addEventListener("pointerdown", (e) => { if (e.target.closest("#at-graf")) { atToca = true; eligeCompra(e); } });
document.addEventListener("pointermove", (e) => { if (atToca) eligeCompra(e); });
for (const n of ["pointerup", "pointercancel"]) window.addEventListener(n, () => { atToca = false; });

// ------------------------------------------------------------ lo que pusiste tú y lo que puso el mercado

// Ganancia del último año (o desde que empezaste), sin contar aportaciones, repartida por días
function ganDiaria(c) {
  if (!c.ops.length) return null; const dias = Math.min(365, diasEntre(c.ops[0].fecha, c.h) + 1); if (dias < 30) return null;
  const q = carreraDias; carreraDias = dias; try { return { g: gananciaPeriodo(c).G / dias, dias }; } finally { carreraDias = q; }
}
// Meses hasta que lo ganado supere a lo aportado, si el plan sigue igual
function mesesRelevo(valor, puesto, C, r) { const rm = Math.pow(1 + r, 1 / 12) - 1; for (let m = 0; m <= 720; m++) { if (valor - puesto > puesto) return m; valor = valor * (1 + rm) + C; puesto += C; } return null; }
function pintarTuyo(c, s) {
  const el = $("#c-tuyo"), antes = c.coste ? ganadoAntes() : 0, puesto = c.coste - antes, gan = c.valor - puesto; el.classList.toggle("hidden", s.length < 14 || puesto <= 0); if (s.length < 14 || puesto <= 0) return;
  const N = Math.min(90, s.length - 1), W = 354, H = 150, D = Array.from({ length: N + 1 }, (_, i) => { const p = s[Math.round(i / N * (s.length - 1))]; return [Math.max(0, p.coste - antes), p.valor]; }); D[N] = [puesto, c.valor];
  const mx = Math.max(...D.flat()) * 1.04, X = (i) => (i / N * W).toFixed(1), Y = (v) => (H - v / mx * H).toFixed(1), lin = (f) => D.map((d, i) => `${i ? "L" : "M"}${X(i)},${Y(f(d))}`).join(""), vuelta = (f) => D.map((d, i) => `L${X(N - i)},${Y(f(D[N - i]))}`).join("");
  const banda = (a, b, k) => `<path d="${lin(a)}${vuelta(b)}Z" fill="${k}"/>`, cien = gan >= 0 ? Math.round(gan / c.valor * 100) : 0, r = ((datos.proy && datos.proy.r) ?? 7), C = aportacionMensual(), m = r > 0 ? mesesRelevo(c.valor, puesto, C, r / 100) : null, dd = ganDiaria(c);
  el.innerHTML = `<h3>Lo tuyo y lo del mercado</h3><p class="tuyo-f">${gan >= 0 ? `De cada 100 € invertidos, <b>${100 - cien}</b> los pusiste tú y <b class="pos">${cien}</b> ${cien === 1 ? "lo" : "los"} puso el mercado.` : `Has puesto <b>${eur0.format(puesto)}</b> y ahora valen <b class="neg">${eur0.format(-gan)} menos</b>.`}</p>
    <svg viewBox="0 0 ${W} ${H}" class="tuyo-g" role="img" aria-label="Has puesto ${eur0.format(puesto)} y el mercado ${signo(gan, eur0)}">${banda((d) => Math.min(d[0], d[1]), () => 0, "#5B66BE")}${banda((d) => Math.max(d[0], d[1]), (d) => d[0], "#4CC38A")}${banda((d) => d[0], (d) => Math.min(d[0], d[1]), "#F2766B")}</svg>
    <div class="tuyo-l"><span><i style="background:#5B66BE"></i>Tú <b>${eur0.format(puesto)}</b></span><span><i style="background:${gan >= 0 ? "#4CC38A" : "#F2766B"}"></i>El mercado <b class="${claseSigno(gan)}">${signo(gan, eur0)}</b></span></div>
    ${m && gan >= 0 ? `<p class="muted small">Si todo siguiera igual (${eur0.format(C)} al mes y un ${String(r).replace(".", ",")} % al año), el mercado habría puesto más que tú hacia ${new Date(Date.now() + m * 30.44 * 864e5).getFullYear()}.</p>` : ""}
    ${dd ? `<div class="noche"><i data-luna aria-hidden="true"></i><div><b class="${claseSigno(dd.g)}">${signo(dd.g)} al día</b><span>${dd.g >= 0 ? `De media ${dd.dias < 365 ? "desde que empezaste" : "en el último año"}. Son ${eur.format(dd.g / 3)} cada noche, mientras duermes 8 horas.` : `De media ${dd.dias < 365 ? "desde que empezaste" : "en el último año"}. Hay rachas así: también se cuentan.`}</span></div></div>` : ""}`;
}

// ------------------------------------------------------------ la cuenta atrás del piso

const DIAS_MES = 30.44, enDias = (n) => `${Math.round(n).toLocaleString("es-ES")} día${Math.round(n) === 1 ? "" : "s"}`;
// La fecha sale de lo que apartas al mes y de lo que sube la vivienda; sin contar con que tus inversiones suban
function cuentaPiso() { const q = pisoAhora; if (!q || !q.meta) return null; const falta = Math.max(0, q.meta - q.ahorro); return { ...q, falta, dias: q.mes > 0 || !falta ? diasPiso(q.meta, q.ahorro, q.mes) : null }; }
const fechaLarga = (dias) => new Date(Date.now() + dias * 864e5).toLocaleDateString("es-ES", { month: "long", year: "numeric" });
function pintarCuenta(c, pp, e) {
  const q = cuentaPiso(), inv = $("#c-cuenta-res"), s = subePiso(), rg = $("#piso-sube"); if (!q) return;
  $("#cuenta").classList.toggle("hidden", !q.falta); inv.classList.toggle("hidden", !q.falta || q.dias == null || !(datos.piso || datos.pisoPlan)); if (!q.falta) return;
  if (document.activeElement !== rg) rg.value = s; $("#piso-sube-t").textContent = `${s.toLocaleString("es-ES")} % al año`;
  const vi = INE && INE.vivienda; $("#piso-ref").innerHTML = vi ? `En la Comunidad de Madrid subió un ${vi.madrid.toLocaleString("es-ES")} % en un año (INE, ${esc(vi.cuando)}). ${Math.abs(s - vi.madrid) > 0.05 ? `<button type="button" data-sube="${vi.madrid}">Probar con ese dato</button>` : `<button type="button" data-sube="5">Volver al 5 %</button>`}` : "";
  $("#cuenta-g").innerHTML = q.mes > 0 ? graficaPiso(q) : "";
  if (!(q.mes > 0)) { $("#cuenta-n").innerHTML = `<h3>Cuenta atrás</h3><p class="muted">Pon cuánto apartas al mes en «Tus datos» y verás la fecha en la que tendrás la entrada.</p>`; $("#cuenta-f").innerHTML = ""; return; }
  if (q.dias == null) { $("#cuenta-n").innerHTML = `<h3>A este ritmo no lo alcanzas</h3><p class="muted">Lo que pide el piso crece más deprisa que tu ahorro. Para tenerlo en 5 años harían falta unos <b>${eur0.format(Math.max(0, metaEn(q.meta, 1826) - q.ahorro) / 60)} al mes</b>, o un piso más barato.</p>`; $("#cuenta-f").innerHTML = ""; return; }
  // cuántos días mueve la fecha cada cosa: la misma cuenta con y sin ella
  const sin = (eu) => { const d = diasPiso(q.meta, q.ahorro - eu, q.mes); return d == null ? null : d - q.dias; }, filas = [], ap = c.ops.filter((o) => o.tipo !== "venta" && !o.inicial), ult = ap.length ? ap[ap.length - 1].fecha : null;
  if (ult && diasEntre(ult, c.h) <= 45) { const imp = ap.filter((o) => o.fecha === ult).reduce((t, o) => t + Number(o.importe), 0); filas.push([`Tu aportación de ${eur0.format(imp)}`, fechaCorta(ult), sin(imp)]); }
  const dMes = Math.min(30, ult ? diasEntre(c.ops[0].fecha, c.h) : 0); if (dMes >= 7) { const a = carreraDias; carreraDias = dMes; let g; try { g = gananciaPeriodo(c).G; } finally { carreraDias = a; } filas.push(["El mercado", `${signo(g, eur0)} en el último mes`, sin(g)]); }
  const plano = diasPiso(q.meta, q.ahorro, q.mes, 0), llega = pp.precio * Math.pow(1 + s / 100, q.dias / 365); if (s > 0 && plano != null) filas.push(["El precio del piso", `pasaría de ${eur0.format(pp.precio)} a ${eur0.format(llega)}`, plano - q.dias]);
  const mas = q.dias - (diasPiso(q.meta, q.ahorro + 100, q.mes) ?? q.dias); filas.push(["Cada 100 € extra", "", mas]);
  const F = datos.fotos || {}, mes = Object.keys(F).filter((k) => k < c.h.slice(0, 7)).sort().pop(), f0 = mes && F[mes]; let mov = "";
  if (f0 && f0.ts && pp.ahorro === Math.round(c.valor + liquidez()) && mes === mesMas(c.h.slice(0, 7), -1)) { const a0 = f0.inv + f0.liq, pasados = (Date.now() - f0.ts) / 864e5, d0 = diasPiso(metaEn(q.meta, -pasados), a0, q.mes), ade = d0 == null ? 0 : d0 - pasados - q.dias; if (d0 && Math.abs(ade) >= 1) mov = `<p class="cuenta-m">Desde ${mesTexto(mes).split(" ")[0]} la fecha se ha <b class="${ade > 0 ? "pos" : "neg"}">${ade > 0 ? "adelantado" : "retrasado"} ${enDias(Math.abs(ade))}</b>: tu ahorro ha pasado de ${eur0.format(a0)} a ${eur0.format(q.ahorro)}.</p>`; }
  const tope = e && { mpv: PISO.mpv.precioMax, ico: PISO.ico.precioMax }[e.id], pasa = tope && pp.precio <= tope && llega > tope;
  if (!$("#cuenta-num")) $("#cuenta-n").innerHTML = `<b id="cuenta-num"></b><span id="cuenta-que"></span><small id="cuenta-cuando"></small>`;
  const nu = $("#cuenta-num"), tx = q.dias.toLocaleString("es-ES"); if (document.activeElement === rg) nu.textContent = tx; else rodar(nu, tx); $("#cuenta-que").textContent = `${q.dias === 1 ? "día" : "días"} para tener la entrada`; $("#cuenta-cuando").textContent = mayus(fechaLarga(q.dias));
  $("#cuenta-f").innerHTML = `${pasa ? `<p class="cuenta-m neg">Ojo: para entonces el piso pasaría de ${eur0.format(tope)}, el máximo de este plan.</p>` : ""}${mov}${filas.filter((x) => x[2] != null && Math.abs(x[2]) >= 1).map(([n, d, v]) => `<div class="cuenta-f"><span>${esc(n)}${d ? `<small>${esc(d)}</small>` : ""}</span><b class="${claseSigno(v)}">${v > 0 ? "te acerca" : "te aleja"} ${enDias(Math.abs(v))}</b></div>`).join("")}<p class="nota">Apartando ${eur0.format(q.mes)} al mes y sin contar con que tus inversiones suban. La subida de la vivienda es una suposición: muévela para ver cómo cambia.</p>`;
  inv.innerHTML = `<button type="button" data-ir="piso"><i aria-hidden="true">${icono("casa")}</i><span><b>Tu piso, en ${esc(fechaLarga(q.dias))}</b><small>Quedan ${enDias(q.dias)} para la entrada, si la vivienda sube un ${s.toLocaleString("es-ES")} %</small></span><em aria-hidden="true">›</em></button>`;
}

// ------------------------------------------------------------ la constelación: cada logro enciende una estrella y ya no se apaga

const COHETE = [[170, 14], [197, 52], [199, 98], [226, 134], [192, 128], [182, 160], [170, 180], [158, 160], [148, 128], [114, 134], [141, 98], [143, 52], [170, 68], [170, 100]];
let logroSel = null;
function calcularLogros(c, s) {
  const mil = (n) => eur0.format(n), ap = [...new Set(c.ops.filter((o) => o.tipo !== "venta" && !o.inicial).map((o) => o.fecha.slice(0, 7)))].sort(), antes = c.coste ? ganadoAntes() : 0, val = c.valor, gan = val - c.coste + antes;
  let racha = 0, mejor = 0, ant = null; const rachaF = {}; for (const m of ap) { racha = ant && mesMas(ant, 1) === m ? racha + 1 : 1; ant = m; if (racha > mejor) { mejor = racha; rachaF[racha] = m; } } const viva = ant && ant >= mesMas(c.h.slice(0, 7), -1) ? racha : 0;
  const cruce = (f) => { const p = s.find(f); return p && p.f; }, fAnio = c.ops.length ? sumarDias(c.ops[0].fecha, 365) : null;
  // aguantar: la cartera cae un 10 % desde máximos (sin contar aportaciones) y no vendes en el mes siguiente
  let idx = 1, max = 1, dentro = false, cae = null; for (let i = 1; i < s.length && !cae; i++) { const a = s[i - 1], b = s[i]; if (a.valor > 0) idx *= (b.valor - (b.neto - a.neto)) / a.valor; if (idx >= max) { max = idx; dentro = false; } else if (!dentro && idx / max - 1 <= -0.1) { dentro = true; const fin = sumarDias(b.f, 30); if (fin <= c.h && !c.ops.some((o) => o.tipo === "venta" && o.fecha >= b.f && o.fecha <= fin)) cae = fin; } }
  const q = cuentaPiso(), pz = q ? q.ahorro / q.meta : 0, L = (id, n, d, ok, prog, falta) => ({ id, n, d, f: ok || null, p: Math.max(0, Math.min(0.99, prog || 0)), falta });
  const meses = (n) => L("m" + n, `${n} meses seguidos`, `Aportar ${n} meses sin fallar`, rachaF[n] && rachaF[n] + "-28", viva / n, `Llevas ${viva}`), valor = (n) => L("v" + n, `${mil(n)} invertidos`, `Que tus inversiones valgan ${mil(n)}`, cruce((p) => p.valor >= n) || (val >= n && c.h), val / n, `Te faltan ${mil(n - val)}`), g = (n) => L("g" + n, `${mil(n)} ganados`, `Que el mercado te haya dado ${mil(n)}`, (gan >= n && c.h) && (cruce((p) => p.valor - p.coste + antes >= n) || c.h), gan / n, `Te faltan ${mil(n - gan)}`);
  return [L("ini", "Primera aportación", "Dar el primer paso", c.ops.length && c.ops[0].fecha, 0, "Apunta tu primera compra"), valor(1000), meses(6), g(500), valor(5000), L("anio", "Un año invirtiendo", "365 días desde tu primera compra", fAnio && fAnio <= c.h && fAnio, fAnio ? 1 - diasEntre(c.h, fAnio) / 365 : 0, fAnio ? `Te faltan ${enDias(diasEntre(c.h, fAnio))}` : ""), meses(12), g(1000), valor(10000), L("cae", "Aguantar una caída", "Caer un 10 % y no vender en un mes", cae, 0, "Llegará sola: las caídas del 10 % son normales"), valor(25000), meses(24), L("p50", "Medio piso", "Tener la mitad de la entrada", pz >= 0.5 && c.h, pz / 0.5, q ? `Te faltan ${mil(q.meta / 2 - q.ahorro)}` : ""), L("p100", "Las llaves", "Tener la entrada completa", pz >= 1 && c.h, pz, q ? `Te faltan ${mil(q.meta - q.ahorro)}` : "")];
}
function pintarLogros(c, s) {
  const el = $("#c-logros"); el.classList.toggle("hidden", !c.ops.length); if (!c.ops.length) return;
  const L = calcularLogros(c, s), G = (datos.logros ||= {}); let nuevo = false; for (const l of L) if (l.f && !G[l.id]) { G[l.id] = l.f; nuevo = true; } if (nuevo) guardarLocal();
  L.forEach((l) => { l.on = G[l.id] || null; }); const n = L.filter((l) => l.on).length, sig = L.filter((l) => !l.on).sort((a, b) => b.p - a.p)[0], sel = L.find((l) => l.id === logroSel) || null;
  const est = (l, i) => { const [x, y] = COHETE[i], r = l === sel ? 9.5 : l.on ? 7.5 : 4.5, k = r * 0.24; return `<g data-logro="${l.id}" role="button" tabindex="0" aria-label="${esc(l.n)}: ${l.on ? "conseguido" : "pendiente"}">${l.on ? `<circle cx="${x}" cy="${y}" r="${r * 1.9}" class="luz"/>` : l === sig ? `<circle cx="${x}" cy="${y}" r="9" class="sig"/>` : ""}<path class="est${l.on ? " on" : ""}" d="M${x},${y - r}L${x + k},${y - k}L${x + r},${y}L${x + k},${y + k}L${x},${y + r}L${x - k},${y + k}L${x - r},${y}L${x - k},${y - k}Z"/><circle cx="${x}" cy="${y}" r="15" fill="transparent"/></g>`; };
  const lados = [...Array(12)].map((_, i) => [i, (i + 1) % 12]).concat([[12, 13]]);
  el.innerHTML = `<div class="logros-cab"><h3>Tu constelación</h3><span>${n} de ${L.length} estrellas</span></div><svg class="constela logros" viewBox="70 0 200 194">${lados.map(([a, b]) => `<path d="M${COHETE[a]}L${COHETE[b]}"${L[a].on && L[b].on ? ' class="on"' : ""}/>`).join("")}${L.map(est).join("")}</svg>
    <div class="logro-p" aria-live="polite">${sel ? `<b>${esc(sel.n)}</b><span>${esc(sel.on ? sel.d : `${sel.d}. ${sel.falta}`)}</span>` : sig ? `<b>Siguiente: ${esc(sig.n.toLowerCase())}</b><span>${esc(sig.falta)}</span>` : `<b>Cohete completo</b><span>Has encendido todas las estrellas</span>`}</div>`;
}
// Al abrir: si se ha encendido una estrella desde la última vez, se celebra (la primera vez no, serían todas)
function estrellasNuevas() {
  const G = Object.keys(datos.logros || {}), v = memo.get("estrellas"); memo.set("estrellas", G); if (!v) return null; const n = G.filter((x) => !v.includes(x)); if (!n.length) return null;
  const c = cartera(), l = calcularLogros(c, serie(c.ops)).find((x) => x.id === n[n.length - 1]); return l && l.n;
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-aterriza],[data-at],[data-at-paso],[data-logro]"); if (!t) return; const d = t.dataset;
  if (d.aterriza) aterrizar(d.aterriza, t);
  else if (d.at != null) { atDias = Number(d.at); atSel = null; const c = cartera(); pintarCompras(c, c.filas.find((f) => f.id === atId)); }
  else if (d.atPaso && atVista && atVista.pt.length) { const p = atVista.pt, i = atSel ? p.findIndex((q) => q.o.id === atSel.id && q.o.fecha === atSel.fecha) : -1, j = i < 0 ? (d.atPaso === "1" ? 0 : p.length - 1) : (i + Number(d.atPaso) + p.length) % p.length; atSel = p[j].o; const c = cartera(); pintarCompras(c, c.filas.find((f) => f.id === atId)); }
  else if (d.logro) { logroSel = logroSel === d.logro ? null : d.logro; const c = cartera(); pintarLogros(c, serie(c.ops)); }
});
document.addEventListener("keydown", (e) => { const t = (e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("[data-logro]"); if (t) { e.preventDefault(); t.dispatchEvent(new MouseEvent("click", { bubbles: true })); } });
