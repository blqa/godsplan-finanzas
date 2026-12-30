// =============================================================
//  Pagos · calendario de pagos y días de cobro
//  Pantalla y eventos. Los cálculos de fechas están en calc.js
//  y la cuenta / nube en nube.js.
// =============================================================
import * as C from "./calc.js?v=20261230g";
import { logoHTML } from "./logos.js?v=20261230g";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (v) => (v === "" || v == null || isNaN(+v) ? null : Math.round(+v * 100) / 100);
const nuevoId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const MESES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const fLarga = (s) => { const d = C.fecha(s); return `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`; };
const fCorta = (s) => { const d = C.fecha(s); return `${d.getDate()} ${MESES_C[d.getMonth()]}`; };
const fCortaA = (s) => { const d = C.fecha(s); return `${d.getDate()} ${MESES_C[d.getMonth()]} ${d.getFullYear()}`; };
const angosto = () => matchMedia("(max-width: 639px)").matches;
const corto = (n) => (n >= (angosto() ? 1000 : 10000) ? "$" + (n / 1000).toFixed(n >= 100000 ? 0 : 1).replace(".0", "") + "k" : C.dinero(Math.round(n)));

// ---------------- Estado ----------------
let nube = null; // módulo nube.js (se carga solo si usas cuenta)
let modo = null; // "nube" | "local"
let uid = null;
let usuario = "";
let unsub = null;
let state = nuevoEstado();
let vista = (() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; })();
let yaPregunte = false;
const saltadosSesion = new Set(); // cobros que cerraste sin contestar (solo por esta vez)

function nuevoEstado() {
  return {
    version: 1,
    pagos: [],
    estados: {},
    cobros: { config: { dias: [5, 20], ajuste: "siguiente" }, registros: {}, omitidos: {}, pospuestos: {} },
    inicioPreguntas: C.sumarDias(C.hoyISO(), -16),
    actualizado: 0,
  };
}
function normalizar(s) {
  const b = nuevoEstado();
  if (!s || typeof s !== "object") return b;
  return {
    ...b,
    ...s,
    pagos: Array.isArray(s.pagos) ? s.pagos : [],
    estados: s.estados || {},
    cobros: {
      config: { ...b.cobros.config, ...(s.cobros?.config || {}) },
      registros: s.cobros?.registros || {},
      omitidos: s.cobros?.omitidos || {},
      pospuestos: s.cobros?.pospuestos || {},
    },
    inicioPreguntas: s.inicioPreguntas || b.inicioPreguntas,
  };
}
const claveLS = (id) => `gp-pagos:${id || "local"}`;
const leerLS = (id) => { try { const t = localStorage.getItem(claveLS(id)); return t ? normalizar(JSON.parse(t)) : null; } catch { return null; } };
const tieneDatos = (s) => s && (s.pagos.length || Object.keys(s.cobros.registros).length);

function guardar(msg) {
  state.actualizado = Date.now();
  try { localStorage.setItem(claveLS(modo === "nube" ? uid : null), JSON.stringify(state)); } catch {}
  render();
  if (msg) aviso(msg);
  if (modo === "nube" && nube) {
    estadoNube("Guardando…");
    nube.guardar(uid, JSON.parse(JSON.stringify(state)))
      .then(() => estadoNube("☁︎ Guardado en tu cuenta"))
      .catch((e) => estadoNube("⚠︎ " + nube.mensajeError(e) + " Quedó en este dispositivo.", true));
  }
}
function estadoNube(t, mal = false) {
  const n = $("#nube");
  n.textContent = t;
  n.classList.toggle("mal", mal);
}
let tAviso;
function aviso(t) {
  const a = $("#aviso");
  a.textContent = t;
  a.hidden = false;
  clearTimeout(tAviso);
  tAviso = setTimeout(() => (a.hidden = true), 2600);
}

// ---------------- Inicio y cuenta ----------------
async function iniciar() {
  if (localStorage.getItem("gp-pagos:modo") === "local") return entrarLocal();
  try {
    nube = await import("./nube.js?v=20261230g");
  } catch (e) {
    mostrarEntrar("No pude conectar con tu cuenta (¿sin internet?). Puedes usarla sin cuenta mientras tanto.");
    return;
  }
  nube.alCambiarSesion((user) => {
    if (user) entrarNube(user);
    else if (modo !== "local") mostrarEntrar();
  });
}

function mostrarEntrar(err = "") {
  $("#v-app").hidden = true;
  $("#v-entrar").hidden = false;
  $("#e-entrar").textContent = err;
  // Rayitas de abajo: una por día del mes; las altas son tus días de cobro
  const hoy = new Date().getDate();
  const dias = state.cobros?.config?.dias || [5, 20];
  $("#regla").innerHTML = Array.from({ length: 31 }, (_, i) => {
    const d = i + 1;
    return `<i style="--n:${i}" class="${dias.includes(d) ? "cobro" : d > hoy ? "fin" : ""}"></i>`;
  }).join("");
  $("#regla-eje").innerHTML = Array.from({ length: 31 }, (_, i) => `<span>${[1, 5, 10, 15, 20, 25, 31].includes(i + 1) ? i + 1 : ""}</span>`).join("");
}
function mostrarApp() {
  $("#v-entrar").hidden = true;
  $("#v-app").hidden = false;
  render();
}

function entrarLocal() {
  modo = "local";
  uid = null;
  usuario = "";
  state = leerLS(null) || nuevoEstado();
  localStorage.setItem("gp-pagos:modo", "local");
  estadoNube("Solo en este dispositivo");
  mostrarApp();
  preguntarCobros();
}

function entrarNube(user) {
  if (modo === "nube" && uid === user.uid) return;
  modo = "nube";
  uid = user.uid;
  usuario = nube.nombreDe(user);
  localStorage.removeItem("gp-pagos:modo");
  state = leerLS(uid) || nuevoEstado();
  estadoNube("Cargando tu cuenta…");
  mostrarApp();
  let primera = true;
  unsub?.();
  unsub = nube.escuchar(
    uid,
    (datos, meta) => {
      // Si aún no contesta el servidor y la copia local no tiene nada, espera: no sobrescribas tu cuenta.
      if (!datos && meta.fromCache) { estadoNube(navigator.onLine ? "Conectando con tu cuenta…" : "Sin internet: se guarda al volver"); return; }
      if (datos) {
        const d = normalizar(datos);
        if (d.actualizado >= (state.actualizado || 0)) {
          state = d;
          try { localStorage.setItem(claveLS(uid), JSON.stringify(state)); } catch {}
          render();
        }
        if (meta.hasPendingWrites) estadoNube("Guardando…");
        else if (!meta.fromCache) estadoNube("☁︎ Guardado en tu cuenta");
        else estadoNube(navigator.onLine ? "Conectando con tu cuenta…" : "Sin internet: se guarda al volver");
      } else if (primera) {
        // Primera vez con esta cuenta: sube lo que tengas en este dispositivo
        const local = leerLS(null);
        if (!tieneDatos(state) && tieneDatos(local)) state = local;
        guardar();
      }
      if (primera) { primera = false; preguntarCobros(); }
    },
    (e) => {
      estadoNube("⚠︎ " + nube.mensajeError(e), true);
      if (primera) { primera = false; preguntarCobros(); }
    }
  );
}

