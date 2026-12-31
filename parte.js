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

// El presentador: el Gran Mariscal Saturnino, dictador inventado (render 3D propio). Su humor sale del indicador.
// También se enfada si el indicador ha caído 8 puntos o más en una semana, esté donde esté.
const humorDe = (n, d = 0) => (n < 40 || d <= -8 ? "furia" : n < 60 ? "serio" : "gloria");
const cambioSemana = (T) => { const S = termometro(sumarDias(hoy(), -7)); return S ? T.n - S.n : 0; };
const fotoMariscal = (h, x = "") => `img/mariscal-${h}${x}.webp`;
const QUIETO = matchMedia("(prefers-reduced-motion: reduce)").matches;
const videoMariscal = (h, x, clase = "") => `<video class="${clase}" src="img/mariscal-${h}-${x}.mp4" poster="${fotoMariscal(h)}" muted playsinline loop ${QUIETO ? "" : "autoplay"} preload="auto" disablepictureinpicture aria-hidden="true"></video>`;
const darVida = (el) => { if (!QUIETO) $$("video", el).forEach((v) => { v.muted = true; const p = v.play(); if (p) p.catch(() => {}); }); };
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
  const [, nombre, color] = tono(T.n), d = cambioSemana(T), hay = PARTE && diasParte() < 5;
  const h = humorDe(T.n, d), tit = hay ? PARTE.titular : "El Mariscal no ha emitido hoy";
  el.innerHTML = `<img class="pa-foto" src="${fotoMariscal(h, "-cara")}" alt="" width="58" height="58">${interPendiente() ? `<i class="pa-aviso"></i>` : ""}<span class="pa-txt"><span class="pa-num"><b style="color:${color}">${T.n}</b><span class="pa-tono">${nombre}</span><span class="pa-d">${d ? `${d > 0 ? "+" : "−"}${Math.abs(d)} en 7 días` : "igual que hace 7 días"}</span></span>
    ${barraTermo(T.n)}<span class="pa-tit"><b>${tx(tit)}</b><i aria-hidden="true">›</i></span></span>`;
  el.setAttribute("aria-label", `Mercado: ${T.n} de 100, ${nombre}. ${tit}. Ver la transmisión`);
  if ($("#d-parte").open) pintarEmision(T);
}
function pintarEmision(T = termometro()) {
  const hay = PARTE && diasParte() < 5, [, nombre, color] = tono(T.n), h = humorDe(T.n, cambioSemana(T));
  $("#pt-pantalla").innerHTML = `<div class="toma" role="img" aria-label="El Gran Mariscal Saturnino ante los micrófonos">${videoMariscal(h, "quieto")}${videoMariscal(h, "habla", "habla-foto")}</div>${h === "gloria" ? `<div class="confeti" aria-hidden="true">${CONFETI}</div>` : ""}<div class="nieve" aria-hidden="true"></div><span class="tv-vivo">En directo</span>`; darVida($("#pt-pantalla")); pintarCitacion();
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

// ---- interrogatorio: una pregunta de finanzas al día (data/interrogatorio.json). Se guarda con tus datos, así que va a la nube.
let INTER = null;
const numDia = (f = hoy()) => Math.round(Date.parse(f + "T12:00:00Z") / 864e5);
const registro = () => datos.interrogatorio || { total: 0, aciertos: 0, racha: 0, dia: "" };
const interPendiente = () => !!INTER && registro().dia !== hoy();
function preguntaDeHoy() {
  const n = numDia(), N = INTER.length, p = INTER[(n * 17) % N], ord = p.o.map((t, i) => ({ t, i, k: Math.sin(n * 12.9898 + i * 78.233) * 43758.5453 % 1 })).sort((a, b) => a.k - b.k);
  return { ...p, ord };
}
const VEREDICTO = {
  si: ["¡CORRECTO! El régimen te autoriza a cenar.", "¡CORRECTO! Se retira la lámpara. De momento.", "¡CORRECTO! Tu expediente ha perdido una página.", "¡CORRECTO! El Mariscal ya lo sabía, pero le alegra."],
  no: ["¡MENTIRA! El atril no tenía la culpa.", "¡INCORRECTO! Se ha avisado a tu cuñado.", "¡FALSO! Repetirás curso con el becario.", "¡ERROR! Rellena el formulario 27-B y reflexiona."],
};
function pintarCitacion() {
  const b = $("#pt-inter"); b.classList.toggle("hidden", !INTER); if (!INTER) return; const R = registro(), p = interPendiente();
  b.innerHTML = `<img src="img/interrogatorio.webp" alt="" width="64" height="64"><span><b>${p ? "Tienes una pregunta pendiente" : "Interrogatorio superado por hoy"}</b><small>${p ? "El Mariscal te espera en la sala 4" : `${R.aciertos} de ${R.total} acertadas. Mañana, otra`}</small></span><i aria-hidden="true">›</i>`;
}
function abrirInterrogatorio() { callarParte(); pintarInterrogatorio(); const d = $("#d-inter"); d.showModal(); d.scrollTop = 0; }
function pintarInterrogatorio(recien = false) {
  const P = preguntaDeHoy(), R = registro(), hecho = R.dia === hoy(), bien = hecho && R.sel === 0;
  $("#in-escena").innerHTML = hecho && recien ? videoMariscal(bien ? "gloria" : "furia", "habla") : `<img src="img/interrogatorio.webp" alt="El Mariscal te mira bajo la luz de un flexo">`; darVida($("#in-escena"));
  $("#in-escena").classList.toggle("sala", !(hecho && recien));
  const vs = VEREDICTO[bien ? "si" : "no"];
  $("#in-cuerpo").innerHTML = `${hecho ? `<p class="in-ver ${bien ? "pos" : "neg"}" role="status">${vs[numDia() % vs.length]}</p>` : `<p class="muted small in-pre">Pregunta del día. Responde sin mirar a los lados.</p>`}
    <h2>${tx(P.q)}</h2>
    <div class="in-ops">${P.ord.map((o) => `<button type="button" data-inter="${o.i}" ${hecho ? "disabled" : ""} class="${hecho ? (o.i === 0 ? "bien" : o.i === R.sel ? "mal" : "") : ""}">${tx(o.t)}${hecho && o.i === 0 ? "<small>Correcta</small>" : hecho && o.i === R.sel ? "<small>Tu respuesta</small>" : ""}</button>`).join("")}</div>
    ${hecho ? `<p class="in-exp">${tx(P.e)}</p><p class="muted small">${R.aciertos} de ${R.total} acertadas · ${R.racha === 1 ? "1 día seguido" : `${R.racha} días seguidos`} compareciendo</p>` : ""}`;
}
function golpeAtril() {
  const a = audio(); if (!a) return;
  for (const t of [0.67, 1.25]) { const t0 = a.currentTime + t, o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(150, t0); o.frequency.exponentialRampToValueAtTime(45, t0 + 0.16); g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.7, t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3); o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0 + 0.32); }
}
function responder(sel) {
  const R = registro(), h = hoy(); if (R.dia === h) return;
  datos.interrogatorio = { total: R.total + 1, aciertos: R.aciertos + (sel === 0 ? 1 : 0), racha: R.dia === sumarDias(h, -1) ? R.racha + 1 : 1, dia: h, sel };
  guardar(false); pintarParte(); pintarInterrogatorio(true); $("#d-inter").scrollTop = 0; if (sel === 0) fanfarria(); else golpeAtril();
}
// "$" se define en app.js, que carga después: por eso se escucha en el documento
document.addEventListener("click", (e) => {
  if (e.target.closest("#parte")) { pintarEmision(); const d = $("#d-parte"); d.showModal(); d.scrollTop = 0; d.classList.remove("enciende"); void d.offsetWidth; d.classList.add("enciende"); fanfarria(); }
  else if (e.target.closest("#pt-aplauso")) aplaudir();
  else if (e.target.closest("#pt-voz")) hablarParte();
  else if (e.target.closest("#pt-inter")) abrirInterrogatorio();
  else if (e.target.closest("[data-inter]")) responder(Number(e.target.closest("[data-inter]").dataset.inter));
});
document.getElementById("d-parte").addEventListener("close", () => { callarParte(); $("#pt-pantalla").innerHTML = ""; });
document.getElementById("d-inter").addEventListener("close", () => { $("#in-escena").innerHTML = ""; pintarCitacion(); darVida($("#pt-pantalla")); });
