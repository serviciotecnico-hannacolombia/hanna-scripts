# hanna-scripts

Scripts de Tampermonkey para la intranet de Hanna Colombia, versionados en GitHub para que el equipo trabaje sobre el mismo código y todos reciban las actualizaciones automáticamente en su navegador.

## Scripts disponibles

Instala solo los que uses — cada uno vive en su propia página de la intranet y funciona de forma independiente.

| Script | Dónde funciona | Qué hace | Link de instalación |
|---|---|---|---|
| **Panel de Control Intranet Hanna** | `.../stecnico/item/*/diagnosis` | Autocompleta lecturas/soluciones del informe de diagnóstico, con lotes/vencimientos sincronizados desde Google Sheets. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/panel-hanna.user.js) |
| **Panel Hanna - Informe de Mantenimiento** | `.../stecnico/item/*/maintenancereport` | Autocompleta Soluciones Estándar (mismo Sheet que el panel de Diagnóstico) + contador de líneas y detección de errores de HTML en los campos de Resultados/Diagnóstico. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/panel-mantenimiento.user.js) |
| **QR Pedidos SGP** | `.../sgp/item/*` | Genera un QR (SVG) con los datos del pedido (RUT, cotización, OTST, remisión, factura), descargable en SVG/PNG. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/qr-pedidos-sgp.user.js) |
| **Rastreo TCC desde el Pedido** | `.../sgp` (lista), `.../sgp/item/N` y `tcc.com.co/rastreo` | Si la transportadora es TCC, agrega "🚚 Rastrear en TCC" junto al Nº Orden Transporte: abre TCC en otra pestaña con la guía ya buscada y devuelve al pedido el estado (🟢 entregada, 🟡 en camino, 🔴 con novedad), la hora de la consulta y la entrega estimada. También abre "Comprobantes" con Remitente y el NIT de Hanna ya escritos. Nunca presiona "Enviar". En la lista de **Pedidos de Clientes** señala, en "Tipo Despacho", el último estado consultado de cada guía TCC (o "🚚 Rastrear" si aún no se consulta); al hacer clic, la consulta. La lista no consulta TCC por su cuenta. El último estado queda guardado en el navegador de cada persona. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/rastreo-tcc.user.js) |
| **QR Órdenes de Trabajo** | `.../stecnico/item/*` | Genera un QR con el ID de la OT, fecha, NIT/cliente y correo de contacto; incluye versión lista para imprimir. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/qr-ordenes-trabajo.user.js) |
| **WhatsApp Pre-Ingreso** | `.../stecnico/pre_ingreso/item/*` | Detecta el/los celular(es) del contacto y muestra botones de WhatsApp con un mensaje predeterminado. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/whatsapp-preingreso.user.js) |
| **Validar Contacto del Pre-Ingreso** | `.../stecnico/pre_ingreso/item/*/ingresar_st` | Compara el contacto del pre-ingreso (nombre, email, teléfono, ciudad) con los contactos de Manager del mismo NIT y con lo que se escribe en el formulario: sugiere la sucursal de la misma ciudad, avisa si el contacto ya existe (para no duplicarlo) y marca en rojo/amarillo errores de digitación y formatos inválidos. Nunca envía el formulario. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/validar-preingreso.user.js) |
| **WhatsApp OT** | `.../stecnico/item/*` | Igual que el anterior pero para la página de la OT. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/whatsapp-ot.user.js) |
| **Reingreso de OTST** | `.../stecnico/item/N`, `.../stecnico/create` y `.../stecnico/item/N/diagnosis` | Botón "🔁 Reingresar" en el detalle de la OT: abre "Crear OT" en otra pestaña y lo prellena con el mismo cliente (sucursal exacta por N° Manager), contacto, equipos (código, serie, accesorios y observaciones con el prefijo "REINGRESO OTST N."), e-mails de copia, técnico y los archivos de "Registro Fotográfico de Equipos en la creación de la OTST" (fotos, ZIP…, hasta los 4 campos que tiene el formulario). En "Crear OT" también hay un cuadro para escribir cualquier N° de OTST y dar "Prellenar". Nunca presiona "Crear OT". En **Ingreso de Diagnóstico** agrega "📋 Copiar diagnóstico de la OTST" (detecta sola la OT original del reingreso): lee el PDF del Informe Técnico de Revisión de esa OT y llena cada Revisión con el mismo formato de las plantillas (negritas, [OK]/[Atención]/[Crítico] de colores, ✔/✘/Inestable). Dos modos: *Solo diagnóstico* (nueva revisión: estado físico, procedimiento, parámetros, método y observaciones) y *Copia completa* (reingreso administrativo: además mediciones iniciales/finales, soluciones, estado final, adjuntos del diagnóstico y la cotización). El registro fotográfico no se copia. Usa pdf.js desde cdnjs. Nunca guarda el diagnóstico. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/reingreso-otst.user.js) |
| **Lineamientos del Cliente** | `.../stecnico/item/N` (solo "Ver Detalle") | Detecta el NIT del cliente y muestra sus lineamientos especiales (por categoría) debajo de la tarjeta de Estado, leídos desde Google Sheets. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/lineamientos-cliente.user.js) |
| **Autocompletar Cotización SGV** | `.../sgv/ingresos/cotizaciones/crear` y `.../stecnico/item/N/diagnosis` | Llena Fecha Primer Seguimiento (+2 días hábiles) y Fecha Cierre (+2 meses, ajustada a día hábil) — ninguna de las dos pasa del último día hábil del año, porque los precios solo rigen hasta el 31 de diciembre (desde el 2 de enero aplican los nuevos); agrega el comentario de la OTST relacionada si aplica, y completa "Información de Aplicación" con un texto por defecto. Solo llena campos vacíos. **Vínculo con el diagnóstico:** junto a "Nº de Cotización" agrega "➕ Crear cotización para esta OTST" (abre la cotización con el cliente exacto por N° Manager, el contacto y la OTST ya puestos) y "🔎 Traer cotización ya creada". Al guardar la cotización, el N° y el PDF llegan solos al diagnóstico, después de comprobar que la cotización sea de esa misma OTST; si luego se cambia a mano solo uno de los dos, avisa. Nunca guarda la cotización ni el diagnóstico. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/cotizacion-sgv.user.js) |
| **Descargar PDFs de Cotizaciones** | `.../sgv/ingresos/cotizaciones` (lista) | Botón "📄 Descargar PDFs": pegas números de cotización (separados por coma, espacio o línea, o desde CSV/Excel), busca cada una por N°, descarga su PDF y entrega todo en un ZIP (o en archivos sueltos) llamado `Cotizacion_<N°>_<Cliente>.pdf`. Al terminar deja los filtros de la lista como estaban. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/pdfs-cotizaciones.user.js) |
| **Pedidos sin factura** | `.../stecnico/libro_trabajo` (tablas "Pedidos con OTST" y "Cotizaciones abiertas") | Panel flotante (arrastrable) que cuenta los pedidos por facturar y colorea la tabla (amarillo = sin factura, verde = con remisión, morado = facturados por cerrar). Con "Consultar montos" lee las líneas y el monto de la NV de cada pendiente (caché de 12 h; "Actualizar todo" la ignora) y avisa si faltan montos; separa los pedidos listos para facturar, alerta los pendientes de más de 30 y 90 días y calcula si los servicios listos alcanzan la meta; muestra el avance de la meta de Mantenimientos del mes (leída del reporte `.../sgv/reportes/facturacion_mantenimientos`) como un edificio que se construye piso a piso, con confeti cuando sube la venta. Ventana de detalle con filtros (estado, tipo de servicio, mes de creación/facturación) y exportación a Excel por vendedor, código, tipo, mes, etapa y detalle. El detalle enlaza cada pedido y NV y copia la lista de un vendedor para enviarla. "Ver los 12 meses" compara la venta con la meta de cada mes. En "Pedidos con OTST" y "Cotizaciones abiertas" agrega filtros y orden por columna; en Cotizaciones, además, total de lo filtrado y enlaces a la OT. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/pedidos-sin-factura.user.js) |
| **Entrega de Solución SACI** | `regional.hannacolombia.com/saci/item/*/solucion_entrega` | Botón "Cargar solución de calibración": pide el link de seguimiento (`https://servicio.tecnico.hannacolombia.com/calibraciones/<código>`, o solo el código) y llena "Observaciones" con el mensaje estándar de entrega con ese link. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/saci-entrega-solucion.user.js) |
| **Guardar Contacto en Google Contacts** | `.../stecnico/item/N` (solo detalle de la OT) | Resalta cada teléfono del contacto en la OT y revisa número por número si ya está guardado (gris "Buscando…" → verde con el primer nombre, o amarillo "No guardado"); al hacer clic ("Crear contacto") abre un cuadro de confirmación editable y, al aceptar, crea el contacto en Google Contacts con etiqueta "Client" y foto aleatoria, sin duplicar. Nombre, apellido y empresa siempre en MAYÚSCULAS. Requiere un Apps Script propio (ver sección abajo). | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/contactos-google.user.js) |
| **Cola de Llamadas Sync** | Toda la intranet (trabaja en el Libro de Trabajo, en `.../stecnico/item/*/diagnosiscall` y en el reporte `.../sgv/reportes/facturacion_st_insitu`) | Conecta la intranet con la **app de Servicio Técnico** (módulos Llamadas e Indicadores): envía la cola "Esperando Llamada Seguimiento Diagnóstico" y la relee cada 10 min; en el formulario de llamada sugiere fecha con la carga real del equipo, calendario con festivos, mensajes rápidos compartidos, avisos de prioritaria y de quién está llamando, llamada agrupada por cliente y registro en la bitácora al dar Continuar; envía la facturación in-situ del mes a Indicadores cada 15 min. Requiere un token personal (ver sección abajo). **Reemplaza al Planificador de Llamadas y a Llamada de Seguimiento Diagnóstico.** | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/cola-llamadas-sync.user.js) |
| **Planificador de Llamadas** *(reemplazado por Cola de Llamadas Sync)* | `.../stecnico/libro_trabajo` y `.../stecnico/agenda-llamadas` | **Agenda rápida** (abre al instante y se actualiza sola en segundo plano) + panel sobre "Esperando Llamada Seguimiento Diagnóstico": lista única del día (todas las de seguimiento vencidas y de hoy + nuevas sin contacto hasta completar el cupo de 40, con aviso si se pasa), carga de los próximos días hábiles (con festivos de Colombia), alertas, antigüedad, tendencia y avance del día. Opcional: **☁ Sheets** para indicadores en Google Sheets y **llamar entre varias personas a la vez** (cola compartida, filtro por técnico). | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/planificador-llamadas.user.js) |
| **Llamada de Seguimiento Diagnóstico** *(reemplazado por Cola de Llamadas Sync)* | `.../stecnico/item/*/diagnosiscall` | Deja "Contactar nuevamente" por defecto, calendario siempre abierto con festivos y la carga de cada día (verde/amarillo/rojo), sugiere el primer día con cupo, mensajes rápidos y confirmación antes de cerrar la comunicación. Nunca presiona Continuar. | [Instalar](https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/llamada-seguimiento.user.js) |

