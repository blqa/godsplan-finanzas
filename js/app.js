// =============================================================
//  Finanzas · God's Plan — interfaz y estado
// =============================================================
import { calcular, hoyISO, round2 } from "./calc.js";

// ---------- Constantes ----------
const CATEGORIAS = [
  { id: "comida", nombre: "Comida", ico: "🍽️" },
  { id: "transporte", nombre: "Transporte", ico: "🚇" },
  { id: "antojos", nombre: "Antojos", ico: "🍫" },
  { id: "casa", nombre: "Casa", ico: "🏠" },
  { id: "salud", nombre: "Salud", ico: "💊" },
  { id: "diversion", nombre: "Diversión", ico: "🎮" },
  { id: "compras", nombre: "Compras", ico: "🛍️" },
  { id: "otros", nombre: "Otros", ico: "✦" },
];
const CAT = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c]));

const ESTADO_INICIAL = {
  saldoTotal: 0,
  saldoBase: 0,
  fechaProximoPago: "",
  incluirHoy: true,
  porcentajeAhorro: 10,
  ahorroExtraAcumulado: 0,
  gastosFijos: [],
  moneda: "MXN",
  configurado: false,
};

const LS_CODIGO = "gpf.codigo";
const lsCache = (c) => `gpf.cache.${c}`;

// ---------- Utilidades ----------
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const dinero = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = (n) => dinero.format(round2(n) || 0).replace("-", "−");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

function parseMonto(txt) {
  const limpio = String(txt ?? "").replace(/[$\s,]/g, "");
  if (!limpio) return NaN;
  const n = Number(limpio);
  return Number.isFinite(n) ? round2(n) : NaN;
}

function fechaLocal(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}
const fFechaLarga = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long" });
const fFechaCorta = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });
const fHora = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });

function etiquetaDia(iso) {
  const hoy = hoyISO();
  const ayer = hoyISO(new Date(Date.now() - 86_400_000));
  if (iso === hoy) return "Hoy";
  if (iso === ayer) return "Ayer";
  return fFechaLarga.format(fechaLocal(iso));
}

function genId(n = 20) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return [...bytes].map((b) => abc[b % abc.length]).join("");
}