$("#f-entrar").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const modoBtn = ev.submitter?.dataset.modo || "entrar";
  const f = ev.target;
  const u = f.usuario.value.trim();
  const p = f.pass.value;
  $("#e-entrar").textContent = "";
  if (!nube) {
    try { nube = await import("./nube.js?v=20261230g"); } catch { $("#e-entrar").textContent = "No hay conexión con tu cuenta. Revisa tu internet."; return; }
    nube.alCambiarSesion((user) => user && entrarNube(user));
  }
  if (!/^[a-z0-9._-]{2,30}$/i.test(nube.limpiarUsuario(u))) { $("#e-entrar").textContent = "Usa solo letras, números, punto o guion."; return; }
  $$("button", f).forEach((b) => (b.disabled = true));
  try {
    if (modoBtn === "crear") await nube.registrar(u, p);
    else await nube.entrar(u, p);
    f.pass.value = "";
  } catch (e) {
    $("#e-entrar").textContent = nube.mensajeError(e);
  } finally {
    $$("button", f).forEach((b) => (b.disabled = false));
  }
});
$("#b-local").addEventListener("click", entrarLocal);
$("#b-salir").addEventListener("click", async () => {
  unsub?.();
  unsub = null;
  if (modo === "nube" && nube) await nube.salir();
  localStorage.removeItem("gp-pagos:modo");
  modo = null;
  uid = null;
  yaPregunte = false;
  if (!nube) { try { nube = await import("./nube.js?v=20261230g"); nube.alCambiarSesion((u) => u && entrarNube(u)); } catch {} }
  mostrarEntrar();
});

// ---------------- Pestañas y mes ----------------
let tab = "cal";
$$(".tabs button[data-tab]").forEach((b) =>
  b.addEventListener("click", () => {
    tab = b.dataset.tab;
    $$(".tabs button[data-tab]").forEach((x) => x.classList.toggle("activo", x === b));
    $$(".tab").forEach((s) => (s.hidden = s.id !== "tab-" + tab));
    $("#mesnav").hidden = tab !== "cal";
    $("#b-nuevo").hidden = !(tab === "cal" || tab === "pagos");
    render();
    scrollTo(0, 0);
  })
);
function moverMes(n) {
  const i = vista.y * 12 + vista.m + n;
  vista = { y: Math.floor(i / 12), m: i % 12 };
  render();
}
$("#b-ant").addEventListener("click", () => moverMes(-1));
$("#b-sig").addEventListener("click", () => moverMes(1));
$("#b-hoy").addEventListener("click", () => { const d = new Date(); vista = { y: d.getFullYear(), m: d.getMonth() }; render(); });
let toque = null;
$("#cal").addEventListener("touchstart", (e) => (toque = e.touches[0].clientX), { passive: true });
$("#cal").addEventListener("touchend", (e) => {
  if (toque == null) return;
  const dx = e.changedTouches[0].clientX - toque;
  toque = null;
  if (Math.abs(dx) > 60) moverMes(dx < 0 ? 1 : -1);
});

// ---------------- Pintar ----------------
function render() {
  if ($("#v-app").hidden) return;
  if (tab === "cal") renderCal();
  if (tab === "pagos") renderPagos();
  if (tab === "cobros") renderCobros();
  if (tab === "ajustes") renderAjustes();
}

const colorTipo = (t) => (C.TIPOS[t] || C.TIPOS.otro).color;
const LETRAS = ["D", "L", "M", "M", "J", "V", "S"];
function textoDias(ds) {
  const orden = [...ds].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const k = orden.join("");
  if (k === "123456") return "de lunes a sábado";
  if (k === "12345") return "de lunes a viernes";
  if (k === "1234560") return "toda la semana";
  return "(" + orden.map((d) => LETRAS[d]).join(" ") + ")";
}
function describir(p) {
  const f = C.FRECUENCIAS[p.frecuencia] || "";
  if (p.frecuencia === "mensual") return `${f}, día ${p.dia}`;
  if (p.frecuencia === "bimestral") return `${f}, día ${p.dia}` + (p.desde ? `, desde ${MESES_C[+p.desde.slice(5) - 1]} ${p.desde.slice(0, 4)}` : "");
  if (p.frecuencia === "quincenal") return p.porNomina ? `${f}, por nómina` : p.alCobro ? `${f}, en tus días de cobro` : `${f}, días ${p.dia} y ${p.dia2}`;
  if (p.frecuencia === "anual" && p.fecha) return `${f}, ${fCorta(p.fecha)}`;
  if (p.frecuencia === "unavez" && p.fecha) return `${f}, ${fCortaA(p.fecha)}`;
  if (p.frecuencia === "diario") return `Cada día ${textoDias(C.diasDeSemana(p))}${p.monto != null && p.monto !== "" ? `, ${C.dinero(+p.monto)} al día` : ""}, junto por quincena`;
  if (p.frecuencia === "semanal" && (p.inicio || p.fecha)) return `${f}, los ${DIAS[C.fecha(p.inicio || p.fecha).getDay()]}`;
  return f;
}

