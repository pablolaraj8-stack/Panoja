"use strict";
/* Dinero — Inversiones (la carrera, ritmo de aportaciones), Ventas (qué da más), Piso (comparar planes) y Ajustes (estado). */

const svgLinea = (vs, W, H, m = 2) => { const lo = Math.min(...vs), hi = Math.max(...vs), k = hi - lo || 1; return vs.map((v, i) => `${i ? "L" : "M"}${(i / (vs.length - 1) * W).toFixed(1)},${(H - m - (v - lo) / k * (H - 2 * m)).toFixed(1)}`).join(""); };
// Precio de los últimos días en miniatura
function chispa(id, dias = 90) {
  const h = hoy(), vs = [], paso = Math.max(1, Math.round(dias / 30)); for (let i = dias - dias % paso; i >= 0; i -= paso) { const p = precioEn(id, sumarDias(h, -i)); if (p) vs.push(p); }
  if (vs.length < 8) return ""; const d = svgLinea(vs, 64, 26), c = colorAct(id);
  return `<svg class="chispa" viewBox="0 0 64 26" role="img" aria-label="Precio en ${dias} días: ${signo(vs[vs.length - 1] / vs[0] - 1, pct)}"><path d="${d}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

// ------------------------------------------------------------ la carrera

let carreraDias = 0, carreraSel = null; // carreraDias = 0: desde la primera compra
const diasCarrera = (c) => carreraDias || Math.max(30, c.ops.length ? diasEntre(c.ops[0].fecha, c.h) : 365);
// Lo que has ganado en el periodo elegido: valor de hoy − valor al empezar − aportado + vendido.
// Así una aportación nunca cuenta como ganancia. En «Todo» es la ganancia de lo que tienes hoy.
// base = lo que tenías al empezar + lo aportado después (sobre eso se calcula el %).
function gananciaPeriodo(c) {
  const por = {}, res = { G: 0, base: 0, por, cobrado: 0, fuera: 0 }, ini = sumarDias(c.h, -carreraDias);
  for (const x of c.filas) {
    let g = x.gan, base = x.coste;
    if (x.otro) {
      // los activos a mano no tienen histórico: solo cuentan si entraron dentro del periodo
      if (carreraDias && (x.otro.fecha || c.h) < ini) { res.fuera++; continue; }
    } else {
      const st = {}, s0 = { u: 0, coste: 0, pend: 0 }; let mete = 0, saca = 0, antes = false;
      for (const o of c.ops) {
        if (o.activo !== x.id) continue;
        if (!carreraDias) { if (o.tipo === "venta") { const s = st[x.id] || s0; if (s.u > 0) { const uv = Math.min(o.u, s.u); res.cobrado += o.importe - s.coste / s.u * uv; } } aplicar(st, o); continue; }
        if (o.fecha <= ini) { antes = true; aplicar(st, o); }
        else if (o.tipo === "venta") saca += Number(o.importe);
        // una «posición inicial» entra por lo que valía ese día: lo ganado antes no es de este periodo
        else mete += entraPor(o);
      }
      if (carreraDias) {
        const s = { ...(st[x.id] || s0) };
        // si el saldo real difiere del calculado (comisiones, recompensas), la diferencia no es ganancia del periodo
        if (antes && x.real) s.u = Math.max(0, s.u + x.u - x.uCalc);
        const v0 = valorar({ [x.id]: s }, ini).valor;
        g = x.valor - v0 - mete + saca; base = v0 + mete;
      }
    }
    por[x.id] = { g, base }; res.G += g; res.base += base;
  }
  if (!carreraDias && c.coste) { res.antes = ganadoAntes(); res.G += res.antes; res.base -= res.antes; }
  return res;
}
// Lo ganado con un activo día a día, desde el inicio del periodo. El último día es la misma cifra que la de la lista.
const entraPor = (o) => (o.inicial && o.u ? o.u * (precioEn(o.activo, o.fecha) || o.precio) : Number(o.importe));
function ganDias(c, x, dias, gHoy) {
  const ops = c.ops.filter((o) => o.activo === x.id), ini = sumarDias(c.h, -dias), st = {}, out = []; let i = 0, flujo = 0, v0 = 0, du = 0;
  while (i < ops.length && ops[i].fecha <= ini) aplicar(st, ops[i++]);
  if (x.real && (i || !carreraDias)) du = x.u - x.uCalc;
  const val = (f) => { const s = st[x.id]; return s ? valorar({ [x.id]: { ...s, u: s.u > 0 ? Math.max(0, s.u + du) : 0 } }, f).valor : 0; };
  v0 = val(ini);
  for (let k = 0; k <= dias; k++) {
    const f = sumarDias(ini, k); while (i < ops.length && ops[i].fecha <= f) { const o = ops[i++]; flujo += o.tipo === "venta" ? -o.importe : entraPor(o); aplicar(st, o); }
    out.push(carreraDias ? val(f) - v0 - flujo : val(f) - ((st[x.id] || {}).coste || 0));
  }
  out[dias] = gHoy; return out;
}

let carreraEuros = false, carreraVista = null; try { carreraEuros = localStorage.getItem("dinero:carrera") === "euros"; } catch (e) {}
function pintarCarrera(c, anima) {
  const act = c.filas.filter((x) => !x.otro && x.valor > 0.5 && PRECIOS[x.id]), el = $("#carrera"), h = hoy(), N = 90, W = 390, H = 250, izq = 14, der = 118, arr = 16, aba = 22;
  const P = gananciaPeriodo(c), { G, base: C0 } = P, dias = diasCarrera(c), cuando = { 0: "todo este tiempo", 30: "el último mes", 91: "3 meses", 182: "6 meses", 365: "el último año" }[carreraDias];
  $("#carrera-tit").textContent = `${G < -0.5 ? "Has perdido" : "Has ganado"} en ${carreraDias ? cuando : "total"}`;
  $("#carrera-tot").className = "total " + claseSigno(G); if (anima) rodar($("#carrera-tot"), signo(G, eur0)); else { $("#carrera-tot")._va = null; $("#carrera-tot").textContent = signo(G, eur0); } $("#carrera-pct").textContent = C0 > 0 ? `${signo(G / C0, pct)} sobre ${carreraDias ? "lo que tenías y has aportado" : "lo invertido"}` : "";
  const extra = [P.antes ? `Incluye ${signo(P.antes, eur0)} de antes del traspaso` : "", !carreraDias && Math.abs(P.cobrado) >= 1 ? `Aparte, ${signo(P.cobrado, eur0)} ya cobrados en ventas` : "", P.fuera ? "Sin contar los activos que valoras a mano" : ""].filter(Boolean).join("\n"); $("#carrera-extra").textContent = extra; $("#carrera-extra").classList.toggle("hidden", !extra);
  $$("#carrera-rangos button").forEach((b) => { const on = Number(b.dataset.carrera) === carreraDias; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  const ini = sumarDias(h, -dias), S = act.map((x) => { const p0 = precioEn(x.id, ini) || (precioDesde(x.id, ini) || {}).precio; return p0 ? { id: x.id, n: corto(x.id), v: Array.from({ length: N + 1 }, (_, i) => { const p = precioEn(x.id, sumarDias(ini, Math.round(i / N * dias))); return p ? p / p0 - 1 : 0; }) } : null; }).filter(Boolean);
  const E = {}; for (const x of c.filas) if (!x.otro && c.ops.some((o) => o.activo === x.id)) E[x.id] = ganDias(c, x, dias, P.por[x.id].g);
  const otrosG = c.filas.reduce((t, x) => t + (x.otro && P.por[x.id] ? P.por[x.id].g : 0), 0), dia = (i) => Math.round(i / N * dias), fmt = carreraEuros ? eur0 : pct;
  if (carreraEuros) for (const s of S) s.v = Array.from({ length: N + 1 }, (_, i) => (E[s.id] ? E[s.id][dia(i)] : 0));
  $$("#carrera-modo button").forEach((b) => { const on = (b.dataset.modo === "euros") === carreraEuros; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }); el.classList.toggle("euros", carreraEuros); $("#carrera-modo").classList.toggle("hidden", !S.length);
  carreraVista = null; el.classList.toggle("hidden", !S.length); $("#carrera-frase").classList.toggle("hidden", !S.length); if (!S.length) return;
  const lo = Math.min(0, ...S.flatMap((s) => s.v)), hi = Math.max(0, ...S.flatMap((s) => s.v)), k = hi - lo || 0.01, X = (i) => izq + i / N * (W - izq - der), Y = (v) => arr + (hi - v) / k * (H - arr - aba);
  const orden = S.slice().sort((a, b) => b.v[N] - a.v[N]); let ult = -99; orden.forEach((s) => { s.y = Y(s.v[N]); s.ty = Math.max(s.y, ult + 34); ult = s.ty; }); const sobra = ult - (H - 14); if (sobra > 0) for (let i = orden.length - 1, max = H - 14; i >= 0; i--) { orden[i].ty = Math.min(orden[i].ty, max); max = orden[i].ty - 34; }
  if (carreraSel && !S.some((s) => s.id === carreraSel)) carreraSel = null;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="${anima ? "corre" : ""}" role="img" aria-label="${esc(orden.map((s) => `${s.n} ${signo(s.v[N], fmt)}`).join(", "))}">
    <defs>${S.map((s) => `<linearGradient id="ca-${s.id}" gradientUnits="userSpaceOnUse" x1="${izq}" y1="0" x2="${W - der}" y2="0"><stop offset="0" stop-color="${colorAct(s.id)}" stop-opacity=".12"/><stop offset="1" stop-color="${colorAct(s.id)}"/></linearGradient>`).join("")}</defs>
    <path d="M${izq},${Y(0).toFixed(1)}H${W - der}" stroke="#4A4F80" stroke-dasharray="2 5"/><text x="${izq}" y="${H - 4}" class="eje">${esc(fechaCorta(ini))}</text><text x="${W - der}" y="${H - 4}" class="eje" text-anchor="end">hoy</text>
    ${orden.slice().reverse().map((s) => { const col = colorAct(s.id), x = X(N), y = s.y, d = s.v.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(""); return `<g class="corredor${carreraSel && carreraSel !== s.id ? " apagado" : ""}" data-corredor="${s.id}"><path class="estela brillo" pathLength="1" d="${d}" stroke="url(#ca-${s.id})"/><path class="estela" pathLength="1" d="${d}" stroke="url(#ca-${s.id})"/><g class="cabeza"><circle cx="${x}" cy="${y.toFixed(1)}" r="13" fill="${col}" opacity=".22"/>${RETRATOS[s.id] ? `<image href="${RETRATOS[s.id]}" x="${x - 15}" y="${(y - 15).toFixed(1)}" width="30" height="30"/>` : `<circle cx="${x}" cy="${y.toFixed(1)}" r="5.5" fill="${col}"/>`}<text x="${x + 17}" y="${(s.ty - 1).toFixed(1)}" class="nom">${esc(s.n)}</text><text x="${x + 17}" y="${(s.ty + 15).toFixed(1)}" class="val ${claseSigno(s.v[N])}" data-val="${s.id}">${signo(s.v[N], fmt)}</text></g><rect x="${x - 6}" y="${(s.ty - 17).toFixed(1)}" width="${der}" height="36" fill="transparent"/></g>`; }).join("")}<g id="ca-dedo"></g></svg>`;
  carreraVista = { S, N, W, X, Y, izq, der, H, fmt, fecha: (i) => sumarDias(ini, dia(i)), total: (i) => otrosG + (P.antes || 0) + Object.values(E).reduce((t, v) => t + v[dia(i)], 0), ini };
  const a = orden[0], b = orden[orden.length - 1], s = carreraSel && S.find((q) => q.id === carreraSel), x = s && c.filas.find((q) => q.id === s.id), gs = x && P.por[x.id].g;
  $("#carrera-frase").innerHTML = s ? `<b>${esc(s.n)}</b> ha ido de ${eur.format(precioEn(s.id, ini) || precioDesde(s.id, ini).precio)} a ${eur.format(x.ul.precio)}. Con él ${gs < 0 ? "has perdido" : "has ganado"} <b class="${claseSigno(gs)}">${eur0.format(Math.abs(gs))}</b>.` : carreraEuros ? (a.v[N] > 0.5 ? `En ${cuando}, quien más te ha dado es <b>${esc(a.n)}</b>: <b class="pos">${signo(a.v[N], eur0)}</b>.` : `En ${cuando}, ninguno te ha dado ganancias.`) : orden.length > 1 ? `En ${cuando} va primero <b>${esc(a.n)}</b>, ${((a.v[N] - b.v[N]) * 100).toLocaleString("es-ES", { maximumFractionDigits: 1 })} puntos por delante de ${esc(b.n)}. Es el precio de cada uno, no tu dinero.` : `Precio de ${esc(a.n)} en ${cuando}.`;
}