## Instalación (una sola vez, por persona, por cada script)

1. Instala la extensión **Tampermonkey** en tu navegador.
2. Entra al link de instalación del script que quieras (tabla de arriba). Es un enlace **Raw** a GitHub.
3. Tampermonkey detecta que es un userscript y te ofrece instalarlo. Acepta.

A partir de ahí, Tampermonkey revisa esa URL cada cierto tiempo (configurable en *Tampermonkey → Settings → Update*) y si el `@version` del archivo cambió, se actualiza solo. Si quieres forzar el chequeo ya: *Tampermonkey Dashboard → Utilities → Check for userscript updates*.

## Los dos scripts de WhatsApp: configura tu nombre

**WhatsApp Pre-Ingreso** y **WhatsApp OT** insertan tu nombre en el mensaje predeterminado ("...hablas con FULANO del Servicio Técnico..."). Como el script es compartido por todo el equipo, ese nombre **ya no está escrito en el código**: cada quien lo configura una sola vez en su propio navegador.

- Busca el botón **⚙️** junto a los íconos de WhatsApp (abajo a la derecha de la página).
- Haz clic, escribe tu nombre y acepta. La página se recarga y desde ahí todos los mensajes que generes usan ese nombre.
- Si lo dejas vacío, el mensaje simplemente omite el nombre ("...hablas con el Servicio Técnico de Hanna Instruments...").
- El nombre se guarda en el navegador (no se sube a ningún lado), y **se comparte entre ambos scripts**: configúralo una vez y sirve para los dos.

## Flujo de trabajo colaborativo

- **`main`** es la rama "estable" — la que todo el mundo tiene instalada vía `@updateURL`. Todo lo que llega ahí se propaga solo a los navegadores.
- Para cambios grandes o que quieras probar antes de soltar a todos, crea una rama (`git checkout -b feature/nueva-cosa`), trabaja ahí, y cuando esté listo haces merge a `main` **y subes el `@version`** en el header del script (Tampermonkey solo detecta cambios si el número de versión sube).
- Si alguien quiere probar tu rama antes del merge, puede instalar apuntando su propio `@updateURL`/`@downloadURL` a esa rama en vez de `main`.

## Pasos para subir cambios a GitHub

```bash
# Desde esta carpeta (ya está enlazada al repo serviciotecnico-hannacolombia/hanna-scripts):
git remote add origin https://github.com/serviciotecnico-hannacolombia/hanna-scripts.git   # solo la primera vez
git branch -M main
git push -u origin main
```

En adelante basta con `git add -A && git commit -m "..." && git push`.

## Soluciones Estándar: panel de checkboxes 100% dinámico desde Google Sheets

Desde v14.0 (y con panel de checkboxes desde v14.2), el botón **"🧴 Elegir Soluciones Estándar…"** ya no tiene nada escrito en el código: la lista que abre se construye en vivo con lo que haya en un Google Sheet compartido. Como cada semana se abren soluciones nuevas (y hasta cambian de referencia), lo único que se mantiene fijo es el **parámetro** — el código, lote, vencimiento y hasta la descripción pueden cambiar todas las semanas sin tocar el script ni GitHub.

### 1. Crea el Sheet

Crea una hoja de cálculo con estas 5 columnas exactas, en este orden, con encabezado en la fila 1:

| codigo | lote | vencimiento | parametro | descripcion |
|---|---|---|---|---|
| HI7004-1L | 3201 | 04/2031 | pH | Solución buffer estándar de pH 4.01 ± 0.01 @ 25 °C (77 °F) |
| HI7007-1G | 2804 | 03/2031 | pH | Solución buffer estándar de pH 7.01 ± 0.01 @ 25 °C (77 °F) |
| HI7010-1L | 3241 | 04/2028 | pH | Solución buffer estándar de pH 10.01 ± 0.01 @ 25 °C (77 °F) |
| HI7030L | 1637 | 05/2030 | CE | Solución estándar de conductividad 12859 ± 50 uS/cm @ 25 °C (77 °F) |
| HI7031L/C | 2521 | 11/2030 | CE | Solución estándar de conductividad 1413 ± 5 uS/cm @ 25 °C (77 °F) |
| HI7033L | 2675 | 01/2029 | CE | Solución estándar de conductividad 84 ± 1 uS/cm @ 25 °C (77 °F) |
| HI7034L | 1890 | 07/2030 | CE | Solución estándar de conductividad 80000 ± 200 uS/cm @ 25 °C (77 °F) |
| HI7040L | S0069/24 | 07/2029 | OD | Cero Oxígeno Disuelto |
| HI93703-0 | T0001 | 01/2028 | FTU | Estándar 0 FTU |
| HI93703-10 | T0002 | 01/2028 | FTU | Estándar 10 FTU |
| HI93703-50 | T0003 | 01/2028 | FTU | Estándar 50 FTU |
| HI98703-11 | T0004 | 01/2028 | NTU | Kit Estándares NTU |

Notas importantes sobre esta tabla:

- **`codigo`** ya no tiene que coincidir con nada del script — puede ser cualquier referencia, y puede cambiar cada vez que abren una solución nueva.
- **`parametro`** es lo único que el script usa para agrupar la lista del panel (pH, CE, OD, FTU, NTU, o el que quieras escribir). Si agregas un parámetro nuevo (ej. "Cloro"), aparece solo como grupo nuevo en el panel, sin tocar código.
- **`descripcion`** es el texto que ve el técnico en cada checkbox del panel. Si la dejas vacía, se muestra el código.
- Puedes tener varias filas con el mismo parámetro (como las 4 de CE arriba, con distinto rango uS/mS): todas aparecen como opciones separadas dentro del mismo grupo, y el técnico elige la que realmente usó.
- Agregar o quitar filas del Sheet agrega o quita checkboxes del panel automáticamente — nunca hay que tocar `panel-hanna.user.js` por esto.

### 2. Publícalo como CSV

`Archivo → Compartir → Publicar en la web` → elige la hoja correcta → formato **CSV** → Publicar → copia el link. Esa es tu `SHEET_CSV_URL`.

### 3. Consigue el link normal de edición

Es la URL que usas siempre para abrir y editar el Sheet (la de `docs.google.com/spreadsheets/d/.../edit`). Esa es tu `SHEET_EDIT_URL`.

### 4. Pégalas en el script

En `panel-hanna.user.js`, busca:
```js
var SHEET_CSV_URL = 'PEGA_AQUI_URL_CSV_PUBLICADA';
var SHEET_EDIT_URL = 'PEGA_AQUI_URL_NORMAL_DEL_SHEET';
```
y reemplaza ambos placeholders. Sube el `@version`, commit y push.

### Cómo se comporta

- Al abrir la página, el panel carga primero lo que tenga en caché local (instantáneo) y en paralelo intenta refrescar desde el Sheet.
- Si no hay internet o el Sheet no responde, usa el último dato que alcanzó a descargar.
- El botón **"🧴 Elegir Soluciones Estándar…"** abre un panel con **checkboxes** agrupados por parámetro (no un desplegable): marca todas las que usaste y dale a **"➕ Cargar seleccionadas"**. Cada una cae en la primera fila vacía de la tabla — si ya había algo cargado, lo nuevo se agrega debajo sin borrarlo. Así arma cualquier combo (pH + CE + OD, etc.) en un solo paso.
- El panel se cierra solo y desmarca todo después de cargar, listo para la siguiente vez.
- El botón **"🔄 Recargar soluciones del Sheet"** fuerza una relectura del Sheet (y de la lista de checkboxes) sin recargar la página.
- Cada fila de la tabla que tenga algo (por el panel o escrita a mano) muestra su propio botón **✖** para borrar solo esa fila. El botón 🗑️ junto al panel borra toda la tabla de una vez.
- El botón ✏️ abre el Sheet directamente para editar.
- Cualquiera con permiso de edición en el Sheet puede agregar, quitar o cambiar una fila (código, lote, vencimiento, parámetro o descripción) y, en el siguiente refresh (automático o con el botón 🔄), todos los navegadores lo ven — sin tocar código ni GitHub.

