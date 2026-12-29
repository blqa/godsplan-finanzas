# God's Plan · Finanzas

**https://cash.godsplan.dev** abre tu **calendario de pagos**: suscripciones, servicios, deudas y tarjetas en un calendario, junto con tus días de cobro (5 y 20, recorridos al siguiente día hábil si caen en sábado, domingo o festivo). Al entrar, si hoy es día de cobro o te falta anotar uno, lo primero que pregunta es cuánto te pagaron (nómina, transferencia y otros).

- Archivos del calendario: `index.html`, `app.js` (pantalla), `calc.js` (fechas, cobros y festivos), `nube.js` (cuenta y guardado), `styles.css` (estilo de omt.godsplan.dev, letra Archivo en `letras/`).
- Tus datos se guardan en Firebase, proyecto **finanzas-a034f**, en `usuarios/{tu uid}` campo `calendario`. Sin cuenta, se quedan solo en el dispositivo.
- Pruebas: `npm test`.

La app anterior ("cuánto puedes gastar hoy", con bóveda de ahorro) quedó completa en [`presupuesto/`](presupuesto/) y se abre en **https://cash.godsplan.dev/presupuesto/**. Lo que sigue abajo es su documentación original.

---

# God's Plan · Finanzas

App web de finanzas personales en **https://cash.godsplan.dev**. Te dice **cuánto puedes gastar hoy** sin quedarte en $0 antes de tu próximo pago, y esconde tu ahorro en una **bóveda oculta**.

- HTML + CSS + JavaScript puro (sin compilar). Fuente Plus Jakarta Sans, íconos Phosphor, tema oscuro/claro.
- **Firebase Firestore** con caché local: responde al instante, funciona sin internet y sincroniza solo.
- Optimizada para **iPhone 14** (barra flotante con botón **+**) y **PC** (tablero en columnas).

## Qué tiene

| Sección | Qué hace |
|---|---|
| **Inicio** | Puedes gastar hoy, límite del día, barra de progreso, saldo, disponible real, próximo pago, proyección de mañana, balance e ingresos/gastos del mes, bóveda oculta, resumen de deudas y préstamos, actividad reciente |
| **+** | Abre directo un gasto (con switch Gasto / Ingreso arriba): monto, categoría, concepto, fecha. Los gastos pueden marcarse "fuera del límite diario" |
| **Movimientos** | Historial por día con buscador, filtro por mes y por tipo (todos, ingresos, gastos, bóveda) y resumen de entradas/salidas. Toca uno para editarlo o borrarlo |
| **Pagos** | Pagos fijos por día del mes, deudas a plazos (burbujas por pago; al marcar una te ofrece descontar la cuota de tu saldo) y préstamos (me deben / debo) |
| **Ajustes** | Frecuencia de pago (quincenal 15 y fin de mes, quincenal personalizada, mensual o fecha manual), recorrer a día hábil, ahorro forzoso %, límite diario manual, ingreso base (modo horizonte), sincronizar dispositivos, exportar/importar JSON, borrar todo |

## Cómo calcula

| Concepto | Fórmula |
|---|---|
| Próximo pago | Siguiente fecha según tu frecuencia; si cae en sábado o domingo se recorre al lunes |
| Fijos pendientes | Pagos fijos que vencen desde hoy hasta antes del pago y que no has marcado como pagados ese mes |
| Disponible real | `saldoTotal − bóveda − fijosPendientes` |
| Días restantes | Días entre hoy y el pago (con "contar hoy": del 1 al 5 = 4 días). Mínimo 1 |
| Límite de hoy | `(disponible + lo que ya usaste hoy) / díasRestantes` — no baja cada vez que registras un gasto |
| Puedes gastar hoy | `límiteHoy − gastadoHoy − lo que mandaste hoy a la bóveda` |
| Modo horizonte | Si faltan ≤ 1 día para el pago: `(disponible + ingresoBase × (1 − %ahorro) − fijos del siguiente ciclo) / (días restantes + días del siguiente ciclo)` |
| Límite manual | Si lo activas, el límite diario es siempre ese monto |

- **Bóveda:** al registrar un ingreso se aparta automáticamente el % de ahorro (puedes desmarcarlo). También puedes mandar el sobrante del día o retirar en emergencias. El monto va tapado (`$ •••••`) hasta que tocas el ojo.
- Si hoy gastas menos, mañana el límite sube; si te pasas, baja.
- Los pagos de fijos y los gastos marcados "fuera del límite" no cuentan como gastado del día.

