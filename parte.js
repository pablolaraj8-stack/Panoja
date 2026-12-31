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

// El presentador: el Gran Mariscal Saturnino, dictador inventado. Su humor sale del indicador.
const humorDe = (n) => (n < 40 ? "furia" : n < 60 ? "serio" : "gloria");
const EMBLEMA = (x, y, r, c = "#F0C860") => `<g transform="translate(${x} ${y}) rotate(-18)"><circle r="${r}" fill="${c}"/><ellipse rx="${r * 1.8}" ry="${r * 0.55}" fill="none" stroke="${c}" stroke-width="${r * 0.28}"/><path d="M${-r} 0A${r} ${r} 0 0 1 ${r} 0Z" fill="${c}"/></g>`;
const medallas = Array.from({ length: 15 }, (_, i) => { const x = 98 + (i % 5) * 8.2, y = 124 + Math.floor(i / 5) * 12; return `<rect x="${x - 3}" y="${y - 5}" width="6" height="5" fill="${["#C8322E", "#3E6FA8", "#E8E2CC", "#4E8A55"][i % 4]}"/><circle cx="${x}" cy="${y + 3}" r="3.3" fill="${i % 3 ? "#F0C860" : "#D9DCE6"}"/>`; }).join("");
function mariscal(h) {
  const piel = h === "furia" ? ["#E88A6C", "#B5452F"] : ["#E3B08A", "#B0744E"];
  const ceja = { gloria: "M54 66Q63 60 74 65M106 66Q97 60 86 65", serio: "M54 65L75 68M106 65L85 68", furia: "M53 60L76 70M107 60L84 70" }[h];
  const boca = { gloria: `<path d="M66 101Q80 104 94 101Q91 114 80 114Q69 114 66 101Z" fill="#4A1512"/><path d="M67 101.5Q80 104.5 93 101.5L92 105Q80 107.5 68 105Z" fill="#FFF7E6"/>`, serio: `<path d="M69 106Q80 103 91 106" fill="none" stroke="#5E2A1E" stroke-width="3" stroke-linecap="round"/>`, furia: `<path d="M67 112Q80 97 93 112Q80 117 67 112Z" fill="#4A1512"/><path d="M71 107Q80 101 89 107L88 109Q80 105 72 109Z" fill="#FFF7E6"/>` }[h];
  return `<g class="mar mar-${h}">
    <path d="M8 172Q10 126 50 118L110 118Q150 126 152 172Z" fill="#E9E4D2"/><path d="M8 172Q10 126 50 118L60 172Z" fill="#CFC8B0"/>
    <path d="M62 116L80 136 98 116 98 126 80 146 62 126Z" fill="#A51F22"/><path d="M42 121L58 118 118 172 96 172Z" fill="#B3262A"/><path d="M42 121l3-.6 54 52h-4zM55 118.6l3-.6 60 54h-4z" fill="#F0C860"/>
    ${medallas}
    ${[[30, 128, -12], [130, 128, 12]].map(([x, y, g]) => `<g transform="translate(${x} ${y}) rotate(${g})"><rect x="-21" y="-7" width="42" height="11" rx="5" fill="#F0C860"/>${Array.from({ length: 9 }, (_, i) => `<rect x="${-20 + i * 4.6}" y="3" width="2.8" height="10" rx="1.4" fill="#C9973A"/>`).join("")}</g>`).join("")}
    <g class="mar-cabeza">
      <path d="M64 98h32v22q-16 12-32 0z" fill="${piel[1]}"/>
      <ellipse cx="50" cy="82" rx="5" ry="9" fill="${piel[1]}"/><ellipse cx="110" cy="82" rx="5" ry="9" fill="${piel[1]}"/>
      <path d="M51 56H109V88Q108 108 94 118 80 125 66 118 52 108 51 88Z" fill="${piel[0]}"/><path d="M96 56h13v32q-1 20-15 30-6 3-9 3.5 12-14 11-33z" fill="${piel[1]}" opacity=".45"/>
      <path d="M51 60h6v18l-6 4zM109 60h-6v18l6 4z" fill="#8D8A86"/>
      <path d="${ceja}" fill="none" stroke="#77736E" stroke-width="5" stroke-linecap="round"/>
      <path d="M55 71H77Q79 88 67 89 54 88 55 71ZM83 71H105Q106 88 93 89 81 88 83 71Z" fill="#15121F" stroke="#F0C860" stroke-width="1.6"/><path d="M77 73Q80 71 83 73" fill="none" stroke="#F0C860" stroke-width="2"/><path d="M59 75l8-1-6 10zM87 75l8-1-6 10z" fill="#fff" opacity=".28"/>
      <path d="M80 82Q74 94 77 96H84" fill="none" stroke="${piel[1]}" stroke-width="3" stroke-linecap="round"/>
      <g class="mar-boca">${boca}</g>
      <path d="M80 97Q70 92 60 98 50 104 42 93 43 108 56 108 70 108 80 101 90 108 104 108 117 108 118 93 110 104 100 98 90 92 80 97Z" fill="#A7A39C"/><path d="M80 97Q70 92 60 98 52 103 45 97 52 106 62 103 72 98 80 101 88 98 98 103 108 106 115 97 108 103 100 98 90 92 80 97Z" fill="#CFCBC3"/>
      <path d="M22 34Q30 8 80 6 130 8 138 34L114 52Q80 42 46 52Z" fill="#E9E4D2"/><path d="M22 34Q50 20 80 20 110 20 138 34L134 37Q108 26 80 26 52 26 26 37Z" fill="#B3262A"/>
      <path d="M46 52Q80 42 114 52L112 62Q80 53 48 62Z" fill="#A51F22"/><path d="M48 60Q80 50 112 60 116 68 110 71 80 58 50 71 44 68 48 60Z" fill="#15121F"/><path d="M52 66Q80 55 108 66" fill="none" stroke="#F0C860" stroke-width="2.2"/>
      ${EMBLEMA(80, 38, 7)}<path d="M62 47Q68 36 66 30M98 47Q92 36 94 30" fill="none" stroke="#F0C860" stroke-width="2.6" stroke-linecap="round"/>
    </g></g>`;
}
const rayosTv = (x, y) => `<g class="sat-rayos">${Array.from({ length: 16 }, (_, i) => `<path d="M${x} ${y}L${x - 22} ${y - 260}L${x + 22} ${y - 260}Z" transform="rotate(${i * 22.5} ${x} ${y})"/>`).join("")}</g>`;
const retrato = (h) => `<svg viewBox="4 0 152 152" aria-hidden="true">${rayosTv(80, 80)}${mariscal(h)}</svg>`;
// El balcón: focos, estandartes, desfile de cohetes, el Mariscal con sus micrófonos y la multitud
function balcon(h) {
  const estandarte = (x) => `<path d="M${x} 0h46v112l-23-14-23 14z" fill="#B3262A"/><path d="M${x + 3} 0h40v107l-20-12-20 12z" fill="none" stroke="#F0C860" stroke-width="1.5"/>${EMBLEMA(x + 23, 48, 9)}`;
  const cohete = (i) => `<g transform="translate(${i * 60} 0)"><path d="M8 141h44l5 8H3z" fill="#2B3324"/><circle cx="14" cy="151" r="4" fill="#11150D"/><circle cx="30" cy="151" r="4" fill="#11150D"/><circle cx="46" cy="151" r="4" fill="#11150D"/><g transform="rotate(-32 28 138)"><rect x="8" y="131" width="38" height="9" fill="#E9E4D2"/><path d="M46 131q12 1 14 4.5-2 3.5-14 4.5z" fill="#B3262A"/><path d="M8 131l-6-5v19l6-5z" fill="#B3262A"/></g></g>`;
  const publico = Array.from({ length: 30 }, (_, i) => { const x = (i * 13.7) % 392, y = 203 + (i * 7) % 11; return `<g class="pub" style="animation-delay:${((i * 37) % 60) / 100}s"><circle cx="${x}" cy="${y}" r="6"/><path d="M${x - 9} 232q0-20 9-20t9 20z"/>${i % 3 ? "" : `<path d="M${x + 8} 214v-26" stroke="#1A0B12" stroke-width="1.5"/><path d="M${x + 8} 188h14l-4 4.5 4 4.5h-14z" fill="#D8403A"/>`}</g>`; }).join("");
  const micro = (x, g) => `<g transform="translate(${x} 178) rotate(${g})"><path d="M0 0v-22" stroke="#15121F" stroke-width="2.5"/><rect x="-4.5" y="-34" width="9" height="14" rx="4.5" fill="#3A3648" stroke="#8C88A0"/></g>`;
  return `<svg viewBox="0 0 390 228" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${rayosTv(195, 110)}
    <path class="foco" d="M30 228L70 0h50z"/><path class="foco dos" d="M360 228L320 0h-50z"/>
    <g class="desfile">${Array.from({ length: 14 }, (_, i) => cohete(i)).join("")}</g>
    ${estandarte(14)}${estandarte(330)}
    <g transform="translate(103 4) scale(1.150)">${mariscal(h)}</g>
    <path d="M84 172h222v7H84z" fill="#F0C860"/><path d="M90 179h210v49H90z" fill="#8C1A20"/><path d="M90 179h210v5H90z" fill="#5E0F16"/>${EMBLEMA(195, 200, 8)}
    ${micro(168, -14)}${micro(182, -5)}${micro(208, 5)}${micro(222, 14)}
    <g fill="#1A0B12">${publico}</g></svg>`;
}
const CONFETI = Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${["#F0C860", "#D8403A", "#fff"][i % 3]};animation-delay:${-((i * 53) % 40) / 10}s"></i>`).join("");
const CONSIGNAS = { gloria: ["El gráfico sube porque el Mariscal lo mira", "Aplaudir es obligatorio, sonreír también", "Holdear es patria", "Tu cartera es del pueblo y el mérito es del Mariscal"], serio: ["Ni sube ni baja: obedece", "La paciencia es obligatoria desde las 09:00", "El Mariscal ya lo sabía", "Prohibido mirar el gráfico sin uniforme"], furia: ["El mercado no cae: avanza hacia abajo", "Se busca al responsable del color rojo", "Vender con pánico requiere el formulario 27-B", "El Mariscal no se equivoca: se equivoca el gráfico"] };
let aplausos = 0; try { aplausos = Number(localStorage.getItem("dinero:aplausos")) || 0; } catch (e) {}
const rangoLealtad = () => (aplausos < 10 ? "sospechoso" : aplausos < 50 ? "ciudadano correcto" : aplausos < 150 ? "camarada ejemplar" : aplausos < 500 ? "héroe del ahorro" : "leyenda del régimen");