### El panel de checkboxes, desde v16.14

Este mismo panel (usado tanto por Soluciones Estándar como por Mediciones Iniciales/Finales, ver abajo) tuvo dos mejoras pensadas para cuando la lista de checkboxes crece mucho:

- **Categorías plegadas por defecto**: antes, al abrir "Elegir…", se veían TODOS los checkboxes de TODAS las categorías de una vez. Ahora cada categoría (ej. "pH", "Conductividad") empieza plegada, mostrando solo su título con la cantidad de opciones entre paréntesis — un clic la despliega para marcar, otro clic la vuelve a plegar.
- **Buscador**: arriba de la lista hay un campo "🔍 Buscar...". Al escribir, se filtran en vivo los checkboxes que coinciden (por su texto o por el nombre de la categoría) y se despliegan automáticamente solo esas categorías; al borrar la búsqueda, cada categoría vuelve a quedar como la habías dejado (abierta o plegada). Nada de lo que ya hayas marcado se pierde al buscar, aunque quede oculto momentáneamente por el filtro.
- **El panel ahora flota** sobre la página en vez de empujarla hacia abajo al abrirse — se cierra solo si haces clic afuera o con la tecla Escape, además de con "Cancelar" o después de cargar tu selección.

## Mediciones Iniciales/Finales: panel de checkboxes 100% dinámico desde Google Sheets

Desde v15.0, "Mediciones Iniciales" y "Mediciones Finales" funcionan igual que Soluciones Estándar: ya no hay "recetas" fijas escritas en el código (`ph_temp_1dec`, `multi_completo`, etc.). En su lugar, cada punto de lectura individual (un pH, una conductividad, una temperatura...) vive como una fila en una pestaña del Sheet, y el técnico arma la combinación que necesite marcando checkboxes.

### 1. Crea la pestaña "lecturas" en el MISMO Sheet

En el mismo Google Sheet que ya usas para Soluciones, crea una pestaña nueva (ej. `lecturas`) con estas 5 columnas exactas, en este orden, con encabezado en la fila 1:

| categoria | etiqueta | valor | ayuda | tolerancia |
|---|---|---|---|---|
| pH | 7.01 pH (2 decimales) | 7.01 pH | 7.01 ± 0.01 pH @25°C | ±0.05 pH |
| pH | 4.01 pH (2 decimales) | 4.01 pH | 4.01 ± 0.01 pH @25°C | ±0.05 pH |
| Conductividad | 1413 uS/cm (F.S.) | 1413 uS/cm | 1413±5 uS/cm @25°C | ±2.0% F.S |
| Temperatura | 25.0°C | 25.0°C | 25.0 °C | ±0.7 °C |

Notas sobre esta tabla:

- **`categoria`** agrupa los checkboxes del panel (pH, Conductividad, Oxígeno, Temperatura, Fotometría y óptica, Absorbancia, Checkers, Turbidez, o la que quieras). Agregar una categoría nueva crea un grupo nuevo en el panel automáticamente.
- **`etiqueta`** es el texto que ve el técnico en el checkbox.
- **`valor` / `ayuda` / `tolerancia`** son los tres campos que se escriben en la fila de la tabla de Mediciones cuando se marca esa opción.
- Cada fila es un punto de lectura **individual** (no un combo armado). Si antes existía un combo tipo "pH + Conductividad + T°", ahora el técnico simplemente marca las 2 o 3 filas que necesita.

Se te entregó por chat una tabla de partida (`lecturas_propuesta.csv`) con las ~46 combinaciones que ya existían en el código anterior, ya separadas en puntos individuales — puedes pegarla directo en esta pestaña y ajustarla desde ahí.

### 2. Publícala como CSV y pega el link en el script

Igual que con Soluciones: `Archivo → Compartir → Publicar en la web` → elige la pestaña `lecturas` → formato **CSV** → Publicar → copia el link. En `panel-hanna.user.js`, busca:
```js
var SHEET_LECTURAS_CSV_URL = 'PEGA_AQUI_URL_CSV_LECTURAS';
```
y reemplaza el placeholder por ese link. Sube el `@version`, commit y push.

### Cómo se comporta

- Cada tabla (Mediciones Iniciales, Mediciones Finales) tiene su **propio** botón "🧪 Elegir Mediciones Iniciales…" / "🧪 Elegir Mediciones Finales…", con su propio panel de checkboxes agrupado por categoría — son dos paneles independientes que leen la misma pestaña `lecturas`, igual que hoy son dos tablas independientes.
- Marca las que necesites y dale a "➕ Cargar seleccionadas": cada una cae en la primera fila vacía de esa tabla, sin borrar lo que ya había cargado.
- Cada fila de Mediciones que tenga datos muestra su propio botón **✖** para borrarla; el 🗑️ junto al panel borra toda la tabla de una vez.
- El botón **"🔄 Recargar datos del Sheet"** ahora refresca **ambas** pestañas (Soluciones y Mediciones) en un solo clic.
- Cualquiera con permiso de edición puede agregar, quitar o cambiar filas de `lecturas` y, en el siguiente refresh, todos los navegadores lo ven — sin tocar código ni GitHub.

⚠️ **Pendiente de revisar en el Sheet**: la fila "Checker Cloro Total 1.50 ppm" quedó con el dato original incompleto (no tenía tolerancia definida en el script viejo). Complétala directamente en la pestaña `lecturas` cuando tengas el valor real — no hace falta tocar código.

### Marcador de resultado (✔ / ✘ / Inestable)

Desde v15.1, apenas el campo **"Referencia del equipo"** de una fila de Mediciones (Iniciales o Finales) tiene algo escrito, aparece un pequeño botón **●** justo al lado. Al hacer clic se abre un mini menú con 3 opciones:

- **✔ Correcto** (verde)
- **✘ Incorrecto** (rojo)
- **Inestable** (naranja)

Al elegir una, se agrega al final de lo que ya estaba escrito en ese campo (ej. `7.0 pH <b><FONT COLOR="green">✔</FONT></b>`), que es como el sistema de la intranet pinta esos íconos de color en el informe. Si cambias de opinión y eliges otra opción, la marca anterior se reemplaza — nunca quedan dos marcas juntas. Si borras el campo, el botón desaparece solo.

### Soporte para varios "Informe de Revisión" (hasta 5 por página)

Desde v16.3, **Mediciones Iniciales/Finales** funcionan igual de bien si activas un segundo, tercer... informe de Revisión en la misma página (antes solo funcionaba el primero). El sitio nombra los campos de cada Revisión como `mediciones_iniciales[N][fila][columna]` (confirmado inspeccionando un campo real: `mediciones_iniciales[2][1][1]`), así que el script detecta cuántas Revisiones hay activas ahora mismo y le pone su **propio** panel de checkboxes a cada una — eligen y cargan de forma totalmente independiente, sin mezclar datos entre Revisiones. Cuando hay más de una, el botón de cada panel se etiqueta "(Revisión 2)", "(Revisión 3)"... para que no haya confusión sobre cuál es cuál.

Desde v16.14, **Soluciones Estándar** también tiene este soporte: se confirmó con un campo real del Informe 2 (`soluciones_codigo[2][1]`) que sí trae el número de Revisión entre corchetes, igual que Mediciones — antes de eso el botón "🧴 Elegir Soluciones Estándar…" solo alcanzaba a aparecer en el primer Informe de la página, y en el Informe 2, 3, etc. no salía. Ahora cada Revisión tiene su propio botón y panel, sin mezclar datos entre tablas.

## Plantillas de "Diagnóstico Preliminar" por tipo de equipo (desde GitHub)

Desde v16.0 (y usando GitHub en vez de Drive desde v16.1), el bloque "Diagnóstico Preliminar" (Estado físico externo/interno, Descripción del procedimiento efectuado, Método de Verificación, Observaciones y recomendaciones) se puede llenar de una sola vez con un botón **"📋 Elegir plantilla de diagnóstico… → ➕ Cargar"**, según el tipo de equipo.

Desde v16.6, cargar una plantilla **se agrega** al final de lo que ya haya en cada campo (separado por una línea en blanco) — igual que Soluciones/Mediciones — así que se pueden **combinar varias plantillas** en la misma Revisión (por ejemplo, la del medidor + la de la sonda). Debajo del selector aparece un aviso tipo *"Se cargaron: Tester pH/ORP/CE (HI 9XXXX), Oxímetro portátil"* con el nombre de cada una que se haya cargado ahí, en orden. Antes de v16.6 el botón reemplazaba todo el contenido y preguntaba primero si ya había texto — eso ya no aplica.

Desde v16.15, el desplegable dejó de ser un `<select>` nativo y es el mismo combo-con-buscador de Soluciones/Mediciones: un botón que muestra la plantilla elegida (o el texto de siempre) y que, al hacer clic, abre un panel flotante con un buscador arriba y la lista de tipos de equipo debajo. Sigue funcionando igual (elige y dale "➕ Cargar"), pero ahora se puede filtrar por nombre a medida que crezca la lista de plantillas.

Desde v16.16, esa lista **ya NO está escrita en el código** (ver v16.6-16.15 más abajo para el historial): sale en vivo de una pestaña del mismo Google Sheet que ya usan Soluciones y Mediciones, agrupada por categoría (Tester, Multiparámetro, Sonda, Oxímetro, o la que uses). Agregar un tipo de equipo nuevo es: subir el `.txt` a GitHub + agregar una fila al Sheet — **cero cambios de código**. El detalle completo está en "Agregar un equipo nuevo" más abajo.

