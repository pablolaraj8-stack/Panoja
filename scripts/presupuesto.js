// Calcula tus presupuestos del mes con la misma lógica que la app (nucleo.js).
// Lo usa avisos.py: lee tus datos por la entrada estándar y escribe JSON.
// Uso: TZ=Europe/Madrid node scripts/presupuesto.js < datos.json
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const datos = JSON.parse(fs.readFileSync(0, "utf8") || "{}");
const ctx = vm.createContext({ datos, console });
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "nucleo.js"), "utf8"), ctx);
const out = vm.runInContext(`(() => { const ym = mesDe(hoy()); return { ym, items: estadoPresupuestos(ym) }; })()`, ctx);
process.stdout.write(JSON.stringify(out));
