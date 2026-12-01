// Pruebas de las fórmulas. Ejecuta:  node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { calcular, calcularDiasRestantes } from "../js/calc.js";

const base = {
  saldoTotal: 5000,
  saldoBase: 5000,
  fechaProximoPago: "2026-12-05",
  incluirHoy: true,
  porcentajeAhorro: 20,
  ahorroExtraAcumulado: 0,
  gastosFijos: [{ id: "a", nombre: "Internet", monto: 400, pagado: false }],
};
const HOY = "2026-12-01";

test("días restantes: incluye hoy, mínimo 1", () => {
  assert.equal(calcularDiasRestantes(HOY, "2026-12-05", true), 4);
  assert.equal(calcularDiasRestantes(HOY, "2026-12-05", false), 3);
  assert.equal(calcularDiasRestantes(HOY, "2026-12-01", true), 1);
  assert.equal(calcularDiasRestantes(HOY, "2026-11-20", true), 1);
  assert.equal(calcularDiasRestantes(HOY, "", true), 1);
});

test("fórmulas base", () => {
  const c = calcular(base, [], HOY);
  assert.equal(c.ahorroPorcentajeMonto, 1000); // 5000 * 20%
  assert.equal(c.bovedaTotal, 1000);
  assert.equal(c.sumaGastosFijosPendientes, 400);
  assert.equal(c.saldoDisponible, 3600); // 5000 - 1000 - 400
  assert.equal(c.diasRestantes, 4);
  assert.equal(c.limiteHoy, 900); // 3600 / 4
  assert.equal(c.restanteHoy, 900);
});

test("el límite de hoy no baja al registrar gastos durante el día", () => {
  const movs = [{ tipo: "gasto", monto: 300, dia: HOY }];
  const c = calcular({ ...base, saldoTotal: 4700 }, movs, HOY);
  assert.equal(c.limiteHoy, 900);
  assert.equal(c.gastadoHoy, 300);
  assert.equal(c.restanteHoy, 600);
  // mañana: (3300) / 3 = 1100 → sube porque gastaste menos
  assert.equal(c.limiteManana, 1100);
});

test("si te pasas, el límite de mañana baja", () => {
  const movs = [{ tipo: "gasto", monto: 1500, dia: HOY }];
  const c = calcular({ ...base, saldoTotal: 3500 }, movs, HOY);
  assert.equal(c.restanteHoy, -600);
  assert.equal(c.excedidoHoy, true);
  assert.equal(c.limiteManana, 700); // 2100 / 3
});

test("mandar sobrante a la bóveda deja el restante en 0 y no sube mañana", () => {
  const movs = [
    { tipo: "gasto", monto: 300, dia: HOY },
    { tipo: "boveda", monto: 600, dia: HOY },
  ];
  const c = calcular({ ...base, saldoTotal: 4700, ahorroExtraAcumulado: 600 }, movs, HOY);
  assert.equal(c.bovedaTotal, 1600);
  assert.equal(c.limiteHoy, 900);
  assert.equal(c.restanteHoy, 0);
  assert.equal(c.limiteManana, 900);
});

test("gastos de otros días no cuentan como de hoy", () => {
  const movs = [{ tipo: "gasto", monto: 999, dia: "2026-11-30" }];
  assert.equal(calcular(base, movs, HOY).gastadoHoy, 0);
});

test("fijos pagados ya no se apartan", () => {
  const c = calcular({ ...base, saldoTotal: 4600, gastosFijos: [{ ...base.gastosFijos[0], pagado: true }] }, [], HOY);
  assert.equal(c.saldoDisponible, 3600);
});

test("día de pago: sin proyección y aviso", () => {
  const c = calcular({ ...base, fechaProximoPago: HOY }, [], HOY);
  assert.equal(c.pagoVencido, true);
  assert.equal(c.diasRestantes, 1);
  assert.equal(c.limiteManana, null);
});