// Sonido (solo tras tocar): fanfarria al abrir y palmas al aplaudir
let AUD = null;
function audio() { try { AUD = AUD || new (window.AudioContext || window.webkitAudioContext)(); if (AUD.state === "suspended") AUD.resume(); return AUD; } catch (e) { return null; } }
function fanfarria() {
  const a = audio(); if (!a) return; const t0 = a.currentTime + 0.05, v = a.createGain(), f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1900; v.gain.value = 0.13; f.connect(v); v.connect(a.destination);
  for (const [n, t, d] of [[196, 0, .16], [196, .2, .16], [196, .4, .16], [262, .6, .5], [247, 1.15, .16], [262, 1.35, .16], [330, 1.55, .9], [196, 1.55, .9], [131, 1.55, .9]]) { const o = a.createOscillator(), g = a.createGain(); o.type = "sawtooth"; o.frequency.value = n; g.gain.setValueAtTime(0, t0 + t); g.gain.linearRampToValueAtTime(1, t0 + t + 0.03); g.gain.linearRampToValueAtTime(0, t0 + t + d); o.connect(g); g.connect(f); o.start(t0 + t); o.stop(t0 + t + d + 0.02); }
}
function palmas() {
  const a = audio(); if (!a) return; const b = a.createBuffer(1, a.sampleRate * 0.5, a.sampleRate), d = b.getChannelData(0);
  for (let k = 0; k < 14; k++) { const i0 = Math.floor(Math.random() * a.sampleRate * 0.4), g = 0.15 + Math.random() * 0.2; for (let i = 0; i < 900 && i0 + i < d.length; i++) d[i0 + i] += (Math.random() * 2 - 1) * g * Math.exp(-i / 160); }
  const n = a.createBufferSource(), f = a.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1500; f.Q.value = 0.7; n.buffer = b; n.connect(f); f.connect(a.destination); n.start();
}
function pintarLealtad() { $("#pt-leal").innerHTML = `<b>${aplausos}</b> ${aplausos === 1 ? "aplauso" : "aplausos"} · Expediente: ${rangoLealtad()}`; }
function aplaudir() {
  aplausos++; try { localStorage.setItem("dinero:aplausos", aplausos); } catch (e) {} palmas(); pintarLealtad();
  const p = $("#pt-pantalla"); p.classList.add("ovacion"); clearTimeout(aplaudir.t); aplaudir.t = setTimeout(() => p.classList.remove("ovacion"), 1200);
}