// Pasar el dedo por la gráfica: cuánto llevabas ganado ese día y cómo iba cada uno
let caIni = null, caMueve = false, caTras = 0;
function dedoCarrera(ev) {
  const V = carreraVista, svg = $("#carrera svg"); if (!V || !svg) return; const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * V.W, i = Math.max(0, Math.min(V.N, Math.round((x - V.izq) / (V.W - V.izq - V.der) * V.N))), f = V.fecha(i), G = V.total(i), px = V.X(i).toFixed(1);
  svg.classList.remove("corre"); svg.classList.add("dedo");
  $("#ca-dedo").innerHTML = `<path d="M${px},6V${V.H - 22}" stroke="#D5D8EE" stroke-opacity=".5"/>` + V.S.map((s) => `<circle cx="${px}" cy="${V.Y(s.v[i]).toFixed(1)}" r="4.5" fill="${colorAct(s.id)}" stroke="#0A0B1A" stroke-width="1.5"/>`).join("");
  for (const s of V.S) { const t = $(`#carrera [data-val="${s.id}"]`); t.textContent = signo(s.v[i], V.fmt); t.setAttribute("class", "val " + claseSigno(s.v[i])); }
  $("#carrera-tit").textContent = `El ${fechaCorta(f)} ${G < -0.5 ? "ibas perdiendo" : "llevabas ganado"}`; $("#carrera-tot").textContent = signo(G, eur0); $("#carrera-tot").className = "total " + claseSigno(G); $("#carrera-pct").textContent = `desde el ${fechaCorta(V.ini)}`;
}
function sueltaCarrera() { if (caMueve) { caTras = Date.now(); pintarCarrera(cartera()); } caIni = null; caMueve = false; }
document.addEventListener("pointerdown", (e) => { if (e.target.closest("#carrera")) caIni = { x: e.clientX, y: e.clientY }; });
document.addEventListener("pointermove", (e) => {
  if (!caIni) return; if (!caMueve) { if (Math.abs(e.clientX - caIni.x) < 6) return; caMueve = true; try { $("#carrera").setPointerCapture(e.pointerId); } catch (x) {} }
  dedoCarrera(e);
});
for (const n of ["pointerup", "pointercancel"]) window.addEventListener(n, sueltaCarrera);

