# Análisis y plan de mejoras — Parqueo Público Puriscal

Fecha: 22 de diciembre de 2026. Rama revisada: `dev` (c73a5af).

**Cómo se revisó:** lectura de todo el código de `src/`, ejecución de las funciones reales de fechas con hora de Costa Rica, verificación de tipos (pasa) y lint (10 errores). Después se revisaron los datos de la app publicada, solo leyendo (sección 5). Las reglas de Firestore publicadas también se revisaron.

## 1. Los cuatro puntos reportados

| Punto | Resultado | Detalle |
|---|---|---|
| Colores distintos al logo | Confirmado | La app usa `#1E3A8A`, `#2563EB`, `#38BDF8` y un menú casi negro `#0A1628`. El logo usa `#0671B7` y un celeste cercano a `#2BA8DE`. El login tiene otra paleta (`#1976d2`), hay unos 35 colores escritos fuera de `Variables.css`, y la marca que aparece es "ParkAdmin". |
| Doble clic = pago doble | Confirmado | El botón de `ConfirmarPagoModal.tsx:156` no se bloquea mientras guarda. Cada clic crea otro pago y puede adelantar otra fecha de cobro. |
| Falta editar / eliminar | Confirmado en parte | Ver tabla siguiente. |
| Cálculos distintos | Confirmado | Ver sección 2.2. |

### Qué se puede editar y eliminar hoy

| Elemento | Editar | Eliminar |
|---|---|---|
| Cliente | Sí | No (`eliminarCliente` existe, pero ninguna pantalla lo usa) |
| Alquiler | Tipo, contrato, periodo y monto. No placa ni próxima fecha de pago | Sí |
| Pago | No | No (`eliminarPago` existe, pero ninguna pantalla lo usa) |
| Tarifas | No, están fijas en `Formatters.ts:59` | — |

## 2. Hallazgos

### 2.1 Críticos: dinero y pérdida de datos

- **C1. Pago doble.** Bloquear el botón no basta: dos pestañas o dos administradores producen lo mismo. `confirmarPagoYAvanzar` lee y luego escribe, sin transacción.
- **C2. Pago a medias.** `App.tsx:94-95` primero adelanta la fecha y después crea el pago. Si falla la conexión entre ambos, la fecha avanza sin que quede registro del cobro. Con varios vehículos, algunos pueden quedar cobrados y otros no.
- **C3. Una placa repetida borra el alquiler de otro cliente.** `crearAlquiler` usa `setDoc` sin comprobar si la placa existe (`alquilerService.ts:36`). Solo se valida contra el mismo cliente, y en "Nuevo cliente" no se valida nada.
- **C4. Se cobran todos los alquileres juntos.** Si un cliente tiene uno semanal vencido y otro mensual al día, "Confirmar pago" cobra y adelanta los dos. No se puede escoger. El modal solo muestra la fecha del primero.
- **C5. Acceso.** Tener sesión iniciada no debe bastar para ver o cambiar datos. `firestore.rules` autoriza solo los UID de las personas administradoras. El archivo del repositorio lleva UID de ejemplo; los reales están únicamente en la consola de Firebase.

### 2.2 Altos: cálculos y fechas

