// =============================================================
//  God's Plan · Finanzas — interfaz y estado
// =============================================================
import { calcular, hoyISO, round2, mesDe, proximoPago } from "./calc.js";

// ---------- Constantes ----------
const CAT_GASTO = [
  { id: "Comida", i: "ph-hamburger" },
  { id: "Transporte", i: "ph-train" },
  { id: "Antojos", i: "ph-cookie" },
  { id: "Hogar", i: "ph-house" },
  { id: "Servicios", i: "ph-lightning" },
  { id: "Ocio", i: "ph-film-strip" },
  { id: "Salud", i: "ph-heartbeat" },
  { id: "Ropa", i: "ph-t-shirt" },
  { id: "Otro", i: "ph-dots-three-circle" },
];
const CAT_INGRESO = [
  { id: "Nómina", i: "ph-money" },
  { id: "Bono", i: "ph-star" },
  { id: "Negocio", i: "ph-storefront" },
  { id: "Regalo", i: "ph-gift" },
  { id: "Otro", i: "ph-dots-three-circle" },
];

const ESTADO_INICIAL = {
  version: 2,
  configurado: false,
  saldoTotal: 0,
  ahorroBoveda: 0,
  porcentajeAhorro: 10,
  ciclo: { frecuencia: "quincenal", dia1: 15, dia2: 30, diaMensual: 1, fechaManual: "", ajustarHabil: true, incluirHoy: true },
  limiteManual: { activo: false, monto: 0 },
  horizonte: { activo: false, ingresoBase: 0 },
  gastosFijos: [],
  deudas: [],
  prestamos: [],
  moneda: "MXN",
};

const LS_CODIGO = "gpf.codigo";
const lsCache = (c) => `gpf.cache.${c}`;

// ---------- Utilidades ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const dinero = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const fmt = (n) => dinero.format(round2(n) || 0);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const clonar = (o) => JSON.parse(JSON.stringify(o));

function parseMonto(t) {
  const s = String(t ?? "").replace(/[$\s,]/g, "");
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? round2(n) : NaN;
}
const fechaLocal = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const fLarga = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long" });
const fCorta = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });
const fMesAnio = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const fHora = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit" });
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function etiquetaDia(iso) {
  if (iso === hoyISO()) return "Hoy";
  if (iso === hoyISO(new Date(Date.now() - 86_400_000))) return "Ayer";
  return mayus(fLarga.format(fechaLocal(iso)));
}
function genId(n = 20) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => abc[b % abc.length]).join("");
}
function generarCodigo() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const s = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => abc[b % abc.length]).join("");
  return `gp-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`;
}
const localDateTime = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

// ---------- Estado ----------
let codigo = localStorage.getItem(LS_CODIGO);
if (!codigo) {
  codigo = generarCodigo();
  localStorage.setItem(LS_CODIGO, codigo);
}
let estado = clonar(ESTADO_INICIAL);
let movimientos = [];
let fb = null;
let dejarDeEscuchar = null;
let vista = "inicio";
let filtro = "todo";
let ojoAbierto = false;
let codigoVisible = false;
const RE_CODIGO = /^gp-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/;
let ultimoDia = hoyISO();
let migrado = false;
cargarCache();

/** Completa campos que falten y convierte datos de la versión 1. */
function normalizar(data) {
  const e = { ...clonar(ESTADO_INICIAL), ...data };
  e.ciclo = { ...ESTADO_INICIAL.ciclo, ...(data.ciclo || {}) };
  e.limiteManual = { ...ESTADO_INICIAL.limiteManual, ...(data.limiteManual || {}) };
  e.horizonte = { ...ESTADO_INICIAL.horizonte, ...(data.horizonte || {}) };
  if (!data.version || data.version < 2) {
    if (data.fechaProximoPago && !data.ciclo) e.ciclo = { ...e.ciclo, frecuencia: "manual", fechaManual: data.fechaProximoPago, incluirHoy: data.incluirHoy !== false };
    if (data.ahorroBoveda === undefined) {
      const pct = Number(data.porcentajeAhorro) || 0;
      e.ahorroBoveda = round2((Number(data.ahorroExtraAcumulado) || 0) + (Number(data.saldoBase) || 0) * (pct / 100));
    }
    e.gastosFijos = (data.gastosFijos || []).map((f) => ({
      id: f.id, nombre: f.nombre, monto: Number(f.monto) || 0, dia: Number(f.dia) || new Date().getDate(),
      ignorar: !!f.ignorar, pagadoMes: f.pagadoMes || (f.pagado ? mesDe(hoyISO()) : null), movId: f.movId || null,
    }));
    e.version = 2;
    if (data.configurado || data.saldoTotal) e.configurado = true;
  }
  return e;
}

function cargarCache() {
  try {
    const c = JSON.parse(localStorage.getItem(lsCache(codigo)) || "null");
    estado = normalizar(c?.estado || {});
    movimientos = Array.isArray(c?.movimientos) ? c.movimientos : [];
  } catch {
    estado = clonar(ESTADO_INICIAL);
    movimientos = [];
  }
}
let tGuardar;
function guardarCache() {
  clearTimeout(tGuardar);
  tGuardar = setTimeout(() => {
    try { localStorage.setItem(lsCache(codigo), JSON.stringify({ estado, movimientos: movimientos.slice(0, 500) })); } catch {}
  }, 120);
}

// ---------- Escrituras ----------
function confirmar(ops) {
  aplicarLocal(ops);
  guardarCache();
  render();
  enviar(ops);
  revisarAvisoCodigo();
}

/** Una sola vez, después de 3 movimientos: recordar guardar el código de recuperación. */
let avisoPendiente = false;
function revisarAvisoCodigo() {
  try {
    if (avisoPendiente || localStorage.getItem("gpf.avisoCodigo") || movimientos.length < 3) return;
  } catch { return; }
  avisoPendiente = true;
  const intentar = () => {
    // Si hay otro modal abierto, lo intentamos de nuevo en un rato (no se pierde)
    if (!$("#modal").hidden) return setTimeout(intentar, 4000);
    avisoPendiente = false;
    try { localStorage.setItem("gpf.avisoCodigo", "1"); } catch {}
    abrirModal(
      "Guarda tu código",
      `<p class="ayuda">Tus datos viven en la nube con este código. Si Safari borra los datos de la página o cambias de iPhone, lo vas a necesitar para recuperarlos. Guárdalo en tus notas o en un lugar seguro (no lo compartas).</p>
       <div class="codigo"><code class="num">${esc(codigo)}</code></div>
       <div class="botones-modal"><button type="submit" class="btn btn--rojo"><i class="ph-bold ph-copy"></i> Copiar código</button></div>`,
      () => { navigator.clipboard?.writeText(codigo).then(() => toast("Código copiado"), () => toast("Cópialo a mano", { error: true })); return true; }
    );
  };
  setTimeout(intentar, 3500);
}
function enviar(ops) {
  if (!fb) return;
  try {
    fb.aplicar(codigo, ops).promesa.catch(manejarError);
  } catch (e) {
    manejarError(e);
  }
}
function aplicarLocal({ estado: cambios, agregar = [], borrar = [] }) {
  if (cambios) {
    for (const [k, v] of Object.entries(cambios)) {
      estado[k] = v && typeof v === "object" && !Array.isArray(v) && "inc" in v ? round2((Number(estado[k]) || 0) + v.inc) : v;
    }
  }
  const fuera = new Set([...borrar, ...agregar.map((m) => m.id)]);
  if (fuera.size) movimientos = movimientos.filter((m) => !fuera.has(m.id));
  if (agregar.length) movimientos = [...agregar, ...movimientos].sort((a, b) => b.ts - a.ts);
}
/** Cambio a la bóveda que nunca la deja en negativo. */
const incBoveda = (delta) => ({ inc: round2(Math.max(Number(delta) || 0, -Math.max(0, Number(estado.ahorroBoveda) || 0))) });
const nuevoMov = (d) => ({ id: genId(), ts: Date.now(), dia: hoyISO(), nota: "", categoria: "", ...d });

