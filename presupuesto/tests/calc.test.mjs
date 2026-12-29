// Pruebas de las fórmulas. Ejecuta:  npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcular, calcularDiasRestantes, proximoPago, fijosPendientes, diaHabil } from "../js/calc.js";

const HOY = "2026-12-01"; // martes
const base = {
  saldoTotal: 5000,
  ahorroBoveda: 1000,
  porcentajeAhorro: 20,
  ciclo: { frecuencia: "manual", fechaManual: "2026-12-05", incluirHoy: true },
  gastosFijos: [{ id: "a", nombre: "Internet", monto: 400, dia: 3 }],
};

test("próximo pago: quincenal, personalizada, mensual y día hábil", () => {
  assert.equal(proximoPago(HOY, { frecuencia: "quincenal" }), "2026-12-15");
  assert.equal(proximoPago("2026-12-15", { frecuencia: "quincenal" }), "2026-12-31");
  // 5 y 20: el 5 de dic 2026 es sábado → lunes 7
  assert.equal(proximoPago(HOY, { frecuencia: "quincenal-custom", dia1: 5, dia2: 20 }), "2026-12-07");
  assert.equal(proximoPago(HOY, { frecuencia: "quincenal-custom", dia1: 5, dia2: 20, ajustarHabil: false }), "2026-12-05");
  // el 20 de dic 2026 es domingo → lunes 21
  assert.equal(proximoPago("2026-12-07", { frecuencia: "quincenal-custom", dia1: 5, dia2: 20 }), "2026-12-21");
  assert.equal(proximoPago("2026-12-21", { frecuencia: "quincenal-custom", dia1: 5, dia2: 20 }), "2027-01-05");
  assert.equal(proximoPago(HOY, { frecuencia: "mensual", diaMensual: 31 }), "2026-12-31");
  assert.equal(diaHabil("2026-12-06"), "2026-12-07");
});

test("días restantes: incluye hoy, mínimo 1", () => {
  assert.equal(calcularDiasRestantes(HOY, "2026-12-05", true), 4);
  assert.equal(calcularDiasRestantes(HOY, "2026-12-05", false), 3);
  assert.equal(calcularDiasRestantes(HOY, HOY, true), 1);
});

test("fijos pendientes antes del pago (y pagados por mes)", () => {
  const f = [{ id: "a", monto: 400, dia: 3 }, { id: "b", monto: 900, dia: 10 }];
  assert.deepEqual(fijosPendientes(f, HOY, "2026-12-05").map((x) => x.id), ["a"]);
  assert.equal(fijosPendientes([{ ...f[0], pagadoMes: "2026-12" }], HOY, "2026-12-05").length, 0);
  assert.equal(fijosPendientes([{ ...f[0], ignorar: true }], HOY, "2026-12-05").length, 0);
  // cruza de mes: del 28 dic al 5 ene incluye el día 3 de enero
  assert.equal(fijosPendientes(f, "2026-12-28", "2027-01-05").length, 1);
});

test("fórmulas base", () => {
  const c = calcular(base, [], HOY);
  assert.equal(c.sumaGastosFijosPendientes, 400);
  assert.equal(c.saldoDisponible, 3600); // 5000 − 1000 − 400
  assert.equal(c.diasRestantes, 4);
  assert.equal(c.limiteHoy, 900);
  assert.equal(c.restanteHoy, 900);
});

test("el límite de hoy no baja al gastar; mañana sube si gastas menos", () => {
  const movs = [{ tipo: "gasto", monto: 300, dia: HOY }];
  const c = calcular({ ...base, saldoTotal: 4700 }, movs, HOY);
  assert.equal(c.limiteHoy, 900);
  assert.equal(c.restanteHoy, 600);
  assert.equal(c.limiteManana, 1100); // (4700 − 1000 − 400) / 3
});

test("si te pasas, mañana baja", () => {
  const c = calcular({ ...base, saldoTotal: 3500 }, [{ tipo: "gasto", monto: 1500, dia: HOY }], HOY);
  assert.equal(c.restanteHoy, -600);
  assert.equal(c.limiteManana, 700);
});

test("gastos ignorados y pagos de fijos no cuentan como gastado hoy", () => {
  const movs = [
    { tipo: "gasto", monto: 200, dia: HOY, ignorar: true },
    { tipo: "gasto", monto: 400, dia: HOY, fijoId: "a" },
  ];
  const c = calcular({ ...base, saldoTotal: 4400, gastosFijos: [{ ...base.gastosFijos[0], pagadoMes: "2026-12" }] }, movs, HOY);
  assert.equal(c.gastadoHoy, 0);
  assert.equal(c.saldoDisponible, 3400);
});

test("sobrante a la bóveda deja el restante en 0", () => {
  const movs = [{ tipo: "gasto", monto: 300, dia: HOY }, { tipo: "boveda", monto: 600, dia: HOY }];
  const c = calcular({ ...base, saldoTotal: 4700, ahorroBoveda: 1600 }, movs, HOY);
  assert.equal(c.restanteHoy, 0);
  assert.equal(c.limiteManana, 900);
});

test("límite manual y modo horizonte", () => {
  const m = calcular({ ...base, limiteManual: { activo: true, monto: 500 } }, [{ tipo: "gasto", monto: 120, dia: HOY }], HOY);
  assert.equal(m.modo, "manual");
  assert.equal(m.restanteHoy, 380);
  const h = calcular(
    { ...base, gastosFijos: [], ciclo: { frecuencia: "quincenal-custom", dia1: 5, dia2: 20, ajustarHabil: false }, horizonte: { activo: true, ingresoBase: 5000 } },
    [],
    "2026-12-04"
  );
  // disponible 4000 + 5000×80% = 8000 / (1 + 15 días) = 500
  assert.equal(h.modo, "horizonte");
  assert.equal(h.limiteHoy, 500);
});

test("deudas, préstamos y resumen del mes", () => {
  const c = calcular(
    {
      ...base,
      deudas: [{ total: 1200, plazos: 12, pagos: [true, true, false] }],
      prestamos: [{ tipo: "meDeben", monto: 300 }, { tipo: "debo", monto: 500 }],
    },
    [{ tipo: "ingreso", monto: 6500, dia: HOY }, { tipo: "gasto", monto: 55, dia: HOY }, { tipo: "gasto", monto: 99, dia: "2026-11-30" }],
    HOY
  );
  assert.equal(c.deudaTotal, 1000);
  assert.equal(c.prestamoNeto, -200);
  assert.equal(c.ingresosMes, 6500);
  assert.equal(c.gastosMes, 55);
});

test("retirar el mismo día no infla el límite (bug A)", () => {
  const movs = [{ tipo: "boveda", monto: 200, dia: HOY }, { tipo: "retiro", monto: 200, dia: HOY }];
  const c = calcular(base, movs, HOY); // la bóveda queda igual que al inicio
  assert.equal(c.bovedaHoy, 0);
  assert.equal(c.limiteHoy, 900);
  assert.equal(c.restanteHoy, 900);
});

test("fijo pagado por adelantado ya no se aparta (bug C)", () => {
  const f = [{ id: "r", monto: 3000, dia: 1, pagadoMes: "2027-01" }];
  assert.equal(fijosPendientes(f, "2026-12-28", "2027-01-15").length, 0);
});

test("proyección de mañana respeta 'contar hoy' (bug D)", () => {
  const c = calcular({ ...base, ciclo: { ...base.ciclo, incluirHoy: false } }, [], HOY);
  assert.equal(c.diasRestantes, 3);
  assert.equal(c.limiteManana, 1800); // 3600 / 2 (del 3 al 4)
});
