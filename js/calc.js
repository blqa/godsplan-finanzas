// =============================================================
//  Lógica financiera pura (sin Firebase ni DOM) — fácil de probar
// =============================================================

const DIA_MS = 86_400_000;

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));
const suma = (arr, fn) => arr.reduce((acc, x) => acc + (Number(fn(x)) || 0), 0);

/** Fecha local en formato YYYY-MM-DD (no UTC, para que "hoy" sea tu hoy). */
export function hoyISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const da = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${da}`;
}

function aUTC(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

/** Días calendario entre dos fechas YYYY-MM-DD (b - a). */
export function diasEntre(a, b) {
  return Math.round((aUTC(b) - aUTC(a)) / DIA_MS);
}

export function sumarDias(iso, n) {
  const t = new Date(aUTC(iso) + n * DIA_MS);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}

/**
 * Días que tu dinero tiene que durar.
 * Ej.: hoy 1 dic, pago 5 dic → con "incluir hoy" cuentan 1, 2, 3 y 4 = 4 días.
 * Sin "incluir hoy" el reparto empieza mañana → 3 días.
 * Nunca menos de 1 (evita dividir entre 0 o entre negativos).
 */
export function calcularDiasRestantes(hoy, fechaProximoPago, incluirHoy = true) {
  if (!fechaProximoPago) return 1;
  const diff = diasEntre(hoy, fechaProximoPago);
  const dias = incluirHoy ? diff : diff - 1;
  return Math.max(1, dias);
}

/**
 * Calcula todo el tablero.
 * @param {object} s  estado del ciclo (documento de Firestore)
 * @param {Array}  movimientos  historial (gastos, bóveda, etc.)
 * @param {string} hoy  YYYY-MM-DD
 */
export function calcular(s, movimientos = [], hoy = hoyISO()) {
  const saldoTotal = Number(s.saldoTotal) || 0;
  const porcentajeAhorro = clamp(s.porcentajeAhorro, 0, 100);
  const saldoBase = Math.max(0, Number(s.saldoBase) || 0); // saldo al iniciar el ciclo
  const ahorroExtraAcumulado = Math.max(0, Number(s.ahorroExtraAcumulado) || 0);

  // Bóveda oculta
  const ahorroPorcentajeMonto = round2(saldoBase * (porcentajeAhorro / 100));
  const bovedaTotal = round2(ahorroPorcentajeMonto + ahorroExtraAcumulado);

  // Gastos fijos que aún no pagas
  const fijos = Array.isArray(s.gastosFijos) ? s.gastosFijos : [];
  const sumaGastosFijosPendientes = round2(suma(fijos.filter((f) => !f.pagado), (f) => f.monto));

  // Saldo disponible real
  const saldoDisponible = round2(saldoTotal - bovedaTotal - sumaGastosFijosPendientes);

  // Días restantes
  const diasRestantes = calcularDiasRestantes(hoy, s.fechaProximoPago, s.incluirHoy !== false);
  const diasParaPago = s.fechaProximoPago ? diasEntre(hoy, s.fechaProximoPago) : null;

  // Lo que ya usaste hoy (gastos + lo que mandaste a la bóveda hoy)
  const deHoy = movimientos.filter((m) => m.dia === hoy);
  const gastadoHoy = round2(suma(deHoy.filter((m) => m.tipo === "gasto"), (m) => m.monto));
  const bovedaHoy = round2(suma(deHoy.filter((m) => m.tipo === "boveda"), (m) => m.monto));
  const usadoHoy = round2(gastadoHoy + bovedaHoy);

  // Límite de hoy: se calcula con el disponible que tenías AL EMPEZAR el día,
  // así no "baja" cada vez que registras un gasto durante el día.
  const disponibleInicioDia = saldoDisponible + usadoHoy;
  const limiteHoy = round2(disponibleInicioDia / diasRestantes);
  const restanteHoy = round2(limiteHoy - usadoHoy);

  // Proyección: si no gastas nada más hoy, ¿cuánto tendrás por día mañana?
  const manana = sumarDias(hoy, 1);
  let limiteManana = null;
  if (s.fechaProximoPago && diasEntre(manana, s.fechaProximoPago) >= 1) {
    const diasManana = calcularDiasRestantes(manana, s.fechaProximoPago, true);
    limiteManana = round2(saldoDisponible / diasManana);
  }

  const progresoGastado = limiteHoy > 0 ? gastadoHoy / limiteHoy : gastadoHoy > 0 ? 1 : 0;
  const progresoBoveda = limiteHoy > 0 ? bovedaHoy / limiteHoy : 0;

  return {
    saldoTotal: round2(saldoTotal),
    saldoBase,
    porcentajeAhorro,
    ahorroPorcentajeMonto,
    ahorroExtraAcumulado: round2(ahorroExtraAcumulado),
    bovedaTotal,
    sumaGastosFijosPendientes,
    saldoDisponible,
    diasRestantes,
    diasParaPago,
    gastadoHoy,
    bovedaHoy,
    usadoHoy,
    limiteHoy,
    restanteHoy,
    limiteManana,
    sobranteHoy: Math.max(0, restanteHoy),
    excedidoHoy: restanteHoy < 0,
    sinDinero: saldoDisponible < 0,
    pagoVencido: diasParaPago !== null && diasParaPago <= 0,
    progresoGastado: clamp(progresoGastado, 0, 1),
    progresoBoveda: clamp(progresoBoveda, 0, 1 - clamp(progresoGastado, 0, 1)),
  };
}
