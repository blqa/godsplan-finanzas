// =============================================================
//  Pagos · cálculos de fechas (sin Firebase, sin pantalla)
//  Todo se maneja como texto "AAAA-MM-DD" en la hora del teléfono.
// =============================================================

export const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fecha = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const hoyISO = () => iso(new Date());
export const diasDelMes = (y, m) => new Date(y, m + 1, 0).getDate(); // m: 0-11
export const sumarDias = (s, n) => {
  const d = fecha(s);
  d.setDate(d.getDate() + n);
  return iso(d);
};
export const mesDe = (s) => s.slice(0, 7); // "AAAA-MM"

/** n-ésimo lunes (o el día de la semana que digas) de un mes. dow: 0 domingo … 6 sábado */
function nesimo(y, m, dow, n) {
  const primero = new Date(y, m, 1).getDay();
  const dia = 1 + ((dow - primero + 7) % 7) + (n - 1) * 7;
  return iso(new Date(y, m, dia));
}

/** Días de descanso obligatorio en México (Ley Federal del Trabajo, art. 74). */
export function festivos(y) {
  const f = [
    `${y}-01-01`,
    nesimo(y, 1, 1, 1), // primer lunes de febrero
    nesimo(y, 2, 1, 3), // tercer lunes de marzo
    `${y}-05-01`,
    `${y}-09-16`,
    nesimo(y, 10, 1, 3), // tercer lunes de noviembre
    `${y}-12-25`,
  ];
  if ((y - 2024) % 6 === 0) f.push(`${y}-10-01`); // cambio de presidente
  return new Set(f);
}

const cacheFestivos = new Map();
export function esHabil(s) {
  const d = fecha(s);
  const dow = d.getDay();
  if (dow === 0 || dow === 6) return false;
  const y = d.getFullYear();
  if (!cacheFestivos.has(y)) cacheFestivos.set(y, festivos(y));
  return !cacheFestivos.get(y).has(s);
}

/** Mueve una fecha a día hábil. ajuste: "siguiente" | "anterior" | "ninguno" */
export function ajustar(s, ajuste = "siguiente") {
  if (ajuste === "ninguno") return s;
  const paso = ajuste === "anterior" ? -1 : 1;
  let r = s;
  for (let i = 0; i < 10 && !esHabil(r); i++) r = sumarDias(r, paso);
  return r;
}

/** La fecha "de calendario" de un día del mes, sin pasarse del último día. */
export function diaEnMes(y, m, dia) {
  return `${y}-${pad(m + 1)}-${pad(Math.min(dia, diasDelMes(y, m)))}`;
}

// -------------------------------------------------------------
//  Cobros (días de pago)
// -------------------------------------------------------------

/**
 * Cobros de un rango de meses. Cada cobro tiene:
 *  clave: la fecha "nominal" (ej. 2026-12-05) que identifica a ese cobro
 *  fecha: el día que se espera (ya recorrido a día hábil) o el día real si ya lo registraste
 */
export function cobrosEntre(desde, hasta, cfg, registros = {}) {
  const dias = (cfg?.dias?.length ? cfg.dias : [5, 20]).map(Number).filter((n) => n >= 1 && n <= 31).sort((a, b) => a - b);
  const ajuste = cfg?.ajuste || "siguiente";
  const out = [];
  // Empieza un mes antes y termina uno después por si un cobro se recorre hacia el rango
  const a = fecha(desde);
  const b = fecha(hasta);
  for (let i = a.getFullYear() * 12 + a.getMonth() - 1; i <= b.getFullYear() * 12 + b.getMonth() + 1; i++) {
    const yy = Math.floor(i / 12);
    const mm = i % 12;
    for (const dia of dias) {
      const clave = diaEnMes(yy, mm, dia);
      const reg = registros[clave];
      const esperado = ajustar(clave, ajuste);
      const f = reg?.fecha || esperado;
      if (f >= desde && f <= hasta) out.push({ clave, fecha: f, esperado, registro: reg || null });
    }
  }
  return out.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}

export const totalRegistro = (r) => (r ? (+r.nomina || 0) + (+r.transferencia || 0) + (+r.otros || 0) : 0);

/** Cobros que ya pasaron (o son hoy) y no tienen registro: lo que la app te pregunta al entrar. */
export function cobrosPendientes(state, hoy = hoyISO()) {
  const c = state.cobros || {};
  const desde = state.inicioPreguntas || sumarDias(hoy, -16);
  return cobrosEntre(desde, hoy, c.config, c.registros).filter(
    (x) => !x.registro && !(c.omitidos || {})[x.clave] && (c.pospuestos || {})[x.clave] !== hoy
  );
}

