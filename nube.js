// =============================================================
//  Pagos · cuenta y guardado en la nube
//  Usa la misma cuenta que tu app de Finanzas (proyecto finanzas-a034f):
//  escribes "luis" y por detrás entra como luis@godsplan.dev.
//  Tus pagos se guardan en usuarios/{tu uid}, campo "calendario".
// =============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  doc,
  onSnapshot,
  setDoc,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

const app = initializeApp({
  apiKey: "AIzaSyApaGhPXG07hhetDxqmglXe2RUGXH0_rV4",
  authDomain: "finanzas-a034f.firebaseapp.com",
  projectId: "finanzas-a034f",
  storageBucket: "finanzas-a034f.firebasestorage.app",
  messagingSenderId: "619192802290",
  appId: "1:619192802290:web:6dfed87664c46114cbe96b",
});

let db;
try {
  db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
} catch (e) {
  db = initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: memoryLocalCache() });
}

const auth = getAuth(app);
const DOMINIO = "godsplan.dev";
export const limpiarUsuario = (u) => String(u || "").trim().toLowerCase().replace(/\s+/g, "");
const correo = (u) => `${limpiarUsuario(u)}@${DOMINIO}`;
export const nombreDe = (user) => String(user?.email || "").replace(`@${DOMINIO}`, "");

export const alCambiarSesion = (cb) => onAuthStateChanged(auth, cb);
export const entrar = (u, p) => signInWithEmailAndPassword(auth, correo(u), p);
export const registrar = (u, p) => createUserWithEmailAndPassword(auth, correo(u), p);
export const salir = () => signOut(auth);

const ref = (uid) => doc(db, "usuarios", uid);

/** Escucha tus pagos en tiempo real (otros dispositivos incluidos). */
export function escuchar(uid, onDatos, onError) {
  return onSnapshot(
    ref(uid),
    { includeMetadataChanges: true },
    (snap) => onDatos(snap.exists() ? snap.data().calendario || null : null, snap.metadata),
    onError
  );
}

/** Guarda todo el calendario. Solo reemplaza el campo "calendario"; lo demás de tu cuenta no se toca. */
export function guardar(uid, calendario) {
  return setDoc(ref(uid), { calendario }, { mergeFields: ["calendario"] });
}

export function mensajeError(e) {
  const c = e?.code || "";
  if (c.includes("invalid-credential") || c.includes("wrong-password") || c.includes("user-not-found"))
    return "Usuario o contraseña incorrectos.";
  if (c.includes("email-already-in-use")) return "Ese usuario ya existe. Usa Entrar.";
  if (c.includes("weak-password")) return "La contraseña necesita al menos 6 caracteres.";
  if (c.includes("invalid-email")) return "Ese usuario no es válido. Usa solo letras y números.";
  if (c.includes("too-many-requests")) return "Muchos intentos. Espera un momento y vuelve a probar.";
  if (c.includes("network")) return "Sin internet. Revisa tu conexión.";
  if (c.includes("operation-not-allowed")) return "Activa Correo/contraseña en Firebase Authentication.";
  if (c.includes("permission-denied")) return "La nube no dejó guardar (reglas de Firestore).";
  return "Algo falló: " + (e?.message || c || "error desconocido");
}