- **A1. Las fechas se muestran un día antes.** `formatFecha` interpreta la fecha en UTC: un vencimiento del 15 de diciembre aparece como **14 dic**, mientras que "En N días" sí es correcto. Afecta todas las pantallas.
- **A2. Pagos después de las 6:00 p. m. quedan con fecha del día siguiente** en `usePagos.ts:45`. No aparecen en el filtro "Hoy". En la tabla la fecha se ve bien solo porque A1 lo compensa; **A1 y A2 deben corregirse juntos**.
- **A3. La quincena puede cobrar dos días seguidos.** Con primer pago el 15, el siguiente es el **16**. Con primer pago el 10, también el 16 (6 días).
- **A4. El día mensual se corre.** 28 ene → 28 feb → **31 mar** → 30 abr. Lo mismo con el 30. No se guarda el día original acordado, por lo que no se puede recuperar.
- **A5. "Por vencer" no coincide con la tabla.** La tarjeta usa 14 días por quincena y la tabla 15. A 6 días del pago, la fila sale amarilla pero no se cuenta.
- **A6. "Cobro del periodo" mezcla periodos.** Suma montos semanales, quincenales y mensuales como si fueran iguales. Pasa también en el detalle del cliente ("/ periodo").
- **A7. "Vence hoy" aparece como "Vencido hace 0d"** y cuenta como vencido.
- **A8. "Esta semana" y "Este mes"** son en realidad los últimos 7 y 30 días.
- **A9. "Último pago" no es confiable.** Un alquiler nuevo muestra uno sin haber pagado, y luego guarda la fecha de vencimiento, no la del pago real.
- **A10. La fecha de registro del cliente siempre es hoy.** Se guarda como `creadoEn`, pero se lee como `createdAt`.
- **A11. Al reactivar un alquiler suspendido** se conserva la fecha vieja, por lo que aparece vencido por todo el tiempo de la suspensión.

### 2.3 Medios: funcionamiento

- **M1.** "Nuevo cliente" permite guardar un alquiler sin placa o sin fecha. El cliente se crea, el alquiler falla y el formulario ya se cerró. Al reintentar, el cliente queda duplicado.
- **M2.** Los datos se piden antes de iniciar sesión y no se vuelven a pedir al entrar. Con reglas seguras, el primer ingreso mostraría error hasta tocar "Reintentar".
- **M3.** Si falla la carga de pagos, Reportes muestra "Sin registros" en lugar del error.
- **M4.** Al editar cliente o alquiler, los errores solo van a la consola.
- **M5.** Cada guardado recarga todo, desmonta la pantalla y borra la búsqueda.
- **M6.** Se hace una consulta por cliente y se descargan todos los pagos siempre. Será más lento y costoso con el tiempo.
- **M7.** El detalle del cliente no muestra su historial de pagos.
- **M8.** El pago no guarda qué periodo cubre, por lo que es difícil auditar duplicados.
- **M9.** Se aceptan montos en cero o negativos, y no se avisa si una cédula ya existe.
- **M10.** El nombre del cliente se inserta como HTML en los diálogos (`Uicomponents.tsx:102`).

### 2.4 Bajos: interfaz y mantenimiento

- No hay diseño para celular: el menú es fijo de 240 px y los únicos ajustes de pantalla son restos de la plantilla de Vite.
- Pestaña con título `parqueo-puriscal---registro-contratos`, idioma `en` e ícono genérico.
- Se importa `variables.css` y `components.css`, pero los archivos empiezan con mayúscula. Funciona en Windows; la compilación fallaría en Linux.
- No hay pruebas automáticas. Hay tipos duplicados, muchos estilos en línea y archivos sin uso.

## 3. Plan

### Fase 0 — Protección (antes de tocar código)
1. Revisar las reglas de Firestore y quién puede entrar (C5).
2. Exportar un respaldo de los datos. Los respaldos automáticos de Firestore requieren el plan Blaze (pago por uso) [5]; si no se activa, hacer uno manual antes de cada fase que cambie datos.
3. Buscar pagos ya duplicados: misma placa, mismo monto, pocos minutos de diferencia. Corregirlos con revisión manual.

### Fase 1 — Pagos seguros (C1–C4, M8, M10)

> **Estado:** programada en la rama `fase-1-pagos-seguros` y publicada el 22 de diciembre de 2026. Incluye también, adelantados de la fase 2 porque el pago los usa, las reglas de quincena y fin de mes, las fechas en hora local (A1–A4) y la tarifa semanal de moto; y de la fase 3, los errores al crear clientes (M1). Las reglas de acceso están en `firestore.rules`.