/** Promedio de los últimos n cobros registrados (para mostrar cuánto esperar). */
export function promedioCobros(registros = {}, n = 4) {
  const lista = Object.values(registros)
    .filter((r) => totalRegistro(r) > 0)
    .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))
    .slice(0, n);
  if (!lista.length) return 0;
  return lista.reduce((s, r) => s + totalRegistro(r), 0) / lista.length;
}

// -------------------------------------------------------------
//  Pagos (suscripciones, servicios, deudas, tarjetas…)
// -------------------------------------------------------------
//  pago = { id, nombre, tipo, monto, frecuencia, dia, dia2, desde, fecha, inicio, fin, porNomina, nota }
//  frecuencia: "mensual" | "bimestral" | "quincenal" | "semanal" | "anual" | "unavez"

export const FRECUENCIAS = {
  mensual: "Cada mes",
  bimestral: "Cada 2 meses",
  quincenal: "Cada quincena",
  semanal: "Cada semana",
  anual: "Cada año",
  unavez: "Una sola vez",
  diario: "Cada día (se junta por quincena)",
};

export const TIPOS = {
  suscripcion: { nombre: "Suscripción", color: "#6d28d9" },
  servicio: { nombre: "Servicio de casa", color: "#0369a1" },
  deuda: { nombre: "Deuda o préstamo", color: "#d3123a" },
  tdc: { nombre: "Tarjeta de crédito", color: "#d98a00" },
  otro: { nombre: "Otro", color: "#697070" },
};

/** Todas las fechas en que toca un pago dentro de [desde, hasta]. */
export function fechasDePago(p, desde, hasta, cfgCobros) {
  const out = [];
  const dentro = (s) => s >= desde && s <= hasta && (!p.inicio || s >= p.inicio) && (!p.fin || s <= p.fin);
  const d0 = fecha(desde);
  const d1 = fecha(hasta);
  const meses = [];
  for (let i = d0.getFullYear() * 12 + d0.getMonth(); i <= d1.getFullYear() * 12 + d1.getMonth(); i++) meses.push([Math.floor(i / 12), i % 12]);
  const dia = Math.max(1, Math.min(31, +p.dia || 1));

  switch (p.frecuencia) {
    case "mensual":
      for (const [y, m] of meses) out.push(diaEnMes(y, m, dia));
      break;
    case "bimestral": {
      const base = p.desde || (p.inicio ? p.inicio.slice(0, 7) : null);
      for (const [y, m] of meses) {
        if (base) {
          const [by, bm] = base.split("-").map(Number);
          const dif = (y - by) * 12 + (m - (bm - 1));
          if (dif < 0 || dif % 2 !== 0) continue;
        }
        out.push(diaEnMes(y, m, dia));
      }
      break;
    }
    case "quincenal": {
      if (p.porNomina || p.alCobro) {
        // Se descuenta solo, el mismo día que te cae la quincena
        for (const c of cobrosEntre(desde, hasta, cfgCobros)) out.push(c.esperado);
      } else {
        const dia2 = Math.max(1, Math.min(31, +p.dia2 || 20));
        for (const [y, m] of meses) out.push(diaEnMes(y, m, dia), diaEnMes(y, m, dia2));
      }
      break;
    }
    case "semanal": {
      let s = p.inicio || p.fecha || desde;
      while (s < desde) s = sumarDias(s, 7);
      for (; s <= hasta; s = sumarDias(s, 7)) out.push(s);
      break;
    }
    case "anual": {
      if (!p.fecha) break;
      const [, mm, dd] = p.fecha.split("-").map(Number);
      for (let y = d0.getFullYear(); y <= d1.getFullYear(); y++) out.push(diaEnMes(y, mm - 1, dd));
      break;
    }
    case "unavez":
      if (p.fecha) out.push(p.fecha);
      break;
    case "diario":
      // Se junta en un solo gasto por quincena: cae el día del cobro
      for (const c of cobrosEntre(desde, hasta, cfgCobros)) out.push(c.esperado);
      break;
  }
  return [...new Set(out)].filter(dentro).sort();
}

const CAMPOS_PAGO = ["id", "nombre", "tipo", "monto", "frecuencia", "dia", "dia2", "desde", "fecha", "inicio", "fin", "porNomina", "alCobro", "diasSemana", "nota", "sitio", "total"];

