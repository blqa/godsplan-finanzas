// =============================================================
//  Lógica financiera pura (sin Firebase ni DOM) — fácil de probar
// =============================================================

const DIA_MS = 86_400_000;

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));
const suma = (arr, fn) => arr.reduce((acc, x) => acc + (Number(fn(x)) || 0), 0);

/** Fecha local en formato YYYY-MM-DD (tu "hoy", no el de UTC). */
export function hoyISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const aUTC = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
};
const deUTC = (t) => {
  const x = new Date(t);
  return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}-${String(x.getUTCDate()).padStart(2, "0")}`;
};
export const diasEntre = (a, b) => Math.round((aUTC(b) - aUTC(a)) / DIA_MS);
export const sumarDias = (iso, n) => deUTC(aUTC(iso) + n * DIA_MS);
const diaSemana = (iso) => new Date(aUTC(iso)).getUTCDay(); // 0 = domingo
const diasDelMes = (y, m0) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();
const fechaDe = (y, m0, d) => deUTC(Date.UTC(y, m0, Math.min(d, diasDelMes(y, m0))));
export const mesDe = (iso) => String(iso).slice(0, 7); // YYYY-MM

/** Si cae en sábado o domingo, se recorre al lunes. */
export function diaHabil(iso) {
  let f = iso;
  while (diaSemana(f) === 0 || diaSemana(f) === 6) f = sumarDias(f, 1);
  return f;
}

/**
 * Próximo día de pago (estrictamente después de hoy).
 * cfg.frecuencia: "quincenal" (15 y último) | "quincenal-custom" (dia1 y dia2) | "mensual" (diaMensual) | "manual" (fechaManual)
 */
export function proximoPago(hoy, cfg = {}) {
  const f = cfg.frecuencia || "quincenal";
  if (f === "manual") return cfg.fechaManual || "";
  const [y, m] = hoy.split("-").map(Number);
  const candidatos = [];
  for (let k = -1; k <= 2; k++) {
    const y2 = y + Math.floor((m - 1 + k) / 12);
    const m0 = (((m - 1 + k) % 12) + 12) % 12;
    let dias = [];
    if (f === "quincenal") dias = [15, 31];
    else if (f === "quincenal-custom") dias = [Number(cfg.dia1) || 15, Number(cfg.dia2) || 30];
    else if (f === "mensual") dias = [Number(cfg.diaMensual) || 1];
    for (const d of dias) {
      const base = fechaDe(y2, m0, d);
      candidatos.push(cfg.ajustarHabil === false ? base : diaHabil(base));
    }
  }
  return candidatos.sort().find((c) => c > hoy) || "";
}

/** Días que tu dinero tiene que durar (mínimo 1). Con "incluir hoy": del 1 al 5 = 4 días. */
export function calcularDiasRestantes(hoy, fechaPago, incluirHoy = true) {
  if (!fechaPago) return 1;
  const diff = diasEntre(hoy, fechaPago);
  return Math.max(1, incluirHoy ? diff : diff - 1);
}

/** Fecha en que vence un pago fijo (día del mes) en el mes de `iso`. */
const vencimientoEnMes = (iso, dia) => {
  const [y, m] = iso.split("-").map(Number);
  return fechaDe(y, m - 1, Number(dia) || 1);
};

/**
 * Pagos fijos que vencen entre `desde` (incluido) y `hasta` (excluido) y que no has pagado.
 * Un fijo se marca pagado por mes con `pagadoMes: "YYYY-MM"`.
 */
export function fijosPendientes(fijos = [], desde, hasta) {
  if (!hasta || hasta <= desde) return [];
  const res = [];
  let mes = mesDe(desde) + "-01";
  for (let i = 0; i < 4 && mes < hasta; i++) {
    for (const f of fijos) {
      if (f.ignorar) continue;
      const v = vencimientoEnMes(mes, f.dia);
      const pagado = f.pagadoMes && f.pagadoMes >= mesDe(v); // pagar un mes adelantado cubre los anteriores
      if (v >= desde && v < hasta && !pagado) res.push({ ...f, vence: v });
    }
    const [y, m] = mes.split("-").map(Number);
    mes = fechaDe(y + Math.floor(m / 12), m % 12, 1);
  }
  return res;
}

/**
 * Calcula todo el tablero.
 * s: documento del espacio · movs: movimientos · hoy: YYYY-MM-DD
 */
export function calcular(s, movs = [], hoy = hoyISO()) {
  const saldoTotal = round2(s.saldoTotal);
  const bovedaTotal = round2(Math.max(0, Number(s.ahorroBoveda) || 0));
  const porcentajeAhorro = clamp(s.porcentajeAhorro, 0, 100);

  const ciclo = s.ciclo || {};
  const fechaProximoPago = proximoPago(hoy, ciclo);
  const diasParaPago = fechaProximoPago ? diasEntre(hoy, fechaProximoPago) : null;
  const diasRestantes = calcularDiasRestantes(hoy, fechaProximoPago, ciclo.incluirHoy !== false);

  const pendientes = fijosPendientes(s.gastosFijos, hoy, fechaProximoPago);
  const sumaGastosFijosPendientes = round2(suma(pendientes, (f) => f.monto));

  // Disponible real = saldo − bóveda − fijos que vencen antes del pago
  const saldoDisponible = round2(saldoTotal - bovedaTotal - sumaGastosFijosPendientes);

  const deHoy = movs.filter((m) => m.dia === hoy);
  const gastadoHoy = round2(suma(deHoy.filter((m) => m.tipo === "gasto" && !m.ignorar && !m.fijoId), (m) => m.monto));
  // Neto de hoy: lo que mandaste a la bóveda menos lo que retiraste hoy (sin bajar de 0)
  const bovedaHoy = round2(Math.max(0, suma(deHoy.filter((m) => m.tipo === "boveda"), (m) => m.monto) - suma(deHoy.filter((m) => m.tipo === "retiro"), (m) => m.monto)));
  const usadoHoy = round2(gastadoHoy + bovedaHoy);

  // Límite de hoy: fijo durante el día (se calcula con lo que tenías al empezarlo)
  const disponibleInicioDia = saldoDisponible + usadoHoy;
  let modo = "auto";
  let limiteHoy = round2(disponibleInicioDia / diasRestantes);
  let fondoHorizonte = null;

  const lim = s.limiteManual || {};
  const hz = s.horizonte || {};
  if (lim.activo && Number(lim.monto) > 0) {
    modo = "manual";
    limiteHoy = round2(lim.monto);
  } else if (hz.activo && diasParaPago !== null && diasParaPago <= 1 && Number(hz.ingresoBase) > 0) {
    // Modo horizonte: ya casi es día de pago; reparte lo que tienes + lo que te va a llegar
    const siguiente = proximoPago(fechaProximoPago, ciclo) || sumarDias(fechaProximoPago, 15);
    const diasSiguiente = Math.max(1, diasEntre(fechaProximoPago, siguiente));
    const fijosSiguiente = suma(fijosPendientes(s.gastosFijos, fechaProximoPago, siguiente), (f) => f.monto);
    const ingresoLibre = Number(hz.ingresoBase) * (1 - porcentajeAhorro / 100);
    fondoHorizonte = round2(disponibleInicioDia + ingresoLibre - fijosSiguiente);
    limiteHoy = round2(fondoHorizonte / (diasRestantes + diasSiguiente));
    modo = "horizonte";
  }
  const restanteHoy = round2(limiteHoy - usadoHoy);

  // Proyección: si no gastas más hoy, ¿cuánto tendrás mañana?
  let limiteManana = null;
  const manana = sumarDias(hoy, 1);
  if (modo === "auto" && fechaProximoPago && diasEntre(manana, fechaProximoPago) >= 1) {
    const fijosManana = suma(fijosPendientes(s.gastosFijos, manana, fechaProximoPago), (f) => f.monto);
    const dispManana = saldoTotal - bovedaTotal - fijosManana;
    limiteManana = round2(dispManana / calcularDiasRestantes(manana, fechaProximoPago, ciclo.incluirHoy !== false));
  }

  // Resúmenes del mes
  const mes = mesDe(hoy);
  const delMes = movs.filter((m) => mesDe(m.dia) === mes);
  const ingresosMes = round2(suma(delMes.filter((m) => m.tipo === "ingreso"), (m) => m.monto));
  const gastosMes = round2(suma(delMes.filter((m) => m.tipo === "gasto"), (m) => m.monto));

  // Deudas y préstamos
  const deudas = Array.isArray(s.deudas) ? s.deudas : [];
  const deudaTotal = round2(
    suma(deudas, (d) => {
      const n = Math.max(1, Number(d.plazos) || 1);
      const pagados = (d.pagos || []).filter(Boolean).length;
      return Number(d.total) - (Number(d.total) / n) * pagados;
    })
  );
  const prestamos = Array.isArray(s.prestamos) ? s.prestamos : [];
  const meDeben = round2(suma(prestamos.filter((p) => p.tipo === "meDeben"), (p) => p.monto));
  const debo = round2(suma(prestamos.filter((p) => p.tipo === "debo"), (p) => p.monto));

  const pg = limiteHoy > 0 ? gastadoHoy / limiteHoy : gastadoHoy > 0 ? 1 : 0;
  const pb = limiteHoy > 0 ? bovedaHoy / limiteHoy : 0;

  return {
    saldoTotal, bovedaTotal, porcentajeAhorro,
    fechaProximoPago, diasParaPago, diasRestantes,
    pendientes, sumaGastosFijosPendientes, saldoDisponible,
    gastadoHoy, bovedaHoy, usadoHoy,
    modo, limiteHoy, restanteHoy, limiteManana, fondoHorizonte,
    sobranteHoy: Math.max(0, restanteHoy),
    excedidoHoy: restanteHoy < 0,
    sinDinero: saldoDisponible < 0,
    horizonteDisponible: diasParaPago !== null && diasParaPago <= 1,
    ingresosMes, gastosMes, deudaTotal, meDeben, debo, prestamoNeto: round2(meDeben - debo),
    progresoGastado: clamp(pg, 0, 1),
    progresoBoveda: clamp(pb, 0, 1 - clamp(pg, 0, 1)),
  };
}
