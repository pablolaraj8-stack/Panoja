// Parte del mercado: indicador de 0 a 100 (se calcula aquí, con los precios guardados) y la transmisión
// diaria del Gran Mariscal Saturnino (data/parte.json, la escribe una tarea programada de Claude).
let PARTE = null;
// Peso de cada activo y qué cambio (%) lleva cada medida a su extremo. Bitcoin se mueve mucho más, así que se le exige más.
const TERMO = {
  "msci-world": { peso: 0.6, media: 12, mes: 8, caida: 20 },
  emergentes: { peso: 0.25, media: 15, mes: 10, caida: 25 },
  btc: { peso: 0.15, media: 40, mes: 25, caida: 60 },
};
const TONOS = [[20, "Desplome", "#F2766B"], [40, "Flojo", "#F09A6A"], [60, "En calma", "#E9C46A"], [80, "Fuerte", "#A5C97A"], [101, "Eufórico", "#4CC38A"]];
const tono = (n) => TONOS.find((t) => n < t[0]);

function termoActivo(id, hasta) {
  const P = PRECIOS[id], k = TERMO[id]; if (!P || !k) return null;
  let n = P.f.length; while (n && P.f[n - 1] > hasta) n--;
  if (n < 30) return null;
  const f = P.f[n - 1], p = P.v[n - 1], desde = (d) => { const l = sumarDias(f, -d); return P.v.slice(0, n).filter((_, i) => P.f[i] >= l); };
  const v200 = desde(200), v30 = desde(30), lim = (x) => Math.max(0, Math.min(100, x));
  const media = (p / (v200.reduce((a, b) => a + b, 0) / v200.length) - 1) * 100, mes = (p / v30[0] - 1) * 100, caida = (p / Math.max(...desde(365)) - 1) * 100;
  return { id, f, media, mes, caida, nota: (lim(50 + media / k.media * 50) + lim(50 + mes / k.mes * 50) + lim(100 + caida / k.caida * 100)) / 3 };
}
function termometro(hasta = hoy()) {
  const xs = Object.keys(TERMO).map((id) => termoActivo(id, hasta)).filter(Boolean); if (!xs.length) return null;
  const w = xs.reduce((t, x) => t + TERMO[x.id].peso, 0);
  return { n: Math.round(xs.reduce((t, x) => t + x.nota * TERMO[x.id].peso, 0) / w), xs };
}

// El presentador: un planeta con anillo, gorra y medallas. Personaje inventado.
const SATURNINO = `<svg viewBox="0 0 120 120" aria-hidden="true">
  <defs><radialGradient id="sat-c" cx=".35" cy=".3" r=".85"><stop offset="0" stop-color="#FFE2A0"/><stop offset=".6" stop-color="#DDA050"/><stop offset="1" stop-color="#8A5128"/></radialGradient><clipPath id="sat-k"><circle cx="60" cy="58" r="27"/></clipPath></defs>
  <g class="sat-rayos">${Array.from({ length: 12 }, (_, i) => `<path d="M60 58 L52 -50 L68 -50Z" transform="rotate(${i * 30} 60 58)"/>`).join("")}</g>
  <path d="M18 122 Q20 88 60 88 Q100 88 102 122Z" fill="#3C4A2C"/><path d="M50 88 L60 104 L70 88Z" fill="#E8E2CC"/><path d="M57 92h6l2 16-5 6-5-6z" fill="#B23A35"/>
  <g fill="#E9C46A"><circle cx="82" cy="104" r="3.6"/><circle cx="91" cy="104" r="3.6"/><circle cx="82" cy="113" r="3.6"/><circle cx="91" cy="113" r="3.6"/><path d="M22 97l14-6 2 5-15 6zM98 97l-14-6-2 5 15 6z"/></g>
  <g class="sat-cara">
    <path d="M20 68 A44 11 -12 0 1 100 50" fill="none" stroke="#B98A55" stroke-width="5"/>
    <circle cx="60" cy="58" r="27" fill="url(#sat-c)"/><g clip-path="url(#sat-k)" stroke="#A8682F" stroke-width="3" opacity=".4"><path d="M30 66 Q60 74 90 62M30 76 Q60 84 90 72"/></g>
    <circle cx="50" cy="54" r="5.5" fill="#fff"/><circle cx="70" cy="54" r="5.5" fill="#fff"/><circle cx="51" cy="55" r="2.6" fill="#1B1230"/><circle cx="71" cy="55" r="2.6" fill="#1B1230"/>
    <path d="M43 47l13 3M77 47l-13 3" stroke="#5A3315" stroke-width="3.4" stroke-linecap="round"/>
    <ellipse class="sat-boca" cx="60" cy="74" rx="6" ry="3.4" fill="#4A1E18"/><path d="M46 68 Q53 62 60 67 Q67 62 74 68 Q67 71 60 69 Q53 71 46 68Z" fill="#5A3315"/>
    <path d="M19 69 C24 92 92 84 101 50" fill="none" stroke="#EBC58B" stroke-width="5" stroke-linecap="round"/>
    <path d="M28 30 Q60 6 92 30 L86 42 Q60 32 34 42Z" fill="#4B5B36"/><path d="M34 42 Q60 32 86 42 L84 47 Q60 38 36 47Z" fill="#B23A35"/><path d="M36 47 Q60 38 84 47 Q60 45 36 47Z" fill="#1B1230"/>
    <path d="M60 17l2.6 5.4 6 .8-4.400 4.100 1.100 5.900-5.300-2.900-5.300 2.900 1.100-5.900-4.400-4.100 6-.8z" fill="#E9C46A"/>
  </g></svg>`;