function renderCal() {
  const { y, m } = vista;
  $("#t-mes").textContent = `${MESES[m]} ${y}`;
  const hoy = C.hoyISO();
  const r = C.resumenMes(state, y, m);
  const queda = r.cobrado - r.pagado;
  const cobroNota = r.cobrosSinRegistrar ? `${r.cobrosSinRegistrar} cobro${r.cobrosSinRegistrar > 1 ? "s" : ""} por anotar` : r.cobrosPorVenir ? `${r.cobrosPorVenir} cobro${r.cobrosPorVenir > 1 ? "s" : ""} por venir` : "lo que cobraste este mes";
  const final = queda - r.pendiente;
  const base = Math.max(r.cobrado, r.pagado + r.pendiente, 1);
  const pPag = Math.min(100, (r.pagado / base) * 100);
  const pPen = Math.min(100 - pPag, (r.pendiente / base) * 100);
  const sin = (n) => C.dinero(Math.round(n));
  $("#resumen").innerHTML = `
    <div class="hero">
      <div class="hero__top"><small>Te queda en ${MESES[m]}</small>${r.nomina ? `<span class="hero__chip">ya sin ${sin(r.nomina)} de nómina</span>` : ""}</div>
      <b class="hero__monto">${C.dinero(queda)}</b>
      <span class="hero__barra" role="img" aria-label="De lo que te cayó, ${Math.round(pPag)}% ya lo pagaste y ${Math.round(pPen)}% falta por pagar"><i class="pag" style="width:${pPag}%"></i><i class="pen" style="width:${pPen}%"></i></span>
      <span class="hero__ley"><span><i class="pag"></i>Pagado</span><span><i class="pen"></i>Por pagar</span><span class="hero__final">Al final: <b>${C.dinero(final)}</b></span></span>
      <div class="hero__stats">
        <div><small>Te cayó</small><b>${sin(r.cobrado)}</b></div>
        <div><small>Ya pagaste</small><b>${sin(r.pagado)}</b></div>
        <div><small>Falta pagar</small><b>${sin(r.pendiente)}</b>${r.sinMonto ? `<em>+${r.sinMonto} sin monto</em>` : ""}</div>
      </div>
      ${r.cobrosSinRegistrar ? `<p class="hero__nota">${cobroNota}</p>` : ""}
    </div>
    <div class="dato verde"><small>Te cayó</small><b>${C.dinero(r.cobrado)}</b><em>${cobroNota}${r.nomina ? ` · ya sin ${C.dinero(r.nomina)} que te descuentan de nómina` : ""}</em></div>
    <div class="dato"><small>Ya pagaste</small><b>${C.dinero(r.pagado)}</b><em>lo que marcaste con "Ya lo pagué"</em></div>
    <div class="dato azul"><small>Te queda</small><b>${C.dinero(queda)}</b><em>te cayó menos lo que ya pagaste</em></div>
    <div class="dato rojo"><small>Falta pagar</small><b>${C.dinero(r.pendiente)}</b><em>${r.sinMonto ? `+ ${r.sinMonto} sin monto · ` : ""}al final te quedaría ${C.dinero(queda - r.pendiente)}</em></div>
    <button class="btn-estado" id="b-estado"><i class="ph-bold ph-file-text"></i>Estado de cuenta de ${MESES[m]}<i class="ph-bold ph-caret-right"></i></button>`;
  $("#b-estado").addEventListener("click", () => estadoDeCuenta(y, m));

  // Rejilla: empieza en lunes
  const primero = new Date(y, m, 1);
  const offset = (primero.getDay() + 6) % 7;
  const inicio = C.sumarDias(C.iso(primero), -offset);
  const celdas = Math.ceil((offset + C.diasDelMes(y, m)) / 7) * 7;
  const fin = C.sumarDias(inicio, celdas - 1);
  const porDia = {};
  for (const x of C.pagosEntre(state, inicio, fin)) (porDia[x.fecha] ||= []).push(x);
  const cobros = {};
  for (const c of C.cobrosEntre(inicio, fin, state.cobros.config, state.cobros.registros)) cobros[c.fecha] = c;

  let h = ["L", "M", "M", "J", "V", "S", "D"].map((d) => `<div class="cal__dow">${d}</div>`).join("");
  for (let i = 0; i < celdas; i++) {
    const f = C.sumarDias(inicio, i);
    const d = C.fecha(f);
    const items = porDia[f] || [];
    const cob = cobros[f];
    const suma = items.reduce((s, x) => s + (x.monto || 0), 0);
    const cls = ["dia"];
    if (d.getMonth() !== m) cls.push("dia--fuera");
    if (f === hoy) cls.push("dia--hoy");
    if (cob) cls.push("dia--cobro");
    let cobTxt = "";
    if (cob) {
      const t = C.totalRegistro(cob.registro);
      const omit = !cob.registro && state.cobros.omitidos[cob.clave];
      const falta = !cob.registro && !omit && f <= hoy;
      cobTxt = cob.registro ? `<span class="dia__cobro">+${corto(t)}</span>` : `<span class="dia__cobro ${falta ? "falta" : ""}">${omit ? "Sin cobro" : falta ? "Anotar" : "Cobro"}</span>`;
    }
    const puntos = items.slice(0, 6).map((x) => `<i class="punto ${x.pagado ? "hecho" : ""}" style="--c:${colorTipo(x.pago.tipo)}"></i>`).join("");
    const etiqueta = `${fLarga(f)}${cob ? ", día de cobro" : ""}${items.length ? `, ${items.length} pago${items.length > 1 ? "s" : ""}` : ""}`;
    const nombres = items.slice(0, 3).map((x) => `<em class="${x.pagado ? "hecho" : ""}" style="--c:${colorTipo(x.pago.tipo)}">${logoHTML(x.pago, "logo--mini")}${esc(x.pago.nombre)}</em>`).join("") + (items.length > 3 ? `<em class="mas">+${items.length - 3} más</em>` : "");
    h += `<button class="${cls.join(" ")}" data-f="${f}" aria-label="${etiqueta}">
      <span class="dia__n">${d.getDate()}</span>
      ${items.length ? `<span class="puntos">${puntos}</span><span class="dia__lista" aria-hidden="true">${nombres}</span>` : ""}
      ${suma && !cob ? `<span class="dia__monto">${corto(suma)}</span>` : ""}
      ${cobTxt}
    </button>`;
  }
  $("#cal").innerHTML = h;
  $$("#cal .dia").forEach((b) => b.addEventListener("click", () => abrirDia(b.dataset.f)));

  $("#leyenda").innerHTML =
    Object.values(C.TIPOS).map((t) => `<span><i class="punto" style="--c:${t.color}"></i>${t.nombre}</span>`).join("") +
    `<span><i class="punto" style="--c:var(--ok)"></i>Día de cobro</span>`;

  // Lo que viene en el mes (desde hoy si es el mes actual)
  const desde = y === new Date().getFullYear() && m === new Date().getMonth() ? hoy : `${y}-${C.pad(m + 1)}-01`;
  const filas = [
    ...r.cobros.filter((c) => c.fecha >= desde || (!c.registro && !state.cobros.omitidos[c.clave])).map((c) => ({ f: c.fecha, cobro: c })),
    ...r.pagos.filter((x) => x.fecha >= desde || !x.pagado).map((x) => ({ f: x.fecha, x })),
  ].sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : a.cobro ? -1 : 1));
  $("#proximos").innerHTML = filas.length
    ? filas.map((o) => (o.cobro ? filaCobro(o.cobro) : filaPago(o.x))).join("")
    : `<li class="vacio">${state.pagos.length ? "Nada pendiente en lo que queda del mes." : "Todavía no tienes pagos. Toca el botón de agregar para poner el primero."}</li>`;
  $$("#proximos [data-f]").forEach((b) => b.addEventListener("click", () => abrirDia(b.dataset.f)));
  $$("#proximos [data-pagar]").forEach((b) => b.addEventListener("click", () => marcarPagado(b.dataset.pagar)));
}