// ---------- Firebase ----------
async function iniciarFirebase() {
  try {
    fb = await import("./firebase.js");
  } catch (e) {
    console.error(e);
    setSync("error", "Sin Firebase");
    toast("No se pudo conectar con Firebase: se guarda solo en este dispositivo", { error: true });
    return;
  }
  fb.alCambiarSesion(alCambiarSesion);
}

// ---------- Cuenta (usuario + contraseña) ----------
const RE_USUARIO = /^[a-z0-9._-]{3,20}$/;
let usuarioActual = null;
let modoAuth = "entrar";

async function alCambiarSesion(user) {
  usuarioActual = user;
  $("#cuentaUsuario").textContent = user ? fb.nombreDe(user) : "—";
  if (!user) {
    dejarDeEscuchar?.();
    dejarDeEscuchar = null;
    mostrarAuth(true);
    return;
  }
  mostrarAuth(false);
  try {
    const suyo = await fb.leerCodigoUsuario(user.uid);
    if (suyo && suyo !== codigo) {
      // Esta cuenta ya tiene datos: los cargo en este dispositivo
      codigo = suyo;
      localStorage.setItem(LS_CODIGO, codigo);
      cargarCache();
    } else if (!suyo) {
      // Cuenta nueva: se queda con los datos que ya hay en este dispositivo
      fb.guardarCodigoUsuario(user.uid, codigo, fb.nombreDe(user)).catch(manejarError);
    }
  } catch (e) {
    console.warn("No pude leer la cuenta, sigo con el código de este dispositivo", e);
  }
  render();
  escuchar();
}

function mostrarAuth(si) {
  $("#auth").hidden = !si;
  document.body.classList.toggle("sin-sesion", si);
  if (si) {
    pintarModoAuth();
    setTimeout(() => $("#authUsuario").focus(), 50);
  }
}

function pintarModoAuth() {
  const reg = modoAuth === "registro";
  $("#authTitulo").textContent = reg ? "Crear cuenta" : "Entrar";
  $("#authAyuda").textContent = reg
    ? "Elige un usuario y una contraseña. Con ellos entras desde cualquier dispositivo."
    : "Escribe tu usuario y tu contraseña.";
  $("#authPass2Campo").hidden = !reg;
  $("#authPass").autocomplete = reg ? "new-password" : "current-password";
  $("#authEnviar").textContent = reg ? "Crear cuenta" : "Entrar";
  $("#authCambiar").textContent = reg ? "Ya tengo cuenta, entrar" : "No tengo cuenta, crear una";
}

function mensajeAuth(err) {
  const c = err?.code || "";
  if (c.includes("email-already-in-use")) return "Ese usuario ya existe, elige otro";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found") || c.includes("invalid-email"))
    return "Usuario o contraseña incorrectos";
  if (c.includes("weak-password")) return "La contraseña debe tener al menos 6 caracteres";
  if (c.includes("too-many-requests")) return "Demasiados intentos, espera un rato";
  if (c.includes("network-request-failed")) return "Sin internet, intenta otra vez";
  if (c.includes("operation-not-allowed") || c.includes("configuration-not-found"))
    return "Activa Correo/contraseña en Firebase Authentication (ver README)";
  return "No se pudo, intenta otra vez";
}

async function enviarAuth(e) {
  e.preventDefault();
  if (!fb) return toast("Sin conexión con Firebase", { error: true });
  const usuario = $("#authUsuario").value.trim().toLowerCase();
  const pass = $("#authPass").value;
  if (!RE_USUARIO.test(usuario)) return toast("Usuario: de 3 a 20 letras o números, sin espacios", { error: true });
  if (pass.length < 6) return toast("La contraseña debe tener al menos 6 caracteres", { error: true });
  if (modoAuth === "registro" && pass !== $("#authPass2").value) return toast("Las contraseñas no coinciden", { error: true });
  const btn = $("#authEnviar");
  btn.disabled = true;
  try {
    if (modoAuth === "registro") await fb.registrar(usuario, pass);
    else await fb.entrar(usuario, pass);
    $("#authPass").value = "";
    $("#authPass2").value = "";
    toast(modoAuth === "registro" ? `Cuenta creada, hola ${usuario}` : `Hola ${usuario}`);
  } catch (err) {
    console.error(err);
    toast(mensajeAuth(err), { error: true });
  } finally {
    btn.disabled = false;
  }
}

async function cerrarSesion() {
  if (!fb) return;
  try {
    await fb.salir();
  } catch (e) {
    return toast("No se pudo cerrar sesión", { error: true });
  }
  // Este dispositivo empieza limpio para que la siguiente cuenta no vea estos datos
  codigo = generarCodigo();
  localStorage.setItem(LS_CODIGO, codigo);
  estado = clonar(ESTADO_INICIAL);
  movimientos = [];
  modoAuth = "entrar";
  render();
}
function escuchar() {
  if (!fb) return;
  dejarDeEscuchar?.();
  const mio = codigo;
  migrado = false;
  dejarDeEscuchar = fb.escuchar(codigo, {
    onEstado(data, meta) {
      if (mio !== codigo) return;
      if (!data) {
        if (!meta.fromCache) fb.crearEspacio(codigo, { ...estado, creado: Date.now() }).catch(manejarError);
      } else {
        estado = normalizar(data);
        if ((!data.version || data.version < 2) && !migrado && !meta.fromCache) {
          migrado = true;
          fb.crearEspacio(codigo, estado).catch(manejarError);
        }
      }
      actualizarSync(meta);
      guardarCache();
      render();
    },
    onMovimientos(lista, meta) {
      if (mio !== codigo) return;
      if (!lista.length && meta.fromCache && movimientos.length) return;
      movimientos = lista;
      actualizarSync(meta);
      guardarCache();
      render();
    },
    onError: manejarError,
  });
}
function actualizarSync(meta) {
  if (!navigator.onLine) return setSync("offline", "Sin internet");
  if (meta.hasPendingWrites) return setSync("pendiente", "Guardando…");
  if (meta.fromCache) return setSync("pendiente", "Conectando…");
  setSync("ok", "En la nube");
}
function setSync(est, txt) {
  const el = $("#syncEstado");
  el.dataset.estado = est;
  $(".sync__txt", el).textContent = txt;
}
let ultimoError = 0;
function manejarError(err) {
  console.error("Firestore:", err);
  const c = err?.code || "";
  let msg = "Error al sincronizar";
  if (c.includes("permission-denied")) msg = "Firestore rechazó el acceso: publica las reglas (ver README)";
  else if (c.includes("not-found") || c.includes("failed-precondition")) msg = "Activa Firestore en tu proyecto de Firebase (ver README)";
  else if (c.includes("unavailable")) msg = "Sin conexión: se guardará al volver el internet";
  setSync("error", c.includes("unavailable") ? "Sin conexión" : "Error de sync");
  if (Date.now() - ultimoError > 8000) {
    ultimoError = Date.now();
    toast(msg, { error: true });
  }
}

// ---------- Render ----------
let calc = null;
function render() {
  calc = calcular(estado, movimientos, hoyISO());
  $("#fechaHoy").textContent = mayus(fMesAnio.format(new Date()));
  $("#codigoActual").textContent = codigoVisible ? codigo : codigo.replace(/^gp-(\w{4})-(\w{4})/, "gp-••••-••••");
  $("#btnVerCodigo").innerHTML = `<i class="ph-bold ${codigoVisible ? "ph-eye-slash" : "ph-eye"}"></i>`;
  renderInicio(calc);
  if (vista === "historial") renderHistorial();
  if (vista === "pagos") renderPagos(calc);
  if (vista === "ajustes") renderAjustes();
}