// ------------------------------------------------------------ tus meses: lo que te dio el mercado en cada uno

let mesSel = null;
function ganMes(c, x, m) {
  const a = sumarDias(m + "-01", -1), fin = sumarDias(mesMas(m, 1) + "-01", -1), b = fin < c.h ? fin : c.h, st = {}; let flujo = 0, v0 = 0, du = 0, hecho = false;
  const val = (f) => { const s = st[x.id]; return s ? valorar({ [x.id]: { ...s, u: s.u > 0 ? Math.max(0, s.u + du) : 0 } }, f).valor : 0; }, abre = () => { if (hecho) return; hecho = true; if (x.real && st[x.id]) du = x.u - x.uCalc; v0 = val(a); };
  for (const o of c.ops) { if (o.activo !== x.id) continue; if (o.fecha > b) break; if (o.fecha > a) { abre(); flujo += o.tipo === "venta" ? -o.importe : entraPor(o); } aplicar(st, o); }
  abre(); return val(b) - v0 - flujo;
}
function pintarMeses(c) {
  const el = $("#meses"), pri = c.ops.length ? c.ops[0].fecha.slice(0, 7) : null, act = c.h.slice(0, 7), ms = Array.from({ length: 12 }, (_, i) => mesMas(act, i - 11)).filter((m) => pri && m >= pri);
  el.classList.toggle("hidden", ms.length < 2); if (ms.length < 2) return;
  const xs = c.filas.filter((x) => !x.otro && c.ops.some((o) => o.activo === x.id)), D = ms.map((m) => { const p = xs.map((x) => [x.id, ganMes(c, x, m)]); return { m, p, g: p.reduce((t, q) => t + q[1], 0) }; });
  if (!ms.includes(mesSel)) mesSel = act;
  const mx = Math.max(1, ...D.map((d) => Math.abs(d.g))), hi = Math.max(0, ...D.map((d) => d.g)) / mx, lo = Math.max(0, ...D.map((d) => -d.g)) / mx, k = 96 / (hi + lo || 1), sel = D.find((d) => d.m === mesSel), buenos = D.filter((d) => d.g > 0).length, o = D.slice().sort((a, b) => b.g - a.g), mejor = o[0], peor = o[o.length - 1];
  el.innerHTML = `<p class="ritmo-t">Ganaste en <b>${buenos} de ${ms.length} meses</b></p>
    <div class="meses-b">${D.map((d) => { const alto = Math.max(3, Math.abs(d.g) / mx * k), top = d.g >= 0 ? hi * k - alto : hi * k; return `<button type="button" data-mes-gan="${d.m}" class="${d.m === mesSel ? "on" : ""}" aria-pressed="${d.m === mesSel}" aria-label="${esc(mesTexto(d.m))}: ${signo(d.g, eur0)}"><span style="height:102px"><i style="top:${(top + 3).toFixed(1)}px;height:${alto.toFixed(1)}px;background:var(--${d.g < 0 ? "rojo" : "verde"})"></i></span><small>${mesTexto(d.m)[0].toUpperCase()}</small></button>`; }).join("")}</div>
    <div class="meses-d"><div class="kv fuerte"><span>${esc(mesTexto(sel.m))}${sel === mejor && sel.g > 0 ? " · tu mejor mes" : sel === peor && sel.g < 0 ? " · tu peor mes" : ""}</span><span class="${claseSigno(sel.g)}">${signo(sel.g, eur0)}</span></div>
    ${sel.p.filter((q) => Math.abs(q[1]) >= 0.5).map(([id, g]) => `<div class="kv"><span class="con-punto">${planeta(id, colorAct(id))}${esc(corto(id))}</span><span class="${claseSigno(g)}">${signo(g, eur0)}</span></div>`).join("")}</div>`;
}