const tx = (s) => esc(s).replace(/ %/g, "\u00a0%");
const diasParte = () => (PARTE && PARTE.generado ? (Date.now() - Date.parse(PARTE.generado)) / 864e5 : 99);
const num1 = (x) => `${x >= 0 ? "+" : "−"}${Math.abs(x).toLocaleString("es-ES", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const barraTermo = (n) => `<span class="termo" aria-hidden="true"><i style="left:${n}%"></i></span>`;

function pintarParte() {
  const el = $("#parte"), T = termometro(); el.classList.toggle("hidden", !T); if (!T) return;
  const [, nombre, color] = tono(T.n), S = termometro(sumarDias(hoy(), -7)), d = S ? T.n - S.n : 0, hay = PARTE && diasParte() < 5;
  el.innerHTML = `<span class="pa-num"><b style="color:${color}">${T.n}</b><small>/100</small><span class="pa-tono">${nombre}</span><span class="pa-d">${d ? `${d > 0 ? "+" : "−"}${Math.abs(d)} en 7 días` : "igual que hace 7 días"}</span></span>
    ${barraTermo(T.n)}
    <span class="pa-tv"><span class="tv">${retrato(humorDe(T.n))}</span><span class="pa-txt">${hay
    ? `<small class="pa-vivo">${diasParte() < 1.3 ? "Transmisión obligatoria" : `Reposición del ${esc(fechaCorta(PARTE.fecha))}`}</small><b>${tx(PARTE.titular)}</b><span class="pa-ex">${tx((PARTE.mensaje || [])[0] || "")}</span>`
    : `<small class="pa-vivo">Sin señal</small><b>El Mariscal no ha emitido hoy</b><span class="pa-ex">El indicador sí está al día.</span>`}<em>Presentarse ante la pantalla ›</em></span></span>`;
  if ($("#d-parte").open) pintarEmision(T);
}
function pintarEmision(T = termometro()) {
  const hay = PARTE && diasParte() < 5, [, nombre, color] = tono(T.n), h = humorDe(T.n);
  $("#pt-pantalla").innerHTML = `${balcon(h)}${h === "gloria" ? `<div class="confeti" aria-hidden="true">${CONFETI}</div>` : ""}<div class="nieve" aria-hidden="true"></div><span class="tv-vivo">En directo</span>`;
  const cs = [...(hay && PARTE.consigna ? [PARTE.consigna] : []), ...CONSIGNAS[h]].map((c) => `<span>${tx(c)}</span>`).join("");
  $("#pt-cinta").innerHTML = `<div>${cs}${cs}</div>`; $("#pt-titular").textContent = hay ? PARTE.titular : "Sin señal. Permanezcan en pie"; pintarLealtad();
  $("#pt-voz").classList.toggle("hidden", !hay || !("speechSynthesis" in window));
  $("#pt-cuerpo").innerHTML = `${hay ? `<p class="muted small pt-fecha">${esc(fechaCorta(PARTE.fecha))} · parodia con datos reales</p><div class="pt-msg">${(PARTE.mensaje || []).map((p) => `<p>${tx(p)}</p>`).join("")}</div>${PARTE.decreto ? `<div class="decreto"><small>Por orden del Mariscal</small><p>${tx(PARTE.decreto)}</p></div>` : ""}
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
  if (e.target.closest("#parte")) { pintarEmision(); const d = $("#d-parte"); d.showModal(); d.scrollTop = 0; d.classList.remove("enciende"); void d.offsetWidth; d.classList.add("enciende"); fanfarria(); }
  else if (e.target.closest("#pt-aplauso")) aplaudir();
  else if (e.target.closest("#pt-voz")) hablarParte();
});
document.getElementById("d-parte").addEventListener("close", () => callarParte());