function renderInicio(c) {
  const conf = !!estado.configurado;
  $("#formSetup").hidden = conf;
  const monto = $("#restanteHoy");
  monto.textContent = fmt(c.excedidoHoy ? Math.abs(c.restanteHoy) : conf ? c.restanteHoy : 0);
  monto.classList.toggle("negativo", conf && c.excedidoHoy);
  $("#heroTitulo").textContent = conf && c.excedidoHoy ? "Te pasaste hoy por" : "Puedes gastar hoy";

  const badge = $("#badgeDias");
  badge.className = "badge";
  if (c.modo === "manual") { badge.textContent = "Manual"; badge.classList.add("badge--rojo"); }
  else if (c.modo === "horizonte") { badge.textContent = "Horizonte"; badge.classList.add("badge--azul"); }
  else badge.textContent = c.diasParaPago === null ? "Sin fecha" : plural(c.diasParaPago, "día", "días");

  const expl = $("#heroExpl");
  if (!conf) expl.textContent = "Escribe tu saldo para calcular cuánto puedes gastar al día.";
  else if (c.modo === "manual") expl.innerHTML = `<i class="ph-fill ph-push-pin rojo"></i> Límite manual: <strong>${fmt(c.limiteHoy)}</strong> diarios`;
  else if (c.modo === "horizonte") expl.innerHTML = `<span class="azul">Modo horizonte</span> · fondo proyectado <strong>${fmt(c.fondoHorizonte)}</strong>`;
  else expl.innerHTML = `Base segura: <strong>${fmt(c.limiteHoy)}/día</strong> · ${plural(c.diasRestantes, "día", "días")} por cubrir`;

  $("#barraGasto").style.width = `${(c.progresoGastado * 100).toFixed(1)}%`;
  $("#barraBoveda").style.width = `${(c.progresoBoveda * 100).toFixed(1)}%`;
  $("#barra").classList.toggle("excedida", c.excedidoHoy);
  $("#barra").setAttribute("aria-valuenow", Math.round((c.progresoGastado + c.progresoBoveda) * 100));
  $("#gastadoHoy").textContent = fmt(c.gastadoHoy);
  $("#bovedaHoy").textContent = fmt(c.bovedaHoy);
  $("#limiteHoy").textContent = fmt(c.limiteHoy);
  $("#saldoTotal").textContent = fmt(c.saldoTotal);
  const disp = $("#saldoDisponible");
  disp.textContent = fmt(c.saldoDisponible);
  disp.classList.toggle("negativo", c.saldoDisponible < 0);
  $("#proximoPago").textContent = c.fechaProximoPago ? fCorta.format(fechaLocal(c.fechaProximoPago)) : "—";

  const proy = $("#proyeccion");
  if (conf && c.limiteManana !== null && !c.sinDinero) {
    const txt = c.excedidoHoy
      ? `Por pasarte hoy, mañana tu límite baja a <b>${fmt(c.limiteManana)}</b>.`
      : c.limiteManana > c.limiteHoy + 0.005
        ? `Si no gastas más hoy, mañana tu límite sube a <b>${fmt(c.limiteManana)}</b>.`
        : `Mañana tu límite será de <b>${fmt(c.limiteManana)}</b>.`;
    proy.innerHTML = txt;
    proy.hidden = false;
  } else proy.hidden = true;

  $("#horizonte").hidden = !(conf && c.horizonteDisponible && c.modo !== "manual");
  $("#horizonteTxt").textContent = `Proyección ${palabraCiclo()} siguiente`;
  const bh = $("#btnHorizonte");
  bh.textContent = estado.horizonte.activo ? "Desactivar" : "Activar";
  bh.classList.toggle("activo", !!estado.horizonte.activo);

  const aviso = $("#aviso");
  aviso.className = "aviso";
  if (conf && c.sinDinero) {
    aviso.textContent = `Tus pagos fijos y tu bóveda superan tu saldo por ${fmt(Math.abs(c.saldoDisponible))}.`;
    aviso.hidden = false;
  } else if (conf && c.pendientes.length && vista === "inicio") {
    aviso.classList.add("aviso--warn");
    aviso.textContent = `Apartado para pagos fijos antes de tu pago: ${c.pendientes.map((f) => f.nombre).join(", ")} (${fmt(c.sumaGastosFijosPendientes)}).`;
    aviso.hidden = false;
  } else aviso.hidden = true;

  $("#balanceTotal").textContent = fmt(c.saldoTotal);
  $("#ingresosMes").textContent = fmt(c.ingresosMes);
  $("#gastosMes").textContent = fmt(c.gastosMes);

  const bm = $("#bovedaMonto");
  bm.textContent = ojoAbierto ? fmt(c.bovedaTotal) : "$ •••••";
  bm.classList.toggle("oculto", !ojoAbierto);
  $("#btnOjo").innerHTML = `<i class="ph-bold ${ojoAbierto ? "ph-eye-slash" : "ph-eye"}"></i>`;
  $("#btnOjo").setAttribute("aria-pressed", String(ojoAbierto));
  $("#bovedaPctTxt").textContent = `${c.porcentajeAhorro}%`;
  const bs = $("#btnSobrante");
  bs.disabled = !conf || c.sobranteHoy <= 0 || c.modo !== "auto";
  $("span", bs).textContent = c.sobranteHoy > 0 && c.modo === "auto" ? `Sobrante ${fmt(c.sobranteHoy)}` : "Mandar sobrante";
  $("#btnRetirar").disabled = c.bovedaTotal <= 0;

  $("#deudaTotal").textContent = fmt(c.deudaTotal);
  const pn = $("#prestamoNeto");
  pn.textContent = fmt(Math.abs(c.prestamoNeto));
  pn.className = `num grande ${c.prestamoNeto < 0 ? "rojo" : c.prestamoNeto > 0 ? "verde" : ""}`;

  const rec = movimientos.slice(0, 6);
  $("#recientes").innerHTML = rec.length ? rec.map(htmlTx).join("") : `<p class="vacio"><i class="ph-fill ph-ghost"></i>Sin actividad todavía</p>`;
}

function infoTx(m) {
  const hora = fHora.format(new Date(m.ts));
  switch (m.tipo) {
    case "ingreso": {
      const cat = CAT_INGRESO.find((c) => c.id === m.categoria) || CAT_INGRESO.at(-1);
      return { ico: cat.i, cls: "verde", titulo: m.nota || m.categoria || "Ingreso", sub: `${m.categoria || "Ingreso"} · ${hora}${m.aBoveda ? ` · ${ojoAbierto ? fmt(m.aBoveda) : "%"} a bóveda` : ""}`, monto: `+${fmt(m.monto)}`, mcls: "verde" };
    }
    case "boveda":
      return { ico: "ph-lock-key", cls: "rojo", titulo: m.nota || "Sobrante a la bóveda", sub: `Bóveda · ${hora}`, monto: ojoAbierto ? `→ ${fmt(m.monto)}` : "→ $•••", mcls: "gris" };
    case "retiro":
      return { ico: "ph-lock-key-open", cls: "azul", titulo: m.nota || "Retiro de la bóveda", sub: `Bóveda · ${hora}`, monto: ojoAbierto ? `← ${fmt(m.monto)}` : "← $•••", mcls: "gris" };
    case "ajuste":
    case "ciclo":
      return { ico: "ph-scales", cls: "", titulo: m.nota || "Ajuste de saldo", sub: `Ajuste · ${hora}`, monto: `${m.monto >= 0 ? "+" : "−"}${fmt(Math.abs(m.monto))}`, mcls: m.monto >= 0 ? "verde" : "" };
    default: {
      const cat = CAT_GASTO.find((c) => c.id === m.categoria) || (m.tipo === "fijo" ? CAT_GASTO[4] : CAT_GASTO.at(-1));
      const extra = m.fijoId || m.tipo === "fijo" ? " · Pago fijo" : m.deudaId ? " · Plazo de deuda" : m.ignorar ? " · Fuera del diario" : "";
      return { ico: cat.i, cls: "", titulo: m.nota || m.categoria || "Gasto", sub: `${m.categoria || "Gasto"} · ${hora}${extra}`, monto: `−${fmt(m.monto)}`, mcls: "" };
    }
  }
}
function htmlTx(m) {
  const t = infoTx(m);
  return `<button class="tx" data-mov="${esc(m.id)}">
    <span class="tx__izq"><span class="tx__ico ${t.cls ? "tx__ico--" + t.cls : ""}"><i class="ph-fill ${t.ico}"></i></span>
      <span class="tx__txt"><span class="tx__titulo" style="display:block">${esc(t.titulo)}</span><span class="tx__sub" style="display:block">${esc(t.sub)}</span></span></span>
    <span class="tx__monto num ${t.mcls ? "tx__monto--" + t.mcls : ""}">${t.monto}</span>
  </button>`;
}

