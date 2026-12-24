// ==UserScript==
// @name         Autocompletar Cotización SGV - Hanna Colombia
// @namespace    https://intranet.hannacolombia.com/
// @version      1.2.0
// @description  En "Crear Cotización" (SGV): llena "Fecha Primer Seguimiento" (hoy + 2 días hábiles), "Fecha Cierre" (hoy + 2 meses, ajustada a día hábil si cae fin de semana); ninguna fecha pasa del último día hábil del año (los precios solo rigen hasta el 31 de diciembre), el comentario "Cotización relacionada a la OTST ..." si el campo OTST tiene un valor, y los campos de "Información de Aplicación" con un texto por defecto. Solo llena campos VACÍOS, nunca pisa lo que ya hayas escrito. Además vincula la cotización con el Ingreso de Diagnóstico: botón para crearla desde la OTST (cliente, contacto y N° de OTST ya puestos) y, al guardarla, el diagnóstico recibe solo el N° de Cotización y su PDF.
// @author       Servicio Técnico Hanna Colombia
// @match        https://intranet.hannacolombia.com/sgv/ingresos/cotizaciones*
// @match        https://intranet.hannacolombia.com/stecnico/item/*/diagnosis*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/cotizacion-sgv.user.js
// @downloadURL  https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/cotizacion-sgv.user.js
// ==/UserScript==