1. Una sola transacción que compruebe que `proximoPago` sigue siendo el que se vio en pantalla, cree el pago y adelante la fecha. Un segundo intento se rechaza. Firestore repite la transacción si otro usuario cambió el alquiler, así que la comprobación debe ir dentro de ella [3].
2. Bloquear botones y cierre del modal mientras guarda.
3. Cobrar un vehículo a la vez. Antes de registrar, ofrecer incluir los otros vehículos activos del mismo cliente y mostrar una confirmación con placas, fechas y total.
   - Permitir pagar varios periodos juntos en un solo paso (atrasados o adelantados), diciendo cuáles cubre. Hoy se logra repitiendo "Confirmar pago", y eso no se distingue de un pago doble.
4. Guardar en cada pago lo que los reportes necesitan (ver "Datos nuevos" en la fase 4). **Va en esta fase porque lo que no se registre al cobrar no se puede recuperar después.**
   - Medio de pago: efectivo, SINPE Móvil, transferencia u otro, con número de referencia opcional.
5. Rechazar placas existentes, también dentro de una transacción.
6. Mostrar nombres como texto, no como HTML.
7. Exigir conexión para cobrar y avisar si no hay: las transacciones de Firestore fallan sin internet [3].

**Listo cuando:** doble clic y dos pestañas simultáneas generan un solo pago, y una placa repetida no modifica nada.

### Fase 2 — Un solo cálculo (A1–A11)

> **Estado:** programada en la rama `fase-2-calculos` y publicada el 22 de diciembre de 2026. Los cálculos están en `src/utils/Calculos.ts` y las pruebas se corren con `npm test`. Incluye también la carga de datos después de iniciar sesión (M2) y el aviso cuando fallan los pagos (M3).

1. Módulo único para fechas, estados, totales y tarifas, usado por todas las pantallas.
2. Pruebas automáticas: fin de mes, febrero, quincenas, pagos de noche.
3. Aplicar las reglas de la sección 4: quincena el 15 y fin de mes; mensual del 28 en adelante, siempre fin de mes. Al reactivar, pedir la nueva fecha.
4. Mostrar totales separados: vencido, por cobrar este mes y cobrado este mes.
5. Estado propio para "Vence hoy".
6. Tarifa semanal de moto: ₡3.750. Los montos ya acordados no cambian.

**Listo cuando:** las pruebas pasan y tarjetas, tabla, detalle y reportes dan los mismos números.

### Fase 3 — Editar y eliminar (M1, M4, M7, M9)

> **Estado:** programada en la rama `fase-3-editar-anular` y publicada el 22 de diciembre de 2026. Quedan para después las tarifas editables (4) y el tipo "grupo" (8). El historial de cambios (7) se guarda en la colección `cambio` y se mostrará en los reportes de la fase 4. **Las reglas de `firestore.rules` deben publicarse antes que la app**: sin ellas, anular, editar y suspender son rechazados.

1. Cliente: archivar, y eliminar solo si no tiene pagos.
2. Alquiler: corregir placa y próxima fecha de pago.
3. Pago: **anular con motivo**, no borrar; es la práctica recomendada para conservar el rastro [4]. Conserva el registro, lo saca de los totales y devuelve la fecha si era el último.
4. Tarifas editables desde la app.
5. Historial de pagos en el detalle del cliente.
6. Validaciones y errores visibles en todos los formularios.
7. Historial de cambios: quién, cuándo, valor anterior y nuevo, para pagos, montos, fechas y suspensiones.
8. Tipo de alquiler "grupo", con nombre y cantidad de vehículos.

### Fase 4 — Reportes

> **Estado:** los cinco reportes de prioridad 1 se publicaron el 22 de diciembre de 2026. Los cuatro de prioridad 2 y el gráfico de 12 meses se publicaron el mismo día. Queda pendiente el de ocupación, que necesita la capacidad del parqueo. El símbolo ₡ del PDF se dibuja sobre la "C" (fase 5), sin incluir una tipografía. Los pagos anteriores no se estiman: el resumen avisa cuando un mes los tiene.

