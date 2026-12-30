"use strict";
/* Dinero — el aspecto común: iconos propios (en vez de emojis) y los planetas del cosmos como marca de cada activo. */
const TRAZOS = {
  saldo: '<rect x="3.5" y="6" width="17" height="13" rx="3"/><path d="M3.5 10h17M15 14.5h2"/>', sube: '<path d="M4 17l5-6 4 3 7-8M15 6h5v5"/>', baja: '<path d="M4 7l5 6 4-3 7 8M15 18h5v-5"/>',
  cartas: '<rect x="8.5" y="4" width="11" height="15" rx="2" transform="rotate(8 14 11)"/><path d="M6.4 7.2 4.5 7.8a1.6 1.6 0 0 0-1 2l3.2 9.4a1.6 1.6 0 0 0 2 1l3.4-1.1"/>', lugar: '<path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  cometa: '<circle cx="8" cy="16" r="3.5"/><path d="M10.5 12.5 20 3.5M12.5 15 20.5 9.5M7 11.5 12.5 4"/>', diana: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8"/>',
  nube: '<path d="M7 18.5a4 4 0 0 1-.6-7.95 5.8 5.8 0 0 1 11.1 1.25 3.4 3.4 0 0 1-.5 6.7z"/>', aviso: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5a2.2 2.2 0 0 0 4 0"/>',
  movil: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>', copia: '<path d="M12 4v10M8 10.5l4 4 4-4M4.5 17v1.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V17"/>',
  telescopio: '<path d="m4 12.5 12.5-7 2.3 4.2-12.7 6.8zM11 14l-3 7M12.5 13.3 16 21"/>', tormenta: '<path d="M7 14.5a3.8 3.8 0 0 1-.4-7.55A5.6 5.6 0 0 1 17.3 8a3.3 3.3 0 0 1-.3 6.5M12.5 11.5l-3 4.5h4l-2.5 4.5"/>',
  lupa: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5M10.5 4v13M4.5 8.5h12M4.5 12.5h12"/>', moneda: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.8a4.5 4.5 0 1 0 0 6.4M7.5 11h5M7.5 13.2h4.5"/>',
  casa: '<path d="M4 11.5 12 5l8 6.5M6.5 10v9.500h11V10M10 19.500v-5h4v5"/>',
  meta: '<path d="M6 21V4M6 5h12l-2.5 4L18 13H6"/>', recibo: '<path d="M6 3.5h12v17l-2.4-1.6L13.2 20.5l-2.4-1.6-2.4 1.6L6 19zM9.5 8.5h5M9.5 12.5h5"/>', salvavidas: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/><path d="m6 6 3.5 3.5M18 6l-3.5 3.5M6 18l3.5-3.5M18 18l-3.5-3.5"/>',
  banco: '<path d="M4 9.5 12 4l8 5.5zM6.5 10v7M10.2 10v7M13.8 10v7M17.5 10v7M4 20h16"/>', foto: '<path d="M4 8.5a2 2 0 0 1 2-2h2l1.5-2h5l1.5 2h2a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.3"/>',
  caja: '<path d="m4 8 8-4 8 4v8.5l-8 4-8-4zM4 8l8 4 8-4M12 12v8.5"/>', reloj: '<circle cx="12" cy="12" r="5.5"/><path d="M12 9.5V12l1.7 1.2M9 6.8 9.7 3h4.6l.7 3.8M9 17.2l.7 3.8h4.6l.7-3.8"/>', ropa: '<path d="M9 4 4 6.5 5.5 11 8 10.2V20h8v-9.8l2.5.8L20 6.5 15 4a3 3 0 0 1-6 0z"/>', etiqueta: '<path d="M20 13.5 13.5 20a1.8 1.8 0 0 1-2.5 0L4 13V4h9l7 7a1.8 1.8 0 0 1 0 2.5z"/><circle cx="8.2" cy="8.2" r="1.2"/>', listo: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
};
const icono = (n) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRAZOS[n] || TRAZOS.etiqueta}</svg>`;
const ICO_CAT = Object.fromEntries(Object.entries({ Cartas: "cartas", Sellado: "caja", Relojes: "reloj", Ropa: "ropa", "Electrónica": "movil", Otros: "etiqueta" }).map(([k, n]) => [k, icono(n)]));
document.querySelectorAll("[data-ico]").forEach((el) => { el.innerHTML = icono(el.dataset.ico); });

// Retratos: el mismo planeta de Resumen, quieto y en pequeño. Hasta que está pintado se ve un círculo de su color.
const RETRATOS = {}, idPl = (id) => String(id).replace(/[^\w-]/g, "_");
const planeta = (id, color, cls = "") => `<i class="planeta ${cls}" style="--c:${color};background-image:var(--pl-${idPl(id)}, radial-gradient(circle at 36% 32%, #ffffff66, transparent 45%), radial-gradient(circle, var(--c) 0 48%, transparent 50%))"></i>`;
let retratando = false;
function retratar(ps, alAcabar) {
  if (retratando) return; const faltan = ps.filter((p) => !RETRATOS[p.id]); if (!faltan.length) return; retratando = true;
  const paso = () => {
    const p = faltan.shift(); if (!p) { retratando = false; alAcabar(); return; }
    try { const u = Cosmos.retrato(p); RETRATOS[p.id] = u; document.documentElement.style.setProperty(`--pl-${idPl(p.id)}`, `url(${u})`); } catch (e) { RETRATOS[p.id] = null; }
    setTimeout(paso, 60);
  };
  setTimeout(paso, 500);
}