/** Lee un archivo de pagos para agregar ({ tipo: "gp-pagos", pagos: [...] }). Solo deja los campos que la app usa. */
export function leerPagosJSON(texto) {
  const d = JSON.parse(texto);
  if (!d || d.tipo !== "gp-pagos" || !Array.isArray(d.pagos)) throw new Error("Ese archivo no es una lista de pagos.");
  return d.pagos
    .filter((x) => x && typeof x.nombre === "string" && x.nombre.trim() && FRECUENCIAS[x.frecuencia])
    .map((x) => {
      const o = {};
      for (const k of CAMPOS_PAGO) if (x[k] !== undefined && x[k] !== null && x[k] !== "") o[k] = x[k];
      o.nombre = String(o.nombre).slice(0, 60);
      if (!TIPOS[o.tipo]) o.tipo = "otro";
      return o;
    });
}

/** Días de la semana (0=domingo … 6=sábado) en que aplica un gasto diario. */
export const diasDeSemana = (p) => (Array.isArray(p?.diasSemana) && p.diasSemana.length ? p.diasSemana.map(Number) : [1, 2, 3, 4, 5, 6]);

/** Para un gasto diario: cuántos días le tocan desde el cobro f hasta antes del siguiente cobro. */
export function diasEnQuincena(p, f, cfgCobros) {
  const sig = cobrosEntre(sumarDias(f, 1), sumarDias(f, 45), cfgCobros).find((c) => c.esperado > f);
  const hasta = sig ? sumarDias(sig.esperado, -1) : sumarDias(f, 14);
  const dias = diasDeSemana(p);
  let n = 0;
  for (let d = f; d <= hasta; d = sumarDias(d, 1)) {
    if (p.inicio && d < p.inicio) continue;
    if (p.fin && d > p.fin) continue;
    if (dias.includes(fecha(d).getDay())) n++;
  }
  return n;
}

export const claveEstado = (id, f) => `${id}|${f}`;

/** Lista de pagos que tocan entre dos fechas, con su estado (pagado / monto del mes). */
export function pagosEntre(state, desde, hasta) {
  const out = [];
  const cfg = state.cobros?.config;
  for (const p of state.pagos || []) {
    for (const f of fechasDePago(p, desde, hasta, cfg)) {
      const e = (state.estados || {})[claveEstado(p.id, f)] || {};
      const dias = p.frecuencia === "diario" ? diasEnQuincena(p, f, cfg) : null;
      const base = p.monto != null && p.monto !== "" ? +p.monto * (dias ?? 1) : null;
      const monto = e.monto != null && e.monto !== "" ? +e.monto : base;
      out.push({ pago: p, fecha: f, monto, dias, pagado: !!e.pagado || (!!p.porNomina && f <= hoyISO()), estado: e });
    }
  }
  return out.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.pago.nombre.localeCompare(b.pago.nombre)));
}

/** Cuántas veces falta pagar desde hoy hasta su fecha final (si tiene). */
export function pagosQueFaltan(p, cfgCobros, hoy = hoyISO()) {
  if (!p.fin) return null;
  return fechasDePago(p, hoy, p.fin, cfgCobros).length;
}

/** Resumen de un mes: cuánto pagas, cuánto ya pagaste, cuánto te cayó. */
export function resumenMes(state, y, m) {
  const desde = `${y}-${pad(m + 1)}-01`;
  const hasta = `${y}-${pad(m + 1)}-${pad(diasDelMes(y, m))}`;
  const todos = pagosEntre(state, desde, hasta);
  // Lo que te descuentan de la nómina ya viene restado de lo que te cayó: no se cuenta otra vez
  const nomina = todos.filter((x) => x.pago.porNomina).reduce((s, x) => s + (x.monto || 0), 0);
  const pagos = todos.filter((x) => !x.pago.porNomina);
  const cobros = cobrosEntre(desde, hasta, state.cobros?.config, state.cobros?.registros);
  const total = pagos.reduce((s, x) => s + (x.monto || 0), 0);
  const pagado = pagos.filter((x) => x.pagado).reduce((s, x) => s + (x.monto || 0), 0);
  const sinMonto = pagos.filter((x) => x.monto == null).length;
  const cobrado = cobros.reduce((s, c) => s + totalRegistro(c.registro), 0);
  const hoy = hoyISO();
  const cobrosSinRegistrar = cobros.filter((c) => !c.registro && c.fecha <= hoy && !(state.cobros?.omitidos || {})[c.clave]).length;
  const cobrosPorVenir = cobros.filter((c) => !c.registro && c.fecha > hoy).length;
  return { total, pagado, pendiente: total - pagado, sinMonto, cobrado, cobrosSinRegistrar, cobrosPorVenir, pagos: todos, cobros, nomina };
}