// ------------------------------------------------------------ próxima aportación y ritmo

function pintarProxima(c, rb, cambia) {
  const prox = proximaAportacion();
  $("#rebal").innerHTML = `<div class="prox-cab"><div><span class="muted small">Próxima aportación</span><b>${eur0.format(rb.T)}</b></div>${prox ? `<span class="prox-dias"><b>${prox.dias}</b>${prox.dias === 1 ? "día" : "días"}</span>` : ""}</div>
    <div class="reparto" aria-hidden="true">${rb.ids.map((id) => (rb.sug[id] > 0.5 ? `<i style="flex:${rb.sug[id]};background:${colorAct(id)}"></i>` : "")).join("")}</div>
    ${rb.ids.map((id) => { const d = rb.sug[id] - rb.plan[id]; return `<div class="kv"><span class="con-punto">${planeta(id, colorAct(id))}${esc(corto(id))}</span><span><b>${eur0.format(rb.sug[id])}</b>${Math.abs(d) >= 5 ? ` <span class="muted small">tu plan: ${eur0.format(rb.plan[id])}</span>` : ""}</span></div>`; }).join("")}
    <p class="nota">${cambia ? "Con este reparto te acercas a tu objetivo sin vender nada. Tu plan automático no cambia: decides tú." : "Tu plan ya mantiene el equilibrio que buscas."}</p>`;
}
function pintarRitmo(c) {
  const h = hoy(), ms = Array.from({ length: 12 }, (_, i) => mesMas(h.slice(0, 7), i - 11)), por = {}; for (const o of c.ops) if (o.tipo !== "venta" && !o.inicial) { const m = o.fecha.slice(0, 7); (por[m] ||= {})[o.activo] = (por[m][o.activo] || 0) + Number(o.importe); }
  const tot = (m) => Object.values(por[m] || {}).reduce((t, x) => t + x, 0), mx = Math.max(1, ...ms.map(tot)); let racha = 0, m = h.slice(0, 7); if (!tot(m)) m = mesMas(m, -1); while (tot(m) > 0) { racha++; m = mesMas(m, -1); }
  $("#ritmo").classList.toggle("hidden", !c.ops.length);
  $("#ritmo").innerHTML = `<p class="ritmo-t">${racha > 1 ? `Llevas <b>${racha} meses seguidos</b> aportando` : "Tus últimos 12 meses"}</p><div class="ritmo-b">${ms.map((q) => { const t = tot(q); return `<div title="${esc(mesTexto(q))}: ${eur0.format(t)}"><span style="height:${(t / mx * 100).toFixed(1)}%">${Object.entries(por[q] || {}).map(([a, v]) => `<i style="flex:${v};background:${colorAct(a)}"></i>`).join("")}</span><small>${mesTexto(q)[0].toUpperCase()}</small></div>`; }).join("")}</div>`;
}

