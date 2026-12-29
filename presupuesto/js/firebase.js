// =============================================================
//  Firebase + Firestore (con caché local persistente en IndexedDB)
// =============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  doc,
  collection,
  onSnapshot,
  query,
  orderBy,
  limit,
  writeBatch,
  increment,
  setDoc,
  getDoc,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyApaGhPXG07hhetDxqmglXe2RUGXH0_rV4",
  authDomain: "finanzas-a034f.firebaseapp.com",
  projectId: "finanzas-a034f",
  storageBucket: "finanzas-a034f.firebasestorage.app",
  messagingSenderId: "619192802290",
  appId: "1:619192802290:web:6dfed87664c46114cbe96b",
};

const app = initializeApp(firebaseConfig);

// Caché local persistente: la app responde al instante y funciona sin internet;
// Firestore sincroniza solo cuando vuelve la conexión.
let db;
try {
  db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
} catch (e) {
  console.warn("Caché persistente no disponible, uso caché en memoria", e);
  db = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: memoryLocalCache() });
}

export { db };

const espacioRef = (codigo) => doc(db, "espacios", codigo);
const movsRef = (codigo) => collection(db, "espacios", codigo, "movimientos");

/** Escucha el ciclo y el historial en tiempo real. Devuelve una función para dejar de escuchar. */
export function escuchar(codigo, { onEstado, onMovimientos, onError }) {
  const unsub1 = onSnapshot(
    espacioRef(codigo),
    { includeMetadataChanges: true },
    (snap) => onEstado(snap.exists() ? snap.data() : null, snap.metadata),
    onError
  );
  const unsub2 = onSnapshot(
    query(movsRef(codigo), orderBy("ts", "desc"), limit(400)),
    { includeMetadataChanges: true },
    (snap) => onMovimientos(snap.docs.map((d) => ({ id: d.id, ...d.data() })), snap.metadata),
    onError
  );
  return () => {
    unsub1();
    unsub2();
  };
}

/**
 * Aplica varios cambios de forma atómica.
 * ops: { estado?: {campo: valor | {inc: n}}, agregar?: [mov], borrar?: [id] }
 * Devuelve { promesa, ids } — no hace falta esperar la promesa: la caché local
 * ya refleja el cambio y los listeners se disparan de inmediato.
 */
export function aplicar(codigo, { estado, agregar = [], borrar = [] }) {
  const batch = writeBatch(db);
  const ids = [];
  if (estado) {
    const data = {};
    for (const [k, v] of Object.entries(estado)) {
      data[k] = v && typeof v === "object" && "inc" in v ? increment(v.inc) : v;
    }
    data.actualizado = Date.now();
    batch.set(espacioRef(codigo), data, { merge: true });
  }
  for (const mov of agregar) {
    const ref = mov.id ? doc(movsRef(codigo), mov.id) : doc(movsRef(codigo));
    const { id, ...resto } = mov;
    batch.set(ref, resto);
    ids.push(ref.id);
  }
  for (const id of borrar) batch.delete(doc(movsRef(codigo), id));
  return { promesa: batch.commit(), ids };
}

/** Genera un id de documento nuevo sin escribir nada. */
export function nuevoId(codigo) {
  return doc(movsRef(codigo)).id;
}

export function crearEspacio(codigo, datos) {
  return setDoc(espacioRef(codigo), datos, { merge: true });
}

// =============================================================
//  Cuentas: usuario + contraseña
//  El usuario escribe solo "luis"; por detrás se guarda como luis@godsplan.dev
//  en Firebase Authentication (correo/contraseña). Cada cuenta recuerda su
//  código de espacio en usuarios/{uid}, así al entrar desde otro dispositivo
//  se cargan los mismos datos sin copiar el código a mano.
// =============================================================
const auth = getAuth(app);
const DOMINIO = "godsplan.dev";
const correo = (usuario) => `${usuario}@${DOMINIO}`;
const usuarioRef = (uid) => doc(db, "usuarios", uid);

/** Avisa cada vez que alguien entra o sale. Devuelve una función para dejar de escuchar. */
export const alCambiarSesion = (cb) => onAuthStateChanged(auth, cb);
export const entrar = (usuario, pass) => signInWithEmailAndPassword(auth, correo(usuario), pass);
export const registrar = (usuario, pass) => createUserWithEmailAndPassword(auth, correo(usuario), pass);
export const salir = () => signOut(auth);
/** "luis@godsplan.dev" -> "luis" */
export const nombreDe = (user) => String(user?.email || "").replace(`@${DOMINIO}`, "");

export async function leerCodigoUsuario(uid) {
  const snap = await getDoc(usuarioRef(uid));
  return snap.exists() ? snap.data().codigo || null : null;
}
export function guardarCodigoUsuario(uid, codigo, usuario) {
  return setDoc(usuarioRef(uid), { codigo, usuario, actualizado: Date.now() }, { merge: true });
}