/** Cuánto llevas y cuánto te falta de una deuda (o de un pago con fecha final). */
export function avanceDeuda(state, p, hoy = hoyISO()) {
  const hasta = p.fin || sumarDias(hoy, 365 * 4);
  const futuros = pagosEntre({ ...state, pagos: [p] }, hoy, hasta).filter((x) => !x.pagado);
  const falta = futuros.reduce((s, x) => s + (x.monto || 0), 0);
  const total = p.total != null && p.total !== "" ? +p.total : null;
  const pagado = total != null ? Math.max(0, total - falta) : null;
  return {
    falta,
    pagosQueFaltan: futuros.length,
    ultimo: futuros.length ? futuros[futuros.length - 1].fecha : null,
    total,
    pagado,
    avance: total ? Math.min(1, pagado / total) : null,
    sinFin: !p.fin,
  };
}

export const dinero = (n) =>
  n == null || isNaN(n) ? "—" : (n < 0 ? "-$" : "$") + Math.abs(Number(n)).toLocaleString("es-MX", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });

// ---------------- Importar cobros desde CSV ----------------
// Columnas (con encabezado): periodo_inicio, periodo_fin, fecha_pago, neto, nota
// Fechas AAAA-MM-DD o DD/MM/AAAA. fecha_pago puede ir vacía: se usa el día de cobro que toca.
function fechaCSV(t) {
  t = (t || "").trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
  return null;
}
function filasCSV(texto) {
  const filas = [];
  for (const linea of texto.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!linea.trim()) continue;
    const celdas = [];
    let cur = "", q = false;
    for (let i = 0; i < linea.length; i++) {
      const ch = linea[i];
      if (q) {
        if (ch === '"' && linea[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === "," || ch === ";") { celdas.push(cur); cur = ""; }
      else cur += ch;
    }
    celdas.push(cur);
    filas.push(celdas.map((c) => c.trim()));
  }
  return filas;
}
/** Convierte un CSV de nóminas en registros de cobro { clave: registro }. Devuelve también los renglones que no se entendieron. */
export function leerCobrosCSV(texto, cfg) {
  const filas = filasCSV(texto);
  if (!filas.length) return { registros: {}, malos: [] };
  const enc = filas[0].map((c) => c.toLowerCase());
  const col = (...nombres) => enc.findIndex((c) => nombres.includes(c));
  const iFin = col("periodo_fin", "fin"), iPago = col("fecha_pago", "fecha", "pago"), iNeto = col("neto", "monto", "nomina"), iNota = col("nota");
  if (iNeto < 0 || (iFin < 0 && iPago < 0)) throw new Error("Faltan columnas: necesito neto y fecha_pago o periodo_fin.");
  const registros = {}, malos = [];
  filas.slice(1).forEach((f, n) => {
    const neto = Number(String(f[iNeto] || "").replace(/[$\s,]/g, ""));
    const pago = iPago >= 0 ? fechaCSV(f[iPago]) : null;
    const fin = iFin >= 0 ? fechaCSV(f[iFin]) : null;
    if (!(neto > 0) || (!pago && !fin)) { malos.push(n + 2); return; }
    let elegido = null;
    if (pago) {
      // El día de cobro (nominal) cuya fecha ajustada queda más cerca de la fecha real de pago
      let mejor = Infinity;
      for (const c of cobrosEntre(sumarDias(pago, -20), sumarDias(pago, 20), cfg)) {
        const d = Math.abs(fecha(c.esperado) - fecha(pago));
        if (d < mejor) { mejor = d; elegido = c; }
      }
    } else {
      elegido = cobrosEntre(sumarDias(fin, 1), sumarDias(fin, 40), cfg).find((c) => c.clave > fin) || null;
    }
    if (!elegido) { malos.push(n + 2); return; }
    registros[elegido.clave] = {
      fecha: pago || elegido.esperado, nomina: neto, transferencia: 0, otros: 0,
      nota: (iNota >= 0 && f[iNota]) || "Importado de recibo", ts: Date.now(),
    };
  });
  return { registros, malos };
}