> **Por qué GitHub y no Google Drive:** se probó primero con links de descarga directa de Drive, pero Drive no permite que un script de OTRO sitio (`intranet.hannacolombia.com`) descargue el archivo — el navegador lo bloquea por CORS, aunque el archivo sea público. GitHub (`raw.githubusercontent.com`) sí lo permite, y ya es la infraestructura que usan los `.user.js` de este mismo repo.

### Cómo funciona por dentro

- Cada tipo de equipo es un archivo `.txt` dentro de la carpeta `plantillas-diagnostico/` de este mismo repo, con 5 secciones marcadas así:
  ```
  ###ESTADO_FISICO_EXTERNO###
  ...texto...

  ###ESTADO_FISICO_INTERNO###
  ...texto...

  ###DE ACUERDO CON LOS RESULTADOS OBTENIDOS ¿SE REQUIEREN ACCIONES CORRECTIVAS O PREVENTIVAS?###
  ...texto... (esto cae en "Descripción del procedimiento efectuado")

  ###MÉTODO_DE_VERIIFCACIÓN###
  ...texto...

  ###OBSERVACIONES###
  ...texto...
  ```
- El script descarga cada `.txt` directo desde `raw.githubusercontent.com/.../main/plantillas-diagnostico/archivo.txt` — funciona en cualquier navegador, sin instalar nada ni compartir/publicar nada aparte.
- Como una misma página puede tener hasta 5 "Revisión" (Revisión 1, 2, 3...) cada una con su propio Diagnóstico Preliminar, el botón se inyecta **una vez por cada Revisión que actives**, y cada una carga sus propias plantillas de forma independiente — cargar una no toca las demás Revisiones.
- Puedes cargar la misma plantilla más de una vez si lo necesitas (por ejemplo, para repetir un bloque) — no hay advertencia ni bloqueo, simplemente se agrega otra vez debajo.
- Nota: como este repo es **público**, estas plantillas quedan visibles para cualquiera (igual que los scripts). Son procedimientos técnicos genéricos, no datos de clientes — si en algún momento contienen algo sensible, avisa antes de subirlo así.

### Agregar un equipo nuevo (guía fácil, sin necesitar saber programar)

No hace falta instalar nada ni usar la terminal — todo se hace desde la página de GitHub en el navegador. Son 3 partes.

#### Parte 1: Prepara el archivo `.txt` de la plantilla

1. Descarga (o abre) uno de los `.txt` que ya existen en `plantillas-diagnostico/` como punto de partida — es más fácil editar uno que empezar de cero.
2. Debe tener EXACTAMENTE estas 5 líneas de marcador, cada una en su propia línea, seguidas del texto de esa sección:
   ```
   ###ESTADO_FISICO_EXTERNO###
   (aquí el texto para "Estado físico externo")

   ###ESTADO_FISICO_INTERNO###
   (aquí el texto para "Estado físico interno")

   ###DE ACUERDO CON LOS RESULTADOS OBTENIDOS ¿SE REQUIEREN ACCIONES CORRECTIVAS O PREVENTIVAS?###
   (aquí el texto para "Descripción del procedimiento efectuado")

   ###MÉTODO_DE_VERIIFCACIÓN###
   (aquí el texto para "Método de Verificación")

   ###OBSERVACIONES###
   (aquí el texto para "Observaciones y recomendaciones")
   ```
   ⚠️ Los marcadores `###...###` deben quedar escritos tal cual (mismas mayúsculas, mismos acentos) — si los cambias, esa sección no se va a reconocer.
3. Guarda el archivo con un nombre corto, sin espacios ni tildes, terminado en `.txt` (ejemplo: `medidor-hi-9829.txt`).

#### Parte 2: Sube el `.txt` a GitHub

1. Entra a **github.com/serviciotecnico-hannacolombia/hanna-scripts** con la cuenta del equipo (`serviciotecnico.hannacolombia@gmail.com`).
2. Entra a la carpeta **`plantillas-diagnostico`**.
3. Clic en el botón verde **"Add file"** (arriba a la derecha de la lista de archivos) → **"Upload files"**.
4. Arrastra tu `.txt` a la página (o clic en "choose your files" y búscalo).
5. Abajo, en "Commit changes", escribe algo corto como *"Agregar plantilla medidor HI 9829"* y dale clic al botón verde **"Commit changes"**.

#### Parte 3: Agrega la fila en el Sheet (desde v16.16, sin tocar código)

1. Abre el Sheet (botón "✏️ Abrir Sheet de lotes" del panel, o el link de siempre) y ve a la pestaña **`plantillas`**.
2. Agrega una fila nueva con estas 3 columnas:

   | categoria | etiqueta | archivo |
   |---|---|---|
   | Medidor | 🧪 Medidor HI 9829 | medidor-hi-9829.txt |

   - **`categoria`**: agrupa el buscador (puedes reusar una que ya exista — Tester, Multiparámetro, Sonda, Oxímetro — o inventar una nueva).
   - **`etiqueta`**: el texto que va a ver el técnico (el emoji lo escribes tú directamente en la celda).
   - **`archivo`**: el nombre EXACTO del `.txt` que subiste en la Parte 2 (mayúsculas, guiones, todo igual) — solo el nombre, no la ruta completa.
3. Listo. En el panel, el técnico le da a "🔄 Recargar datos del Sheet" (o recarga la página) y ya aparece la plantilla nueva agrupada bajo su categoría.

No hace falta subir versión ni tocar `panel-hanna.user.js` para esto — solo para cambios de comportamiento del script.

#### Para probarlo

Recarga la página de la intranet (o dale "🔄 Recargar datos del Sheet" en el panel). Abre un informe, en "Diagnóstico Preliminar" debería aparecer tu categoría/plantilla nueva en el buscador — selecciónala, dale "➕ Cargar" y revisa que los 5 campos se llenen bien.

Si algo no te queda claro, mándame el `.txt` con las 5 secciones y el nombre/categoría que quieres que aparezca, y yo agrego la fila.

### La pestaña "plantillas" del Sheet (desde v16.16)

Igual que Soluciones/Mediciones, esta lista ya no vive en el código: sale de una pestaña **`plantillas`** del mismo Google Sheet, con estas columnas exactas, en este orden, con encabezado en la fila 1:
```
categoria	etiqueta	archivo
```
- Cada fila es un tipo de equipo. `archivo` es solo el nombre del `.txt` en `plantillas-diagnostico/` (el script arma la URL completa solo).
- Publícala igual que las otras dos pestañas: **Archivo → Compartir → Publicar en la web → elige la pestaña "plantillas" → formato CSV → copia el link**, y pégalo en `SHEET_PLANTILLAS_CSV_URL` dentro del script (junto a `SHEET_CSV_URL` y `SHEET_LECTURAS_CSV_URL`, sección "0c" del código).
- Si el Sheet no responde (sin internet, o la pestaña no se publicó), el panel usa la última copia guardada en caché del navegador; y si tampoco hay caché, arranca con las 5 plantillas originales como respaldo, para que el técnico nunca se quede sin nada que elegir.
- El botón "🔄 Recargar datos del Sheet" del panel también refresca esta lista, junto con Soluciones y Mediciones.

### Si el sitio cambia el "id" de algún campo

Los 5 campos se ubican por el patrón de su `id` HTML (ej. `edit-diagnostico-preliminar-estado-fisico-externo-1`, donde `1` es el número de Revisión). Si la intranet cambia esos ids, hay que actualizar el arreglo `CAMPOS_DIAGNOSTICO` en el script — inspecciona el campo con clic derecho → Inspeccionar y avísale a Brayan el nuevo `id`.

### Resaltado en vivo de HTML (desde v16.7)

Los 5 campos de Diagnóstico Preliminar guardan las etiquetas HTML (`<b>`, `<mark style="...">`) que el sistema interpreta al generar el informe — pero mientras se escribe, el campo solo muestra texto plano, así que un `>` faltante o una etiqueta sin cerrar no se nota hasta que el informe ya salió mal formateado.

Desde v16.7, el script pinta esas etiquetas directamente encima del campo (una capa visual: lo que se guarda no cambia) y agrega, justo debajo, un aviso en rojo si detecta algo roto — por ejemplo:

> ⚠️ Falta el ">" que cierra una etiqueta (línea 3)

Esto corre en vivo mientras se escribe o se carga una plantilla, en los 5 campos de cada Revisión. Si algo se ve desalineado (el texto que aparece no coincide con donde está el cursor), avísale a Brayan — la capa de resaltado copia el tamaño de letra/relleno del campo real, pero cada Revisión nueva que agregue la intranet vale la pena confirmarla una vez.

Desde v16.10, la misma validación también corre en:
- **Mediciones Iniciales/Finales**: los 3 campos de cada fila (valor, ayuda, tolerancia) — el marcador de resultado (✔ / ✘ / Inestable) que agrega el botón "●" es HTML (`<b><FONT COLOR="...">...</FONT></b>`), y ahí es donde más se nota si algo queda mal escrito.
- **Soluciones Estándar**: los 4 campos de cada fila (código, lote, vencimiento, descripción).