// ------------------------------------------------------------ Ventas: qué da más y filtros

let vtFiltro = null;
const faltaTicket = (v) => calcVenta(v).gan > 0 && !(v.tickets || []).length;
function pintarCategorias(vs) {
  const por = {}; for (const v of vs) { const o = (por[v.cat] ||= { n: 0, g: 0, p: 0 }); o.n++; o.g += calcVenta(v).gan; o.p += Number(v.precio) || 0; }
  const l = Object.entries(por).sort((a, b) => b[1].g - a[1].g), mx = Math.max(1, ...l.map(([, o]) => Math.abs(o.g)));
  $("#c-cats").classList.toggle("hidden", l.length < 2);
  $("#vt-cats").innerHTML = l.map(([k, o]) => `<button type="button" class="cat-fila" data-vt-filtro="${esc(k)}"><span class="ico-mov" style="--c:${colorVenta(k)}">${ICO_CAT[k] || "•"}</span><span class="cat-c"><span><b>${esc(k)}</b><b class="${claseSigno(o.g)}">${signo(o.g, eur0)}</b></span><span class="barra"><i style="width:${(Math.abs(o.g) / mx * 100).toFixed(1)}%;background:${o.g < 0 ? "var(--rojo)" : colorVenta(k)}"></i></span><small>${o.n} venta${o.n === 1 ? "" : "s"} · ${o.g >= 0 ? `te quedas ${pct.format(o.p ? o.g / o.p : 0)} de lo que cobras` : "vendes por debajo de lo que pagaste"}</small></span></button>`).join("");
  // filtros de la lista
  const falta = vs.filter(faltaTicket).length; if (vtFiltro && vtFiltro !== "_ticket" && !por[vtFiltro]) vtFiltro = null; if (vtFiltro === "_ticket" && !falta) vtFiltro = null;
  $("#vt-filtros").innerHTML = vs.length > 3 ? [[null, "Todas"], ...(falta ? [["_ticket", `Falta ticket · ${falta}`]] : []), ...l.map(([k]) => [k, k])].map(([k, n]) => `<button type="button" data-vt-filtro="${esc(k || "")}" class="${vtFiltro === k ? "on" : ""}" aria-pressed="${vtFiltro === k}">${esc(n)}</button>`).join("") : "";
}