/** Marca o desmarca un pago de una fecha como pagado. */
function marcarPagado(k) {
  const e = { ...(state.estados[k] || {}) };
  e.pagado = !e.pagado;
  if (!e.pagado && e.monto == null) delete state.estados[k];
  else state.estados[k] = e;
  guardar(e.pagado ? "Listo, lo marqué como pagado" : "Lo regresé a pendiente");
}
function botonPagado(x, k, f) {
  const auto = x.pago.porNomina && f <= C.hoyISO();
  if (auto) return `<span class="pagado pagado--auto"><i class="ph-bold ph-check"></i>Descontado</span>`;
  return `<button class="pagado ${x.pagado ? "si" : ""}" data-pagar="${k}" aria-pressed="${x.pagado}"><i class="ph-bold ${x.pagado ? "ph-check-circle" : "ph-circle"}"></i>${x.pagado ? "Pagado" : "Ya lo pagué"}</button>`;
}

function filaPago(x) {
  const k = C.claveEstado(x.pago.id, x.fecha);
  return `<li class="conpago"><button class="fila ${x.pagado ? "hecho" : ""}" data-f="${x.fecha}" style="--c:${colorTipo(x.pago.tipo)}">
    ${logoHTML(x.pago)}
    <span class="fila__txt"><b>${esc(x.pago.nombre)}</b><small>${fLarga(x.fecha)}${x.pago.porNomina ? " · por nómina" : ""}${x.dias != null ? ` · ${x.dias} días esta quincena` : ""}</small></span>
    <span class="fila__monto">${x.monto != null ? C.dinero(x.monto) : "<small>sin monto</small>"}</span>
  </button>${botonPagado(x, k, x.fecha)}</li>`;
}
function filaCobro(c, abrirCobro = false) {
  const t = C.totalRegistro(c.registro);
  const omitido = !c.registro && !!state.cobros.omitidos[c.clave];
  const falta = !c.registro && !omitido && c.fecha <= C.hoyISO();
  const detalle = omitido ? "No hubo cobro" : c.registro
    ? [c.registro.nomina ? `nómina ${C.dinero(+c.registro.nomina)}` : "", c.registro.transferencia ? `transferencia ${C.dinero(+c.registro.transferencia)}` : "", c.registro.otros ? `otros ${C.dinero(+c.registro.otros)}` : ""].filter(Boolean).join(" · ")
    : falta ? "Toca para anotar cuánto te cayó" : "Cobro esperado";
  return `<li><button class="fila fila--cobro ${falta ? "fila--falta" : ""}" ${abrirCobro ? `data-clave="${c.clave}"` : `data-f="${c.fecha}"`} style="--c:var(--ok)">
    <i class="fila__marca"></i>
    <span class="fila__txt"><b>Cobro · ${fLarga(c.fecha)}</b><small>${esc(detalle)}</small></span>
    <span class="fila__monto">${c.registro ? "+" + C.dinero(t) : omitido ? "—" : falta ? "¿?" : "<small>próximo</small>"}</span>
  </button></li>`;
}

function estadoDeCuenta(y, m) {
  const desde = C.iso(new Date(y, m, 1));
  const hasta = C.iso(new Date(y, m + 1, 0));
  const r = C.resumenMes(state, y, m);
  const queda = r.cobrado - r.pagado;
  const hoy = C.hoyISO();
  const cobros = C.cobrosEntre(desde, hasta, state.cobros.config, state.cobros.registros);
  const pagos = C.pagosEntre(state, desde, hasta);
  const fila = (a, b, c, d = "") => `<tr${d ? ` class="${d}"` : ""}><td>${a}</td><td>${b}</td><td class="num">${c}</td></tr>`;
  const fc = (f) => fCortaA(f);
  const tCob = cobros.map((c) => fila(fc(c.fecha), c.registro ? "Cobro" : c.fecha <= hoy ? "Cobro (sin anotar)" : "Cobro esperado", c.registro ? C.dinero(C.totalRegistro(c.registro)) : "—")).join("");
  const est = (x) => (x.pago.porNomina ? "Por nómina" : x.pagado ? "Pagado" : x.fecha < hoy ? "Sin marcar" : "Pendiente");
  const tPag = pagos.map((x) => `<tr class="${x.pagado ? "si" : ""}"><td>${fc(x.fecha)}</td><td>${esc(x.pago.nombre)}${x.dias ? ` <small>(${x.dias} días)</small>` : ""}</td><td>${est(x)}</td><td class="num">${x.monto == null ? "sin monto" : C.dinero(x.monto)}</td></tr>`).join("");
  const deudas = state.pagos.filter((p) => p.tipo === "deuda" && (p.fin || p.total)).map((p) => {
    const a = C.avanceDeuda(state, p, hoy);
    return `<tr><td>${esc(p.nombre)}</td><td class="num">${a.avance != null ? Math.round(a.avance * 100) + "%" : "—"}</td><td class="num">${C.dinero(a.falta)}</td><td>${a.ultimo && !a.sinFin ? fc(a.ultimo) : "—"}</td></tr>`;
  }).join("");
  const ahora = new Date();
  let el = $("#estado");
  if (!el) { el = document.createElement("div"); el.id = "estado"; el.className = "estado"; document.body.append(el); }
  el.innerHTML = `
    <div class="estado__acciones"><button class="btn btn--pri" id="e-pdf"><i class="ph-bold ph-download-simple"></i>Guardar PDF</button><button class="btn" id="e-cerrar">Cerrar</button></div>
    <article class="estado__hoja">
      <header class="estado__cab"><span class="rayas" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><div><h1>Estado de cuenta</h1><p>${MESES[m]} ${y} · del 1 al ${C.diasDelMes(y, m)} de ${MESES[m]}</p></div></header>
      <section class="estado__res">
        <div><small>Te cayó</small><b>${C.dinero(r.cobrado)}</b></div>
        <div><small>Ya pagaste</small><b>${C.dinero(r.pagado)}</b></div>
        <div><small>Falta pagar</small><b>${C.dinero(r.pendiente)}</b></div>
        <div class="fuerte"><small>Al final te quedaría</small><b>${C.dinero(queda - r.pendiente)}</b></div>
      </section>
      ${r.nomina ? `<p class="estado__nota">Lo que te cayó ya viene sin ${C.dinero(r.nomina)} que te descontaron de nómina.</p>` : ""}
      <h2>Cobros</h2>
      <table><thead><tr><th>Fecha</th><th>Concepto</th><th class="num">Monto</th></tr></thead><tbody>${tCob || fila("—", "Sin cobros este mes", "—")}</tbody></table>
      <h2>Pagos</h2>
      <table><thead><tr><th>Fecha</th><th>Concepto</th><th>Estado</th><th class="num">Monto</th></tr></thead><tbody>${tPag || `<tr><td colspan="4">Sin pagos este mes</td></tr>`}</tbody></table>
      ${deudas ? `<h2>Deudas</h2><table><thead><tr><th>Deuda</th><th class="num">Llevas</th><th class="num">Te falta</th><th>Terminas</th></tr></thead><tbody>${deudas}</tbody></table>` : ""}
      <p class="estado__pie">Hecho el ${ahora.getDate()} de ${MESES[ahora.getMonth()]} de ${ahora.getFullYear()} con Mis pagos · God's Plan</p>
    </article>`;
  el.hidden = false;
  document.body.classList.add("con-estado");
  const titulo = document.title;
  $("#e-pdf").onclick = () => { document.title = `Estado de cuenta ${MESES[m]} ${y}`; window.print(); setTimeout(() => (document.title = titulo), 800); };
  $("#e-cerrar").onclick = () => { el.hidden = true; document.body.classList.remove("con-estado"); };
  el.scrollTop = 0;
}