Las fórmulas están en [`js/calc.js`](js/calc.js) y tienen pruebas en [`tests/calc.test.mjs`](tests/calc.test.mjs) (`npm test`).

## Cuenta (usuario y contraseña)

Al abrir la app te pide **entrar** o **crear cuenta** con un usuario y una contraseña. Tú solo escribes el usuario (por ejemplo `luis`); por detrás se guarda en Firebase Authentication como `luis@godsplan.dev`. Ese correo no existe de verdad, solo sirve para que Firebase guarde la cuenta.

- La primera vez que creas tu cuenta, se queda con los datos que ya tenías en ese dispositivo.
- En otro dispositivo solo **entras** con el mismo usuario y contraseña, y se cargan tus datos solos (la cuenta recuerda tu código en `usuarios/{uid}`).
- *Ajustes → Mi cuenta → Cerrar sesión* deja el dispositivo limpio.
- Como el correo es inventado, **no hay "olvidé mi contraseña"**. Si la olvidas, se puede cambiar desde la consola de Firebase (*Authentication → Usuarios*).

## Sincronizar iPhone y PC

La app no pide cuenta. Cada dispositivo crea un **código privado** con formato `gp-xxxx-xxxx-xxxx` (en Ajustes se muestra tapado; toca el ojo para verlo). Después de tus primeros movimientos, la app te recuerda una vez guardarlo. Para ver los mismos datos en otro dispositivo: copia el código en *Ajustes → Sincronizar dispositivos* y pégalo en el otro. **No lo compartas**: quien lo tenga puede ver y editar tus datos.

---

## Puesta en marcha (una sola vez)

### 1. Activar Firestore

1. Entra a [console.firebase.google.com](https://console.firebase.google.com) → proyecto **finanzas-a034f**.
2. *Compilación → Firestore Database → Crear base de datos* (modo producción, región `nam5` o la más cercana).
3. Pestaña **Reglas** → pega el contenido de [`firestore.rules`](firestore.rules) → **Publicar**.

4. *Compilación → Authentication → Comenzar → Método de acceso* → activa **Correo electrónico/contraseña** → **Guardar**. Sin esto, crear cuenta muestra "Activa Correo/contraseña en Firebase Authentication".

Sin el paso 3, la app mostrará "Firestore rechazó el acceso". **Si ya las habías publicado antes, vuelve a pegarlas**: ahora solo aceptan códigos con el formato `gp-xxxx-xxxx-xxxx`.

### 2. Probar en tu computadora

```bash
npm start          # abre un servidor local (o: python3 -m http.server 8080)
npm test           # corre las pruebas de las fórmulas
```

Abre la dirección que te muestre (por ejemplo `http://localhost:3000`). Ojo: abrir `index.html` con doble clic no funciona, necesita un servidor.

### 3. Publicación (ya está hecha)

La app está publicada en **https://cash.godsplan.dev** con un Worker de Cloudflare (`godsplan-cash`, código en [`cloudflare/worker.js`](cloudflare/worker.js)) que lee los archivos de la rama `main` de este repo. **Cada push a `main` se publica solo** en aproximadamente 1 minuto. No necesitas GitHub Pages.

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
cloudflare/worker.js  Worker que sirve cash.godsplan.dev
```

### Datos en Firestore

```
espacios/{codigo}
  version, configurado, saldoTotal, ahorroBoveda, porcentajeAhorro,
  ciclo {frecuencia, dia1, dia2, diaMensual, fechaManual, ajustarHabil, incluirHoy},
  limiteManual {activo, monto}, horizonte {activo, ingresoBase},
  gastosFijos[], deudas[], prestamos[]
espacios/{codigo}/movimientos/{id}
  tipo (ingreso | gasto | boveda | retiro | ajuste), monto, categoria, nota, ts, dia,
  ignorar?, fijoId?, aBoveda?
```

> La `apiKey` de Firebase en el código es pública por diseño (identifica el proyecto, no da acceso). La protección real son las reglas de Firestore y lo largo del código privado. Si más adelante quieres login con Google, se puede agregar Firebase Auth.