let busqueda = "";
let mesFiltro = "";
const sinAcentos = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function renderHistorial() {
  // Meses disponibles para el filtro
  const sel = $("#histMes");
  const meses = [...new Set(movimientos.map((m) => mesDe(m.dia)))].sort().reverse();
  const opciones = `<option value="">Todos los meses</option>` + meses.map((ms) => `<option value="${ms}">${mayus(new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric" }).format(fechaLocal(ms + "-01")))}</option>`).join("");
  if (sel.dataset.opts !== opciones) { sel.innerHTML = opciones; sel.dataset.opts = opciones; }
  if (mesFiltro && !meses.includes(mesFiltro)) mesFiltro = "";
  sel.value = mesFiltro;
  const q = sinAcentos(busqueda.trim());
  const lista = movimientos.filter((m) =>
    (filtro === "todo" ? true : filtro === "ingreso" ? m.tipo === "ingreso" : filtro === "gasto" ? m.tipo === "gasto" || m.tipo === "fijo" : m.tipo === "boveda" || m.tipo === "retiro") &&
    (!mesFiltro || mesDe(m.dia) === mesFiltro) &&
    (!q || sinAcentos(`${m.nota} ${m.categoria} ${m.monto}`).includes(q))
  );
  const entradas = lista.filter((m) => m.tipo === "ingreso").reduce((a, m) => a + m.monto, 0);
  const salidas = lista.filter((m) => m.tipo === "gasto" || m.tipo === "fijo").reduce((a, m) => a + m.monto, 0);
  $("#histEntradas").textContent = fmt(entradas);
  $("#histSalidas").textContent = fmt(salidas);
  const cont = $("#historialLista");
  if (!lista.length) {
    cont.innerHTML = `<p class="vacio"><i class="ph-fill ph-ghost"></i>Nada por aquí</p>`;
    return;
  }
  const grupos = new Map();
  for (const m of lista) {
    if (!grupos.has(m.dia)) grupos.set(m.dia, []);
    grupos.get(m.dia).push(m);
  }
  cont.innerHTML = [...grupos.entries()]
    .map(([dia, ms]) => {
      const g = ms.filter((m) => m.tipo === "gasto" || m.tipo === "fijo").reduce((a, m) => a + m.monto, 0);
      return `<div class="grupo"><h3 class="grupo__t"><span>${esc(etiquetaDia(dia))}</span>${g ? `<b>−${fmt(g)}</b>` : ""}</h3><div class="lista-tx">${ms.map(htmlTx).join("")}</div></div>`;
    })
    .join("");
}

function renderPagos(c) {
  // Fijos
  const fijos = [...(estado.gastosFijos || [])].sort((a, b) => a.dia - b.dia);
  const pend = new Set(c.pendientes.map((f) => f.id));
  const mesActual = mesDe(hoyISO());
  $("#listaFijos").innerHTML = fijos.length
    ? fijos
        .map((f) => {
          const pagado = !!f.pagadoMes && f.pagadoMes >= mesActual;
          return `<div class="tx ${pagado ? "tx--pagado" : ""}">
          <button class="tx__izq" data-editar-fijo="${esc(f.id)}" style="flex:1;text-align:left">
            <span class="tx__ico ${pend.has(f.id) ? "tx__ico--rojo" : ""}"><i class="ph-fill ph-calendar-blank"></i></span>
            <span class="tx__txt"><span class="tx__titulo" style="display:block">${esc(f.nombre)} ${f.ignorar ? '<i class="ph-fill ph-eye-slash" title="No se aparta del diario"></i>' : ""}</span>
            <span class="tx__sub" style="display:block">Día ${f.dia} · ${fmt(f.monto)}${pend.has(f.id) ? " · apartado" : ""}</span></span>
          </button>
          <span class="tx__acciones">${pagado ? `<span class="cuadro cuadro--ok" title="Pagado este mes"><i class="ph-fill ph-check-circle"></i></span>` : `<button class="cuadro" data-pagar-fijo="${esc(f.id)}" aria-label="Pagar ${esc(f.nombre)}"><i class="ph-bold ph-check"></i></button>`}</span>
        </div>`;
        })
        .join("")
    : `<p class="vacio">Sin pagos fijos</p>`;

  // Deudas
  const deudas = estado.deudas || [];
  $("#listaDeudas").innerHTML = deudas.length
    ? deudas
        .map((d) => {
          const n = Math.max(1, Number(d.plazos) || 1);
          const cuota = d.total / n;
          const pagados = (d.pagos || []).filter(Boolean).length;
          const resta = d.total - cuota * pagados;
          const bubs = Array.from({ length: n }, (_, i) => `<button class="burbuja ${d.pagos?.[i] ? "pagada" : ""}" data-deuda="${esc(d.id)}" data-plazo="${i}" aria-label="Plazo ${i + 1}">${i + 1}</button>`).join("");
          return `<div class="deuda">
          <button class="deuda__cab" data-editar-deuda="${esc(d.id)}">
            <span><span class="tx__titulo" style="display:block">${esc(d.titulo)}</span><span class="tx__sub" style="display:block">Pago: ${fmt(cuota)} · ${pagados}/${n}</span></span>
            <b class="num rojo">${fmt(resta)}</b>
          </button>
          <div class="burbujas">${bubs}</div>
          <div class="progreso"><span style="width:${((pagados / n) * 100).toFixed(1)}%"></span></div>
        </div>`;
        })
        .join("")
    : `<p class="vacio">Libre de deudas</p>`;

  // Préstamos
  const ps = estado.prestamos || [];
  $("#meDeben").textContent = fmt(c.meDeben);
  $("#debo").textContent = fmt(c.debo);
  $("#listaPrestamos").innerHTML = ps.length
    ? ps
        .map((p) => {
          const md = p.tipo === "meDeben";
          return `<button class="tx" data-editar-prestamo="${esc(p.id)}">
          <span class="tx__izq"><span class="tx__ico tx__ico--${md ? "verde" : "rojo"}"><i class="ph-bold ${md ? "ph-arrow-up-right" : "ph-arrow-down-left"}"></i></span>
          <span class="tx__txt"><span class="tx__titulo" style="display:block">${esc(p.persona)}</span><span class="tx__sub" style="display:block">${md ? "Me debe" : "Le debo"}</span></span></span>
          <span class="tx__monto num tx__monto--${md ? "verde" : "gris"}">${fmt(p.monto)}</span>
        </button>`;
        })
        .join("")
    : `<p class="vacio">Sin préstamos activos</p>`;
}