**Regla principal: no mezclar dos preguntas distintas.**

| Pregunta | Se calcula con | Ejemplo |
|---|---|---|
| ¿Cuánto dinero entró en el mes? | Fecha en que se pagó | Un cobro de noviembre pagado en diciembre suma en diciembre |
| ¿Quién está al día con el mes? | Fecha de vencimiento cubierta | Ese mismo pago deja al día noviembre |

#### 4.1 Resumen mensual (pantalla inicial de Reportes)

Selector de mes, con el actual por defecto. Cada cobro que vence en el mes tiene un solo estado:

| Estado | Definición |
|---|---|
| Pagado | Tiene un pago registrado y no anulado |
| Atrasado | Venció antes de hoy y no se ha pagado |
| Vence hoy | Vence hoy y no se ha pagado |
| Próximo a cobrar | Vence después de hoy, dentro del mes |

- **Tarjetas:** esperado, pagado, atrasado y próximo a cobrar, con monto y cantidad.
- **Control:** esperado = pagado + atrasado + vence hoy + próximo. Un alquiler semanal aporta 4 o 5 cobros al mes, no uno.
- **Porcentaje de cobro:** pagado ÷ lo que ya venció (incluido hoy). No cuenta lo que aún no vence, para no castigar el inicio del mes.
- **Aparte, sin sumarse a lo anterior:** deuda de meses anteriores y dinero recibido en el mes.
- **Comparación** con el mes anterior y gráfico de 12 meses.
- **Detalle:** tocar una tarjeta abre la lista que la compone. El porcentaje total puede esconder a pocos clientes muy atrasados, por eso siempre debe poder abrirse.

#### 4.2 Reportes detallados

| Reporte | Para qué sirve | Contenido | Prioridad |
|---|---|---|---|
| **Atrasados por antigüedad** | A quién cobrar primero | Cliente, teléfono, placa, periodos sin pagar, monto y días. Rangos: 1–7, 8–30, 31–60, 61–90 y más de 90 | 1 |
| **Próximos cobros** | Preparar la semana | Vencimientos a 7, 15 y 30 días, por fecha | 1 |
| **Historial de pagos** | Consultar y respaldar | Rango de fechas, cliente, placa, medio, quién registró, periodo cubierto y anulados | 1 |
| **Estado de cuenta por cliente** | Aclarar dudas con el cliente | Cobros, pagos y saldo en un rango. Un PDF para entregar | 1 |
| **Cierre de caja** | Comparar con el dinero recibido | Pagos de un día o rango por medio de pago y usuario | 2 |
| **Contratos vigentes** | Ver qué hay alquilado | Activos y suspendidos, tipo, periodo, monto e ingreso mensual | 2 |
| **Ingresos históricos** | Ver tendencias | Por mes y año, por tipo de vehículo y periodo, contra el año anterior | 2 |
| **Anulaciones y cambios** | Control interno | Pagos anulados, motivo, usuario y cambios de monto o fecha | 2 |
| **Ocupación** | Saber si hay campo | Espacios usados contra disponibles. Requiere definir la capacidad del parqueo | 3 |

Los rangos usuales son 1–30, 31–60, 61–90 y más de 90 días [1][2]. Se agrega 1–7 porque aquí hay cobros semanales: con 30 días de atraso ya se deben más de cuatro.

#### 4.3 Exportación

Todos los reportes salen en PDF y Excel, **con los mismos filtros y totales que la pantalla**.

| | PDF | Excel |
|---|---|---|
| Uso | Imprimir o enviar | Analizar o entregar al contador |
| Contenido | Logo, título, rango, filtros, fecha y usuario, totales, número de página | Hoja de resumen y hoja de detalle, encabezado fijo y filtros |
| Datos | Montos con formato ₡ | Montos como números y fechas como fechas, no texto |
| Herramienta | `jspdf` 4.2.1 o superior y `jspdf-autotable` 5 | `write-excel-file` 4 |