function tarjetaDeudas(hoy) {
  const deudas = state.pagos.filter((p) => p.tipo === "deuda" && (p.fin || p.total));
  if (!deudas.length) return "";
  let tf = 0, tt = 0, tp = 0, conTotal = 0;
  const filas = deudas.map((p) => {
    const a = C.avanceDeuda(state, p, hoy);
    tf += a.falta;
    if (a.total != null) { tt += a.total; tp += a.pagado; conTotal++; }
    const pct = a.avance != null ? Math.round(a.avance * 100) : null;
    const linea = a.pagosQueFaltan
      ? `Te faltan <b>${C.dinero(a.falta)}</b> · ${a.pagosQueFaltan} pago${a.pagosQueFaltan === 1 ? "" : "s"}${a.ultimo && !a.sinFin ? ` · terminas el ${fCortaA(a.ultimo)}` : ""}`
      : `<b>Ya terminaste</b>`;
    return `<li><button class="deuda" data-id="${p.id}" style="--c:${colorTipo(p.tipo)}">
      <span class="deuda__cab">${logoHTML(p)}<span class="deuda__txt"><b>${esc(p.nombre)}</b><small>${linea}</small></span>${pct != null ? `<span class="deuda__pct">${pct}%</span>` : ""}</span>
      ${pct != null ? `<span class="barra" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Llevas ${pct}% de ${esc(p.nombre)}"><i style="width:${pct}%"></i></span><small class="deuda__pie">Llevas ${C.dinero(a.pagado)} de ${C.dinero(a.total)}${p.porNomina ? " · por nómina" : ""}</small>` : `<small class="deuda__pie">Pon el total de la deuda (en Más opciones) para ver la barra${p.porNomina ? " · por nómina" : ""}</small>`}
    </button></li>`;
  }).join("");
  const pctT = conTotal === deudas.length && tt ? Math.round((tp / tt) * 100) : null;
  return `<div class="deudas">
    <div class="deudas__cab"><h3>Tus deudas</h3><span>Te faltan <b>${C.dinero(tf)}</b>${pctT != null ? ` · llevas ${pctT}%` : ""}</span></div>
    ${pctT != null ? `<span class="barra barra--grande"><i style="width:${pctT}%"></i></span>` : ""}
    <ul class="lista">${filas}</ul>
  </div>`;
}

function renderPagos() {
  const hoy = C.hoyISO();
  const cfg = state.cobros.config;
  const lejos = C.sumarDias(hoy, 400);
  let h = "";
  if (!state.pagos.length) h = `<p class="vacio">Todavía no tienes pagos. Empieza con uno de abajo o toca el botón de agregar.</p>`;
  h += tarjetaDeudas(hoy);
  for (const [tipo, info] of Object.entries(C.TIPOS)) {
    const lista = state.pagos.filter((p) => (p.tipo || "otro") === tipo).sort((a, b) => a.nombre.localeCompare(b.nombre));
    if (!lista.length) continue;
    h += `<p class="grupo">${info.nombre}</p><ul class="lista">`;
    for (const p of lista) {
      const prox = C.fechasDePago(p, hoy, lejos, cfg)[0];
      const faltan = C.pagosQueFaltan(p, cfg, hoy);
      const extra = [describir(p), prox ? `próximo ${fCorta(prox)}` : "sin fechas próximas", faltan != null ? `faltan ${faltan}` : ""].filter(Boolean).join(" · ");
      h += `<li><button class="fila" data-id="${p.id}" style="--c:${info.color}">
        ${logoHTML(p)}
        <span class="fila__txt"><b>${esc(p.nombre)}</b><small>${esc(extra)}</small></span>
        <span class="fila__monto">${p.monto != null && p.monto !== "" ? C.dinero(+p.monto) + (p.frecuencia === "diario" ? "<small> al día</small>" : "") : "<small>sin monto</small>"}</span>
      </button></li>`;
    }
    h += `</ul>`;
  }
  $("#lista-pagos").innerHTML = h;
  $$("#lista-pagos [data-id]").forEach((b) => b.addEventListener("click", () => abrirPago(state.pagos.find((p) => p.id === b.dataset.id))));
  $("#plantillas").innerHTML = `<p class="grupo">Agregar rápido</p><div class="chips">${PLANTILLAS.map((t, i) => `<button class="chip" data-i="${i}">${esc(t.nombre)}</button>`).join("")}</div>`;
  $$("#plantillas [data-i]").forEach((b) => b.addEventListener("click", () => abrirPago(null, { ...PLANTILLAS[b.dataset.i] })));
}

// Plantillas genéricas: tú pones el monto
const PLANTILLAS = [
  { nombre: "Netflix", tipo: "suscripcion", frecuencia: "mensual", dia: 5 },
  { nombre: "Google AI", tipo: "suscripcion", frecuencia: "mensual", dia: 5 },
  { nombre: "Claude", tipo: "suscripcion", frecuencia: "mensual", dia: 5 },
  { nombre: "Spotify", tipo: "suscripcion", frecuencia: "mensual", dia: 5 },
  { nombre: "Plan de celular", tipo: "servicio", frecuencia: "mensual", dia: 20 },
  { nombre: "Internet", tipo: "servicio", frecuencia: "bimestral", dia: 5 },
  { nombre: "Luz", tipo: "servicio", frecuencia: "bimestral", dia: 5 },
  { nombre: "Agua", tipo: "servicio", frecuencia: "bimestral", dia: 5 },
  { nombre: "Tarjeta de crédito", tipo: "tdc", frecuencia: "mensual", dia: 1 },
  { nombre: "Transporte (metro)", tipo: "otro", frecuencia: "diario", diasSemana: [1, 2, 3, 4, 5, 6] },
  { nombre: "Fonacot", tipo: "deuda", frecuencia: "quincenal", porNomina: true },
  { nombre: "Préstamo por nómina", tipo: "deuda", frecuencia: "quincenal", porNomina: true },
  { nombre: "Préstamo personal", tipo: "deuda", frecuencia: "quincenal", dia: 5, dia2: 20 },
];

function renderCobros() {
  const hoy = C.hoyISO();
  const regs = state.cobros.registros;
  const fechas = Object.values(regs).map((r) => r.fecha).filter(Boolean).sort();
  const desde = [fechas[0], state.inicioPreguntas].filter(Boolean).sort()[0];
  const hasta = C.sumarDias(hoy, 31);
  const lista = C.cobrosEntre(desde, hasta, state.cobros.config, regs).reverse();
  const y = new Date().getFullYear();
  const mesAct = C.mesDe(hoy);
  const delMes = Object.values(regs).filter((r) => C.mesDe(r.fecha || "") === mesAct).reduce((s, r) => s + C.totalRegistro(r), 0);
  const delAnio = Object.values(regs).filter((r) => (r.fecha || "").startsWith(String(y))).reduce((s, r) => s + C.totalRegistro(r), 0);
  $("#res-cobros").innerHTML = `
    <div class="dato verde"><small>Este mes</small><b>${C.dinero(delMes)}</b></div>
    <div class="dato"><small>Promedio por cobro</small><b>${C.dinero(Math.round(C.promedioCobros(regs)))}</b><em>últimos 4</em></div>
    <div class="dato"><small>En ${y}</small><b>${C.dinero(delAnio)}</b></div>`;
  $("#lista-cobros").innerHTML = lista.map((c) => filaCobro(c, true)).join("") || `<li class="vacio">Aún no hay cobros.</li>`;
  $$("#lista-cobros [data-clave]").forEach((b) => b.addEventListener("click", () => abrirCobro(b.dataset.clave)));
}

function renderAjustes() {
  const f = $("#f-ajustes");
  const c = state.cobros.config;
  f.d1.value = c.dias[0] ?? 5;
  f.d2.value = c.dias[1] ?? 20;
  f.ajuste.value = c.ajuste;
  $("#t-cuenta").textContent =
    modo === "nube"
      ? `Entraste como ${usuario}. Tus pagos se guardan en tu cuenta y se ven igual en tu iPhone y tu PC.`
      : "Estás usando la app sin cuenta: tus datos solo viven en este dispositivo. Si entras con tu cuenta, se suben solos.";
  $("#b-salir").textContent = modo === "nube" ? "Cerrar sesión" : "Entrar con mi cuenta";
}
$("#f-ajustes").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const d1 = +f.d1.value, d2 = +f.d2.value;
  if (!(d1 >= 1 && d1 <= 31)) { $("#ok-ajustes").textContent = "Pon un día entre 1 y 31."; return; }
  state.cobros.config = { dias: [d1, d2].filter((n) => n >= 1 && n <= 31), ajuste: f.ajuste.value };
  guardar();
  $("#ok-ajustes").textContent = "Listo, guardado.";
  setTimeout(() => ($("#ok-ajustes").textContent = ""), 2500);
});
$("#b-exportar").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `mis-pagos-${C.hoyISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$("#i-importar").addEventListener("change", async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = "";
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.pagos)) throw new Error();
    state = normalizar(d);
    guardar("Respaldo cargado");
  } catch {
    aviso("Ese archivo no es un respaldo de Pagos.");
  }
});