// ------------------------------------------------------------ Piso: los tres planes de un vistazo

const NOM_PLAN = { normal: "Normal", mpv: "Mi Primera", ico: "Aval ICO" };
function tablaPlanes(E, sel, pp, viable) {
  const fila = (n, f) => `<div class="tp-n">${n}</div>${E.map((e) => `<div class="${e === sel ? "sel" : ""}">${f(e)}</div>`).join("")}`;
  return `<div class="card"><h3>Los tres, cara a cara</h3><div class="tabla-planes"><div></div>${E.map((e) => `<button type="button" data-plan-piso="${e.id}" class="${e === sel ? "sel" : ""}" aria-pressed="${e === sel}">${NOM_PLAN[e.id]}</button>`).join("")}
    ${fila("Ahorro que pide", (e) => `<b>${eur0.format(e.aportar)}</b>`)}
    ${fila("Te faltan", (e) => { const f = Math.max(0, e.aportar - pp.ahorro), m = f ? mesesPiso(e.aportar, pp) : 0; return f ? `<b>${eur0.format(f)}</b>${m ? `<small>${m} mes${m === 1 ? "" : "es"}</small>` : ""}` : `<b class="pos">Nada</b>`; })}
    ${fila("Cuota al mes", (e) => `<b>${eur0.format(e.cuota)}</b>`)}
    ${fila("Parte del sueldo", (e) => (e.ratio == null ? "—" : `<b class="${e.ratio > 0.35 ? "neg" : e.ratio > 0.3 ? "" : "pos"}">${pct.format(e.ratio)}</b>`))}
    ${fila("¿Te vale?", (e) => `<span class="${viable(e) ? "pos" : "neg"}">${!e.ok ? "No cumples" : viable(e) ? "Sí" : "Cuota alta"}</span>`)}</div></div>`;
}
function barrasPlan(e) {
  const partes = [["Entrada", e.entrada, "#E9C46A"], ["Impuestos", e.impuestos, "#F2866B"], ["Gastos", e.gastos, "#8FB8E8"]].filter((x) => x[1] > 0.5), r = e.ratio;
  return `<div class="plan-b"><div class="reparto" aria-hidden="true">${partes.map(([, v, c]) => `<i style="flex:${v};background:${c}"></i>`).join("")}</div><div class="plan-ley">${partes.map(([n, v, c]) => `<span class="con-punto"><i class="punto" style="background:${c}"></i>${n} <b>${eur0.format(v)}</b></span>`).join("")}</div></div>
    ${r == null ? "" : `<div class="esfuerzo"><div class="rep-cab"><span>La cuota se lleva <b>${pct.format(r)}</b> de tu sueldo</span><span class="muted">límite 35 %</span></div><div class="barra"><i style="width:${Math.min(100, r / 0.6 * 100).toFixed(1)}%;background:${r > 0.35 ? "var(--rojo)" : r > 0.3 ? "var(--oro)" : "var(--verde)"}"></i><b style="left:${(0.35 / 0.6 * 100).toFixed(1)}%"></b></div></div>`}`;
}
document.addEventListener("input", (e) => { if (e.target.id !== "piso-precio") return; datos.piso = { ...pisoDef(), precio: Number(e.target.value) }; pintarPiso(cartera()); });
document.addEventListener("change", (e) => { if (e.target.id === "piso-precio") guardar(); });

