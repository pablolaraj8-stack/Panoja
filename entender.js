"use strict";
/* Dinero — para entender: tormentas (crisis reales sobre tu cartera de hoy), rayos X (de qué están hechos tus fondos)
   y «en qué se convierte esto». Datos: data/tormentas.json y data/composicion.json (scripts/entender.py, cada mes). */

const ENT = {};
async function cargarEnt(n) { if (!ENT[n]) { try { ENT[n] = await getJSON(`data/${n}.json`); } catch (e) { alert("No se han podido leer los datos. Prueba con conexión."); } } return ENT[n]; }
const duracion = (a, b) => { const m = Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / (30.44 * 864e5))), y = Math.floor(m / 12), r = m % 12; return [y ? `${y} año${y === 1 ? "" : "s"}` : "", r ? `${r} mes${r === 1 ? "" : "es"}` : ""].filter(Boolean).join(" y "); };

// ------------------------------------------------------------ tormentas

const CRISIS = { 2008: ["2008", "La crisis financiera"], 2020: ["Covid", "La pandemia de 2020"], 2022: ["2022", "Inflación y subida de tipos"] };
let tor = null; // { id, i, corre }
async function abrirTormenta(on) {
  if (cosmosFoco) enfocarPlaneta(null);
  if (on && !(await cargarEnt("tormentas"))) return;
  if (futuro) abrirFuturo(false);
  viajando = on; tor = on ? { id: "2008", i: 0, corre: false } : null;
  $("#tormenta").classList.toggle("hidden", !on); $("#tiempo-pasado").classList.toggle("hidden", on); $("#cosmos").classList.toggle("viaje", on);
  if (!on) { Cosmos.tormenta(0); Cosmos.viaje(null); pintar(); return; }
  elegirCrisis("2008");
}
// Valor de tus inversiones semana a semana, quieto y aportando cada mes como ahora
function calcularCrisis(id) {
  const d = ENT.tormentas[id], c = cartera(), n = d.fechas.length, ps = planetasDe(c), serieDe = (x) => d.series[x], plan = {}, uds = {}, sin = [];
  for (const r of planVigente()) plan[r.activo] = (plan[r.activo] || 0) + Number(r.importe);
  const mov = ps.filter((p) => serieDe(p.id)), fijo = ps.filter((p) => !serieDe(p.id) && !["liq", "cartas"].includes(p.id));
  if (fijo.length) sin.push(...fijo.map((p) => p.nombre));
  const base = fijo.reduce((t, p) => t + p.valor, 0), quieto = [], aport = []; let puesto = 0, ult = null;
  for (let i = 0; i < n; i++) {
    const mes = d.fechas[i].slice(0, 7); if (i && mes !== ult) for (const [a, imp] of Object.entries(plan)) { const s = serieDe(a); puesto += imp; if (s) uds[a] = (uds[a] || 0) + imp / s[i]; else uds._ = (uds._ || 0) + imp; } ult = mes;
    const q = base + mov.reduce((t, p) => t + p.valor * serieDe(p.id)[i], 0); quieto.push(q); aport.push({ v: q + Object.entries(uds).reduce((t, [a, u]) => t + (a === "_" ? u : u * serieDe(a)[i]), 0), puesto });
  }
  const min = quieto.indexOf(Math.min(...quieto));
  return { id, d, ps, mov, sin, quieto, aport, min, resto: liquidez() + (cartasSuman() && NB9 ? NB9.valor : 0), plan: Object.values(plan).reduce((t, x) => t + x, 0) };
}
function elegirCrisis(id) {
  tor.id = id; tor.corre = false; tor.c = calcularCrisis(id); tor.i = 0; const { d, quieto, min } = tor.c, n = quieto.length, W = 340, H = 92, lo = Math.min(...quieto) * 0.97, hi = Math.max(...quieto) * 1.02;
  const X = (i) => (i / (n - 1)) * W, Y = (v) => H - ((v - lo) / (hi - lo)) * H, l = quieto.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join("");
  $("#tor-ids").innerHTML = Object.keys(CRISIS).map((k) => `<button type="button" data-crisis="${k}" class="${k === id ? "on" : ""}" aria-pressed="${k === id}">${CRISIS[k][0]}</button>`).join("");
  $("#tor-graf").innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="M0,${Y(quieto[0]).toFixed(1)}H${W}" stroke="#737AA6" stroke-dasharray="3 5" fill="none"/><path d="${l}L${W},${H}L0,${H}Z" fill="#F2766B" opacity=".13"/><path d="${l}" fill="none" stroke="#F2766B" stroke-width="2" vector-effect="non-scaling-stroke"/><circle cx="${X(min).toFixed(1)}" cy="${Y(quieto[min]).toFixed(1)}" r="3" fill="#fff"/></svg><i id="tor-cursor"></i>`;
  const r = $("#tor-i"); r.max = n - 1; r.value = 0; pintarTormenta();
}
function pintarTormenta() {
  if (!tor) return; const { c, i } = tor, { d, quieto, aport, min, resto } = c, f = d.fechas[i], v0 = quieto[0], q = quieto[i], dif = q - v0, n = quieto.length, fin = i === n - 1, baja = Math.max(0, 1 - q / v0);
  const v = {}; for (const p of c.ps) { const s = d.series[p.id], x = s ? p.valor * s[i] : p.valor; v[p.id] = { valor: x, texto: eur0.format(x) }; }
  Cosmos.viaje(v); Cosmos.tormenta(fin ? 0 : Math.min(1, baja / 0.45));
  $("#total-tit").textContent = `${CRISIS[tor.id][1]} · ${mesTexto(f.slice(0, 7))}`; $("#total").textContent = eur0.format(q + resto);
  $("#tor-i").value = i; $("#tor-cursor").style.left = `${(i / (n - 1)) * 100}%`; $("#tor-play").textContent = tor.corre ? "Pausa" : fin ? "Repetir" : "▶ Empezar";
  $("#tor-datos").innerHTML = `<div><span>Tus inversiones</span><b>${eur0.format(q)}</b></div><div><span>Frente a hoy</span><b class="${claseSigno(dif)}">${signo(dif, eur0)}</b></div><div><span>Cambio</span><b class="${claseSigno(dif)}">${signo(q / v0 - 1, pct)}</b></div>`;
  const a = aport[n - 1], pierde = v0 - quieto[min], nota = [];
  $("#tor-txt").innerHTML = fin
    ? `El MSCI World tardó <b>${duracion(d.inicio, d.recupera || f)}</b> en volver a su punto de partida. ${Math.abs(q / v0 - 1) < 0.01 ? "Tu cartera entera, también." : q > v0 ? `Tu cartera entera iría ya un ${pct.format(q / v0 - 1)} por encima.` : `Tu cartera entera aún iría un ${pct.format(1 - q / v0)} por debajo.`} ${c.plan ? `Si hubieras seguido con tus ${eur0.format(c.plan)} al mes, habrías metido ${eur0.format(a.puesto)} más y tendrías <b>${eur0.format(a.v)}</b>: ${eur0.format(Math.abs(a.v - quieto[n - 1] - a.puesto))} ${a.v - quieto[n - 1] - a.puesto >= 0 ? "de ganancia solo con lo comprado por el camino" : "de pérdida en lo comprado por el camino"}.` : ""}`
    : i >= min ? `Lo peor llegó en ${mesTexto(d.fechas[min].slice(0, 7))}: <b class="neg">−${eur0.format(pierde)}</b>. Quien vendió ahí convirtió esa caída en pérdida definitiva. Quien esperó, siguió en el viaje.`
      : i === 0 ? `Tu cartera de hoy, metida en ${mesTexto(d.inicio.slice(0, 7))}, justo antes de caer. ¿Aguantarías sin vender?` : `Llevas ${duracion(d.inicio, f)} de tormenta.`;
  if (c.sin.length) nota.push(`${c.sin.join(" y ")}: sin datos de entonces, se ${c.sin.length > 1 ? "quedan" : "queda"} igual.`);
  if (tor.id === "2008") nota.push("En 2008 el MSCI World va sin dividendos, así que la recuperación real fue algo más rápida.");
  $("#tor-nota").textContent = `Datos reales en euros, semana a semana. ${nota.join(" ")} La próxima crisis será distinta.`;
}
function correrTormenta(ms) {
  if (!tor || !tor.corre) return; const n = tor.c.quieto.length, dt = Math.min(0.1, (ms - (tor.ult || ms)) / 1000); tor.ult = ms; tor.x = Math.min(n - 1, tor.x + dt * n / 11);
  if (Math.floor(tor.x) !== tor.i) { tor.i = Math.floor(tor.x); if (tor.x >= n - 1) { tor.i = n - 1; tor.corre = false; } pintarTormenta(); }
  if (tor.corre) requestAnimationFrame(correrTormenta);
}

// ------------------------------------------------------------ rayos X

const NOMBRES = { APPLE: "Apple", NVIDIA: "Nvidia", "MICROSOFT CORP": "Microsoft", "AMAZON.COM": "Amazon", "ALPHABET A": "Alphabet (Google)", "ALPHABET C": "Alphabet (Google)", BROADCOM: "Broadcom", "META PLATFORMS A": "Meta", TESLA: "Tesla", "LILLY (ELI) & COMPANY": "Eli Lilly", "TAIWAN SEMICONDUCTOR MFG": "TSMC", "SAMSUNG ELECTRONICS CO": "Samsung", "SAMSUNG ELECTRONICS PREF": "Samsung", "SK HYNIX": "SK Hynix", "TENCENT HOLDINGS LI (CN)": "Tencent", "ALIBABA GRP HLDG (HK)": "Alibaba", "MEDIATEK INC": "MediaTek", "CHINA CONSTRUCTION BK H": "China Construction Bank", "HDFC BANK": "HDFC Bank", "ICICI BANK": "ICICI Bank", "JPMORGAN CHASE & CO": "JPMorgan", "BERKSHIRE HATHAWAY B": "Berkshire Hathaway" };
const SECTOR = { "Information Technology": "Tecnología", Financials: "Bancos y seguros", Industrials: "Industria", "Health Care": "Salud", "Consumer Discretionary": "Consumo y ocio", "Communication Services": "Comunicación", "Consumer Staples": "Consumo básico", Energy: "Energía", Materials: "Materiales", Utilities: "Luz, gas y agua", "Real Estate": "Inmobiliario" };
const PAIS = { "United States": "Estados Unidos", Japan: "Japón", "United Kingdom": "Reino Unido", Canada: "Canadá", Switzerland: "Suiza", France: "Francia", Germany: "Alemania", Taiwan: "Taiwán", China: "China", India: "India", "South Korea": "Corea del Sur", Brazil: "Brasil", "Saudi Arabia": "Arabia Saudí", "South Africa": "Sudáfrica", Other: "Otros países" };
const EN_PAIS = { "Estados Unidos": "a Estados Unidos", Taiwán: "a Taiwán", China: "a China" };
const PAL_X = ["#E9C46A", "#B388EB", "#5BC0BE", "#F2866B", "#8FB8E8", "#7FD1A8", "#F7A24A", "#E58BB4", "#9BC53D", "#6C8EEF", "#D9A066", "#7A80AE"];
const bonito = (n) => NOMBRES[n] || n.toLowerCase().replace(/(^|[\s&.(-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
let rx = { f: "msci-world", v: "empresas" };
async function abrirRayos(f) {
  if (!(await cargarEnt("composicion"))) return;
  rx = { f: f && ENT.composicion[f] ? f : rx.f, v: "empresas" }; pintarRayos(); const d = $("#d-rayos"); if (!d.open) d.showModal(); d.scrollTop = 0;
}
// { nombre: € } y total, para un fondo o para los dos juntos
function desglose(f, v) {
  const c = cartera(), ids = f === "juntos" ? Object.keys(ENT.composicion) : [f], out = {}; let T = 0;
  for (const id of ids) {
    const x = c.filas.find((a) => a.id === id), val = x ? x.valor : 0, k = ENT.composicion[id]; T += val; let s = 0;
    const l = v === "empresas" ? k.empresas.map((e) => [bonito(e[0]), e[2]]) : v === "sectores" ? k.sectores.map(([a, p]) => [SECTOR[a] || a, p]) : k.paises.map(([a, p]) => [PAIS[a] || a, p]);
    for (const [n, p] of l) { out[n] = (out[n] || 0) + val * p / 100; s += p; }
    if (v === "empresas") out["El resto"] = (out["El resto"] || 0) + val * (100 - s) / 100;
  }
  const cola = ["El resto", "Otros países"]; return { T, l: Object.entries(out).filter(([, x]) => x > 0).sort((a, b) => cola.includes(a[0]) - cola.includes(b[0]) || b[1] - a[1]) };
}
// Mapa de rectángulos: el área de cada uno es su dinero
function mosaico(items, W, H) {
  const out = [], T = items.reduce((t, x) => t + x[1], 0); let r = items.map(([n, v]) => ({ n, a: v / T * W * H })), x = 0, y = 0, w = W, h = H;
  const peor = (f, l) => { const s = f.reduce((t, q) => t + q.a, 0); return Math.max(...f.map((q) => Math.max(l * l * q.a / (s * s), s * s / (l * l * q.a)))); };
  while (r.length) { const l = Math.min(w, h), f = [r.shift()]; while (r.length && peor([...f, r[0]], l) <= peor(f, l)) f.push(r.shift()); const s = f.reduce((t, q) => t + q.a, 0), g = s / l; let p = 0; for (const q of f) { const k = q.a / g; out.push(w >= h ? { n: q.n, x, y: y + p, w: g, h: k } : { n: q.n, x: x + p, y, w: k, h: g }); p += k; } if (w >= h) { x += g; w -= g; } else { y += g; h -= g; } }
  return out;
}
function pintarRayos() {
  const C = ENT.composicion, { T, l } = desglose(rx.f, rx.v), k = C[rx.f], fecha = (k || C["msci-world"]).fecha, W = 340, H = 300, max = Math.max(...l.map((x) => x[1])), color = (n, i) => (["El resto", "Otros países"].includes(n) ? "#343960" : PAL_X[i % PAL_X.length]);
  const m = mosaico(l.slice().sort((a, b) => b[1] - a[1]), W, H), idx = Object.fromEntries(l.map(([n], i) => [n, i])), por = Object.fromEntries(l), dec = (v) => (v >= 100 ? eur0 : eur).format(v);
  $("#rx-fondos").innerHTML = [["msci-world", "MSCI World"], ["emergentes", "Emergentes"], ["juntos", "Los dos"]].map(([id, n]) => `<button type="button" data-rx-f="${id}" class="${id === rx.f ? "on" : ""}" aria-pressed="${id === rx.f}">${n}</button>`).join("");
  $("#rx-vistas").innerHTML = [["empresas", "Empresas"], ["sectores", "Sectores"], ["paises", "Países"]].map(([id, n]) => `<button type="button" data-rx-v="${id}" class="${id === rx.v ? "on" : ""}" aria-pressed="${id === rx.v}">${n}</button>`).join("");
  if (T < 0.5) { $("#rx-cuerpo").innerHTML = `<p class="muted">No tienes nada en este fondo ahora mismo.</p>`; return; }
  const p1 = l.filter(([n]) => !["El resto", "Otros países"].includes(n)), cien = (n) => Math.round(por[n] / T * 100), total = rx.f === "juntos" ? Object.values(C).reduce((t, x) => t + (x.total || 0), 0) : k.total;
  const frase = rx.v === "empresas" ? `Eres dueño de un trocito de <b>${total.toLocaleString("es-ES", { useGrouping: "always" })} empresas</b>. Las ${p1.length} mayores se llevan <b>${Math.round(p1.reduce((t, x) => t + x[1], 0) / T * 100)} € de cada 100</b>.`
    : rx.v === "sectores" ? `De cada 100 €, <b>${cien(p1[0][0])} van a ${p1[0][0].toLowerCase()}</b> y ${cien(p1[1][0])} a ${p1[1][0].toLowerCase()}.` : `De cada 100 €, <b>${cien(p1[0][0])} van ${EN_PAIS[p1[0][0]] || "a " + p1[0][0]}</b>. ${rx.f === "msci-world" && cien(p1[0][0]) > 60 ? "«World» suena a todo el mundo, pero sobre todo es ese país." : ""}`;
  $("#rx-cuerpo").innerHTML = `<p class="rx-frase">${frase}</p>
    <svg class="rx-mapa" viewBox="0 0 ${W} ${H}" aria-hidden="true">${m.map((q, i) => { const g = q.w > 58 && q.h > 34, t = q.w > 40 && q.h > 18, cab = Math.max(1, Math.floor((q.w - 11) / (g ? 7.9 : 6.2))), n = q.n.length > cab ? q.n.slice(0, Math.max(1, cab - 1)) + "…" : q.n, claro = color(q.n, idx[q.n]) === "#343960"; return `<g style="animation-delay:${i * 0.04}s"><rect x="${(q.x + 1).toFixed(1)}" y="${(q.y + 1).toFixed(1)}" width="${Math.max(0, q.w - 2).toFixed(1)}" height="${Math.max(0, q.h - 2).toFixed(1)}" rx="5" fill="${color(q.n, idx[q.n])}"/>${t ? `<text x="${(q.x + 7).toFixed(1)}" y="${(q.y + (g ? 19 : 14)).toFixed(1)}" font-size="${g ? 13 : 10}" font-weight="700" fill="${claro ? "#fff" : "#12142A"}">${esc(n)}</text>` : ""}${g ? `<text class="rx-eur" x="${(q.x + 7).toFixed(1)}" y="${(q.y + 34).toFixed(1)}" font-size="12" fill="${claro ? "#D5D8EE" : "#12142A"}">${dec(por[q.n])}</text>` : ""}</g>`; }).join("")}</svg>
    <div class="rx-lista">${l.map(([n, v], i) => `<div class="rep"><div class="rep-cab"><span class="con-punto"><i class="punto" style="background:${color(n, i)}"></i>${esc(n)}</span><span><b>${dec(v)}</b> <span class="muted">· ${pct.format(v / T)}</span></span></div><div class="barra"><i style="width:${(v / max * 100).toFixed(1)}%;background:${color(n, i)}"></i></div></div>`).join("")}</div>
    <p class="nota">Pesos del índice según MSCI a ${esc(fechaCorta(fecha))}; tu fondo lo sigue con pequeñas diferencias. Se actualiza cada mes. <a href="${esc((k || C["msci-world"]).url)}" target="_blank" rel="noopener">Ficha oficial</a></p>`;
}

// ------------------------------------------------------------ en qué se convierte esto

let conv = { x: 60, mes: false };
async function abrirConvertir() { await cargarEnt("composicion"); $("#conv-x").value = conv.x; pintarConvertir(); const d = $("#d-convertir"); if (!d.open) d.showModal(); }
function pintarConvertir() {
  const { x, mes } = conv, r = datos.proy && datos.proy.r != null ? datos.proy.r : 7, infl = datos.proy && datos.proy.infl != null ? datos.proy.infl : 2, rm = Math.pow(1 + r / 100, 1 / 12) - 1;
  $$("[data-conv]").forEach((b) => { const on = (b.dataset.conv === "mes") === mes; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); });
  if (!(x > 0)) { $("#conv-res").innerHTML = `<p class="muted">Escribe una cantidad: unas zapatillas, una suscripción, una carta…</p>`; return; }
  const en = (a) => { const n = a * 12, f = Math.pow(1 + rm, n); return mes ? x * (rm ? (f - 1) / rm : n) : x * f; }, hoyE = (a) => en(a) / Math.pow(1 + infl / 100, a), mx = en(30), R = (v) => Math.max(3, 46 * Math.sqrt(v / mx)), li = [];
  const P = pisoAhora, falta = P ? Math.max(0, P.meta - P.ahorro) : 0;
  if (falta && P.mes) {
    if (!mes) { const dias = Math.min(x, falta) / (P.mes * 12 / 365); li.push(["🏠", `Adelantan tu piso <b>${dias >= 45 ? `${(dias / 30.4).toLocaleString("es-ES", { maximumFractionDigits: 1 })} meses` : dias >= 1 ? `${Math.round(dias)} día${Math.round(dias) === 1 ? "" : "s"}` : "menos de un día"}</b>`, `Con tu ritmo de ${eur0.format(P.mes)} al mes`]); }
    else { const a = Math.ceil(falta / P.mes), b = Math.ceil(falta / (P.mes + x)); li.push(["🏠", a - b > 0 ? `Tu piso llegaría <b>${a - b} mes${a - b === 1 ? "" : "es"} antes</b>` : "Tu piso llegaría casi en la misma fecha", `En ${fechaEnMeses(b)}, en vez de ${fechaEnMeses(a)}`]); }
  }
  const k = ENT.composicion && ENT.composicion["msci-world"]; if (k) { const e = k.empresas[0], u = (k.paises.find(([n]) => n === "United States") || [0, 0])[1]; li.push(["🔬", `En el MSCI World, <b>${eur.format(x * e[2] / 100)}</b> serían de ${esc(bonito(e[0]))}`, `Y ${eur.format(x * u / 100)} de empresas de Estados Unidos`]); }
  const cada = mes ? x * 12 : x, porMes = planVigente().reduce((t, a) => t + Number(a.importe), 0);
  if (porMes) li.push(["☄️", mes ? `Suman <b>${eur0.format(cada)}</b> al año` : `Es el <b>${pct.format(x / porMes)}</b> de tu aportación mensual`, mes ? `Tu plan pasaría de ${eur0.format(porMes)} a ${eur0.format(porMes + x)} al mes` : `Ahora aportas ${eur0.format(porMes)} al mes`]);
  $("#conv-res").innerHTML = `<p class="rx-frase">${mes ? `${eur.format(x)} al mes` : eur.format(x)}, invertidos al ${String(r).replace(".", ",")} % anual:</p>
    <div class="conv-pl">${[10, 20, 30].map((a, i) => `<div><svg viewBox="0 0 110 110" aria-hidden="true"><defs><radialGradient id="cv${a}" cx=".34" cy=".3" r=".85"><stop offset="0" stop-color="#FFF6D8"/><stop offset=".4" stop-color="#E9C46A"/><stop offset="1" stop-color="#3A2410"/></radialGradient></defs><circle cx="55" cy="55" r="${(R(en(a)) + 5).toFixed(1)}" fill="#E9C46A" opacity=".14"/><circle class="crece-c" style="animation-delay:${i * 0.12}s" cx="55" cy="55" r="${R(en(a)).toFixed(1)}" fill="url(#cv${a})"/></svg><span>En ${a} años</span><b>${eur0.format(en(a))}</b><small>${eur0.format(hoyE(a))} de hoy</small></div>`).join("")}</div>
    ${li.map(([i, t, s]) => `<div class="conv-li"><i aria-hidden="true">${i}</i><div>${t}<small>${s}</small></div></div>`).join("")}
    <p class="nota">Es una simulación con rentabilidad constante; la real sube y baja, y puede ser menor. «De hoy» descuenta un ${String(infl).replace(".", ",")} % de inflación al año.</p>`;
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-ent],[data-crisis],[data-rx-f],[data-rx-v],[data-conv]"); if (!t) return; const d = t.dataset;
  if (d.ent === "tormenta") abrirTormenta(true); else if (d.ent === "tormenta-no") abrirTormenta(false); else if (d.ent === "rayos") abrirRayos(d.f); else if (d.ent === "convertir") abrirConvertir();
  else if (d.ent === "play") { if (tor.corre) { tor.corre = false; pintarTormenta(); } else { if (tor.i >= tor.c.quieto.length - 1) tor.i = 0; tor.x = tor.i; tor.corre = true; tor.ult = null; pintarTormenta(); requestAnimationFrame(correrTormenta); } }
  else if (d.crisis) elegirCrisis(d.crisis); else if (d.rxF) { rx.f = d.rxF; pintarRayos(); } else if (d.rxV) { rx.v = d.rxV; pintarRayos(); } else if (d.conv) { conv.mes = d.conv === "mes"; pintarConvertir(); }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "tor-i" && tor) { tor.corre = false; tor.i = Number(e.target.value); pintarTormenta(); }
  if (e.target.id === "conv-x") { conv.x = leerNum(e.target.value) || 0; pintarConvertir(); }
});