$("#i-cobros").addEventListener("change", async (ev) => {
  const file = ev.target.files[0];
  ev.target.value = "";
  if (!file) return;
  try {
    const texto = await file.text();
    if (texto.trim().startsWith("{")) {
      // Lista de pagos para agregar: no borra ni cambia los que ya tienes
      const nuevos = C.leerPagosJSON(texto);
      const nombres = new Set(state.pagos.map((p) => p.nombre.trim().toLowerCase()));
      let n = 0, act = 0, rep = 0;
      for (const p of nuevos) {
        const i = p.id ? state.pagos.findIndex((x) => x.id === p.id) : -1;
        if (i >= 0) { state.pagos[i] = { ...p }; act++; continue; }
        if (nombres.has(p.nombre.trim().toLowerCase())) { rep++; continue; }
        state.pagos.push({ ...p, id: p.id || nuevoId() });
        n++;
      }
      if (!n && !act) { aviso(rep ? "Esos pagos ya los tenías." : "No encontré pagos en ese archivo."); return; }
      guardar([n ? `Agregué ${n} pago${n === 1 ? "" : "s"}` : "", act ? `actualicé ${act}` : "", rep ? `${rep} ya los tenías` : ""].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase()));
      return;
    }
    const { registros, malos } = C.leerCobrosCSV(texto, state.cobros.config);
    const n = Object.keys(registros).length;
    if (!n) { aviso("No encontré cobros en ese archivo."); return; }
    for (const [k, r] of Object.entries(registros)) {
      state.cobros.registros[k] = r;
      delete state.cobros.omitidos[k];
      delete state.cobros.pospuestos[k];
    }
    guardar(`Importé ${n} cobro${n === 1 ? "" : "s"}${malos.length ? ` (no entendí ${malos.length} renglón${malos.length === 1 ? "" : "es"})` : ""}`);
  } catch (e) {
    aviso(e.message || "Ese archivo no es un CSV de cobros.");
  }
});