Estos campos son `<input>` angostos (no `<textarea>` como Diagnóstico Preliminar), así que desde v16.11 NO muestran el texto coloreado por dentro — un campo tan angosto como "Referencia del equipo" lo cortaba feo contra el borde. En vez de eso, si hay algo roto el campo se marca con un **contorno rojo** y aparece el mismo aviso flotante debajo explicando qué falta; el campo real no se toca en nada más (nada de texto transparente ni capa encima), así que no hay riesgo de desalinear el cursor.

Herramienta aparte para revisar el `.txt` de una plantilla completa antes de subirla a GitHub (mismo resaltado + valida que el nombre de cada sección `###...###` sea uno de los que espera el script): pídele a Brayan el link del "Validador de Plantillas".

Desde v16.13, los 5 campos de Diagnóstico Preliminar (solo esos — no Mediciones ni Soluciones) también muestran un **contador de líneas** a la izquierda, como en un editor de código, con el mismo fondo blanco de siempre (no se agregó ningún panel de color nuevo) y una línea muy tenue separándolo del texto. El contador numera por línea del texto (separada por saltos de línea reales), igual que dice el aviso de error ("línea N").

Desde v16.17, el número de cada línea queda pegado a su fila real aunque el párrafo sea largo y se envuelva en varias filas visuales dentro del campo (antes, en v16.13-v16.16, el contador asumía que cada línea ocupaba exactamente una fila, así que después del primer párrafo largo los números quedaban cada vez más atrasados respecto al texto). Ahora la posición de cada número se calcula midiendo dónde envuelve realmente el texto, no contando líneas de forma uniforme.

## Informe de Mantenimiento: Soluciones Estándar + Plantillas + contador de líneas

Script aparte (**Panel Hanna - Informe de Mantenimiento**, `panel-mantenimiento.user.js`) para la pestaña `.../stecnico/item/*/maintenancereport` — es una copia recortada del panel de Diagnóstico, con:

1. **Autocompletar de Soluciones Estándar**: el mismo botón "🧴 Elegir Soluciones Estándar…" con buscador, leyendo la MISMA hoja de Google Sheets que ya usa el panel de Diagnóstico (comparten hasta la caché local, así que si ya se cargó en una pestaña, la otra arranca con esos mismos datos). Junto al botón también hay un "🔄" para recargar el Sheet sin salir de la página y un "✏️" para abrir el Sheet en una pestaña nueva.
2. **Contador de líneas + detección de errores de HTML**, igual que en Diagnóstico Preliminar (con la corrección de alineación de v16.17 desde el día uno), en los dos campos de texto de esta página: "Resultados obtenidos de las pruebas de verificación..." y "De acuerdo a los valores antes presentados se concluye...".
3. **(Desde v1.1) Plantillas de Mantenimiento** para el campo "Resultados": botón "🧪 Elegir Plantilla de Mantenimiento…" con buscador — igual mecánica de checklist que Soluciones Estándar. A diferencia de la plantilla de Diagnóstico Preliminar (que **reemplaza** el campo), acá cada plantilla elegida se **agrega** al final de lo que ya haya escrito, separada por una línea en blanco, así se pueden combinar varias pruebas en el mismo informe (ej. "Salida análoga pH" + "Simulador OD" + "Tarjeta análoga").

A propósito NO incluye (todavía) Mediciones Iniciales/Finales ni plantillas para el campo "Diagnóstico"/conclusiones — si más adelante se necesitan acá también, se agregan con el mismo patrón.

Es un script independiente con su propio `@version` y su propio `@match`, así que se instala aparte del panel de Diagnóstico (ver tabla de instalación arriba) — cada uno funciona sin que el otro esté instalado.

### Plantillas de Mantenimiento: cómo agregar una nueva

Igual mecánica que las plantillas de Diagnóstico Preliminar (ver sección de arriba), con dos diferencias:

- Los archivos `.txt` viven en la carpeta **`plantillas-mantenimiento/`** de este repo (no `plantillas-diagnostico/`).
- Cada archivo trae **una sola sección** (no 5), porque solo hay un campo destino ("Resultados"): la primera línea es `###Nombre de la prueba###` (solo para identificar el archivo al mirarlo — no se copia al campo) y el resto es el HTML tal cual se pega en el campo, normalmente una tabla como:

  ```
  ###Salida análoga pH###
  <table border="1" align="center">
    <tr>
      <th>Salida análoga pH</th>
      <th>V calculado</th>
      <th>Tolerancia</th>
    </tr>
    <tr>
      <td>12.06 mA <b><font color="green">✔</font></b></td>
      <td>11.96 mA @20°C</td>
      <td>±0.30 mA</td>
    </tr>
  </table>
  ```

Para agregar una plantilla nueva:

1. Sube el `.txt` a la carpeta `plantillas-mantenimiento/` en GitHub.
2. Agrega una fila en la pestaña **"mantenimientos"** del mismo Google Sheet de Soluciones/Mediciones/Plantillas, con las columnas `categoria | etiqueta | archivo` (el nombre exacto del archivo que subiste).
3. Listo — sin tocar código. El técnico la ve en el buscador la próxima vez que abra el panel (o de inmediato si usa el botón "🔄").

## Lineamientos del Cliente: aviso por NIT desde Google Sheets

En la página **"Ver Detalle"** de una OT (`.../stecnico/item/12345`, sin ningún sufijo — no aparece en la pestaña "Diagnóstico" ni en las demás pestañas), el script busca el NIT del cliente en la página y, si tiene lineamientos especiales registrados, muestra una tarjeta amarilla justo debajo de la tarjeta de "Estado" con el resumen, agrupado por categoría. Si el cliente no tiene nada registrado, no aparece ninguna tarjeta — no estorba en el resto de las OT.

### El Sheet: pestaña "lineamientos"

Es una pestaña nueva en el mismo Google Sheet que ya usan Soluciones/Mediciones ("Patrones de ST"), publicada igual que las otras (Archivo → Compartir → Publicar en la Web). Columnas:

| NIT | Razon Social | Categoria | Lineamiento |
|---|---|---|---|
| 901107537 | CONSTRUCCIONES & SERVICIOS INTEGRALES | Ingreso en Intranet | No cotizar despacho tras el diagnóstico |
| *(vacío)* | *(vacío)* | Facturación y Despacho | Facturar solo a nombre de la razón social principal |
| *(vacío)* | *(vacío)* | Facturación y Despacho | Avisar un día antes del despacho |
| 900999999 | OTRO CLIENTE SAS | Comunicación con el Cliente | Todo por correo, nunca llamar |

**Una fila por lineamiento.** El NIT y la Razón Social solo se escriben en la **primera fila** de cada cliente — en las filas siguientes de ese mismo cliente se dejan en blanco (el script entiende "en blanco" como "mismo cliente que la fila de arriba"). En cuanto aparece un NIT nuevo en la columna, se asume que empieza otro cliente.

Las categorías que el script conoce y en qué orden las muestra (sin importar el orden de las filas en el Sheet):

1. Ingreso en Intranet
2. Diagnóstico
3. Equipos Operativos
4. Equipos No Operativos
5. Facturación y Despacho
6. Comunicación con el Cliente

Si escribes una categoría que no es exactamente una de esas 6 (por un typo, o porque agregaste una nueva), el lineamiento **no se pierde** — igual se muestra, solo que al final de la tarjeta, después de las 6 conocidas.

### Agregar/quitar un lineamiento

Solo edita la pestaña "lineamientos" del Sheet — agrega o borra filas ahí. No hay que tocar el script para esto.

### Por qué un cambio puede tardar en verse, y cómo hacerlo inmediato

Desde v1.3.0, al abrir la OT el script:

1. Muestra **al instante** la copia guardada en el navegador (la de la última OT que se abrió).
2. Al mismo tiempo, mientras la página carga, pide el Sheet a Google y **reemplaza** la tarjeta en cuanto llega la versión nueva (o la quita si el cliente ya no tiene lineamientos).

Google ofrece dos formas de leer el Sheet, y el script intenta las dos:

| Forma | ¿Qué tan fresca? | Requisito |
|---|---|---|
| **En vivo** (`gviz`) | Lo que hay en el Sheet en ese momento | El Sheet "Patrones de ST" compartido como **"Cualquier persona con el enlace → Lector"** |
| **Publicada** ("Publicar en la Web") | Google la refresca con **varios minutos de retraso**, y no todos sus servidores tienen la misma copia al mismo tiempo (por eso a veces una persona ve el cambio y otra no) | Ninguno (ya está configurada) |

Mientras el Sheet **no** esté compartido con enlace, la lectura en vivo falla (Google responde 401) y se usa solo la publicada; el script deja de intentar la lectura en vivo por 30 minutos para no hacer peticiones inútiles. **Para que los cambios se vean al instante:** en el Sheet → Compartir → Acceso general → "Cualquier persona con el enlace" → Lector. Ojo: eso deja leer **todas** las pestañas del Sheet a quien tenga el enlace (la pestaña de lineamientos ya es pública hoy por estar publicada en la web).

Si se activa la lectura en vivo, deja la columna **NIT** con formato **Texto sin formato** (Formato → Número → Texto sin formato). La lectura en vivo adivina el tipo de cada columna, y si mezcla números con textos (ej. `900947820` y `860000198-6`) puede devolver vacías las celdas del tipo minoritario.

### Cómo encuentra el NIT en la página

Primero lee la fila **"Cliente"** de la tabla de detalle (`table.detailData`, la misma que usa el Planificador de Llamadas). Si no la encuentra, recorre solo los textos de la página que dicen "NIT" y toma el número que sigue (mismo criterio que **QR Órdenes de Trabajo**). Si la OT nunca muestra el NIT, deja de buscar a los 30 s. Si el sitio cambia por completo cómo muestra el NIT del cliente y el script deja de encontrarlo, avísale a Brayan con una captura de esa sección de "Ver Detalle".