- **PDF:** no usar versiones anteriores a 4.2.1; las anteriores tienen fallas de seguridad publicadas [8]. Hay que incluir una tipografía propia: las básicas del PDF no traen el símbolo ₡.
- **Excel:** se propone `write-excel-file` porque se actualiza con frecuencia y solo escribe archivos. No instalar `xlsx` desde npm: esa copia está desactualizada, según sus propios autores [7]. `exceljs` no publica versiones desde 2024.
- Probar ambas en un prototipo corto antes de construir todos los reportes, y cargarlas solo al exportar para no hacer más lenta la app.
- Nombre de archivo claro, por ejemplo `atrasados_2026-12-22.xlsx`.

#### 4.4 Datos nuevos

| Dato | Dónde | Reportes que lo usan |
|---|---|---|
| Vencimiento cubierto y periodo | Pago | Resumen, atrasados, estado de cuenta |
| Medio de pago y referencia | Pago | Cierre de caja, historial |
| Identificador de operación, para pagos de varios vehículos o periodos | Pago | Historial, estado de cuenta |
| Anulado: motivo, usuario y fecha | Pago | Todos; se excluye de los totales |
| Historial de cambios y suspensiones | Alquiler | Anulaciones y cambios, meses anteriores |
| Capacidad del parqueo | Configuración | Ocupación |

**Pagos anteriores:** los existentes no dicen qué periodo cubren. Se puede calcular a partir de la próxima fecha y la cantidad de pagos, pero es una estimación. Se guardarían marcados como "estimado", después del respaldo y con tu revisión. El medio de pago quedaría como "No registrado".

#### 4.5 Listo cuando
- Pantalla, PDF y Excel dan exactamente los mismos totales.
- Los estados del mes suman el total esperado, comprobado con pruebas automáticas.
- Un pago anulado desaparece de los totales, pero sigue en el historial.
- Un pago hecho a las 8 p. m. del último día del mes queda en ese mes.
- Se comparó un mes real completo contra los registros del parqueo.

### Fase 5 — Imagen del parqueo

> **Estado:** colores, logo, nombre, versión para celular y ₡ en el PDF programados en la rama `fase-5-imagen`, sin publicar. El original está en `src/assets/logo-original.jpg`; los demás tamaños son recortes de ese archivo.

1. Paleta desde el logo: azul `#0671B7` (principal), celeste `#2BA8DE` (acentos), un azul oscuro derivado para el menú y fondos blancos. Verde, amarillo y rojo quedan solo para estados. El celeste no debe llevar texto blanco pequeño: contrasta poco.
2. Pasar todos los colores fijos a `Variables.css`.
3. Logo y nombre reales en login, menú, pestaña e ícono.
4. Adaptación a celular y tableta.

### Fase 6 — Rendimiento y orden (M2, M3, M5, M6)
1. Cargar datos después del ingreso y actualizar sin desmontar la pantalla.
2. Dos consultas en lugar de una por cliente.
3. Corregir nombres de CSS y los 10 errores de lint, unificar tipos, quitar archivos sin uso y versionar las reglas de Firestore.

**Orden:** 0 → 1 → 2 → 3 → 4. Los reportes van después porque dependen de pagos confiables, un solo cálculo y pagos anulables. La fase 5 (imagen) puede adelantarse. Cada fase debería ir en su propia rama.

## 4. Reglas del negocio

| Tema | Regla |
|---|---|
| Quincena | Se cobra el 15 y el último día del mes (28, 29, 30 o 31) |
| Mensual | Del 1 al 27 conserva su día. Del 28 en adelante, siempre el último día del mes |
| Varios vehículos | Se cobran por separado, con opción de incluir los otros del mismo cliente y mensaje de confirmación |
| Reactivar | Se pide la nueva fecha de cobro |
| Tarifas | Se mantienen. Moto semanal: ₡3.750 |