function palabraCiclo(frec = estado.ciclo.frecuencia) {
  return frec === "mensual" ? "mes" : frec === "manual" ? "ciclo" : "quincena";
}
function renderAjustes() {
  const form = $("#formAjustes");
  if (form.contains(document.activeElement)) return;
  const cl = estado.ciclo;
  $("#setFrecuencia").value = cl.frecuencia;
  $("#setDia1").value = cl.dia1;
  $("#setDia2").value = cl.dia2;
  $("#setDiaMensual").value = cl.diaMensual;
  $("#setFechaManual").value = cl.fechaManual || "";
  $("#setHabil").checked = cl.ajustarHabil !== false;
  $("#setIncluirHoy").checked = cl.incluirHoy !== false;
  const sel = $("#setAhorro");
  const pct = String(estado.porcentajeAhorro);
  if (![...sel.options].some((o) => o.value === pct)) sel.add(new Option(`${pct}%`, pct));
  sel.value = pct;
  $("#setManual").checked = !!estado.limiteManual.activo;
  $("#setManualMonto").value = estado.limiteManual.monto || "";
  $("#setIngresoBase").value = estado.horizonte.ingresoBase || "";
  mostrarCamposAjustes();
}
function leerCicloForm() {
  return {
    frecuencia: $("#setFrecuencia").value,
    dia1: Number($("#setDia1").value),
    dia2: Number($("#setDia2").value),
    diaMensual: Number($("#setDiaMensual").value),
    fechaManual: $("#setFechaManual").value,
    ajustarHabil: $("#setHabil").checked,
    incluirHoy: $("#setIncluirHoy").checked,
  };
}
function mostrarCamposAjustes() {
  const f = $("#setFrecuencia").value;
  $("#boxCustom").hidden = f !== "quincenal-custom";
  $("#boxMensual").hidden = f !== "mensual";
  $("#boxManual").hidden = f !== "manual";
  $("#setHabil").closest(".check").hidden = f === "manual";
  const man = $("#setManual").checked;
  $("#boxLimiteManual").hidden = !man;
  $("#ayudaManual").hidden = !man;
  const pc = palabraCiclo(f);
  $("#lblIngresoBase").textContent = `Ingreso base por ${pc === "ciclo" ? "pago" : pc} (modo horizonte)`;
  const prox = proximoPago(hoyISO(), leerCicloForm());
  $("#setProximo").innerHTML = prox ? `Tu próximo pago: <b>${mayus(fLarga.format(fechaLocal(prox)))}</b>` : "Elige la fecha de tu próximo pago.";
}

// ---------- Navegación ----------
function irA(v) {
  vista = v;
  document.body.dataset.vista = v;
  $$(".nav__btn").forEach((b) => b.classList.toggle("activo", b.dataset.ir === v));
  window.scrollTo({ top: 0 });
  render();
}

// ---------- Modal genérico ----------
let alEnviar = null;
function abrirModal(titulo, html, onSubmit) {
  $("#modalTitulo").textContent = titulo;
  $("#modalForm").innerHTML = html;
  alEnviar = onSubmit;
  alBorrar = null;
  $("#modal").hidden = false;
  const p = $("#modalForm input[type=text]");
  if (p && !matchMedia("(pointer: coarse)").matches) p.focus();
}
function cerrarModal() {
  $("#modal").hidden = true;
  alEnviar = null;
}
const campoMontoGrande = (valor = "") => `<div class="monto-grande"><label for="mMonto">Monto</label><div class="campo-dinero"><span>$</span><input class="num" id="mMonto" type="text" inputmode="decimal" placeholder="0.00" value="${esc(valor)}" /></div></div>`;
const campoMonto = (id, label, valor = "") => `<label class="campo"><span>${label}</span><div class="campo-dinero chico"><span>$</span><input class="num" id="${id}" type="text" inputmode="decimal" placeholder="0.00" value="${esc(valor)}" /></div></label>`;
const botonesModal = (borrable, texto = "Guardar", color = "rojo") =>
  `<div class="botones-modal">${borrable ? `<button type="button" class="btn btn-borrar" data-borrar><i class="ph-bold ph-trash"></i></button>` : ""}<button type="submit" class="btn btn--${color}">${texto}</button></div>`;
let alBorrar = null;

// --- Movimiento (ingreso / gasto) ---
function modalTx(tipo, mov = null, extra = {}) {
  const cats = tipo === "ingreso" ? CAT_INGRESO : CAT_GASTO;
  let cat = mov?.categoria || extra.categoria || cats[0].id;
  const pct = Number(estado.porcentajeAhorro) || 0;
  const fecha = mov ? localDateTime(new Date(mov.ts)) : extra.fecha || localDateTime();
  const switchTipo = !mov && !extra.fijoId && !extra.deudaId
    ? `<div class="segmento segmento--tipo" id="mTipo"><button type="button" data-t="gasto" class="${tipo === "gasto" ? "activo" : ""}"><i class="ph-bold ph-minus"></i> Gasto</button><button type="button" data-t="ingreso" class="${tipo === "ingreso" ? "activo" : ""}"><i class="ph-bold ph-plus"></i> Ingreso</button></div>`
    : "";
  const html = `
    ${switchTipo}
    ${campoMontoGrande(mov ? mov.monto : extra.monto ?? "")}
    <div><p class="campo" style="text-align:center"><span>Categoría</span></p><div class="chips" id="mChips">${cats
      .map((c) => `<button type="button" class="chip ${c.id === cat ? "activo" : ""}" data-cat="${esc(c.id)}"><i class="ph-fill ${c.i}"></i> ${esc(c.id)}</button>`)
      .join("")}</div></div>
    <input type="text" id="mNota" maxlength="80" placeholder="Concepto / descripción" value="${esc(mov?.nota || extra.nota || "")}" />
    <input type="datetime-local" id="mFecha" value="${fecha}" aria-label="Fecha y hora" />
    ${extra.deudaId ? `<p class="ayuda">Se descuenta de tu saldo sin contar en el límite de hoy.</p>` : ""}
    ${tipo === "gasto" && !extra.fijoId && !extra.deudaId && !mov?.fijoId ? `<label class="check"><input type="checkbox" id="mIgnorar" ${mov?.ignorar ? "checked" : ""} /><span>No contar en el límite diario (gasto extraordinario)</span></label>` : ""}
    ${tipo === "ingreso" && !mov && pct > 0 ? `<label class="check"><input type="checkbox" id="mApartar" checked /><span><i class="ph-fill ph-lock-key rojo"></i> Apartar ${pct}% a la bóveda</span></label>` : ""}
    ${botonesModal(!!mov, "Guardar", tipo === "ingreso" ? "verde" : "rojo")}`;
  abrirModal(mov ? `Editar ${tipo}` : tipo === "ingreso" ? "Nuevo ingreso" : extra.fijoId ? "Pagar fijo" : extra.deudaId ? "Pagar plazo" : "Nuevo gasto", html, () => {
    const monto = parseMonto($("#mMonto").value);
    if (!(monto > 0)) return toast("Escribe un monto mayor a 0", { error: true });
    const fechaTxt = $("#mFecha").value || localDateTime();
    const d = new Date(fechaTxt);
    const datos = { tipo, monto, categoria: cat, nota: $("#mNota").value.trim(), ts: d.getTime(), dia: hoyISO(d) };
    if ($("#mIgnorar")?.checked) datos.ignorar = true;
    if (mov) {
      const nuevo = { ...mov, ...datos, ignorar: !!datos.ignorar };
      const diff = round2(monto - mov.monto);
      const cambios = {};
      if (diff) cambios.saldoTotal = { inc: tipo === "ingreso" ? diff : -diff };
      if (tipo === "ingreso" && Number(mov.aBoveda) > 0) {
        // Si cambias el monto del ingreso, lo apartado a la bóveda se ajusta en la misma proporción
        nuevo.aBoveda = round2((mov.aBoveda * monto) / mov.monto);
        const dB = round2(nuevo.aBoveda - mov.aBoveda);
        if (dB) cambios.ahorroBoveda = incBoveda(dB);
      }
      confirmar({ estado: Object.keys(cambios).length ? cambios : undefined, agregar: [nuevo] });
      toast("Movimiento actualizado");
    } else if (tipo === "ingreso") {
      const aBoveda = $("#mApartar")?.checked ? round2((monto * pct) / 100) : 0;
      const m = nuevoMov({ ...datos, aBoveda });
      confirmar({ estado: { saldoTotal: { inc: monto }, ahorroBoveda: { inc: aBoveda }, configurado: true }, agregar: [m] });
      toast(aBoveda ? `Ingreso guardado · ${pct}% a la bóveda` : "Ingreso guardado", { accion: "Deshacer", fn: () => borrarMov(m.id, true) });
    } else {
      const m = nuevoMov({ ...datos, fijoId: extra.fijoId || undefined });
      if (!m.fijoId) delete m.fijoId;
      if (extra.deudaId) { m.deudaId = extra.deudaId; m.ignorar = true; }
      const cambios = { saldoTotal: { inc: -monto } };
      if (extra.fijoId) {
        const mesPago = extra.mesPago || mesDe(hoyISO());
        cambios.gastosFijos = estado.gastosFijos.map((f) => (f.id === extra.fijoId ? { ...f, pagadoMes: mesPago, movId: m.id } : f));
      }
      confirmar({ estado: cambios, agregar: [m] });
      toast(`Gasto de ${fmt(monto)} guardado`, { accion: "Deshacer", fn: () => borrarMov(m.id, true) });
    }
    return true;
  });
  $("#mTipo")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-t]");
    if (!b || b.dataset.t === tipo) return;
    const montoActual = $("#mMonto").value;
    const nota = $("#mNota").value;
    modalTx(b.dataset.t, null, { ...extra, monto: montoActual, nota, fecha: $("#mFecha").value });
    if (!matchMedia("(pointer: coarse)").matches) $("#mMonto").focus();
  });
  $("#mChips").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    cat = b.dataset.cat;
    $$("#mChips .chip").forEach((x) => x.classList.toggle("activo", x === b));
  });
  alBorrar = mov ? () => borrarMov(mov.id) : null;
}