const tx = (s) => esc(s).replace(/ %/g, "\u00a0%");
const diasParte = () => (PARTE && PARTE.generado ? (Date.now() - Date.parse(PARTE.generado)) / 864e5 : 99);
const num1 = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const barraTermo = (n) => `<span class="termo" aria-hidden="true"><i style="left:${n}%"></i></span>`;

function pintarParte() {
  const el = $("#parte"), T = termometro(); el.classList.toggle("hidden", !T); if (!T) return;
  const [, nombre, color] = tono(T.n), S = termometro(sumarDias(hoy(), -7)), d = S ? T.n - S.n : 0, hay = PARTE && diasParte() < 5;
  el.innerHTML = `<span class="pa-num"><b style="color:${color}">${T.n}</b><small>/100</small><span class="pa-tono">${nombre}</span><span class="pa-d">${d ? `${d > 0 ? "+" : "−"}${Math.abs(d)} en 7 días` : "igual que hace 7 días"}</span></span>
    ${barraTermo(T.n)}
    <span class="pa-tv"><span class="tv">${SATURNINO}</span><span class="pa-txt">${hay
    ? `<small class="pa-vivo">${diasParte() < 1.3 ? "Transmisión de hoy" : `Reposición del ${esc(fechaCorta(PARTE.fecha))}`}</small><b>${tx(PARTE.titular)}</b><span class="pa-ex">${tx((PARTE.mensaje || [])[0] || "")}</span>`
    : `<small class="pa-vivo">Sin señal</small><b>El Mariscal no ha emitido hoy</b><span class="pa-ex">El indicador sí está al día.</span>`}<em>Ver la transmisión ›</em></span></span>`;
  if ($("#d-parte").open) pintarEmision(T);
}
function pintarEmision(T = termometro()) {
  const hay = PARTE && diasParte() < 5, [, nombre, color] = tono(T.n);
  $("#pt-pantalla").innerHTML = `${SATURNINO}<span class="tv-rot"><b>${hay ? tx(PARTE.titular) : "Sin señal"}</b></span>`;
  $("#pt-voz").classList.toggle("hidden", !hay || !("speechSynthesis" in window));
  $("#pt-cuerpo").innerHTML = `${hay ? `<p class="muted small pt-fecha">${esc(fechaCorta(PARTE.fecha))} · Gran Mariscal Saturnino, humor con datos reales</p><div class="pt-msg">${(PARTE.mensaje || []).map((p) => `<p>${tx(p)}</p>`).join("")}</div>
    ${(PARTE.oportunidades || []).length ? `<h3>Oportunidades en el radar</h3>${PARTE.oportunidades.map((o) => `<div class="pt-op"><b>${tx(o.titulo)}</b><p>${tx(o.texto)}</p>${o.pero ? `<p class="muted"><b>Pero:</b> ${tx(o.pero)}</p>` : ""}</div>`).join("")}` : ""}
    ${PARTE.vigilar ? `<h3>Qué vigilar</h3><p class="small">${tx(PARTE.vigilar)}</p>` : ""}` : ""}
    <h3>De dónde sale el <span style="color:${color}">${T.n}</span></h3><p class="small muted" style="margin:0 0 10px">${nombre}. 0 es desplome y 100 es euforia. Mide cómo viene el mercado, no lo que hará: un número alto no quiere decir que toque comprar.</p>
    ${T.xs.map((x) => `<div class="pt-act"><div class="rep-cab"><span class="con-punto">${planeta(x.id, colorAct(x.id))}<b>${esc(corto(x.id))}</b> <span class="muted small">pesa ${Math.round(TERMO[x.id].peso * 100)} % · ${esc(fechaCorta(x.f))}</span></span><b>${Math.round(x.nota)}</b></div>${barraTermo(x.nota)}
      <div class="pt-3"><span>${num1(x.media)}<small>frente a su media de 200 días</small></span><span>${num1(x.mes)}<small>en 30 días</small></span><span>${x.caida > -0.05 ? "En máximos" : num1(x.caida)}<small>desde su máximo del año</small></span></div></div>`).join("")}
    ${hay && (PARTE.fuentes || []).length ? `<details class="fuentes"><summary class="small">Fuentes (${PARTE.fuentes.length})</summary><ul class="small">${PARTE.fuentes.filter((f) => /^https?:\/\//.test(f.url || "")).map((f) => `<li><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.titulo)}</a></li>`).join("")}</ul></details>` : ""}
    <p class="nota">Información general, no es asesoramiento financiero.</p>`;
}
function callarParte() { if ("speechSynthesis" in window) speechSynthesis.cancel(); $("#d-parte").classList.remove("habla"); $("#pt-voz").textContent = "Escuchar al Mariscal"; }
function hablarParte() {
  if ($("#d-parte").classList.contains("habla")) { callarParte(); return; }
  const frases = [PARTE.titular, ...(PARTE.mensaje || [])], voz = speechSynthesis.getVoices().find((v) => /^es[-_]ES/i.test(v.lang)); speechSynthesis.cancel();
  frases.forEach((t, i) => { const u = new SpeechSynthesisUtterance(t); u.lang = "es-ES"; if (voz) u.voice = voz; u.rate = 0.92; u.pitch = 0.6; if (i === frases.length - 1) u.onend = callarParte; speechSynthesis.speak(u); });
  $("#d-parte").classList.add("habla"); $("#pt-voz").textContent = "Que se calle";
}
// "$" se define en app.js, que carga después: por eso se escucha en el documento
document.addEventListener("click", (e) => {
  if (e.target.closest("#parte")) { pintarEmision(); const d = $("#d-parte"); d.showModal(); d.scrollTop = 0; }
  else if (e.target.closest("#pt-voz")) hablarParte();
});
document.getElementById("d-parte").addEventListener("close", () => callarParte());