// ---------------- Detalle de un día ----------------
let diaAbierto = null;
function abrirDia(f) {
  diaAbierto = f;
  pintarDia();
  const d = $("#d-dia");
  if (!d.open) { d.showModal(); document.activeElement?.blur?.(); }
}
function pintarDia() {
  const f = diaAbierto;
  if (!f) return;
  const hoy = C.hoyISO();
  $("#dia-titulo").textContent = fLarga(f).replace(/^./, (c) => c.toUpperCase());
  const items = C.pagosEntre(state, f, f);
  const cob = C.cobrosEntre(f, f, state.cobros.config, state.cobros.registros)[0];
  let h = "";
  if (cob) {
    const t = C.totalRegistro(cob.registro);
    h += cob.registro
      ? `<div class="caja-cobro"><span>Te cayó<br><b>${C.dinero(t)}</b></span><button class="btn" data-cobro="${cob.clave}">Cambiar</button></div>`
      : `<div class="caja-cobro ${f <= hoy ? "falta" : ""}"><span>${f <= hoy ? "Día de cobro sin anotar" : "Día de cobro"}<br><b>${f <= hoy ? "¿Cuánto te pagaron?" : C.promedioCobros(state.cobros.registros) ? "Unos " + C.dinero(Math.round(C.promedioCobros(state.cobros.registros))) : "Esperado"}</b></span><button class="btn ${f <= hoy ? "btn--pri" : ""}" data-cobro="${cob.clave}">Anotar</button></div>`;
  }
  if (!items.length) h += `<p class="ayuda">${cob ? "No tienes pagos este día." : "No tienes pagos ni cobros este día."}</p>`;
  for (const x of items) {
    const k = C.claveEstado(x.pago.id, f);
    const base = x.pago.monto != null && x.pago.monto !== "" ? +x.pago.monto * (x.dias ?? 1) : null;
    h += `<div class="item" style="--c:${colorTipo(x.pago.tipo)}">
      ${logoHTML(x.pago)}
      <div class="item__txt" data-edit="${x.pago.id}"><b>${esc(x.pago.nombre)}</b><small>${x.dias != null ? `${x.dias} días × ${C.dinero(+x.pago.monto || 0)} · ` : ""}${esc(describir(x.pago))}${x.pago.porNomina ? (f <= hoy ? " · ya te lo descontaron" : " · te lo descuentan solo") : ""}${x.pago.nota ? " · " + esc(x.pago.nota) : ""}</small></div>
      <div class="item__monto"><input type="number" step="0.01" min="0" inputmode="decimal" data-monto="${k}" value="${x.estado.monto ?? ""}" placeholder="${base != null ? base : "Monto"}" aria-label="Monto de ${esc(x.pago.nombre)} este día"><small>${x.estado.monto != null ? "monto de este día" : base != null ? "monto de siempre" : "sin monto"}</small></div>
      <div class="item__pagado">${botonPagado(x, k, f)}</div>
    </div>`;
  }
  $("#dia-cuerpo").innerHTML = h;
  $$("#dia-cuerpo [data-cobro]").forEach((b) => b.addEventListener("click", () => { $("#d-dia").close(); abrirCobro(b.dataset.cobro); }));
  $$("#dia-cuerpo [data-pagar]").forEach((b) =>
    b.addEventListener("click", () => { marcarPagado(b.dataset.pagar); pintarDia(); })
  );
  $$("#dia-cuerpo [data-monto]").forEach((i) =>
    i.addEventListener("change", () => {
      const k = i.dataset.monto;
      const e = { ...(state.estados[k] || {}) };
      const v = num(i.value);
      if (v == null) delete e.monto; else e.monto = v;
      if (!e.pagado && e.monto == null) delete state.estados[k];
      else state.estados[k] = e;
      guardar("Monto guardado");
      pintarDia();
    })
  );
  $$("#dia-cuerpo [data-edit]").forEach((b) => b.addEventListener("click", () => { $("#d-dia").close(); abrirPago(state.pagos.find((p) => p.id === b.dataset.edit)); }));
}
$("#dia-agregar").addEventListener("click", () => {
  const f = diaAbierto;
  $("#d-dia").close();
  abrirPago(null, { frecuencia: "mensual", dia: C.fecha(f).getDate(), fecha: f });
});
$("#d-dia").addEventListener("close", () => (diaAbierto = null));

// ---------------- Formulario de pago ----------------
let editando = null;
const fp = $("#f-pago");
function visibles() {
  const fr = fp.frecuencia.value;
  const nom = fr === "quincenal" && (fp.porNomina.checked || fp.alCobro.checked);
  $$("[data-si]", fp).forEach((el) => {
    let ver = el.dataset.si.split(" ").includes(fr);
    if (ver && nom && el.hasAttribute("data-no-nomina")) ver = false;
    el.hidden = !ver;
  });
  // la fila de dos columnas se oculta si sus dos campos están ocultos
  const fila = $(".dos[data-si]", fp);
  if (fila) fila.hidden = $$("label", fila).every((l) => l.hidden);
}
fp.frecuencia.addEventListener("change", visibles);
fp.porNomina.addEventListener("change", () => { if (fp.porNomina.checked) fp.alCobro.checked = false; visibles(); });
fp.alCobro.addEventListener("change", () => { if (fp.alCobro.checked) fp.porNomina.checked = false; visibles(); });
function abrirPago(p, base = {}) {
  editando = p || null;
  const v = p || { tipo: "otro", frecuencia: "mensual", dia: 5, ...base };
  $("#pago-titulo").textContent = p ? "Cambiar pago" : "Nuevo pago";
  fp.reset();
  fp.nombre.value = v.nombre || "";
  fp.tipo.value = v.tipo || "otro";
  fp.monto.value = v.monto ?? "";
  fp.frecuencia.value = v.frecuencia || "mensual";
  fp.dia.value = v.dia ?? 5;
  fp.dia2.value = v.dia2 ?? 20;
  fp.porNomina.checked = !!v.porNomina;
  fp.alCobro.checked = !v.porNomina && !!v.alCobro;
  fp.desde.value = v.desde || (v.frecuencia === "bimestral" ? C.mesDe(C.hoyISO()) : "");
  fp.fecha.value = v.fecha || "";
  fp.inicioSem.value = v.frecuencia === "semanal" ? v.inicio || v.fecha || "" : v.fecha || "";
  fp.inicio.value = v.frecuencia === "semanal" ? "" : v.inicio || "";
  fp.fin.value = v.fin || "";
  fp.nota.value = v.nota || "";
  fp.sitio.value = v.sitio || "";
  fp.total.value = v.total ?? "";
  const ds = C.diasDeSemana(v);
  $$('input[name="ds"]', fp).forEach((c) => (c.checked = ds.includes(+c.value)));
  $("#e-pago").textContent = "";
  const borrar = $("#pago-borrar");
  borrar.hidden = !p;
  borrar.textContent = "Borrar pago";
  borrar.dataset.seguro = "";
  fp.querySelector("details").open = !!(v.inicio || v.fin || v.nota || v.sitio || v.total);
  visibles();
  $("#d-pago").showModal();
  if (!p) setTimeout(() => (v.nombre ? fp.monto : fp.nombre).focus(), 50);
}
fp.addEventListener("submit", (ev) => {
  ev.preventDefault();
  const fr = fp.frecuencia.value;
  const p = {
    id: editando?.id || nuevoId(),
    nombre: fp.nombre.value.trim(),
    tipo: fp.tipo.value,
    monto: num(fp.monto.value),
    frecuencia: fr,
    nota: fp.nota.value.trim() || null,
    sitio: fp.sitio.value.trim() || null,
    total: num(fp.total.value),
    fin: fp.fin.value || null,
    inicio: fp.inicio.value || null,
  };
  if (!p.nombre) return ($("#e-pago").textContent = "Ponle un nombre.");
  if (["mensual", "bimestral", "quincenal"].includes(fr)) p.dia = Math.max(1, Math.min(31, +fp.dia.value || 1));
  if (fr === "quincenal") { p.porNomina = fp.porNomina.checked; p.alCobro = !p.porNomina && fp.alCobro.checked; p.dia2 = Math.max(1, Math.min(31, +fp.dia2.value || 20)); }
  if (fr === "bimestral") p.desde = fp.desde.value || C.mesDe(C.hoyISO());
  if (fr === "anual" || fr === "unavez") {
    if (!fp.fecha.value) return ($("#e-pago").textContent = "Elige la fecha.");
    p.fecha = fp.fecha.value;
  }
  if (fr === "diario") {
    p.diasSemana = $$('input[name="ds"]:checked', fp).map((c) => +c.value);
    if (!p.diasSemana.length) return ($("#e-pago").textContent = "Elige al menos un día de la semana.");
  }
  if (fr === "semanal") {
    if (!fp.inicioSem.value) return ($("#e-pago").textContent = "Elige la primera fecha.");
    p.inicio = fp.inicioSem.value;
  }
  if (p.inicio && p.fin && p.fin < p.inicio) return ($("#e-pago").textContent = "La fecha final va después del inicio.");
  if (editando) state.pagos = state.pagos.map((x) => (x.id === p.id ? p : x));
  else state.pagos.push(p);
  $("#d-pago").close();
  guardar(editando ? "Pago actualizado" : "Pago agregado");
});
$("#pago-cancelar").addEventListener("click", () => $("#d-pago").close());
$("#pago-borrar").addEventListener("click", (ev) => {
  const b = ev.currentTarget;
  if (!b.dataset.seguro) { b.dataset.seguro = "1"; b.textContent = "Toca otra vez para borrarlo"; return; }
  const id = editando.id;
  state.pagos = state.pagos.filter((x) => x.id !== id);
  for (const k of Object.keys(state.estados)) if (k.startsWith(id + "|")) delete state.estados[k];
  $("#d-pago").close();
  guardar("Pago borrado");
});
$("#b-nuevo").addEventListener("click", () => abrirPago(null));