**Acceso:** solo dos personas, ambas administradoras y ya registradas en Firebase. Las dos pueden anular pagos. Estar registradas no impide que otra cuenta de Google entre: el bloqueo lo hacen las reglas de Firestore.

## 5. Revisión de los datos reales

Se comparó la app publicada con los datos guardados, solo leyendo. Las cifras no se incluyen aquí porque son información de los clientes y del negocio. Conclusiones que afectan el plan:

- Hay pagos repetidos de una misma placa en un mismo día, pero la mayoría coincide con periodos atrasados pagados juntos: **no se deben borrar en bloque**.
- Los errores de fechas (A1), totales (A6) y vencidos (A7) se confirmaron en producción.
- La nueva regla de quincena no mueve ningún cobro activo.
- Algunos alquileres agrupan varios vehículos bajo un nombre en lugar de una placa. Conviene un tipo "grupo".
- Faltan opciones para corregir placas mal escritas y eliminar clientes vacíos.

## 6. Buenas prácticas aplicadas

| Práctica | Cómo se aplica |
|---|---|
| Revisar cada mes contratos, atrasos y tendencia, no solo ingresos [1][6] | Resumen mensual, atrasados y contratos vigentes |
| Clasificar la deuda por antigüedad y vigilar cómo se mueve [1][2] | Reporte de atrasados |
| Comparar con otros periodos y mostrar 12 meses [6] | Resumen e ingresos históricos |
| Anular en lugar de borrar [4] | Fase 3 |
| No dar acceso a cualquier usuario con sesión iniciada [9] | Fase 0: lista de dos personas autorizadas |
| Comprobar y escribir en una sola transacción [3] | Fase 1 |

**Acceso:** un solo rol, administrador, para las dos personas autorizadas. Se aplica en las reglas de Firestore, no solo escondiendo botones. Cada pago guarda quién lo registró.

**Por consultar con el contador:** los documentos de esta app serían comprobantes internos, no facturas electrónicas. Desde el 1 de setiembre de 2025, la factura electrónica 4.4 pide identificar los pagos por SINPE [10]; registrar el medio de pago ayuda a tener ese dato. No se encontró una fuente específica sobre alquiler de parqueos. También conviene consultar la Ley 8968, porque se guardan cédulas y teléfonos.

**Se deja fuera por ahora:** pagos en línea, recordatorios automáticos y facturación electrónica. Agregan costo, y conviene tener antes datos confiables.

### Fuentes
Las guías de reportes [1], [2] y [6] vienen de administración de propiedades y en parte de empresas que venden software; no se encontró un estándar oficial para parqueos.

1. [James Moore: reportes mensuales para propietarios](https://www.jmco.com/articles/real-estate/the-yardi-reports-every-real-estate-owner-should-review-each-month/)
2. [Rets: reporte de morosidad](https://rets.ai/glossary/delinquency-report)
3. [Firebase: transacciones](https://firebase.google.com/docs/firestore/manage-data/transactions)
4. [Oracle NetSuite: anular o eliminar pagos](https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_4744566376.html)
5. [Firebase: respaldos programados](https://firebase.google.com/docs/firestore/backups)
6. [Pickspace: contenido de un reporte mensual](https://pickspace.com/blog/how-to-create-property-management-report)
7. [SheetJS: instalación](https://docs.sheetjs.com/docs/getting-started/installation/frameworks/)
8. [Avisos de seguridad de jsPDF](https://advisories.gitlab.com/npm/jspdf/CVE-2026-31938/)
9. [Firebase: reglas de seguridad básicas](https://firebase.google.com/docs/rules/basics)
10. [Delfino: factura electrónica 4.4 y SINPE](https://delfino.cr/2025/09/factura-electronica-4-4-entra-en-vigor-y-cada-pago-por-sinpe-debera-quedar-en-la-factura)
