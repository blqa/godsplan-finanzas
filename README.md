# Finanzas · God's Plan

App web de finanzas personales que te dice **cuánto puedes gastar hoy** sin quedarte en $0 antes de tu próximo pago, y que esconde una parte de tu dinero en una **bóveda oculta** para que no te tiente.

- HTML + CSS + JavaScript puro (sin compilar nada).
- **Firebase Firestore** con caché local persistente: responde al instante, funciona sin internet y sincroniza solo.
- Diseño oscuro con acentos rojos, optimizado para **iPhone 14 (390×844)** y para **PC** (dashboard de 2–3 columnas).
- Se puede instalar en el iPhone como app (Compartir → *Agregar a inicio*).

---

## Cómo calcula

| Concepto | Fórmula |
|---|---|
| Ahorro por porcentaje | `ahorroPorcentajeMonto = saldoBase × (porcentajeAhorro / 100)` |
| Bóveda total | `bovedaTotal = ahorroPorcentajeMonto + ahorroExtraAcumulado` |
| Disponible real | `saldoDisponible = saldoTotal − bovedaTotal − sumaGastosFijosPendientes` |
| Días restantes | días entre hoy y `fechaProximoPago` (mínimo 1) |
| Límite de hoy | `limiteHoy = (saldoDisponible + usadoHoy) / diasRestantes` |
| Restante de hoy | `restanteHoy = limiteHoy − usadoHoy` |

Detalles importantes:

- **`saldoBase`** es el saldo con el que empezaste el ciclo (sin contar lo que ya tenías en la bóveda). El porcentaje se calcula sobre esa base para que la bóveda **no se encoja** cada vez que gastas.
- **Límite de hoy fijo durante el día:** se calcula con lo que tenías al *empezar* el día (`saldoDisponible + usadoHoy`), así no baja cada vez que registras un gasto.
- **Dinámica diaria:** si hoy gastas menos, mañana el límite sube; si te pasas, baja. La tarjeta principal te muestra la proyección para mañana.
- **Incluir hoy:** con el interruptor "Contar el día de hoy" activado, del 1 al 5 de dic. cuentan 4 días (1, 2, 3 y 4). Apagado, el reparto empieza mañana (3 días).
- `usadoHoy = gastadoHoy + lo que mandaste hoy a la bóveda`.

Las fórmulas están en [`js/calc.js`](js/calc.js) y tienen pruebas en [`tests/calc.test.mjs`](tests/calc.test.mjs).

## Cómo se usa

1. **Ajustes → Ciclo de pago:** escribe tu saldo actual y la fecha de tu próximo pago.
2. **Gastos fijos:** agrega renta, internet, préstamos… Los pendientes se apartan de tu disponible; al marcarlos como pagados se descuentan del saldo.
3. **Bóveda:** elige 0 %, 10 %, 20 %, 30 % u *Otro*. El monto va tapado (`$ •••••`); toca el ojo para verlo. Al final del día puedes **mandar el sobrante** a la bóveda.
4. **Registrar gasto:** monto, categoría y nota opcional. Toca ✕ dos veces para borrar un movimiento.
5. **¿Ya te pagaron?** Ajustes → *Iniciar nuevo ciclo*: guarda el ahorro del ciclo en la bóveda y reinicia los gastos fijos.

## Sincronizar iPhone y PC

La app no pide cuenta. Cada dispositivo crea un **código privado** (ej. `gp-abcd-efgh-jkmn`). Para ver los mismos datos en otro dispositivo: copia el código en *Ajustes → Sincronizar dispositivos* y pégalo en el otro. **No lo compartas**: quien lo tenga puede ver y editar tus datos.

---

## Puesta en marcha (una sola vez)

### 1. Activar Firestore

1. Entra a [console.firebase.google.com](https://console.firebase.google.com) → proyecto **finanzas-a034f**.
2. *Compilación → Firestore Database → Crear base de datos* (modo producción, región `nam5` o la más cercana).
3. Pestaña **Reglas** → pega el contenido de [`firestore.rules`](firestore.rules) → **Publicar**.

Sin el paso 3, la app mostrará "Firestore rechazó el acceso".

### 2. Probar en tu computadora

```bash
npm start          # abre un servidor local (o: python3 -m http.server 8080)
npm test           # corre las pruebas de las fórmulas
```

Abre la dirección que te muestre (por ejemplo `http://localhost:3000`). Ojo: abrir `index.html` con doble clic no funciona, necesita un servidor.

### 3. Publicar

**Opción A — GitHub Pages (la más fácil):**
GitHub → repo → *Settings → Pages → Source: Deploy from a branch → `main` / `(root)`* → Save. En un par de minutos queda en `https://blqa.github.io/godsplan-finanzas/`.

**Opción B — Firebase Hosting:**

```bash
npm i -g firebase-tools
firebase login
firebase use finanzas-a034f
firebase deploy        # sube la página y las reglas de Firestore
```

Si quieres un dominio propio (ej. `finanzas.godsplan.dev`), configúralo en el hosting que elijas; como la app no usa login, no hace falta tocar nada más en Firebase.

## Estructura

```
index.html            Pantalla (todas las secciones)
css/styles.css        Diseño (móvil primero, dashboard en ≥1024px)
js/calc.js            Fórmulas puras
js/firebase.js        Configuración de Firebase y escrituras a Firestore
js/app.js             Interfaz, estado y eventos
sw.js                 Service worker (abre sin internet)
firestore.rules       Reglas de seguridad de Firestore
firebase.json         Config de Firebase Hosting / reglas
tests/                Pruebas de las fórmulas (node --test)
```

### Datos en Firestore

```
espacios/{codigo}
  saldoTotal, saldoBase, fechaProximoPago, incluirHoy,
  porcentajeAhorro, ahorroExtraAcumulado, gastosFijos[], configurado
espacios/{codigo}/movimientos/{id}
  tipo (gasto | boveda | retiro | fijo | ajuste | ciclo), monto, categoria, nota, ts, dia
```

> La `apiKey` de Firebase en el código es pública por diseño (identifica el proyecto, no da acceso). La protección real son las reglas de Firestore y lo largo del código privado. Si más adelante quieres login con Google, se puede agregar Firebase Auth.