(function () {
  'use strict';

  // Texto fijo para los campos de "Información de Aplicación" cuando no
  // hay esa información a mano.
  const TEXTO_SIN_INFO = 'No contamos con esa información';

  function dispararEventos(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ─────────────────────────────────────────────
  // 1. FECHAS: solo días hábiles (lunes a viernes)
  // ─────────────────────────────────────────────
  function esFinDeSemana(fecha) {
    const dia = fecha.getDay(); // 0 = domingo, 6 = sábado
    return dia === 0 || dia === 6;
  }

  // Suma "n" DÍAS HÁBILES a una fecha (salta sábados y domingos). Ej.: si
  // hoy es viernes, +2 días hábiles cae el martes siguiente (se saltan
  // sábado y domingo).
  function sumarDiasHabiles(fechaBase, diasHabiles) {
    const resultado = new Date(fechaBase.getTime());
    let sumados = 0;
    while (sumados < diasHabiles) {
      resultado.setDate(resultado.getDate() + 1);
      if (!esFinDeSemana(resultado)) sumados++;
    }
    return resultado;
  }

  // Suma meses de calendario (no días hábiles) — "2 meses" es una
  // duración, no una cuenta de días laborales.
  function sumarMeses(fechaBase, meses) {
    const resultado = new Date(fechaBase.getTime());
    resultado.setMonth(resultado.getMonth() + meses);
    return resultado;
  }

  // Si una fecha cae sábado o domingo, la mueve al siguiente lunes. Se usa
  // en "Fecha Cierre": al sumar meses de calendario, el resultado puede
  // caer cualquier día de la semana, y el pedido es trabajar solo con
  // días hábiles.
  function ajustarASiguienteDiaHabil(fecha) {
    const resultado = new Date(fecha.getTime());
    while (esFinDeSemana(resultado)) {
      resultado.setDate(resultado.getDate() + 1);
    }
    return resultado;
  }

  // Los precios del portafolio solo están vigentes hasta el 31 de
  // diciembre de cada año (desde el 2 de enero rigen precios nuevos y los
  // del año anterior no se mantienen). Por eso ninguna fecha de la
  // cotización puede pasar del último día hábil del año en curso: si el
  // 31 de diciembre cae sábado o domingo, se retrocede al viernes.
  // Aplica a cualquier año (se calcula con el año de "hoy").
  function ultimoDiaHabilDelAnio(hoy) {
    const resultado = new Date(hoy.getFullYear(), 11, 31, hoy.getHours(), hoy.getMinutes());
    while (esFinDeSemana(resultado)) {
      resultado.setDate(resultado.getDate() - 1);
    }
    // Caso borde: cotización creada un fin de semana después de ese
    // último día hábil (ej. sábado 31/12). No se pone una fecha pasada.
    return resultado < hoy ? new Date(hoy.getTime()) : resultado;
  }

  function limitarAlTope(fecha, tope) {
    return fecha > tope ? new Date(tope.getTime()) : fecha;
  }

  // El sitio muestra las fechas como "05/10/2026" (DD/MM/AAAA, ver el
  // texto de ayuda "Format: ..." debajo de cada campo de fecha).
  function formatearFecha(fecha) {
    const dd = String(fecha.getDate()).padStart(2, '0');
    const mm = String(fecha.getMonth() + 1).padStart(2, '0');
    const yyyy = fecha.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  // ─────────────────────────────────────────────
  // 2. LLENAR UN CAMPO SOLO SI ESTÁ VACÍO
  // Nunca pisa algo que el técnico ya haya escrito o corregido a mano.
  // ─────────────────────────────────────────────
  function llenarSiVacio(campo, valor) {
    if (!campo) return false;
    if (campo.value && campo.value.trim() !== '') return false;
    campo.value = valor;
    dispararEventos(campo);
    return true;
  }

  // ─────────────────────────────────────────────
  // 3. "INFORMACIÓN DE APLICACIÓN": ubicar sus campos SIN depender de sus
  // nombres/id exactos (no se pudieron confirmar por inspección). Se
  // buscan los <input type="text"> que caen, en el orden del documento,
  // entre el encabezado "Información de Aplicación" y el siguiente
  // encabezado ("Forma de Pago") — mismo criterio de "buscar por texto
  // visible" que ya usan otros scripts de este repo (ej. "Contacto" o
  // "URI Externa" en whatsapp-ot.user.js) para no depender del HTML
  // interno exacto, que puede cambiar.
  // ─────────────────────────────────────────────
  function buscarEncabezado(texto) {
    const candidatos = document.querySelectorAll('div, h2, h3, h4, legend, span');
    for (const el of candidatos) {
      if (el.children.length > 2) continue; // debe ser un encabezado simple, no un contenedor grande
      if ((el.textContent || '').trim().toLowerCase() === texto.toLowerCase()) return el;
    }
    return null;
  }

  function obtenerCamposEntreEncabezados(inicioTexto, finTexto) {
    const inicio = buscarEncabezado(inicioTexto);
    if (!inicio) return [];
    const fin = finTexto ? buscarEncabezado(finTexto) : null;

    const inputs = document.querySelectorAll('input[type="text"]');
    const resultado = [];
    inputs.forEach((inp) => {
      const posInicio = inicio.compareDocumentPosition(inp);
      if (!(posInicio & Node.DOCUMENT_POSITION_FOLLOWING)) return; // no está después del encabezado de inicio
      if (fin) {
        const posFin = fin.compareDocumentPosition(inp);
        if (!(posFin & Node.DOCUMENT_POSITION_PRECEDING)) return; // ya pasó el siguiente encabezado
      }
      resultado.push(inp);
    });
    return resultado;
  }

  // ─────────────────────────────────────────────
  // 4. COMENTARIO DE LA OTST RELACIONADA
  // Si el campo "Nº de OT de Servicio Técnico (OTST)" tiene algo escrito,
  // agrega "Cotización relacionada a la OTST ..." en Comentarios. Si está
  // vacío, Comentarios se deja tal cual (vacío). Como el técnico puede
  // escribir el OTST DESPUÉS de que cargue la página, esto se reevalúa
  // cada vez que ese campo cambia, no solo una vez al inicio.
  // ─────────────────────────────────────────────
  function actualizarComentarioOtst(campoOtst, campoComentarios) {
    const otst = campoOtst.value.trim();
    if (!otst) return; // vacío: no se toca Comentarios
    const texto = `Cotización relacionada a la OTST ${otst}`;
    const anterior = campoComentarios.dataset.hannaAutoComentario;
    if (anterior === texto) return;
    if (anterior) {
      // Ya se completó antes: se corrige el número solo si el texto sigue
      // siendo el automático (nadie lo editó ni lo borró).
      if (campoComentarios.value !== anterior) return;
      campoComentarios.value = texto;
      dispararEventos(campoComentarios);
    } else if (!llenarSiVacio(campoComentarios, texto)) return; // ya tenía texto propio
    campoComentarios.dataset.hannaAutoComentario = texto;
  }

  // ─────────────────────────────────────────────
  // 5. VÍNCULO DIAGNÓSTICO ↔ COTIZACIÓN
  //  a) Diagnóstico: "Crear cotización" abre /crear#otst=N en otra pestaña.
  //  b) Crear: se selecciona el cliente por N° Manager, el contacto y la OTST.
  //  c) Al guardar, la vista de la cotización avisa por localStorage.
  //  d) Diagnóstico: comprueba en la intranet que la cotización sea de ESTA
  //     OTST y pone el N° y el PDF. Nunca guarda el diagnóstico.
  // ─────────────────────────────────────────────
  const RUTA_COT = '/sgv/ingresos/cotizaciones';
  const FORM_LISTA = 'sgv-ingresos-cotizaciones';
  const PREF = 'sgv_ingresos_cotizaciones_';
  const CLAVE_VINCULO = 'hanna_cot_vinculo_'; // + N° OTST → { id, ts } (id vacío = buscarla)
  const CLAVE_PENDIENTE = 'hanna_cot_pendiente'; // sessionStorage: cotización recién enviada
  const VIGENCIA_VINCULO_MS = 24 * 3600 * 1000;
  const VIGENCIA_PENDIENTE_MS = 30 * 60 * 1000;

  const path = location.pathname.replace(/\/+$/, '');
  const limpiar = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const norm = (s) => limpiar(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

  async function pedir(url, opciones) {
    const r = await fetch(url, { credentials: 'same-origin', ...opciones });
    if (!r.ok) throw new Error('la intranet respondió HTTP ' + r.status);
    return r;
  }
  const pedirDoc = async (url, opciones) =>
    new DOMParser().parseFromString(await (await pedir(url, opciones)).text(), 'text/html');

  // N° y OTST desde la página "Ver Cotización N"
  function leerVista(doc) {
    const h = [...doc.querySelectorAll('h1, h2, h3')].map((x) => limpiar(x.textContent).match(/^Ver Cotizaci[oó]n\s+(\d+)/i)).find(Boolean);
    const fila = [...doc.querySelectorAll('tr')].find((tr) => tr.cells.length > 1 && norm(tr.cells[0].textContent).startsWith('OT SERVICIO TECNICO'));
    return {
      numero: h ? h[1] : '',
      otst: fila ? (fila.cells[1].textContent.match(/\d+/) || [''])[0] : '',
    };
  }

  // Cliente y contacto desde el detalle de la OTST
  async function leerOtst(otst) {
    const doc = await pedirDoc('/stecnico/item/' + otst);
    const filas = {};
    doc.querySelectorAll('table.detailData tr').forEach((tr) => {
      if (tr.cells.length < 2) return;
      const k = norm(tr.cells[0].textContent);
      if (!(k in filas)) filas[k] = limpiar(tr.cells[1].textContent); // la primera es la del encabezado
    });
    const cliente = filas['CLIENTE'] || '';
    const contacto = filas['CONTACTO'] || '';
    return {
      nit: (cliente.match(/NIT:\s*(\d+)/) || [])[1] || '',
      manager: (cliente.match(/Manager:\s*(\d+)/) || [])[1] || '',
      contacto: contacto.split(/Editar|E-mail:|Tel[eé]fono:/)[0].trim(),
      email: (contacto.match(/E-mail:\s*([^\s]+@[^\s]+)/) || [])[1] || '',
    };
  }

  // ── b) Crear Cotización ──
  async function prellenarDesdeOtst(otst) {
    const aviso = document.createElement('div');
    aviso.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:99999;width:330px;background:#fff;border:1px solid #bbb;' +
      'border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.2);font:13px/1.45 Arial,sans-serif;color:#222;padding:10px 12px;white-space:pre-line';
    document.body.appendChild(aviso);
    const lineas = ['🔗 Cotización para la OTST ' + otst];
    const log = (t) => { lineas.push(t); aviso.textContent = lineas.join('\n'); };
    try {
      const campo = document.getElementById('edit-stot-id');
      if (!campo) throw new Error('no encontré el campo OTST del formulario.');
      campo.value = otst;
      dispararEventos(campo);
      log('✅ N° de OTST');

      const d = await leerOtst(otst);
      if (!d.manager) throw new Error('la OTST no muestra el N° Manager del cliente; selecciónalo a mano.');
      const porId = document.getElementById('cliente_search_NREGUIST');
      const boton = document.getElementById('btGetCliente');
      if (!porId || !boton) throw new Error('no encontré el buscador de clientes; selecciónalo a mano.');
      porId.value = d.manager; // búsqueda exacta: no confunde sucursales
      try { boton.click(); } finally { porId.value = ''; } // si queda puesto, bloquea las búsquedas a mano
      const elegido = () => (document.getElementById('cliente_NREGUIST') || {}).value === d.manager;
      for (let i = 0; i < 50 && !elegido(); i++) await new Promise((r) => setTimeout(r, 200));
      if (!elegido()) throw new Error('no se pudo seleccionar el cliente (N° Manager ' + d.manager + '); selecciónalo a mano.');
      log('✅ Cliente (N° Manager ' + d.manager + ')');

      const sel = document.getElementById('contacto_ID');
      const datos = (window.cotizacion && window.cotizacion.cliente_data && window.cotizacion.cliente_data.contactos) || [];
      const iguales = (lista, f) => { const r = lista.filter(f); return r.length === 1 ? r[0] : null; };
      const porEmail = d.email && iguales(datos, (c) => norm(c.EMAIL2) === norm(d.email));
      const porNombre = sel && d.contacto && iguales([...sel.options], (o) => o.value && norm(o.text) === norm(d.contacto));
      const idContacto = porEmail ? String(porEmail.ID) : porNombre ? porNombre.value : '';
      if (sel && idContacto) {
        sel.value = idContacto;
        // La intranet escucha con jQuery delegado: el evento debe burbujear.
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        log('✅ Contacto: ' + sel.options[sel.selectedIndex].text);
      } else {
        log('⚠️ Elige el contacto a mano (en la OTST: ' + (d.contacto || 'sin contacto') + ').');
      }
      log('👉 Agrega los productos y guarda. El N° y el PDF llegan solos a la pestaña del diagnóstico.');
    } catch (e) {
      log('❌ ' + e.message);
    }
  }

  function recordarAlGuardar() {
    const form = document.getElementById('sgv-ingresos-cotizaciones-crear');
    if (!form) return;
    form.addEventListener('submit', () => {
      const otst = ((form.querySelector('[name="stot_id"]') || {}).value || '').trim();
      if (/^\d+$/.test(otst)) sessionStorage.setItem(CLAVE_PENDIENTE, JSON.stringify({ otst, ts: Date.now() }));
      else sessionStorage.removeItem(CLAVE_PENDIENTE);
    }, true);
  }

  // ── c) Página a la que lleva la intranet después de guardar ──
  function avisarAlDiagnostico() {
    let p = null;
    try { p = JSON.parse(sessionStorage.getItem(CLAVE_PENDIENTE)); } catch (e) { /* nada pendiente */ }
    if (!p) return;
    sessionStorage.removeItem(CLAVE_PENDIENTE);
    if (Date.now() - p.ts > VIGENCIA_PENDIENTE_MS) return;
    const m = path.match(/\/cotizaciones\/(\d+)(\/|$)/);
    const vista = leerVista(document);
    if (m && vista.numero && vista.otst !== p.otst) return; // es otra cotización
    // Si no se llegó a la vista (p. ej. volvió a la lista), el diagnóstico la busca.
    const id = m && vista.numero ? m[1] : '';
    localStorage.setItem(CLAVE_VINCULO + p.otst, JSON.stringify({ id, ts: Date.now() }));
    const aviso = document.createElement('div');
    aviso.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:99999;max-width:330px;background:#e8f5e9;border:1px solid #81c784;' +
      'border-radius:8px;font:13px/1.45 Arial,sans-serif;color:#1b5e20;padding:10px 12px';
    aviso.textContent = id
      ? `🔗 Cotización ${vista.numero} enviada al diagnóstico de la OTST ${p.otst}. Vuelve a esa pestaña.`
      : `🔗 Vuelve a la pestaña del diagnóstico de la OTST ${p.otst}: allí se busca la cotización.`;
    document.body.appendChild(aviso);
  }

  // ── d) Ingreso de Diagnóstico ──
  function paramsLista(doc) {
    const form = doc.getElementById(FORM_LISTA);
    if (!form) throw new Error('no se pudo abrir la lista de cotizaciones. ¿Se cerró la sesión?');
    const p = new URLSearchParams();
    for (const e of form.elements) {
      if (!e.name || e.type === 'submit' || e.type === 'button') continue;
      if ((e.type === 'checkbox' || e.type === 'radio') && !e.checked) continue;
      p.append(e.name, e.value);
    }
    p.set('op', 'Filtrar');
    return p;
  }

  // Cotizaciones del cliente cuya columna OTST es esta. El filtro de la lista
  // queda guardado en la sesión, así que al final se deja como estaba.
  async function buscarPorOtst(otst, nit) {
    if (!nit) throw new Error('la OTST no muestra el NIT del cliente.');
    let doc = await pedirDoc(RUTA_COT);
    const originales = [...paramsLista(doc)].filter(([k]) => k.startsWith(PREF));
    try {
      const p = paramsLista(doc);
      p.set(PREF + 'vendedor_NUMREG', 'all');
      p.set(PREF + 'PROBABI', 'all');
      ['cotizacion_NUMCOT', 'RAZSOC', 'general_tipo_entidad', 'FECHA_inicio[date]', 'FECHA_fin[date]'].forEach((k) => p.set(PREF + k, ''));
      p.set(PREF + 'RUT', nit);
      p.set(PREF + 'limit', '100'); // el máximo de la lista (las más recientes primero)
      doc = await pedirDoc(RUTA_COT, { method: 'POST', body: p });
      paramsLista(doc); // lanza error si la sesión expiró
      return [...doc.querySelectorAll('tr')].map((tr) => {
        const pdf = tr.querySelector('a[href$="/view_pdf"]');
        const ot = [...tr.querySelectorAll('a[href*="/stecnico/item/"]')].some((a) => a.getAttribute('href').split('/item/')[1].match(/^\d+/)?.[0] === otst);
        return pdf && ot ? { id: pdf.getAttribute('href').match(/cotizaciones\/(\d+)\//)[1], numero: limpiar(tr.cells[0].textContent), fecha: limpiar(tr.cells[1].textContent) } : null;
      }).filter(Boolean);
    } finally {
      try {
        const p = paramsLista(doc);
        originales.forEach(([k, v]) => p.set(k, v));
        await pedir(RUTA_COT, { method: 'POST', body: p });
      } catch (e) { console.warn('[Cotización SGV] No se restauraron los filtros de la lista:', e); }
    }
  }

  function iniciarDiagnostico(otst) {
    const num = document.querySelector('#stecnico-diagnosis [name="n_cotizacion"]');
    const arch = document.querySelector('#stecnico-diagnosis input[type="file"][name="files[cotizacion_archivo]"]');
    if (!num || !arch) return; // diagnóstico ya ingresado
    const clave = CLAVE_VINCULO + otst;
    let vinculada = null; // { numero, archivo }
    let ocupado = false;

    const caja = document.createElement('div');
    caja.style.cssText = 'margin:6px 0 10px;padding:8px 10px;background:#f5f8fc;border:1px solid #c9d8ea;border-radius:6px;font:13px/1.45 Arial,sans-serif;max-width:560px';
    caja.innerHTML = '<button type="button" data-crear>➕ Crear cotización para esta OTST</button> ' +
      '<button type="button" data-buscar>🔎 Traer cotización ya creada</button><div data-estado style="margin-top:5px;color:#555"></div>';
    // Dentro de la celda del archivo, para que se oculte junto con esos campos.
    const tabla = num.closest('table');
    if (tabla && tabla.contains(arch)) tabla.insertAdjacentElement('afterend', caja);
    else arch.parentElement.appendChild(caja);
    const $estado = caja.querySelector('[data-estado]');
    const $buscar = caja.querySelector('[data-buscar]');
    const estado = (t, color) => { $estado.textContent = t; $estado.style.color = color || '#555'; };

    async function vincular(id) {
      const v = leerVista(await pedirDoc(`${RUTA_COT}/${id}/view`));
      if (!v.numero) throw new Error('no se pudo leer la cotización. ¿Se cerró la sesión?');
      if (v.otst !== otst) throw new Error(`la cotización ${v.numero} es de ${v.otst ? 'la OTST ' + v.otst : 'ninguna OTST'}, no de esta. No se adjuntó.`);
      const otroNumero = num.value.trim() && num.value.trim() !== v.numero;
      const otroArchivo = arch.files.length && !(vinculada && arch.files[0] === vinculada.archivo);
      if ((otroNumero || otroArchivo) && !confirm(`Ya hay un N° o archivo de cotización en el diagnóstico. ¿Reemplazarlos por la cotización ${v.numero}?`)) {
        estado('Se dejó lo que ya estaba.');
        return;
      }
      const blob = await (await pedir(`${RUTA_COT}/${id}/view_pdf`)).blob();
      if (await blob.slice(0, 5).text() !== '%PDF-') throw new Error('la intranet no devolvió un PDF.');
      const dt = new DataTransfer();
      dt.items.add(new File([blob], `Cotizacion_${v.numero}.pdf`, { type: 'application/pdf' }));
      // Primero se registra el vínculo: los "change" de abajo lo revisan.
      vinculada = { numero: v.numero, archivo: dt.files[0] };
      num.value = v.numero;
      arch.files = dt.files;
      vinculada.archivo = arch.files[0];
      dispararEventos(num);
      dispararEventos(arch);
      revisar();
    }

    // Avisa si después alguien cambia a mano solo el N° o solo el PDF.
    function revisar() {
      if (!vinculada) return;
      const ok = num.value.trim() === vinculada.numero && arch.files[0] === vinculada.archivo;
      if (ok) estado(`✅ Cotización ${vinculada.numero} vinculada: N° y PDF verificados con la OTST ${otst}.`, '#1b5e20');
      else estado(`⚠️ El N° o el archivo ya no son los de la cotización ${vinculada.numero} que se vinculó. Revísalos antes de guardar.`, '#c62828');
    }
    num.addEventListener('input', revisar);
    arch.addEventListener('change', revisar);

    async function ejecutar(fn) {
      if (ocupado) return;
      ocupado = true; $buscar.disabled = true;
      try { await fn(); } catch (e) { estado('❌ ' + e.message.charAt(0).toUpperCase() + e.message.slice(1), '#c62828'); }
      finally { ocupado = false; $buscar.disabled = false; }
    }

    const buscar = () => ejecutar(async () => {
      estado('⏳ Buscando cotizaciones de la OTST ' + otst + '…');
      const lista = await buscarPorOtst(otst, (await leerOtst(otst)).nit);
      if (!lista.length) { estado('No hay ninguna cotización con la OTST ' + otst + '. Revisa que se haya guardado con ese número.', '#b26a00'); return; }
      if (lista.length === 1) { await vincular(lista[0].id); return; }
      estado('Hay ' + lista.length + ' cotizaciones de esta OTST. Elige una: ');
      lista.forEach((c) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.margin = '3px 4px 0 0';
        b.textContent = `${c.numero} (${c.fecha})`;
        b.addEventListener('click', () => ejecutar(() => vincular(c.id)));
        $estado.appendChild(b);
      });
    });

    function recibir(json) {
      let v = null;
      try { v = JSON.parse(json); } catch (e) { /* valor ajeno */ }
      if (!v || Date.now() - v.ts > VIGENCIA_VINCULO_MS) return;
      if (v.id) ejecutar(() => { estado('⏳ Trayendo la cotización…'); return vincular(v.id); });
      else buscar();
    }

    caja.querySelector('[data-crear]').addEventListener('click', () => {
      window.open(`${RUTA_COT}/crear#otst=${otst}`, '_blank');
      estado('Se abrió la cotización en otra pestaña. Al guardarla, el N° y el PDF llegan aquí solos.');
    });
    $buscar.addEventListener('click', buscar);
    window.addEventListener('storage', (e) => { if (e.key === clave && e.newValue) recibir(e.newValue); });
    // Por si el diagnóstico se recargó después de crear la cotización.
    const previo = localStorage.getItem(clave);
    if (previo && !arch.files.length) recibir(previo);
  }

  // ─────────────────────────────────────────────
  // 6. ARRANQUE
  // ─────────────────────────────────────────────
  function procesar() {
    const hoy = new Date();
    const tope = ultimoDiaHabilDelAnio(hoy);

    // Fecha Primer Seguimiento = hoy + 2 días hábiles, sin pasar del
    // último día hábil del año (vigencia de precios).
    const campoSeguimiento = document.querySelector('input[name="fecha_seguimiento[date]"]');
    if (campoSeguimiento && !campoSeguimiento.dataset.hannaAuto) {
      campoSeguimiento.dataset.hannaAuto = '1';
      llenarSiVacio(campoSeguimiento, formatearFecha(limitarAlTope(sumarDiasHabiles(hoy, 2), tope)));
    }

    // Fecha Cierre = hoy + 2 meses, ajustada a día hábil si cae fin de
    // semana, y nunca después del último día hábil del año.
    const campoCierre = document.querySelector('input[name="fecha_cierre[date]"]');
    if (campoCierre && !campoCierre.dataset.hannaAuto) {
      campoCierre.dataset.hannaAuto = '1';
      const fechaCierre = limitarAlTope(ajustarASiguienteDiaHabil(sumarMeses(hoy, 2)), tope);
      llenarSiVacio(campoCierre, formatearFecha(fechaCierre));
    }

    // Comentarios: según el valor actual del campo OTST, y se vuelve a
    // revisar si el técnico lo llena más tarde (ver listener más abajo).
    const campoOtst = document.getElementById('edit-stot-id') || document.querySelector('input[name="stot_id"]');
    const campoComentarios = document.getElementById('cotizacion_comentarios') || document.querySelector('textarea[name="cotizacion_comentarios"]');
    if (campoOtst && campoComentarios) {
      // Mientras se está escribiendo el número no se toca (quedaría a medias).
      if (document.activeElement !== campoOtst) actualizarComentarioOtst(campoOtst, campoComentarios);
      if (!campoOtst.dataset.hannaListener) {
        campoOtst.dataset.hannaListener = '1';
        campoOtst.addEventListener('change', () => actualizarComentarioOtst(campoOtst, campoComentarios));
        campoOtst.addEventListener('blur', () => actualizarComentarioOtst(campoOtst, campoComentarios));
      }
    }

    // Información de Aplicación: todos los campos de texto de esa
    // sección, si están vacíos.
    const camposAplicacion = obtenerCamposEntreEncabezados('Información de Aplicación', 'Forma de Pago');
    camposAplicacion.forEach((campo) => {
      if (!campo.dataset.hannaAuto) {
        campo.dataset.hannaAuto = '1';
        llenarSiVacio(campo, TEXTO_SIN_INFO);
      }
    });
  }

  function init() {
    const diag = path.match(/^\/stecnico\/item\/(\d+)\/diagnosis$/);
    if (diag) { iniciarDiagnostico(diag[1]); return; }
    if (!path.startsWith(RUTA_COT)) return; // p. ej. /diagnosiscall
    if (path !== RUTA_COT + '/crear') { avisarAlDiagnostico(); return; }

    recordarAlGuardar();
    const m = location.hash.match(/^#otst=(\d+)$/);
    if (m) prellenarDesdeOtst(m[1]);
    procesar();
    // El formulario puede ir revelando secciones de forma dinámica (al
    // elegir contacto, tipo de cotización, etc.), así que se reintenta
    // con cada cambio del DOM. Cada campo solo se llena UNA vez (ver los
    // "dataset.hannaAuto" de arriba), así que reintentar nunca pisa algo
    // que el técnico ya haya escrito o corregido a mano.
    const observer = new MutationObserver(() => procesar());
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
