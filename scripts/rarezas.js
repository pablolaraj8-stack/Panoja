// Cargos raros de los últimos días, con la misma lógica que la app (nucleo.js). Lo usa avisos.py.
// Uso: TZ=Europe/Madrid node scripts/rarezas.js < datos.json
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const datos = JSON.parse(fs.readFileSync(0, "utf8") || "{}");
const ctx = vm.createContext({ datos, console });
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "nucleo.js"), "utf8"), ctx);
process.stdout.write(JSON.stringify(vm.runInContext("rarezas(5)", ctx)));