function modalMovSimple(mov) {
  const t = infoTx(mov);
  const borrable = mov.tipo === "boveda" || mov.tipo === "retiro";
  abrirModal(
    t.titulo,
    `<div class="ajuste-sis"><span class="mini-lbl" style="justify-content:center">${esc(t.sub)}</span><b class="num">${ojoAbierto || mov.tipo === "ajuste" || mov.tipo === "ciclo" ? fmt(mov.monto) : "$ •••••"}</b></div>
     <p class="ayuda" style="text-align:center">${borrable ? "Si lo borras, el movimiento de la bóveda se revierte." : "Los ajustes de saldo no se pueden borrar; haz otro ajuste si te equivocaste."}</p>
     ${borrable ? botonesModal(true, "Cerrar", "rojo") : ""}`,
    () => true
  );
  alBorrar = borrable ? () => borrarMov(mov.id) : null;
}

function borrarMov(id, silencioso = false) {
  const m = movimientos.find((x) => x.id === id);
  if (!m) return;
  const monto = Number(m.monto) || 0;
  const ops = { borrar: [id] };
  if (m.tipo === "gasto" || m.tipo === "fijo") {
    ops.estado = { saldoTotal: { inc: monto } };
    if (m.fijoId || m.tipo === "fijo") ops.estado.gastosFijos = estado.gastosFijos.map((f) => (f.movId === id ? { ...f, pagadoMes: null, movId: null } : f));
  } else if (m.tipo === "ingreso") ops.estado = { saldoTotal: { inc: -monto }, ahorroBoveda: incBoveda(-(Number(m.aBoveda) || 0)) };
  else if (m.tipo === "boveda") ops.estado = { ahorroBoveda: incBoveda(-monto) };
  else if (m.tipo === "retiro") ops.estado = { ahorroBoveda: { inc: monto } };
  else return;
  confirmar(ops);
  if (!silencioso) toast("Movimiento eliminado");
}

// --- Saldo ---
function modalAjustar() {
  abrirModal(
    "Ajustar saldo",
    `<div class="ajuste-sis"><span class="mini-lbl" style="justify-content:center">Saldo en la app</span><b class="num">${fmt(estado.saldoTotal)}</b></div>
     ${campoMonto("mReal", "Saldo real (efectivo + banco)")}
     <p class="ayuda">Se registra la diferencia como ajuste. Tu bóveda sigue escondida dentro de este saldo.</p>
     ${botonesModal(false, "Aplicar corrección")}`,
    () => {
      const real = parseMonto($("#mReal").value);
      if (!(real >= 0)) return toast("Escribe tu saldo real", { error: true });
      const diff = round2(real - estado.saldoTotal);
      if (Math.abs(diff) < 0.01) return true;
      confirmar({ estado: { saldoTotal: real, configurado: true }, agregar: [nuevoMov({ tipo: "ajuste", monto: diff, nota: "Ajuste manual" })] });
      toast("Saldo ajustado");
      return true;
    }
  );
}

// --- Bóveda ---
function modalSobrante() {
  const c = calcular(estado, movimientos);
  abrirModal(
    "Mandar a la bóveda",
    `<p class="ayuda">Este dinero se esconde en la bóveda. Lo que mandes de más hará que tu límite de los próximos días baje.</p>
     ${campoMontoGrande(c.sobranteHoy > 0 ? c.sobranteHoy.toFixed(2) : "")}
     ${botonesModal(false, "Guardar en bóveda")}`,
    () => {
      const monto = parseMonto($("#mMonto").value);
      const max = Math.max(0, calcular(estado, movimientos).saldoDisponible);
      if (!(monto > 0)) return toast("Escribe un monto mayor a 0", { error: true });
      if (monto > max + 0.001) return toast(`Solo tienes ${fmt(max)} disponibles`, { error: true });
      confirmar({ estado: { ahorroBoveda: { inc: monto } }, agregar: [nuevoMov({ tipo: "boveda", monto, nota: "Sobrante del día" })] });
      toast("Guardado en la bóveda");
      return true;
    }
  );
}
function modalRetiro() {
  const b = Number(estado.ahorroBoveda) || 0;
  abrirModal(
    "Retirar de la bóveda",
    `<p class="ayuda">El dinero regresa a tu disponible${ojoAbierto ? ` (tienes ${fmt(b)})` : ""}. Úsalo solo para emergencias.</p>
     ${campoMontoGrande()}
     <input type="text" id="mNota" maxlength="60" placeholder="Motivo (opcional)" />
     ${botonesModal(false, "Retirar")}`,
    () => {
      const monto = parseMonto($("#mMonto").value);
      if (!(monto > 0)) return toast("Escribe un monto mayor a 0", { error: true });
      if (monto > b + 0.001) return toast("No tienes tanto en la bóveda", { error: true });
      confirmar({ estado: { ahorroBoveda: incBoveda(-monto) }, agregar: [nuevoMov({ tipo: "retiro", monto, nota: $("#mNota").value.trim() })] });
      toast("Retiro registrado");
      return true;
    }
  );
}