function generarCodigo() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const s = [...bytes].map((b) => abc[b % abc.length]).join("");
  return `gp-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}

function leerJSON(clave, defecto) {
  try {
    const v = localStorage.getItem(clave);
    return v ? JSON.parse(v) : defecto;
  } catch {
    return defecto;
  }
}

// ---------- Estado ----------
let codigo = localStorage.getItem(LS_CODIGO);
if (!codigo) {
  codigo = generarCodigo();
  localStorage.setItem(LS_CODIGO, codigo);
}

let estado = { ...ESTADO_INICIAL };
let movimientos = [];
cargarCache();

let fb = null; // módulo de Firebase (se carga aparte para que la UI aparezca al instante)
let dejarDeEscuchar = null;
let sync = { estado: "cargando", texto: "Cargando…" };
let filtro = "todo";
let categoria = "comida";
let ojoAbierto = false;
let ultimoDia = hoyISO();

function cargarCache() {
  const cache = leerJSON(lsCache(codigo), null);
  estado = { ...ESTADO_INICIAL, ...(cache?.estado || {}) };
  movimientos = Array.isArray(cache?.movimientos) ? cache.movimientos : [];
}

let guardarTimer = null;
function guardarCache() {
  clearTimeout(guardarTimer);
  guardarTimer = setTimeout(() => {
    try {
      localStorage.setItem(lsCache(codigo), JSON.stringify({ estado, movimientos: movimientos.slice(0, 400) }));
    } catch {}
  }, 120);
}

// ---------- Escrituras ----------
/** Aplica el cambio en pantalla al instante y lo manda a Firestore. */
function confirmar(ops) {
  aplicarLocal(ops);
  guardarCache();
  render();
  if (fb) {
    try {
      const { promesa } = fb.aplicar(codigo, ops);
      promesa.catch(manejarErrorFirestore);
    } catch (e) {
      manejarErrorFirestore(e);
    }
  }
}

function aplicarLocal({ estado: cambios, agregar = [], borrar = [] }) {
  if (cambios) {
    for (const [k, v] of Object.entries(cambios)) {
      estado[k] = v && typeof v === "object" && "inc" in v ? round2((Number(estado[k]) || 0) + v.inc) : v;
    }
  }
  if (borrar.length) movimientos = movimientos.filter((m) => !borrar.includes(m.id));
  if (agregar.length) movimientos = [...agregar, ...movimientos].sort((a, b) => b.ts - a.ts);
}

function nuevoMov(datos) {
  return { id: genId(), ts: Date.now(), dia: hoyISO(), nota: "", categoria: "", ...datos };
}

// ---------- Firebase ----------
async function iniciarFirebase() {
  try {
    fb = await import("./firebase.js");
  } catch (e) {
    console.error(e);
    setSync("error", "Sin Firebase");
    toast("No se pudo cargar Firebase. Tus cambios se guardan solo en este dispositivo.", { error: true });
    return;
  }
  escucharCodigo();
}

function escucharCodigo() {
  if (!fb) return;
  dejarDeEscuchar?.();
  const miCodigo = codigo;
  dejarDeEscuchar = fb.escuchar(codigo, {
    onEstado(data, meta) {
      if (miCodigo !== codigo) return;
      if (!data) {
        // Solo creamos el espacio si el servidor confirma que no existe.
        if (!meta.fromCache) {
          fb.crearEspacio(codigo, { ...ESTADO_INICIAL, ...estado, creado: Date.now() }).catch(manejarErrorFirestore);
        }
      } else {
        estado = { ...ESTADO_INICIAL, ...data };
      }
      actualizarSync(meta);
      guardarCache();
      render();
    },
    onMovimientos(lista, meta) {
      if (miCodigo !== codigo) return;
      if (lista.length === 0 && meta.fromCache && movimientos.length > 0) return; // caché aún vacía
      movimientos = lista;
      actualizarSync(meta);
      guardarCache();
      render();
    },
    onError: manejarErrorFirestore,
  });
}

function actualizarSync(meta) {
  if (!navigator.onLine) return setSync("offline", "Sin internet · guardado local");
  if (meta.hasPendingWrites) return setSync("pendiente", "Sincronizando…");
  if (meta.fromCache) return setSync("pendiente", "Conectando…");
  setSync("ok", "Sincronizado");
}

function setSync(est, texto) {
  sync = { estado: est, texto };
  const el = $("#syncEstado");
  el.dataset.estado = est;
  $(".sync__txt", el).textContent = texto;
}

let ultimoErrorToast = 0;
function manejarErrorFirestore(err) {
  console.error("Firestore:", err);
  const code = err?.code || "";
  let msg = "Error al sincronizar con Firestore.";
  if (code.includes("permission-denied")) msg = "Firestore rechazó el acceso: publica las reglas de firestore.rules (ver README).";
  else if (code.includes("not-found") || code.includes("failed-precondition")) msg = "Activa Firestore en tu proyecto de Firebase (ver README).";
  else if (code.includes("unavailable")) msg = "Sin conexión: se guardará en cuanto vuelva el internet.";
  setSync("error", code.includes("unavailable") ? "Sin conexión" : "Error de sync");
  if (Date.now() - ultimoErrorToast > 8000) {
    ultimoErrorToast = Date.now();
    toast(msg, { error: true });
  }
}

// ---------- Render ----------
function render() {
  const hoy = hoyISO();
  const c = calcular(estado, movimientos, hoy);
  renderHeader();
  renderHero(c);
  renderBoveda(c);
  renderRecientes();
  renderHistorial();
  renderCiclo(c);
  renderFijos(c);
  $("#codigoActual").textContent = codigo;
}

function renderHeader() {
  const f = fFechaLarga.format(new Date());
  $("#fechaHoy").textContent = f.charAt(0).toUpperCase() + f.slice(1);
}

function renderHero(c) {
  const conf = !!estado.configurado;
  const monto = $("#restanteHoy");
  $("#btnConfigurar").hidden = conf;

  if (!conf) {
    $("#heroTitulo").textContent = "Puedes gastar hoy";
    monto.textContent = fmt(0);
    monto.classList.remove("negativo");
    $("#heroSub").textContent = "Pon tu saldo y la fecha de tu próximo pago para calcular cuánto puedes gastar al día.";
    $("#pillDias").textContent = "Sin ciclo";
  } else {
    $("#heroTitulo").textContent = c.excedidoHoy ? "Te pasaste hoy por" : "Puedes gastar hoy";
    monto.textContent = fmt(c.excedidoHoy ? Math.abs(c.restanteHoy) : c.restanteHoy);
    monto.classList.toggle("negativo", c.excedidoHoy);
    $("#heroSub").textContent = `Límite de hoy ${fmt(c.limiteHoy)} · ${plural(c.diasRestantes, "día", "días")} por cubrir`;
    $("#pillDias").textContent =
      c.diasParaPago === null ? "Sin fecha" : c.diasParaPago <= 0 ? "¡Día de pago!" : `${plural(c.diasParaPago, "día", "días")} para tu pago`;
  }

  const barra = $("#barra");
  $("#barraGasto").style.width = `${(c.progresoGastado * 100).toFixed(1)}%`;
  $("#barraBoveda").style.width = `${(c.progresoBoveda * 100).toFixed(1)}%`;
  barra.classList.toggle("excedida", c.excedidoHoy);
  barra.setAttribute("aria-valuenow", Math.round((c.progresoGastado + c.progresoBoveda) * 100));
  $("#gastadoHoy").textContent = fmt(c.gastadoHoy);
  $("#bovedaHoy").textContent = fmt(c.bovedaHoy);
  $("#limiteHoy").textContent = fmt(c.limiteHoy);

  $("#saldoTotal").textContent = fmt(c.saldoTotal);
  const disp = $("#saldoDisponible");
  disp.textContent = fmt(c.saldoDisponible);
  disp.classList.toggle("negativo", c.saldoDisponible < 0);
  $("#proximoPago").textContent = estado.fechaProximoPago ? fFechaCorta.format(fechaLocal(estado.fechaProximoPago)) : "—";

  // Proyección para mañana
  const proy = $("#proyeccion");
  if (conf && c.limiteManana !== null && !c.sinDinero) {
    const sube = c.limiteManana > c.limiteHoy + 0.005;
    const baja = c.limiteManana < c.limiteHoy - 0.005;
    let txt;
    if (c.excedidoHoy) txt = `Por pasarte hoy, mañana tu límite baja a <b>${fmt(c.limiteManana)}</b>.`;
    else if (sube) txt = `Si no gastas más hoy, mañana tu límite sube a <b>${fmt(c.limiteManana)}</b>.`;
    else if (baja) txt = `Mañana tu límite será de <b>${fmt(c.limiteManana)}</b>.`;
    else txt = `Vas justo: mañana tendrás <b>${fmt(c.limiteManana)}</b> para gastar.`;
    proy.innerHTML = txt;
    proy.hidden = false;
  } else proy.hidden = true;

  // Avisos
  const aviso = $("#aviso");
  aviso.className = "aviso";
  if (conf && c.pagoVencido) {
    aviso.classList.add("aviso--warn");
    aviso.textContent = "Ya llegó tu día de pago. Inicia un nuevo ciclo en Ajustes para recalcular.";
    aviso.hidden = false;
  } else if (conf && c.sinDinero) {
    aviso.textContent = `Tus gastos fijos y tu bóveda superan tu saldo por ${fmt(Math.abs(c.saldoDisponible))}. Baja el % de ahorro o revisa tus fijos.`;
    aviso.hidden = false;
  } else aviso.hidden = true;
}

function renderBoveda(c) {
  const monto = $("#bovedaMonto");
  monto.textContent = ojoAbierto ? fmt(c.bovedaTotal) : "$ •••••";
  monto.classList.toggle("oculto", !ojoAbierto);
  const btnOjo = $("#btnOjo");
  btnOjo.setAttribute("aria-pressed", String(ojoAbierto));
  btnOjo.setAttribute("aria-label", ojoAbierto ? "Ocultar saldo de la bóveda" : "Mostrar saldo de la bóveda");
  $("#bovedaDetalle").hidden = !ojoAbierto;
  $("#bovedaPct").textContent = `${fmt(c.ahorroPorcentajeMonto)} (${c.porcentajeAhorro}%)`;
  $("#bovedaExtra").textContent = fmt(c.ahorroExtraAcumulado);

  const pct = c.porcentajeAhorro;
  const fijo = [0, 10, 20, 30].includes(pct);
  $$("#chipsPct .chip").forEach((b) => {
    const activo = fijo ? b.dataset.pct === String(pct) : b.dataset.pct === "custom";
    b.classList.toggle("activo", activo);
    b.setAttribute("aria-checked", String(activo));
    if (b.dataset.pct === "custom") b.textContent = fijo ? "Otro" : `Otro · ${pct}%`;
  });
  $("#pctNota").textContent = estado.configurado
    ? `Se calcula sobre ${fmt(c.saldoBase)}, el saldo con el que empezaste este ciclo.`
    : "Se calcula sobre el saldo con el que empiezas el ciclo.";

  const btnS = $("#btnSobrante");
  btnS.disabled = !estado.configurado || c.sobranteHoy <= 0;
  btnS.textContent = c.sobranteHoy > 0 ? `Mandar sobrante · ${fmt(c.sobranteHoy)}` : "Mandar sobrante de hoy";
  $("#btnRetirar").disabled = c.ahorroExtraAcumulado <= 0;
}

function htmlMov(m) {
  let ico = "✦", titulo = "", sub = "", monto = "", clase = "gasto", borrable = true, icoClase = "";
  const hora = fHora.format(new Date(m.ts));
  switch (m.tipo) {
    case "gasto": {
      const cat = CAT[m.categoria] || CAT.otros;
      ico = cat.ico;
      titulo = m.nota || cat.nombre;
      sub = m.nota ? `${cat.nombre} · ${hora}` : hora;
      monto = `−${fmt(m.monto)}`;
      break;
    }
    case "fijo":
      ico = "📌";
      titulo = m.nota || "Gasto fijo";
      sub = `Gasto fijo pagado · ${hora}`;
      monto = `−${fmt(m.monto)}`;
      break;
    case "boveda":
      ico = "🔒"; icoClase = "mov__ico--boveda";
      titulo = m.nota || "A la bóveda";
      sub = `Bóveda · ${hora}`;
      monto = ojoAbierto ? `→ ${fmt(m.monto)}` : "→ $ •••";
      clase = "boveda";
      break;
    case "retiro":
      ico = "🔓"; icoClase = "mov__ico--boveda";
      titulo = "Retiro de la bóveda";
      sub = `${m.nota ? esc(m.nota) + " · " : ""}${hora}`;
      monto = ojoAbierto ? `+${fmt(m.monto)}` : "+$ •••";
      clase = "mas";
      break;
    case "ajuste":
      ico = "✎";
      titulo = "Ajuste de saldo";
      sub = hora;
      monto = `${m.monto >= 0 ? "+" : "−"}${fmt(Math.abs(m.monto))}`;
      clase = m.monto >= 0 ? "mas" : "gasto";
      borrable = false;
      break;
    case "ciclo":
      ico = "💸";
      titulo = "Nuevo ciclo";
      sub = `Saldo inicial · ${hora}`;
      monto = fmt(m.monto);
      clase = "mas";
      borrable = false;
      break;
  }
  return `<li class="mov">
    <span class="mov__ico ${icoClase}" aria-hidden="true">${ico}</span>
    <span class="mov__info"><span class="mov__titulo">${esc(titulo)}</span><span class="mov__sub">${m.tipo === "retiro" ? sub : esc(sub)}</span></span>
    <span class="mov__monto mono mov__monto--${clase}">${monto}</span>
    <button class="borrar ${borrable ? "" : "borrar--vacio"}" data-accion="mov" data-id="${esc(m.id)}" aria-label="Borrar movimiento" ${borrable ? "" : 'tabindex="-1" aria-hidden="true"'}>✕</button>
  </li>`;
}

function renderRecientes() {
  const ul = $("#recientes");
  const lista = movimientos.filter((m) => m.tipo === "gasto").slice(0, 5);
  ul.innerHTML = lista.length ? lista.map(htmlMov).join("") : `<li class="vacio">Aún no registras gastos.</li>`;
}

function renderHistorial() {
  const cont = $("#historialLista");
  const lista = movimientos.filter((m) =>
    filtro === "todo" ? true : filtro === "gasto" ? m.tipo === "gasto" || m.tipo === "fijo" : m.tipo === "boveda" || m.tipo === "retiro"
  );
  if (!lista.length) {
    cont.innerHTML = `<p class="vacio">No hay movimientos todavía.</p>`;
    return;
  }
  const grupos = new Map();
  for (const m of lista) {
    if (!grupos.has(m.dia)) grupos.set(m.dia, []);
    grupos.get(m.dia).push(m);
  }
  cont.innerHTML = [...grupos.entries()]
    .map(([dia, movs]) => {
      const gastado = movs.filter((m) => m.tipo === "gasto").reduce((a, m) => a + (Number(m.monto) || 0), 0);
      return `<div class="dia">
        <div class="dia__head"><span>${esc(etiquetaDia(dia))}</span>${gastado ? `<b>Gastado ${fmt(gastado)}</b>` : ""}</div>
        <ul class="lista">${movs.map(htmlMov).join("")}</ul>
      </div>`;
    })
    .join("");
}

function renderCiclo(c) {
  // Solo rellenamos el formulario cuando los datos guardados cambian,
  // para no borrar lo que estás escribiendo.
  const form = $("#formCiclo");
  const firma = JSON.stringify([estado.saldoTotal, estado.fechaProximoPago, estado.incluirHoy, estado.configurado]);
  if (firma !== form.dataset.firma && !form.contains(document.activeElement)) {
    form.dataset.firma = firma;
    $("#cicloSaldo").value = estado.configurado || estado.saldoTotal ? round2(estado.saldoTotal).toFixed(2) : "";
    $("#cicloFecha").value = estado.fechaProximoPago || "";
    $("#cicloIncluirHoy").checked = estado.incluirHoy !== false;
  }
  $("#cicloBase").textContent = estado.configurado
    ? `Ciclo iniciado con ${fmt(c.saldoBase)} libres para el ahorro. Si corriges tu saldo aquí, la base del ahorro no cambia; para cambiarla inicia un nuevo ciclo.`
    : "";
  $("#cicloBase").hidden = !estado.configurado;
  $("#btnNuevoCiclo").hidden = !estado.configurado;
}

function renderFijos(c) {
  const fijos = estado.gastosFijos || [];
  $("#fijosPendientes").textContent = `${fmt(c.sumaGastosFijosPendientes)} pendientes`;
  $("#listaFijos").innerHTML = fijos.length
    ? fijos
        .map(
          (f) => `<li class="fijo ${f.pagado ? "pagado" : ""}">
        <button class="fijo__check" data-fijo="${esc(f.id)}" aria-label="${f.pagado ? "Marcar como pendiente" : "Marcar como pagado"}: ${esc(f.nombre)}" aria-pressed="${!!f.pagado}">✓</button>
        <span class="fijo__nombre">${esc(f.nombre)}</span>
        <span class="fijo__monto mono">${fmt(f.monto)}</span>
        <button class="borrar" data-accion="fijo" data-id="${esc(f.id)}" aria-label="Quitar ${esc(f.nombre)}">✕</button>
      </li>`
        )
        .join("")
    : `<li class="vacio">Sin gastos fijos. Agrega renta, internet, préstamos…</li>`;
}

// ---------- Acciones ----------
function registrarGasto(monto, cat, nota) {
  const mov = nuevoMov({ tipo: "gasto", monto, categoria: cat, nota });
  confirmar({ estado: { saldoTotal: { inc: -monto } }, agregar: [mov] });
  toast(`Gasto de ${fmt(monto)} guardado`, { accion: "Deshacer", fn: () => borrarMovimiento(mov.id, true) });
}

function borrarMovimiento(id, silencioso = false) {
  const m = movimientos.find((x) => x.id === id);
  if (!m) return;
  const monto = Number(m.monto) || 0;
  const ops = { borrar: [id] };
  if (m.tipo === "gasto") ops.estado = { saldoTotal: { inc: monto } };
  else if (m.tipo === "boveda") ops.estado = { ahorroExtraAcumulado: { inc: -monto } };
  else if (m.tipo === "retiro") ops.estado = { ahorroExtraAcumulado: { inc: monto } };
  else if (m.tipo === "fijo") {
    const fijos = (estado.gastosFijos || []).map((f) => (f.movId === id ? { ...f, pagado: false, movId: null } : f));
    ops.estado = { saldoTotal: { inc: monto }, gastosFijos: fijos };
  } else return; // ajustes y ciclos no se borran
  confirmar(ops);
  if (!silencioso) toast("Movimiento borrado");
}

function toggleFijo(id) {
  const fijos = estado.gastosFijos || [];
  const f = fijos.find((x) => x.id === id);
  if (!f) return;
  const monto = Number(f.monto) || 0;
  if (!f.pagado) {
    const mov = nuevoMov({ tipo: "fijo", monto, nota: f.nombre, fijoId: f.id });
    confirmar({
      estado: { saldoTotal: { inc: -monto }, gastosFijos: fijos.map((x) => (x.id === id ? { ...x, pagado: true, movId: mov.id } : x)) },
      agregar: [mov],
    });
    toast(`${f.nombre} pagado: ${fmt(monto)} descontado de tu saldo`);
  } else {
    confirmar({
      estado: { saldoTotal: { inc: monto }, gastosFijos: fijos.map((x) => (x.id === id ? { ...x, pagado: false, movId: null } : x)) },
      borrar: f.movId ? [f.movId] : [],
    });
  }
}

function quitarFijo(id) {
  confirmar({ estado: { gastosFijos: (estado.gastosFijos || []).filter((f) => f.id !== id) } });
}

function setTab(tab, enfocar) {
  document.body.dataset.tab = tab;
  $$(".tab").forEach((t) => t.classList.toggle("activo", t.dataset.go === tab));
  window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  if (enfocar) setTimeout(() => enfocar.focus(), 50);
}

const esEscritorio = () => matchMedia("(min-width: 1024px)").matches;

// ---------- Modal ----------
let modalSubmit = null;
function abrirModal({ titulo, html, onSubmit }) {
  $("#modalTitulo").textContent = titulo;
  $("#modalForm").innerHTML = `${html}
    <div class="modal__botones">
      <button type="button" class="btn btn--sec" data-cerrar>Cancelar</button>
      <button type="submit" class="btn btn--primario">Confirmar</button>
    </div>`;
  modalSubmit = onSubmit;
  $("#modal").hidden = false;
  const primero = $("#modalForm input");
  if (primero && !matchMedia("(pointer: coarse)").matches) primero.focus();
}
function cerrarModal() {
  $("#modal").hidden = true;
  modalSubmit = null;
}

const campoMonto = (id, valor = "", label = "Monto") => `
  <label class="campo"><span class="campo__label">${label}</span>
    <div class="input input--prefijo"><span class="mono">$</span><input class="mono" type="text" inputmode="decimal" id="${id}" value="${valor}" placeholder="0.00" /></div>
  </label>`;

function modalBoveda() {
  const c = calcular(estado, movimientos);
  abrirModal({
    titulo: "Mandar a la bóveda",
    html: `<p class="nota">Este dinero sale de tu disponible y queda escondido. Lo que mandes de más hará que tu límite de los próximos días baje.</p>
      ${campoMonto("mMonto", c.sobranteHoy > 0 ? c.sobranteHoy.toFixed(2) : "")}`,
    onSubmit() {
      const monto = parseMonto($("#mMonto").value);
      const maximo = Math.max(0, calcular(estado, movimientos).saldoDisponible);
      if (!(monto > 0)) return toast("Escribe un monto mayor a 0", { error: true });
      if (monto > maximo + 0.001) return toast(`Solo tienes ${fmt(maximo)} disponibles`, { error: true });
      const mov = nuevoMov({ tipo: "boveda", monto, nota: "Sobrante del día" });
      confirmar({ estado: { ahorroExtraAcumulado: { inc: monto } }, agregar: [mov] });
      toast("Guardado en la bóveda 🔒");
      return true;
    },
  });
}

function modalRetiro() {
  const extra = Number(estado.ahorroExtraAcumulado) || 0;
  abrirModal({
    titulo: "Retirar de la bóveda",
    html: `<p class="nota">Puedes retirar el extra acumulado${ojoAbierto ? ` (${fmt(extra)})` : ""}. Para liberar el porcentaje del ciclo, bájalo a 0%. El dinero regresa a tu disponible.</p>
      ${campoMonto("mMonto")}
      <label class="campo"><span class="campo__label">Motivo (opcional)</span><div class="input"><input type="text" id="mNota" maxlength="60" placeholder="Ej. Emergencia" /></div></label>`,
    onSubmit() {
      const monto = parseMonto($("#mMonto").value);
      if (!(monto > 0)) return toast("Escribe un monto mayor a 0", { error: true });
      if (monto > extra + 0.001) return toast("No tienes tanto en el extra de la bóveda", { error: true });
      const mov = nuevoMov({ tipo: "retiro", monto, nota: $("#mNota").value.trim() });
      confirmar({ estado: { ahorroExtraAcumulado: { inc: -monto } }, agregar: [mov] });
      toast("Retiro registrado");
      return true;
    },
  });
}

function modalNuevoCiclo() {
  const c = calcular(estado, movimientos);
  abrirModal({
    titulo: "Nuevo ciclo",
    html: `<p class="nota">Escribe cuánto tienes ahora en total (con lo que te acaban de pagar) y la fecha de tu siguiente pago.</p>
      ${campoMonto("mSaldo", "", "Saldo total actual")}
      <label class="campo"><span class="campo__label">Fecha del siguiente pago</span><div class="input"><input type="date" id="mFecha" /></div></label>
      <label class="switch"><input type="checkbox" id="mGuardar" checked /><span class="switch__ui" aria-hidden="true"></span>
        <span class="switch__txt"><b>Guardar el ahorro de este ciclo</b><small>Pasa el ${c.porcentajeAhorro}% apartado al extra acumulado de la bóveda.</small></span></label>
      <label class="switch"><input type="checkbox" id="mFijos" checked /><span class="switch__ui" aria-hidden="true"></span>
        <span class="switch__txt"><b>Reiniciar gastos fijos</b><small>Vuelven a quedar pendientes para este ciclo.</small></span></label>`,
    onSubmit() {
      const saldo = parseMonto($("#mSaldo").value);
      const fecha = $("#mFecha").value;
      if (!(saldo >= 0)) return toast("Escribe tu saldo actual", { error: true });
      if (!fecha || fecha <= hoyISO()) return toast("La fecha del siguiente pago debe ser futura", { error: true });
      const extraNuevo = round2((Number(estado.ahorroExtraAcumulado) || 0) + ($("#mGuardar").checked ? c.ahorroPorcentajeMonto : 0));
      const cambios = {
        saldoTotal: saldo,
        saldoBase: round2(Math.max(0, saldo - extraNuevo)),
        ahorroExtraAcumulado: extraNuevo,
        fechaProximoPago: fecha,
        configurado: true,
      };
      if ($("#mFijos").checked) cambios.gastosFijos = (estado.gastosFijos || []).map((f) => ({ ...f, pagado: false, movId: null }));
      confirmar({ estado: cambios, agregar: [nuevoMov({ tipo: "ciclo", monto: saldo, nota: "Nuevo ciclo" })] });
      toast("¡Nuevo ciclo iniciado!");
      return true;
    },
  });
}

// ---------- Toasts ----------
function toast(texto, { error = false, accion, fn } = {}) {
  const el = document.createElement("div");
  el.className = `toast${error ? " toast--error" : ""}`;
  el.innerHTML = `<span>${esc(texto)}</span>${accion ? `<button type="button">${esc(accion)}</button>` : ""}`;
  if (accion) {
    $("button", el).addEventListener("click", () => {
      fn?.();
      el.remove();
    });
  }
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), accion ? 5000 : 3200);
  return false;
}

// ---------- Eventos ----------
function montarEventos() {
  // Categorías
  $("#chipsCategoria").innerHTML = CATEGORIAS.map(
    (c) => `<button type="button" class="chip ${c.id === categoria ? "activo" : ""}" data-cat="${c.id}" role="radio" aria-checked="${c.id === categoria}">${c.ico} ${c.nombre}</button>`
  ).join("");
  $("#chipsCategoria").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    categoria = b.dataset.cat;
    $$("#chipsCategoria .chip").forEach((x) => {
      x.classList.toggle("activo", x === b);
      x.setAttribute("aria-checked", String(x === b));
    });
  });

  // Registrar gasto
  $("#formGasto").addEventListener("submit", (e) => {
    e.preventDefault();
    const monto = parseMonto($("#gastoMonto").value);
    if (!(monto > 0)) {
      toast("Escribe un monto mayor a 0", { error: true });
      $("#gastoMonto").focus();
      return;
    }
    registrarGasto(monto, categoria, $("#gastoNota").value.trim());
    $("#gastoMonto").value = "";
    $("#gastoNota").value = "";
    document.activeElement?.blur();
  });

  // Tabs (móvil)
  $(".tabbar").addEventListener("click", (e) => {
    const t = e.target.closest("[data-go]");
    if (t) setTab(t.dataset.go);
  });

  $("#btnConfigurar").addEventListener("click", () => {
    if (esEscritorio()) {
      $("#ciclo").scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => $("#cicloSaldo").focus(), 300);
    } else setTab("ajustes", $("#cicloSaldo"));
  });

  // Bóveda
  $("#btnOjo").addEventListener("click", () => {
    ojoAbierto = !ojoAbierto;
    render();
  });
  $("#chipsPct").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pct]");
    if (!b) return;
    if (b.dataset.pct === "custom") {
      const f = $("#formPctCustom");
      f.hidden = !f.hidden;
      if (!f.hidden) {
        $("#pctCustom").value = estado.porcentajeAhorro ?? "";
        $("#pctCustom").focus();
      }
      return;
    }
    $("#formPctCustom").hidden = true;
    confirmar({ estado: { porcentajeAhorro: Number(b.dataset.pct) } });
  });
  $("#formPctCustom").addEventListener("submit", (e) => {
    e.preventDefault();
    const n = parseMonto($("#pctCustom").value);
    if (!(n >= 0 && n <= 100)) return toast("El porcentaje va de 0 a 100", { error: true });
    confirmar({ estado: { porcentajeAhorro: n } });
    $("#formPctCustom").hidden = true;
  });
  $("#btnSobrante").addEventListener("click", modalBoveda);
  $("#btnRetirar").addEventListener("click", modalRetiro);

  // Historial: filtros
  $("#filtros").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    filtro = b.dataset.f;
    $$("#filtros .chip").forEach((x) => {
      x.classList.toggle("activo", x === b);
      x.setAttribute("aria-checked", String(x === b));
    });
    renderHistorial();
  });

  // Borrar con doble toque (movimientos y fijos)
  let pendiente = null;
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".borrar");
    if (!b || b.classList.contains("borrar--vacio")) return;
    if (pendiente && pendiente.el === b) {
      clearTimeout(pendiente.t);
      pendiente = null;
      if (b.dataset.accion === "fijo") quitarFijo(b.dataset.id);
      else borrarMovimiento(b.dataset.id);
      return;
    }
    if (pendiente) {
      pendiente.el.classList.remove("confirmar");
      pendiente.el.textContent = "✕";
      clearTimeout(pendiente.t);
    }
    b.classList.add("confirmar");
    b.textContent = "¿Borrar?";
    pendiente = {
      el: b,
      t: setTimeout(() => {
        b.classList.remove("confirmar");
        b.textContent = "✕";
        pendiente = null;
      }, 3000),
    };
  });

  // Ciclo
  $("#formCiclo").addEventListener("submit", (e) => {
    e.preventDefault();
    const saldo = parseMonto($("#cicloSaldo").value);
    const fecha = $("#cicloFecha").value;
    const incluirHoy = $("#cicloIncluirHoy").checked;
    if (!(saldo >= 0)) return toast("Escribe tu saldo actual", { error: true });
    if (!fecha) return toast("Elige la fecha de tu próximo pago", { error: true });
    if (fecha < hoyISO()) return toast("La fecha de pago ya pasó: elige una futura", { error: true });
    const cambios = { fechaProximoPago: fecha, incluirHoy };
    const agregar = [];
    if (!estado.configurado) {
      Object.assign(cambios, { saldoTotal: saldo, saldoBase: round2(Math.max(0, saldo - (Number(estado.ahorroExtraAcumulado) || 0))), configurado: true });
      agregar.push(nuevoMov({ tipo: "ciclo", monto: saldo, nota: "Inicio" }));
    } else {
      const diff = round2(saldo - (Number(estado.saldoTotal) || 0));
      if (Math.abs(diff) >= 0.01) {
        cambios.saldoTotal = saldo;
        agregar.push(nuevoMov({ tipo: "ajuste", monto: diff }));
      }
    }
    confirmar({ estado: cambios, agregar });
    document.activeElement?.blur();
    toast("Ciclo guardado");
    if (!esEscritorio()) setTab("hoy");
  });
  $("#cicloIncluirHoy").addEventListener("change", (e) => {
    if (estado.configurado) confirmar({ estado: { incluirHoy: e.target.checked } });
  });
  $("#btnNuevoCiclo").addEventListener("click", modalNuevoCiclo);

  // Fijos
  $("#formFijo").addEventListener("submit", (e) => {
    e.preventDefault();
    const nombre = $("#fijoNombre").value.trim();
    const monto = parseMonto($("#fijoMonto").value);
    if (!nombre) return toast("Ponle nombre al gasto fijo", { error: true });
    if (!(monto > 0)) return toast("Escribe un monto mayor a 0", { error: true });
    confirmar({ estado: { gastosFijos: [...(estado.gastosFijos || []), { id: genId(10), nombre, monto, pagado: false, movId: null }] } });
    $("#fijoNombre").value = "";
    $("#fijoMonto").value = "";
    $("#fijoNombre").focus();
  });
  $("#listaFijos").addEventListener("click", (e) => {
    const b = e.target.closest("[data-fijo]");
    if (b) toggleFijo(b.dataset.fijo);
  });

  // Sincronización
  $("#btnCopiar").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(codigo);
      toast("Código copiado");
    } catch {
      toast("No se pudo copiar; selecciónalo a mano", { error: true });
    }
  });
  $("#formCodigo").addEventListener("submit", (e) => {
    e.preventDefault();
    const nuevo = $("#codigoNuevo").value.trim().toLowerCase();
    if (!/^[a-z0-9-]{12,40}$/.test(nuevo)) return toast("Ese código no es válido", { error: true });
    if (nuevo === codigo) return toast("Ya estás usando ese código");
    codigo = nuevo;
    localStorage.setItem(LS_CODIGO, codigo);
    cargarCache();
    $("#codigoNuevo").value = "";
    render();
    escucharCodigo();
    toast("Listo: ahora ves los datos de ese código");
  });

  // Modal
  $("#modal").addEventListener("click", (e) => {
    if (e.target.closest("[data-cerrar]")) cerrarModal();
  });
  $("#modalForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (modalSubmit?.() === true) cerrarModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#modal").hidden) cerrarModal();
  });

  // Cambio de día y conexión
  const revisarDia = () => {
    if (hoyISO() !== ultimoDia) {
      ultimoDia = hoyISO();
      render();
    }
  };
  setInterval(revisarDia, 60_000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && revisarDia());
  addEventListener("online", () => setSync("pendiente", "Reconectando…"));
  addEventListener("offline", () => setSync("offline", "Sin internet · guardado local"));
}

// ---------- Arranque ----------
montarEventos();
render();
setSync(navigator.onLine ? "pendiente" : "offline", navigator.onLine ? "Conectando…" : "Sin internet · guardado local");
iniciarFirebase();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