### Renombrar etiquetas de la tabla de "Ver Detalle"

Desde v1.1.0, el mismo script también cambia el texto de un par de etiquetas de la tabla (columna izquierda) en TODAS las OTST, sin tocar nada del lado del servidor:

- "E-mails del cliente para copia de notificaciones" → **"E-mails de Copia"**
- "Última Atención Aplicaciones Cliente" → **"Ultima visita IA"**

Esto es puramente visual (solo cambia lo que se ve en el navegador de quien tenga el script instalado; no renombra nada en la base de datos ni en reportes). Para agregar o cambiar un renombre, edita el objeto `RENOMBRES_ETIQUETAS` en `lineamientos-cliente.user.js` (clave = texto exacto actual de la etiqueta, valor = texto nuevo) y sube el `@version`.

## Validar Contacto del Pre-Ingreso

En **"Ingresar Pre-Ingreso a ST"** aparece un panel **🔎 Validación del contacto del pre-ingreso** justo encima de "Datos del Cliente". Sirve para no ingresar un correo o teléfono mal escrito, ni crear un contacto que ya existe.

### De dónde saca los datos

- **Pre-ingreso:** la tabla "Datos del Pre-Ingreso" (NIT, Contacto Nombre/Email/Teléfono, Ciudad y Emails adicionales).
- **Manager:** apenas abre la página consulta el NIT con la misma búsqueda que usa el botón "Seleccionar Cliente" (`basefunctions/listaClientesxRutRazsoc`). Esa respuesta trae todas las sucursales del NIT con sus contactos, así que no hay que esperar a buscar el NIT a mano. Del resultado solo se usan nombre, email, teléfono y ciudad; nada se guarda.

### Qué muestra

1. **Sucursales del NIT**, con la de la misma ciudad del pre-ingreso marcada en verde. El botón **Seleccionar** hace la misma búsqueda que la intranet y llena "Datos del Cliente".
2. **Si el contacto ya existe** en Manager (mismo email o teléfono): en qué sucursal, con qué nombre y qué datos difieren, con un botón **Usar este contacto**. Si no existe, el botón **Llenar campos vacíos con el pre-ingreso** copia nombre, apellido, email y teléfono (revisa cómo quedó partido nombre/apellido; Saludo y Cargo se eligen a mano).
3. **Parecidos** ("¿Es el mismo?"): contactos con el mismo usuario de correo y otro dominio (`.co` / `.com`), un email o teléfono a 1–2 caracteres de distancia, o el mismo nombre.
4. **En vivo**, mientras se elige o escribe el contacto, cada campo queda marcado:
   - ✅ verde: coincide con el pre-ingreso.
   - ⚠️ amarillo: distinto, vacío, o teléfono con formato raro (fijo sin indicativo 60X, número que no es celular).
   - ⛔ rojo: posible error de digitación (casi igual al pre-ingreso), dominio mal escrito (`gmial.com`, `.con`…), dominio parecido pero distinto al del cliente, formato de email inválido, o crear como nuevo un contacto que ya existe en la misma sucursal.
   - También revisa el formato de los "E-mails del cliente para copia de notificaciones".
5. **Al dar "Ingresar a ST"** con algo en rojo, pregunta si quieres ingresar de todas formas. Si aceptas, la intranet sigue normal; el script nunca envía el formulario por sí mismo.

## Guardar Contacto en Google Contacts (Apps Script + userscript)

En el detalle de la OT cada teléfono del contacto aparece **resaltado** y se revisa **número por número** si ya está en tus contactos (una sola consulta para todos). El primer número es el **principal** y los demás suelen ser compañeros, así que cada uno tiene su propio estado:

| Estado del número | Qué significa |
|---|---|
| Gris, "Buscando…" | Consultando tus contactos |
| Verde, "✓ JENNY" | Ya está guardado; se muestra el **primer nombre** con el que lo tienes (el tooltip muestra el nombre completo). "(por correo)" en el principal = la persona existe con el mismo correo pero con otro teléfono |
| Amarillo, "No guardado" | No existe en tus contactos |
| Amarillo, "No verificado" / "Sin verificar" | No se pudo consultar (Apps Script desactualizado, error de red o falta la clave); el tooltip explica el motivo |
| Rojo | Hubo un error al guardar |

Al hacer clic en un número se abre un **cuadro de confirmación** con Nombre, Apellidos, Empresa y Correo ya llenos (siempre los datos del contacto principal, para que tú cambies el nombre si es otra persona) y **solo el teléfono clicado**. Con **Aceptar** (o Enter) se crea ese contacto en **tu** Google Contacts; con **Cancelar** (o Esc) no se envía nada. Solo el número guardado cambia a verde. Si no hay teléfono, se resalta el correo. Nombre, apellido y empresa se guardan siempre en **MAYÚSCULAS**; los celulares se guardan sin +57. Un contacto recién creado se ve verde de inmediato durante 10 minutos aunque Google tarde en indexarlo.

| Google Contacts | Sale de la OT |
|---|---|
| Nombre | Contacto |
| Apellidos y Empresa | Cliente |
| Correo / Teléfono | E-mail / Teléfono del contacto (celulares sin el +57, a 10 dígitos) |
| Etiqueta | `Client` (si no existe, se crea) |
| Foto | Imagen aleatoria de Picsum |

Si ya existe un contacto con ese correo o ese teléfono (compara los últimos 10 dígitos), **no lo duplica ni lo modifica**: solo avisa "Ya existía".

> **Sobre las fotos:** Picsum entrega fotografías aleatorias, no ilustraciones, y no se pueden filtrar por contenido, así que alguna puede mostrar personas. Para controlar el estilo, la alternativa es una carpeta de imágenes propias en el repo y cambiar la función `asignarFotoAleatoria_` del Apps Script para elegir una de esa lista.

### Preparación (una sola vez, por cada persona que lo vaya a usar)

Cada técnico crea su propio Apps Script para que los contactos queden en **su** cuenta de Google.

