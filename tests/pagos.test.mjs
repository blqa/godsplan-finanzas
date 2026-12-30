import { test } from "node:test";
import assert from "node:assert/strict";
import * as c from "../calc.js";

const cfg = { dias: [5, 20], ajuste: "siguiente" };

test("festivos 2027", () => {
  const f = c.festivos(2027);
  assert.ok(f.has("2027-02-01") && f.has("2027-03-15") && f.has("2027-11-15"));
});

test("cobros se recorren al siguiente día hábil", () => {
  const r = c.cobrosEntre("2026-12-01", "2027-01-31", cfg, {});
  assert.deepEqual(r.map((x) => [x.clave, x.fecha]), [
    ["2026-12-05", "2026-12-07"], // sábado -> lunes
    ["2026-12-20", "2026-12-21"], // domingo -> lunes
    ["2027-01-05", "2027-01-05"],
    ["2027-01-20", "2027-01-20"],
  ]);
});

test("cobro se adelanta si eliges 'anterior'", () => {
  const r = c.cobrosEntre("2026-12-01", "2026-12-31", { dias: [5, 20], ajuste: "anterior" });
  assert.deepEqual(r.map((x) => x.fecha), ["2026-12-04", "2026-12-18"]);
});

test("registro con fecha real mueve el cobro", () => {
  const regs = { "2026-12-05": { fecha: "2026-12-04", nomina: 100, transferencia: 50 } };
  const r = c.cobrosEntre("2026-12-01", "2026-12-31", cfg, regs);
  assert.equal(r[0].fecha, "2026-12-04");
  assert.equal(c.totalRegistro(r[0].registro), 150);
});

test("rango de varios años no se cicla", () => {
  assert.equal(c.cobrosEntre("2026-01-01", "2028-12-31", cfg).length, 72);
});

test("pendientes: el cobro de hoy y los pasados sin registrar", () => {
  const st = { inicioPreguntas: "2026-12-10", cobros: { config: cfg, registros: {} } };
  assert.deepEqual(c.cobrosPendientes(st, "2027-01-05").map((x) => x.clave), ["2026-12-20", "2027-01-05"]);
  st.cobros.registros["2026-12-20"] = { fecha: "2026-12-21", nomina: 1 };
  st.cobros.pospuestos = { "2027-01-05": "2027-01-05" };
  assert.deepEqual(c.cobrosPendientes(st, "2027-01-05"), []);
  assert.equal(c.cobrosPendientes(st, "2027-01-06").length, 1);
});

test("pagos mensual, bimestral, quincenal por nómina, con fin", () => {
  const st = {
    cobros: { config: cfg },
    pagos: [
      { id: "a", nombre: "Netflix", frecuencia: "mensual", dia: 31, monto: 46 },
      { id: "b", nombre: "Internet", frecuencia: "bimestral", dia: 5, desde: "2027-02", monto: 275 },
      { id: "c", nombre: "Fonacot", frecuencia: "quincenal", porNomina: true, monto: null, fin: "2027-02-10" },
    ],
  };
  const f = (id, a, b) => c.fechasDePago(st.pagos.find((p) => p.id === id), a, b, cfg);
  assert.deepEqual(f("a", "2027-02-01", "2027-03-31"), ["2027-02-28", "2027-03-31"]);
  assert.deepEqual(f("b", "2027-01-01", "2027-06-30"), ["2027-02-05", "2027-04-05", "2027-06-05"]);
  assert.deepEqual(f("c", "2027-01-01", "2027-03-31"), ["2027-01-05", "2027-01-20", "2027-02-05"]);
  assert.equal(c.pagosQueFaltan(st.pagos[2], cfg, "2027-01-06"), 2);
  const r = c.resumenMes(st, 2027, 1);
  assert.equal(r.total, 46 + 275);
  assert.equal(r.sinMonto, 0); // lo de nómina ya viene descontado
});

test("importar cobros desde CSV", async () => {
  const { leerCobrosCSV } = await import("../calc.js");
  const cfg = { dias: [5, 20], ajuste: "siguiente" };
  const csv = "periodo_inicio,periodo_fin,fecha_pago,neto,nota\n2026-01-01,2026-01-15,2026-01-20,1000.50,\n2026-01-16,2026-01-31,,\"1,200\",x\nmal,,,,\n";
  const { registros, malos } = leerCobrosCSV(csv, cfg);
  assert.equal(registros["2026-01-20"].nomina, 1000.5);
  assert.equal(registros["2026-02-05"].nomina, 1200);
  assert.deepEqual(malos, [4]);
});

test("gasto diario se junta por quincena", () => {
  const p = { id: "t", nombre: "Transporte", tipo: "otro", frecuencia: "diario", monto: 24, diasSemana: [1, 2, 3, 4, 5, 6] };
  const state = { pagos: [p], estados: {}, cobros: { config: cfg, registros: {} } };
  const xs = c.pagosEntre(state, "2027-01-01", "2027-01-31");
  assert.deepEqual(xs.map((x) => x.fecha), ["2027-01-05", "2027-01-20"]);
  assert.equal(xs[0].dias, 13);
  assert.equal(xs[0].monto, 312);
});

test("pago quincenal en días de cobro se recorre y no se marca solo", () => {
  const p = { id: "c", nombre: "Préstamo", tipo: "deuda", frecuencia: "quincenal", alCobro: true, monto: 100, inicio: "2027-01-05", fin: "2027-05-05" };
  const state = { pagos: [p], estados: {}, cobros: { config: cfg, registros: {} } };
  const xs = c.pagosEntre(state, "2027-01-01", "2027-06-30");
  assert.deepEqual(xs.map((x) => x.fecha), ["2027-01-05", "2027-01-20", "2027-02-05", "2027-02-22", "2027-03-05", "2027-03-22", "2027-04-05", "2027-04-20", "2027-05-05"]);
  assert.equal(xs.every((x) => !x.pagado), true);
});

test("leer lista de pagos para agregar", () => {
  const xs = c.leerPagosJSON(JSON.stringify({ tipo: "gp-pagos", pagos: [{ nombre: "X", tipo: "raro", frecuencia: "mensual", dia: 3, otro: 1 }, { nombre: "", frecuencia: "mensual" }] }));
  assert.equal(xs.length, 1);
  assert.equal(xs[0].tipo, "otro");
  assert.equal(xs[0].otro, undefined);
});

test("avance de una deuda y resumen sin doble descuento de nómina", () => {
  const p = { id: "d", nombre: "Préstamo", tipo: "deuda", frecuencia: "quincenal", porNomina: true, monto: 100, total: 1000, inicio: "2027-01-01", fin: "2027-03-31" };
  const state = { pagos: [p], estados: {}, cobros: { config: cfg, registros: {} } };
  const a = c.avanceDeuda(state, p, "2027-01-10");
  assert.equal(a.pagosQueFaltan, 5);
  assert.equal(a.falta, 500);
  assert.equal(a.pagado, 500);
  const r = c.resumenMes(state, 2027, 0);
  assert.equal(r.nomina, 200);
  assert.equal(r.total, 0);
});