// --- Fijos ---
const opcionesDias = (sel) => Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${i + 1 === Number(sel) ? "selected" : ""}>${i + 1}</option>`).join("");
function modalFijo(f = null) {
  abrirModal(
    f ? "Editar pago fijo" : "Pago fijo",
    `<input type="text" id="mNombre" maxlength="40" placeholder="Servicio (ej. Renta, Internet)" value="${esc(f?.nombre || "")}" />
     <div class="dos-col">${campoMonto("mMontoF", "Monto", f?.monto ?? "")}<label class="campo"><span>Día del mes</span><select id="mDia">${opcionesDias(f?.dia || new Date().getDate())}</select></label></div>
     <label class="check"><input type="checkbox" id="mIgnorarF" ${f?.ignorar ? "checked" : ""} /><span>No apartarlo del diario</span></label>
     ${botonesModal(!!f)}`,
    () => {
      const nombre = $("#mNombre").value.trim();
      const monto = parseMonto($("#mMontoF").value);
      if (!nombre) return toast("Ponle nombre", { error: true });
      if (!(monto > 0)) return toast("Escribe un monto mayor a 0", { error: true });
      const datos = { nombre, monto, dia: Number($("#mDia").value), ignorar: $("#mIgnorarF").checked };
      const lista = f ? estado.gastosFijos.map((x) => (x.id === f.id ? { ...x, ...datos } : x)) : [...estado.gastosFijos, { id: genId(10), pagadoMes: null, movId: null, ...datos }];
      confirmar({ estado: { gastosFijos: lista } });
      toast("Pago fijo guardado");
      return true;
    }
  );
  alBorrar = f ? () => { confirmar({ estado: { gastosFijos: estado.gastosFijos.filter((x) => x.id !== f.id) } }); toast("Pago fijo eliminado"); } : null;
}
function pagarFijo(id) {
  const f = estado.gastosFijos.find((x) => x.id === id);
  if (!f) return;
  const p = calc?.pendientes.find((x) => x.id === id);
  modalTx("gasto", null, { fijoId: id, monto: f.monto, nota: f.nombre, categoria: "Servicios", mesPago: p ? mesDe(p.vence) : mesDe(hoyISO()) });
}

// --- Deudas ---
function modalDeuda(d = null) {
  abrirModal(
    d ? "Editar deuda" : "Deuda a plazos",
    `<input type="text" id="mTitulo" maxlength="40" placeholder="Concepto (ej. Celular)" value="${esc(d?.titulo || "")}" />
     <div class="dos-col">${campoMonto("mTotal", "Monto total", d?.total ?? "")}<label class="campo"><span>Plazos</span><input type="text" inputmode="numeric" id="mPlazos" placeholder="12" value="${esc(d?.plazos ?? "")}" /></label></div>
     ${botonesModal(!!d)}`,
    () => {
      const titulo = $("#mTitulo").value.trim();
      const total = parseMonto($("#mTotal").value);
      const plazos = parseInt($("#mPlazos").value, 10);
      if (!titulo) return toast("Ponle nombre", { error: true });
      if (!(total > 0)) return toast("Escribe el monto total", { error: true });
      if (!(plazos >= 1 && plazos <= 60)) return toast("Los plazos van de 1 a 60", { error: true });
      const pagos = d && d.plazos === plazos ? d.pagos : Array.from({ length: plazos }, (_, i) => !!d?.pagos?.[i]);
      const nueva = { id: d?.id || genId(10), titulo, total, plazos, pagos };
      confirmar({ estado: { deudas: d ? estado.deudas.map((x) => (x.id === d.id ? nueva : x)) : [...estado.deudas, nueva] } });
      toast("Deuda guardada");
      return true;
    }
  );
  alBorrar = d ? () => { confirmar({ estado: { deudas: estado.deudas.filter((x) => x.id !== d.id) } }); toast("Deuda eliminada"); } : null;
}
function togglePlazo(id, i) {
  const d = estado.deudas.find((x) => x.id === id);
  if (!d) return;
  const marcar = !d.pagos?.[i];
  confirmar({ estado: { deudas: estado.deudas.map((x) => (x.id === id ? { ...x, pagos: Array.from({ length: x.plazos }, (_, k) => (k === i ? marcar : !!x.pagos?.[k])) } : x)) } });
  if (marcar) {
    const cuota = round2(d.total / Math.max(1, d.plazos));
    toast(`Plazo ${i + 1} marcado`, { accion: `Descontar ${fmt(cuota)}`, fn: () => modalTx("gasto", null, { deudaId: d.id, monto: cuota, nota: `${d.titulo} · plazo ${i + 1}`, categoria: "Otro" }) });
  }
}

// --- Préstamos ---
function modalPrestamo(p = null) {
  let tipo = p?.tipo || "meDeben";
  abrirModal(
    p ? "Editar préstamo" : "Préstamo personal",
    `<div class="segmento" id="mSeg"><button type="button" data-v="meDeben" class="${tipo === "meDeben" ? "activo" : ""}">Me deben</button><button type="button" data-v="debo" class="${tipo === "debo" ? "activo" : ""}">Debo</button></div>
     <input type="text" id="mPersona" maxlength="40" placeholder="Nombre de la persona" value="${esc(p?.persona || "")}" />
     ${campoMonto("mMontoP", "Monto", p?.monto ?? "")}
     ${botonesModal(!!p)}`,
    () => {
      const persona = $("#mPersona").value.trim();
      const monto = parseMonto($("#mMontoP").value);
      if (!persona) return toast("Escribe el nombre", { error: true });
      if (!(monto > 0)) return toast("Escribe un monto mayor a 0", { error: true });
      const nuevo = { id: p?.id || genId(10), tipo, persona, monto };
      confirmar({ estado: { prestamos: p ? estado.prestamos.map((x) => (x.id === p.id ? nuevo : x)) : [...estado.prestamos, nuevo] } });
      toast("Préstamo guardado");
      return true;
    }
  );
  $("#mSeg").addEventListener("click", (e) => {
    const b = e.target.closest("[data-v]");
    if (!b) return;
    tipo = b.dataset.v;
    $$("#mSeg button").forEach((x) => x.classList.toggle("activo", x === b));
  });
  alBorrar = p ? () => { confirmar({ estado: { prestamos: estado.prestamos.filter((x) => x.id !== p.id) } }); toast("Préstamo liquidado"); } : null;
}

// --- Datos ---
function exportar() {
  const blob = new Blob([JSON.stringify({ app: "godsplan-finanzas", version: 2, exportado: new Date().toISOString(), estado, movimientos }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `GodsPlan_Finanzas_${hoyISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function reemplazarTodo(nuevoEstado, nuevosMovs) {
  const viejos = movimientos.map((m) => m.id);
  estado = normalizar(nuevoEstado);
  movimientos = [...nuevosMovs].sort((a, b) => b.ts - a.ts);
  guardarCache();
  render();
  if (!fb) return;
  // Pausamos la escucha y mandamos los lotes uno por uno (Firestore permite 500 operaciones por lote)
  dejarDeEscuchar?.();
  dejarDeEscuchar = null;
  const lotes = [{ estado: { ...estado } }];
  for (let i = 0; i < viejos.length; i += 450) lotes.push({ borrar: viejos.slice(i, i + 450) });
  for (let i = 0; i < movimientos.length; i += 450) lotes.push({ agregar: movimientos.slice(i, i + 450) });
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  setSync("pendiente", "Guardando…");
  (async () => {
    for (const lote of lotes) {
      try {
        // sin internet el commit no termina: esperamos máximo 8 s por lote (la caché local ya lo tiene)
        await Promise.race([fb.aplicar(codigo, lote).promesa, esperar(8000)]);
      } catch (e) {
        manejarError(e);
      }
    }
    escuchar();
  })();
}
function importar(archivo) {
  const r = new FileReader();
  r.onload = () => {
    let j;
    try { j = JSON.parse(r.result); } catch { return toast("Archivo JSON inválido", { error: true }); }
    if (!j || typeof j !== "object" || !j.estado) return toast("Ese archivo no es un respaldo de esta app", { error: true });
    const movs = (Array.isArray(j.movimientos) ? j.movimientos : []).filter((m) => m && m.id && m.tipo && Number.isFinite(Number(m.monto))).map((m) => ({ ...m, monto: Number(m.monto), ts: Number(m.ts) || Date.now(), dia: m.dia || hoyISO(new Date(Number(m.ts) || Date.now())) }));
    abrirModal(
      "Importar respaldo",
      `<p class="ayuda">Esto <b>reemplaza</b> todos tus datos actuales por los del archivo (${movs.length} movimientos). Te recomiendo exportar primero.</p>${botonesModal(false, "Reemplazar")}`,
      () => {
        reemplazarTodo(j.estado, movs);
        toast("Datos importados");
        return true;
      }
    );
  };
  r.readAsText(archivo);
}
function modalBorrarTodo() {
  abrirModal(
    "Borrar todos los datos",
    `<p class="ayuda">Se borra tu saldo, bóveda, movimientos, fijos, deudas y préstamos de este código. No se puede deshacer.</p>
     <label class="campo"><span>Escribe BORRAR para confirmar</span><input type="text" id="mConfirmar" autocapitalize="characters" /></label>
     ${botonesModal(false, "Borrar todo")}`,
    () => {
      if ($("#mConfirmar").value.trim().toUpperCase() !== "BORRAR") return toast("Escribe BORRAR", { error: true });
      reemplazarTodo(clonar(ESTADO_INICIAL), []);
      toast("Datos eliminados");
      return true;
    }
  );
}

// ---------- Toast ----------
let tToast;
function toast(msg, { error = false, accion, fn } = {}) {
  const t = $("#toast");
  $("#toastMsg").textContent = msg;
  t.classList.toggle("error", error);
  $("i", t).className = `ph-bold ${error ? "ph-warning-circle" : "ph-check-circle"}`;
  const b = $("#toastAccion");
  b.hidden = !accion;
  b.textContent = accion || "";
  b.onclick = accion ? () => { fn?.(); t.classList.remove("visible"); } : null;
  t.classList.add("visible");
  clearTimeout(tToast);
  tToast = setTimeout(() => t.classList.remove("visible"), accion ? 5000 : 3000);
  return false;
}

// ---------- Eventos ----------
function montar() {
  ["#setDia1", "#setDia2", "#setDiaMensual"].forEach((s) => ($(s).innerHTML = opcionesDias(1)));

  document.addEventListener("click", (e) => {
    const t = e.target;
    const ir = t.closest("[data-ir]");
    if (ir) return irA(ir.dataset.ir);
    const mov = t.closest("[data-mov]");
    if (mov) {
      const m = movimientos.find((x) => x.id === mov.dataset.mov);
      if (!m) return;
      if (m.tipo === "ingreso" || m.tipo === "gasto") return modalTx(m.tipo, m);
      return modalMovSimple(m);
    }
    const ef = t.closest("[data-editar-fijo]");
    if (ef) return modalFijo(estado.gastosFijos.find((x) => x.id === ef.dataset.editarFijo));
    const pf = t.closest("[data-pagar-fijo]");
    if (pf) return pagarFijo(pf.dataset.pagarFijo);
    const bub = t.closest("[data-plazo]");
    if (bub) return togglePlazo(bub.dataset.deuda, Number(bub.dataset.plazo));
    const ed = t.closest("[data-editar-deuda]");
    if (ed) return modalDeuda(estado.deudas.find((x) => x.id === ed.dataset.editarDeuda));
    const ep = t.closest("[data-editar-prestamo]");
    if (ep) return modalPrestamo(estado.prestamos.find((x) => x.id === ep.dataset.editarPrestamo));
  });

  $("#btnMas").addEventListener("click", () => modalTx("gasto"));

  $("#btnTema").addEventListener("click", () => {
    const oscuro = document.documentElement.classList.toggle("dark");
    try { localStorage.setItem("gpf.tema", oscuro ? "oscuro" : "claro"); } catch {}
    pintarIconoTema();
  });

  $("#formSetup").addEventListener("submit", (e) => {
    e.preventDefault();
    const s = parseMonto($("#setupSaldo").value);
    if (!(s >= 0)) return toast("Escribe cuánto tienes", { error: true });
    confirmar({ estado: { saldoTotal: s, configurado: true }, agregar: [nuevoMov({ tipo: "ajuste", monto: s, nota: "Saldo inicial" })] });
    toast("¡Listo! Revisa tu día de pago en Ajustes");
  });
  $("#btnAjustar").addEventListener("click", modalAjustar);
  $("#btnOjo").addEventListener("click", () => { ojoAbierto = !ojoAbierto; render(); });
  $("#btnSobrante").addEventListener("click", modalSobrante);
  $("#btnRetirar").addEventListener("click", modalRetiro);
  $("#btnHorizonte").addEventListener("click", () => {
    if (!estado.horizonte.activo && !(Number(estado.horizonte.ingresoBase) > 0)) {
      toast("Primero pon tu ingreso base en Ajustes", { error: true });
      return irA("ajustes");
    }
    confirmar({ estado: { horizonte: { ...estado.horizonte, activo: !estado.horizonte.activo } } });
  });

  $("#filtros").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    filtro = b.dataset.f;
    $$("#filtros .pill").forEach((x) => x.classList.toggle("activo", x === b));
    renderHistorial();
  });

  $("#histBuscar").addEventListener("input", (e) => { busqueda = e.target.value; renderHistorial(); });
  $("#histMes").addEventListener("change", (e) => { mesFiltro = e.target.value; renderHistorial(); });
  $("#btnNuevoFijo").addEventListener("click", () => modalFijo());
  $("#btnNuevaDeuda").addEventListener("click", () => modalDeuda());
  $("#btnNuevoPrestamo").addEventListener("click", () => modalPrestamo());

  $("#formAjustes").addEventListener("change", mostrarCamposAjustes);
  $("#formAjustes").addEventListener("submit", (e) => {
    e.preventDefault();
    const ciclo = leerCicloForm();
    if (ciclo.frecuencia === "manual" && (!ciclo.fechaManual || ciclo.fechaManual <= hoyISO())) return toast("Elige una fecha de pago futura", { error: true });
    if (ciclo.frecuencia === "quincenal-custom" && ciclo.dia1 === ciclo.dia2) return toast("Los dos días de pago deben ser distintos", { error: true });
    const manual = $("#setManual").checked;
    const montoManual = parseMonto($("#setManualMonto").value);
    if (manual && !(montoManual > 0)) return toast("Escribe tu límite diario manual", { error: true });
    const base = parseMonto($("#setIngresoBase").value);
    confirmar({
      estado: {
        ciclo,
        porcentajeAhorro: Number($("#setAhorro").value),
        limiteManual: { activo: manual, monto: manual ? montoManual : Number(estado.limiteManual.monto) || 0 },
        horizonte: { ...estado.horizonte, ingresoBase: base > 0 ? base : 0, activo: base > 0 ? estado.horizonte.activo : false },
      },
    });
    document.activeElement?.blur();
    toast("Ajustes guardados");
  });

  $("#btnCopiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(codigo); toast("Código copiado"); } catch { toast("No se pudo copiar: selecciónalo a mano", { error: true }); }
  });
  $("#formCodigo").addEventListener("submit", (e) => {
    e.preventDefault();
    const n = $("#codigoNuevo").value.trim().toLowerCase();
    if (!RE_CODIGO.test(n)) return toast("Ese código no es válido (formato gp-xxxx-xxxx-xxxx)", { error: true });
    if (n === codigo) return toast("Ya estás usando ese código");
    codigo = n;
    localStorage.setItem(LS_CODIGO, codigo);
    cargarCache();
    $("#codigoNuevo").value = "";
    render();
    escuchar();
    toast("Listo: ahora ves los datos de ese código");
  });
  $("#btnVerCodigo").addEventListener("click", () => { codigoVisible = !codigoVisible; render(); });
  $("#formAuth").addEventListener("submit", enviarAuth);
  $("#authCambiar").addEventListener("click", () => { modoAuth = modoAuth === "registro" ? "entrar" : "registro"; pintarModoAuth(); });
  $("#btnSalir").addEventListener("click", cerrarSesion);
  $("#btnExportar").addEventListener("click", exportar);
  $("#btnImportar").addEventListener("click", () => $("#archivoImportar").click());
  $("#archivoImportar").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) importar(f); e.target.value = ""; });
  $("#btnBorrarTodo").addEventListener("click", modalBorrarTodo);

  // Modal
  $("#modal").addEventListener("click", (e) => {
    if (e.target.closest("[data-cerrar]")) return cerrarModal();
    const b = e.target.closest("[data-borrar]");
    if (!b) return;
    if (!b.classList.contains("confirmar")) {
      b.classList.add("confirmar");
      b.textContent = "¿Borrar?";
      setTimeout(() => { if (b.isConnected) { b.classList.remove("confirmar"); b.innerHTML = '<i class="ph-bold ph-trash"></i>'; } }, 3000);
      return;
    }
    alBorrar?.();
    cerrarModal();
  });
  $("#modalForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (alEnviar?.() === true) cerrarModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("#modal").hidden) cerrarModal();
  });

  const revisarDia = () => { if (hoyISO() !== ultimoDia) { ultimoDia = hoyISO(); render(); } };
  setInterval(revisarDia, 60_000);
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && revisarDia());
  addEventListener("online", () => setSync("pendiente", "Reconectando…"));
  addEventListener("offline", () => setSync("offline", "Sin internet"));
}
function pintarIconoTema() {
  const oscuro = document.documentElement.classList.contains("dark");
  $("#btnTema").innerHTML = `<i class="ph-bold ${oscuro ? "ph-sun" : "ph-moon"}"></i>`;
  document.querySelector('meta[name="theme-color"]').content = oscuro ? "#000000" : "#f4f4f5";
}

// ---------- Arranque ----------
montar();
pintarIconoTema();
render();
setSync(navigator.onLine ? "pendiente" : "offline", navigator.onLine ? "Conectando…" : "Sin internet");
iniciarFirebase();
if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