1. Entra a [script.google.com](https://script.google.com) → **Nuevo proyecto** y pega el contenido de `google-apps-script/crear-contacto.gs`.
2. En el menú izquierdo: **Servicios (+)** → **People API** → **Agregar**.
3. **Configuración del proyecto** (engranaje) → **Propiedades del script** → agrega `CLAVE` con una clave secreta larga que te inventes. Sin esa clave nadie más puede crear contactos con tu URL.
4. **Implementar** → **Nueva implementación** → tipo **Aplicación web**: *Ejecutar como:* **Yo**, *Quién tiene acceso:* **Cualquier usuario**. Autoriza los permisos cuando Google lo pida y copia la URL que termina en `/exec`.
5. Pega la URL `/exec` en la constante `urlDefault` al inicio de `contactos-google.user.js` (cada técnico usa la de su propio Apps Script). Instala el script en Tampermonkey: al primer clic en el número solo pide la **clave** (se guarda en tu navegador, no en el repo). Para cambiar URL o clave después: icono de Tampermonkey → *Configurar contactos de Google*.

Si cambias el código del Apps Script: **Implementar → Administrar implementaciones → editar → Versión nueva** (la URL no cambia).

**Si el número no se pone verde aunque el contacto exista:**
1. Abre la URL `/exec` en el navegador: debe mostrar `"version":"1.6"` (o mayor). Si no muestra versión, el Apps Script está desactualizado: pega el `.gs` nuevo y publica una **versión nueva**.
2. Pasa el mouse sobre el número amarillo: si dice *"no se pudo verificar…"*, ahí aparece el motivo. También queda en la consola (F12) como `[Contactos] Respuesta de la consulta`.
3. La detección compara el correo y los últimos 10 dígitos del teléfono contra tu lista de contactos (no importan espacios, guiones ni +57). Un contacto recién creado en Google puede tardar unos minutos en verse.

## Cola de Llamadas Sync (app de Servicio Técnico)

Conecta la intranet con la app de Servicio Técnico (módulos **Llamadas** e **Indicadores**). La cola, el plan del día, los cupos y los indicadores viven en la app; el script solo lee la intranet, envía los datos y ayuda a llenar el formulario de llamada.

> **Reemplaza** a *Planificador de Llamadas* y *Llamada de Seguimiento Diagnóstico*. Desactívalos en Tampermonkey al instalar este, o saldrán dos calendarios en el formulario.

**Configuración (una vez por persona):**
1. Instala el script desde la tabla de arriba.
2. En la app: **Llamadas → Conectar intranet** y genera tu token personal (empieza por `hll_`).
3. En la intranet: icono de Tampermonkey → **Configurar token de llamadas** y pega el token. Debe responder *"Conectado como …"*. Tampermonkey pedirá permiso para conectarse a `mmawukdxoryswwnjhydl.supabase.co`: elige *Permitir siempre*.

El token es personal (identifica quién envió cada lectura o registró cada llamada) y se guarda en Tampermonkey, no en la intranet ni en el repo. Sin token el script no envía nada.

**Qué hace en cada página:**
- **Libro de Trabajo**: envía la lista *Esperando Llamada Seguimiento Diagnóstico* al abrirlo y la relee cada 10 min mientras haya cualquier pestaña de la intranet abierta (solo una pestaña lee a la vez). Abajo a la derecha muestra el estado del último envío (clic para reenviar).
  - Para que la app sepa qué OTST **salieron** de la cola, pon *Modo* en **«Todos los items»** y dale Filtrar. Con «Sólo items de hoy» o una lista incompleta, la lectura se envía como **parcial** y nunca marca salidas.
  - Si la cola bajó de golpe (p. ej. un cierre masivo) y la app rechaza la lectura, usa **Forzar envío (la cola sí bajó)** en el menú de Tampermonkey.
- **Formulario de llamada** (`.../item/N/diagnosiscall`): deja "Contactar nuevamente" por defecto, sugiere la fecha según la carga real del equipo, calendario con festivos de Colombia, mensajes rápidos compartidos, aviso si la OTST es prioritaria o si otra persona la está llamando, y llamada agrupada por cliente (un encabezado con todas sus OTST). Pide confirmación antes de marcar «contacto efectivo».
  - Al dar **Continuar** la llamada se registra en la bitácora de la app. Si no hay conexión se reintenta cada minuto (hasta 7 días); si la intranet devuelve error en el formulario, no se registra.
  - Nunca presiona Continuar por ti, **salvo** el *cierre automático del grupo* si lo activas en la app: al registrar la OTST principal envía también el formulario de las demás OTST del cliente con «contacto efectivo».
- **Reporte Facturación Servicio Técnico In-situ**: envía la facturación del mes a Indicadores al abrirlo (solo si el filtro es un mes completo) y la relee cada 15 min en segundo plano; los primeros 5 días del mes también reenvía el mes anterior (notas crédito tardías). Ojo: como el filtro se guarda en la sesión de la intranet, al abrir el reporte lo verás en el mes actual.

**Menú de Tampermonkey:** *Configurar token de llamadas*, *Enviar la cola ahora*, *Forzar envío (la cola sí bajó)*, *Indicadores: enviar la facturación ahora*, *Indicadores: forzar envío (el mes sí bajó)*.

**Datos que salen de la intranet** (hacia el backend de la app en Supabase): de la cola, OTST, cliente, técnico, garantía, fecha de próximo contacto, días y semáforo; de cada llamada, la acción, la fecha, la observación y el nombre del contacto; del reporte, cada línea de facturación (zona, departamento, ciudad, tipo/número/fecha del documento, NIT y razón social del cliente, vendedor, código, descripción, cantidad, precio y total).

## Planificador de Llamadas + Llamada de Seguimiento

> **Reemplazados por [Cola de Llamadas Sync](#cola-de-llamadas-sync-app-de-servicio-técnico).** Se dejan documentados para quien todavía no use la app.

Los dos scripts trabajan juntos (comparten el almacenamiento del navegador en la intranet). Sin configurar nada no se sube nada a ningún lado; con **☁ Sheets** las llamadas se guardan además en un Google Sheet (ver abajo):

1. **Planificador** (Libro de Trabajo): cada vez que lo abres toma una foto de *Esperando Llamada Seguimiento Diagnóstico* y arma el plan:
   - **Seguimiento** (vencidas + agendadas): máx. **10 por día hábil**, lo más atrasado primero. Si un día ya tiene 10, el excedente se corre al siguiente día con cupo.
   - **Nuevas** (sin fecha de próximo contacto): de la más antigua a la más reciente.
   - **Tu lista de hoy** es una sola lista: primero **todas** las de seguimiento vencidas y de hoy (lo más atrasado primero, aunque pasen de tu cupo), luego las nuevas que faltan para completar tu cupo (40, contando lo ya hecho y las de garantía y prioritarias pendientes) y al final las que ya llamaste (✅). Cada OTST que cambia de fecha o sale del estado suma al avance.
   - Si lo de seguimiento (más lo hecho, garantía y prioritarias) pasa de tu cupo, sale arriba la alerta roja **⚠ Hoy tienes N llamadas… X más que tu cupo** y el título de la lista muestra **+X sobre el cupo**; ese día no entran nuevas. Si solo pasa de tu máximo de seguimiento, la alerta es amarilla.
   - El número de la OTST la abre en una **pestaña nueva** (no hay botón Llamar).
   - La lista **no es una foto fija del día**: se rearma con cada lectura del Libro de Trabajo, así que las OTST que los ingenieros pasan a este estado durante el día entran a la cola (en *Nuevas*, detrás de las más antiguas). La primera foto del día solo sirve para contar el avance (qué se llamó hoy y si era seguimiento o nueva).
   - **Un cliente con varias OTST = una llamada**: arriba va la mayor (⭐, donde se registra y se deja el seguimiento) y sus demás OTST van debajo (↳) sin gastar cupo, con el nombre del contacto de cada una (para ver si es la misma persona).
   - ⚙️ **Cupos**: tus llamadas por día, cuántas esperas que sean de seguimiento (para el aviso amarillo y las proyecciones; las vencidas y de hoy siempre salen todas), y el máximo de reprogramaciones por día de todo el equipo (lo que se agenda en la intranet, por defecto 10).
   - **Mis técnicos**: chips con los técnicos de la columna *Técnico*. Marca los tuyos y tu lista solo toma sus OTST ("yo llamo los de Germán, tú los de Wilfor"). *Todos* quita el filtro.
2. **Llamada de Seguimiento** (`.../diagnosiscall`): pinta cada día del calendario según la carga planeada (verde con cupo, amarillo casi lleno, rojo lleno), tacha los festivos, propone la fecha **Sugerida** y avisa si eliges un día lleno. Al dar Continuar suma esa llamada a la carga del día elegido, para que la siguiente sugerencia ya la cuente.

### Llamada agrupada por cliente

Cuando un cliente tiene varias OTST se hace **una sola llamada**: todas llevan el mismo texto, se cierran con *contacto efectivo* y solo la mayor queda abierta (reprogramada). Así, la próxima vez sale una sola llamada.

1. En la agenda, abre la OTST de arriba del cliente (la **mayor**, ⭐, xn) con clic en su número: se abre en una pestaña nueva y todas sus OTST quedan 🔒 para los demás.
2. En la llamada aparece el recuadro **🔗 Llamada agrupada** con las OTST del cliente: desmarca las que no correspondan (p. ej. otro contacto) y dale **Insertar encabezado**. Pone como primera línea de la Observación:
   `Orden relacionada con la OTST x1, x2, …, xn. Se deja seguimiento en xn` (xn = la mayor)
3. Escribe debajo lo que se habló, el nombre del contacto, *Contactar nuevamente* y la fecha, y dale **Continuar**.
4. Sale un recuadro con lo que va a pasar ("42762 se cierra (contacto efectivo) · 42802 Contactar nuevamente → 19/11"). Al aceptar, **las demás OTST se cierran solas**: el script envía por detrás el mismo formulario de la intranet (contacto efectivo, el mismo texto y el mismo contacto) y revisa en la página de cada una que salió del estado. Luego se registra la mayor con tu fecha.
   - Si alguna no se pudo cerrar, **la mayor no se envía** y te dice cuál falló, con **Hacerla a mano** (o **Registrar solo esta**).
   - Si otra persona ya la había registrado, se marca "ya estaba" y sigue.
5. En la agenda todas quedan ✅ y cuentan como **1 llamada**.

Si abres una OTST que no es la mayor, el recuadro te ofrece **abrir la ⭐** (desde ahí se cierran solas). También puedes seguir haciéndolo a mano como antes: cada OTST con 📝, el texto se rellena solo.

**Garantía:** las OTST en garantía no se agrupan con las que no lo son. En el recuadro de la llamada solo vienen marcadas las del mismo tipo que la que abriste (las otras se muestran con 🛡 garantía, sin marcar).

Si escribes el encabezado a mano con ese formato también se reconoce. El grupo se recuerda solo durante el día. En la agenda y en el Sheet el grupo cuenta como **1 llamada**; la Bitácora conserva una fila por OTST.

### Garantía 🛡: llamar lo antes posible

Las OTST en garantía van en su propio bloque amarillo **🛡 Garantía — llamar lo antes posible**, arriba de tu lista (debajo de las prioritarias): las vencidas, las de hoy y las sin contacto, de **todos los técnicos** (sin el filtro de *Mis técnicos*) y **sin gastar el cupo** de la lista normal. Las que ya tienen fecha a futuro esperan ese día y aparecen ahí cuando llegue. Un cliente con varias OTST en garantía es una llamada; sus OTST que no son de garantía no salen en tu lista normal ese día (para no llamarlo dos veces). Con ☁ Sheets, lo que otra persona está llamando sale con 🔒.

### OTST prioritarias 🚩

Para cuando un asesor pide llamar a un cliente con atención especial:

- **Clic derecho** sobre una fila de la agenda (o de la tabla del Libro de Trabajo) → escribe el motivo o quién lo pidió. Clic derecho otra vez sobre una prioritaria = quitarle la prioridad.
- **🚩 Agregar prioritaria** (junto al título de la lista): escribe el número de cualquier OTST. Si no está en *Llamada Seguimiento Diagnóstico*, el script abre su página de detalle y trae el cliente, el técnico responsable, si algún equipo está en garantía y el estado actual.
- Salen en el recuadro rojo **🚩 Prioritarias**, arriba de tu lista, sin importar el filtro de *Mis técnicos*, con el motivo y quién la marcó. Su cliente no se repite en la lista normal.
- Se dan por atendidas solas al registrar la llamada (Continuar en la Llamada de Seguimiento). Si la OTST está en otro estado (sin formulario de llamada en la intranet): abre la OTST con su número y, después de llamar, **✔ Llamada hecha** (cuenta como llamada del día). **✕** quita la prioridad.
- En la Llamada de Seguimiento de esa OTST aparece el aviso **🚩 OTST prioritaria** con el motivo.
- Con ☁ Sheets las prioritarias se comparten con todo el equipo (hoja **Prioritarias**: quién la marcó, cuándo y quién la atendió).

### OTST estancadas (más de 8 semanas)

La alerta amarilla "N OTST con más de 8 semanas en este estado" (según la columna *Tiempo*) muestra las 6 más antiguas; **Ver las N** despliega todas con cliente, técnico, semanas en el estado, próximo contacto y cuántas llamadas conoce la agenda (las de este navegador + las del equipo de hoy; el historial completo está en la Bitácora del Sheet). **⬇ CSV para cierre** las descarga con el link de cada OTST, para decidir con el jefe o el asesor el cierre o la disposición final. Las 8 semanas se cambian en `alertaSemanas` de la configuración. La cantidad se guarda cada día (columna *Más de 8 sem* de la tendencia y del Resumen diario del Sheet).

En el gráfico de carga, la barra de hoy descuenta los seguimientos que el equipo ya llamó hoy (en gris, `7+3✓`): el cupo de hoy es lo que falta, no 10 completos.

La tendencia y el promedio de OTST que entran por día se vuelven exactos con unos días de uso (antes se estiman con la columna *Tiempo*).

### Agenda rápida: `https://intranet.hannacolombia.com/stecnico/agenda-llamadas`

El Libro de Trabajo tarda ~6 s (arma llamadas, cotizaciones y pedidos a la vez). La Agenda evita esa espera — guárdala en favoritos y trabaja desde ahí:

- **Abre al instante** con la última lista guardada y lee el Libro de Trabajo **en segundo plano**: al abrirla (si los datos tienen más de 5 min), al volver a la pestaña después de una llamada (mismo criterio), cada 10 min, o con **↻ Actualizar**. Arriba dice "Datos hace X min".
- La lista de hoy va primero; los gráficos y alertas, debajo.
- El número de OTST abre la OTST en una **pestaña nueva**.
- Al dar **Continuar** en la llamada (con *Llamada de Seguimiento* instalado), la OTST queda ✅ en la agenda **al instante**, sin esperar la siguiente lectura del Libro.
- **⬇ CSV de hoy** descarga la lista del día con las columnas `OTST, Cliente, Técnico Asignado, ¿En garantía?` (SI/NO) + `Tipo, Fecha próximo contacto, Estado`, lista para Excel.
- Sin ☁ Sheets todo se guarda en el navegador (localStorage de la intranet).

### ☁ Sheets: indicadores y varias personas llamando a la vez (opcional)

Con el Apps Script `agenda-llamadas.gs` la agenda guarda cada llamada en un Google Sheet y se coordina con las demás personas:

- **Cola compartida en tiempo casi real** (cada 20 s y al volver a la pestaña): lo que llama otra persona sale de tu lista y aparece ✅ en el avance del equipo.
- Al abrir una OTST de tu lista (clic en su número) el cliente queda **🔒 en llamada** con tu nombre para los demás (se libera sola a los 20 min o al registrar la llamada). Debajo de tu lista ves las que otros están llamando; si hace falta, igual puedes abrirlas desde su número.
- Arriba: **🟢 En línea con …** (quién está conectado) o **🔴 Sin Sheet** si falla (la agenda sigue funcionando sola).
- **🏁 Carrera del día** (con 2 o más personas): debajo de los indicadores, cada persona con su barra hacia su meta (su cupo diario), 🥇🥈🥉, quién va ganando y por cuántas llamadas, seguimiento/nuevas, efectivas, ritmo por hora y hace cuánto fue su última llamada. Cuenta llamadas (un cliente agrupado = 1); en empate gana quien llegó primero a ese número. 🏆 al llegar a la meta.
- El cupo es **por persona** (⚙️ Cupos en cada navegador); la proyección de nuevas suma el cupo de todas las personas conectadas.
- En el Sheet:
  - **Bitácora**: una fila por OTST registrada (fecha y hora, persona, OTST, Efectiva/Reprogramada, próximo contacto, tipo, cliente, técnico, grupo, *Cuenta como llamada* 1/0, OTST del grupo).
  - **Resumen diario**: el estado de la cola cada día (pendientes, vencidas, sin contacto, entraron, llamadas, días de cola, más de 8 semanas) + gráfico.
  - **Prioritarias**: OTST marcadas con 🚩 (motivo, quién y cuándo la marcó, activa/atendida/quitada y quién la terminó).
  - **Indicadores**: llamadas por día y persona (un grupo = 1), OTST registradas por día y persona, resultado por persona y por técnico, OTST por tipo, OTST con más intentos.

**Preparación (una sola vez, la hace una persona):**

1. Crea un Google Sheet nuevo, por ejemplo *Agenda de llamadas — Servicio Técnico*, y compártelo con quien deba ver los indicadores.
2. En el Sheet: **Extensiones → Apps Script**. Borra lo que haya y pega el contenido de `agenda-llamadas.gs`.
3. **Configuración del proyecto (⚙) → Propiedades del script → Agregar**: `CLAVE` = una clave secreta larga que te inventes.
4. Arriba elige la función **configurar** y dale **▶ Ejecutar** (acepta los permisos). Crea las hojas Bitácora, Resumen diario e Indicadores.
5. **Implementar → Nueva implementación → Aplicación web**: *Ejecutar como*: Yo · *Quién tiene acceso*: Cualquier usuario. Copia la URL que termina en `/exec` (abierta en el navegador debe mostrar `"version":"1.4"`).

**Cada persona:** en la Agenda de llamadas → **☁ Sheets** → pega la URL, la CLAVE y escribe su nombre (así la ven los demás). Para desconectarte deja la URL vacía. Tampermonkey pedirá permiso para conectarse a `script.google.com` la primera vez: elige *Permitir siempre*.

Si cambias el Apps Script: pega el código nuevo, vuelve a ejecutar **configurar** (rehace la hoja Indicadores; no borra la Bitácora) y luego **Implementar → Administrar implementaciones → editar (lápiz) → Versión: Nueva versión → Implementar** (la URL no cambia).

### Datos en JSON para otro sistema (desde la versión 1.2 del Apps Script)

La misma URL `/exec` entrega los datos en JSON, solo lectura, para cargarlos en otro sistema de indicadores.

1. En el Apps Script: **Configuración del proyecto (⚙) → Propiedades del script → Agregar** `CLAVE_LECTURA` = otra clave larga, **distinta** de `CLAVE` (esta solo permite leer; la de escritura no funciona aquí).
2. URL: `https://script.google.com/macros/s/…/exec?clave=CLAVE_LECTURA&desde=2026-11-01&hasta=2026-11-30`
   - Sin `desde`/`hasta`: últimos 30 días (máximo 370).
   - `&secciones=indicadores` para traer solo una parte (`llamadas`, `resumen`, `indicadores`, `prioritarias`, separadas por coma).
3. Google responde con una redirección: el otro sistema debe seguirla (`curl -L`, o `fetch` en el navegador).

Respuesta:

| Sección | Contenido |
|---|---|
| `llamadas` | Cada OTST registrada: fecha, hora, usuario, OTST, acción (`efectiva` = se cerró, `reprogramada` = quedó agendada), próximo contacto, tipo, cliente, técnico, grupo, `cuenta` (1 = cuenta como llamada) |
| `prioritarias` | OTST marcadas 🚩 en el rango: motivo, quién la marcó, estado (activa/atendida/quitada) y `horasHastaAtender` |
| `resumen` | Estado de la cola por día: pendientes, vencidas, para hoy, agendadas, sin contacto, entraron, salieron, `flujoNeto` (entraron − salieron), días de cola |
| `indicadores.totales` | Llamadas, OTST registradas, seguimiento vs nuevas, % efectivas, `otstPorLlamada` y `llamadasAhorradasPorAgrupacion` |
| `indicadores.porDiaPersona` / `porPersona` | Llamadas vs meta de 40 (`cumplimientoMeta` en %), `superaTopeSeguimiento` (más de 10 reprogramadas), días en meta |
| `indicadores.intentosHastaCierre` | Promedio y distribución (1, 2, 3, 4+) de llamadas hasta el contacto efectivo; cierres difíciles y OTST abiertas con 3+ intentos |
| `indicadores.cumplimientoFecha` | Si la llamada siguiente se hizo en la fecha agendada, antes o tarde; % a tiempo y días de atraso |
| `indicadores.cola` | Pendientes al inicio y al final, vencidas, entraron/salieron, días de cola y OTST con más de 8 semanas (inicio y fin) del periodo |
| `indicadores.porTecnico` / `porCliente` | OTST distintas, intentos por OTST, % efectivas, grupos (clientes: los 50 con más OTST) |
| `indicadores.porHora` | Registros y % efectivas por hora del día |

Los intentos y el cumplimiento de fecha usan también la historia anterior a `desde` (una OTST que se cerró en el rango cuenta todos sus intentos).

## Cuando hagas un cambio

1. Edita el archivo `.user.js` del script que quieras cambiar.
2. Sube el número de `@version` **de ese archivo** (ej: `2.0.0` → `2.1.0`). Tampermonkey solo detecta la actualización si el número sube; los demás scripts no se ven afectados.
3. `git add -A && git commit -m "Descripción del cambio" && git push`
4. En un rato (o forzando el check manual desde *Tampermonkey Dashboard → Utilities → Check for userscript updates*), todos los navegadores con ese script instalado se actualizan solos.