// ------------------------------------------------------------ Ajustes: estado de cada cosa y lo que conviene revisar

function pintarEstados() {
  const h = hoy(), cs = (datos.cuentas || []).filter((x) => !cuentaSustituida(x)), otros = datos.otros || [], nube = !!(NUBE && datos.nube), push = typeof Notification !== "undefined" && !!datos.push && Notification.permission === "granted", mes = planVigente().reduce((t, r) => t + Number(r.importe), 0), obj = (datos.objetivos || []).length;
  const viejo = (f, d) => !f || diasEntre(f, h) > d, saldos = cs.filter((x) => viejo(x.revisado, 31)), val = otros.filter((o) => viejo(o.act || o.fecha, 35)), ini = datos.movimientos.length;
  sumTxt("sum-a-ini", ini ? `${ini} apunte${ini === 1 ? "" : "s"}` : ""); sumTxt("sum-a-cuentas", eur0.format(liquidez())); sumTxt("sum-a-otros", otros.length ? eur0.format(valorOtros()) : "Ninguno"); sumTxt("sum-a-9b", NB9 ? eur0.format(NB9.valor) : "Sin conectar");
  sumTxt("sum-a-plan", mes ? `${eur0.format(mes)}/mes` : "Sin plan"); sumTxt("sum-a-obj", obj ? `${obj} objetivo${obj === 1 ? "" : "s"}` : "Ninguno"); sumTxt("sum-a-nube", nube ? `<span class="pos">Activada</span>` : "Apagada"); sumTxt("sum-a-avisos", push ? `<span class="pos">Activados</span>` : "Apagados");
  sumTxt("sum-a-antes", ganadoAntes() ? signo(ganadoAntes(), eur0) : "Nada"); { const i = $("#f-antes").antes; if (document.activeElement !== i) i.value = ganadoAntes() ? ganadoAntes().toLocaleString("es-ES", { useGrouping: false }) : ""; }
  const T = [], orden = operaciones().filter((o) => o.estimada && diasEntre(o.fecha, h) <= 45);
  if (orden.length) T.push(["cometa", orden.length === 1 ? `Confirma tu compra de ${corto(orden[0].activo)}` : `Confirma ${orden.length} compras`, "Pon la fecha efectiva y las participaciones", "ordenes"]);
  if (saldos.length) T.push(["saldo", saldos.length === 1 ? `Actualiza el saldo de ${saldos[0].nombre}` : `Actualiza ${saldos.length} saldos`, saldos.length === 1 ? "Lleva más de un mes sin revisar" : "Llevan más de un mes sin revisar", "c-cuentas"]);
  if (val.length) T.push(["sube", `Actualiza el valor de ${val.length === 1 ? val[0].nombre : `${val.length} activos`}`, "Lo pones tú a mano", "c-otros"]);
  if (!nube) T.push(["nube", "Activa la nube", "Si pierdes el móvil, pierdes tus datos", "c-nube"]); else if (!push && PUSH_OK) T.push(["aviso", "Activa los avisos", "Aportaciones y caídas fuertes", "c-avisos"]);
  const nt = (datos.ventas || []).filter(faltaTicket).length; if (nt) T.push(["foto", `${nt} venta${nt === 1 ? "" : "s"} sin ticket`, "Por si Hacienda pregunta", "ventas"]);
  $("#por-revisar").innerHTML = T.length ? `<h3>Por revisar</h3>${T.map(([i, t, s, d]) => `<button type="button" class="rev" data-revisar="${d}"><i aria-hidden="true">${icono(i)}</i><span><b>${esc(t)}</b><small>${esc(s)}</small></span><em aria-hidden="true">›</em></button>`).join("")}` : `<div class="rev ok"><i aria-hidden="true">${icono("listo")}</i><span><b>Todo al día</b><small>No tienes nada pendiente</small></span></div>`;
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-modo],[data-mes-gan],[data-carrera],[data-corredor],[data-vt-filtro],[data-revisar]"); if (!t) return; const d = t.dataset;
  if (d.modo) { carreraEuros = d.modo === "euros"; try { localStorage.setItem("dinero:carrera", d.modo); } catch (x) {} pintarCarrera(cartera(), true); }
  else if (d.mesGan) { mesSel = d.mesGan; pintarMeses(cartera()); }
  else if (d.corredor && Date.now() - caTras < 400) return;
  else if (d.carrera) { carreraDias = Number(d.carrera); const c = cartera(); pintarActivos(c); pintarCarrera(c, true); }
  else if (d.corredor) { carreraSel = carreraSel === d.corredor ? null : d.corredor; pintarCarrera(cartera()); }
  else if (d.vtFiltro != null) { vtFiltro = d.vtFiltro || null; if (t.classList.contains("cat-fila")) $("#c-lista-ventas").scrollIntoView({ block: "start", behavior: "smooth" }); pintarVentas(); }
  else if (d.revisar === "ventas") { vtFiltro = "_ticket"; const y = (datos.ventas || []).filter(faltaTicket).map((v) => v.fecha.slice(0, 4)).sort().pop(); if (y) vtAno = y; ir("ventas"); $("#c-lista-ventas").scrollIntoView({ block: "start" }); }
  else if (d.revisar === "ordenes") { const o = operaciones().filter((x) => x.estimada).pop(); ir("activos"); verTodosMovs = true; movAbierto = o && o.id; pintarMovs(cartera()); const el = $("#lista-movs .abierto"); if (el) el.scrollIntoView({ block: "center" }); }
  else if (d.revisar) { const x = $("#" + d.revisar); x.open = true; x.scrollIntoView({ block: "center", behavior: "smooth" }); }
});