// ---------------- Cuánto te pagaron ----------------
let cobroAbierto = null;
let enCola = false;
const fc = $("#f-cobro");
function abrirCobro(clave, cola = false) {
  cobroAbierto = clave;
  enCola = cola;
  const regs = state.cobros.registros;
  const r = regs[clave];
  const esperado = C.ajustar(clave, state.cobros.config.ajuste);
  const fechaVer = r?.fecha || esperado;
  fc.reset();
  fc.nomina.value = r?.nomina ?? "";
  fc.transferencia.value = r?.transferencia ?? "";
  fc.otros.value = r?.otros ?? "";
  fc.fecha.value = fechaVer;
  fc.nota.value = r?.nota || "";
  const hoy = C.hoyISO();
  $("#cobro-eyebrow").textContent = fechaVer === hoy ? "Hoy es día de cobro" : `Cobro del ${C.fecha(clave).getDate()} de ${MESES[C.fecha(clave).getMonth()]}`;
  $("#cobro-titulo").textContent = r ? "Lo que te cayó" : fechaVer < hoy ? `¿Cuánto te pagaron el ${fLarga(fechaVer)}?` : "¿Cuánto te pagaron?";
  const prom = C.promedioCobros(regs);
  const quedan = C.cobrosPendientes(state).filter((x) => x.clave !== clave).length;
  $("#cobro-ayuda").textContent = [
    clave !== esperado ? `Tu día ${C.fecha(clave).getDate()} cayó en fin de semana o festivo, así que lo esperaba el ${fLarga(esperado)}. Si te cayó otro día, cámbialo abajo.` : "",
    prom ? `Tus últimos cobros fueron de ${C.dinero(Math.round(prom))} en promedio.` : "",
    cola && quedan ? `Después te pregunto ${quedan === 1 ? "otro cobro" : `otros ${quedan} cobros`}.` : "",
  ].filter(Boolean).join(" ");
  $("#cobro-borrar").hidden = !r;
  $("#cobro-luego").hidden = !!r || fechaVer > hoy;
  $("#cobro-saltar").hidden = !!r;
  totalCobro();
  $("#d-cobro").showModal();
}
function totalCobro() {
  const t = (num(fc.nomina.value) || 0) + (num(fc.transferencia.value) || 0) + (num(fc.otros.value) || 0);
  $("#cobro-total").innerHTML = `Total: <b>${C.dinero(t)}</b>`;
}
["nomina", "transferencia", "otros"].forEach((n) => fc[n].addEventListener("input", totalCobro));
function cerrarCobro(msg) {
  const cola = enCola;
  cobroAbierto = null;
  $("#d-cobro").close();
  guardar(msg);
  if (cola) setTimeout(() => preguntarCobros(true), 350);
}
fc.addEventListener("submit", (ev) => {
  ev.preventDefault();
  const k = cobroAbierto;
  const r = { fecha: fc.fecha.value, nomina: num(fc.nomina.value), transferencia: num(fc.transferencia.value), otros: num(fc.otros.value), nota: fc.nota.value.trim() || null, ts: Date.now() };
  if (!r.fecha) return;
  if (!r.nomina && !r.transferencia && !r.otros) { $("#cobro-total").innerHTML = `<span class="error">Pon cuánto te cayó, o usa "No hubo cobro".</span>`; return; }
  state.cobros.registros[k] = r;
  delete state.cobros.omitidos[k];
  delete state.cobros.pospuestos[k];
  cerrarCobro(`Anotado: ${C.dinero(C.totalRegistro(r))}`);
});
$("#cobro-luego").addEventListener("click", () => {
  state.cobros.pospuestos[cobroAbierto] = C.hoyISO();
  cerrarCobro("Te vuelvo a preguntar mañana");
});
$("#cobro-saltar").addEventListener("click", () => {
  state.cobros.omitidos[cobroAbierto] = true;
  delete state.cobros.pospuestos[cobroAbierto];
  cerrarCobro("Listo, no te vuelvo a preguntar por ese cobro");
});
$("#cobro-borrar").addEventListener("click", () => {
  delete state.cobros.registros[cobroAbierto];
  cerrarCobro("Registro borrado");
});
$("#d-cobro").addEventListener("cancel", () => {
  if (cobroAbierto) saltadosSesion.add(cobroAbierto);
  cobroAbierto = null;
  enCola = false;
});

/** Lo primero al entrar: si hoy es día de cobro (o quedó uno sin anotar), pregunta cuánto te pagaron. */
function preguntarCobros(siguiente = false) {
  if (!siguiente && yaPregunte) return;
  yaPregunte = true;
  if ($$("dialog").some((d) => d.open)) return;
  const pend = C.cobrosPendientes(state).filter((c) => !saltadosSesion.has(c.clave));
  if (pend.length) abrirCobro(pend[0].clave, true);
}
// Si dejas la app abierta y vuelves otro día, también pregunta
let ultimoDia = C.hoyISO();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || $("#v-app").hidden) return;
  if (C.hoyISO() !== ultimoDia) { ultimoDia = C.hoyISO(); yaPregunte = false; render(); preguntarCobros(); }
});

iniciar();

// ---------- Menú de la izquierda (PC): solo íconos; se abre al pasar el mouse ----------
try { localStorage.removeItem("gp-pagos:menu"); } catch {}

