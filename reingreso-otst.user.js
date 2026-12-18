// ==UserScript==
// @name         Reingreso de OTST (duplicar OT) - Hanna Colombia
// @namespace    https://intranet.hannacolombia.com/
// @version      1.2.0
// @description  Botón "🔁 Reingresar" en el detalle de una OTST: abre "Crear OT Servicio Técnico" y lo deja prellenado con el mismo cliente (sucursal exacta por N° Manager), contacto, equipos (código, serie, accesorios, observaciones), e-mails de copia, técnico y las fotos/archivos del ingreso. En "Ingreso de Diagnóstico" copia el diagnóstico de otra OTST leyendo su PDF (solo textos o copia completa con resultados, adjuntos y cotización). Nunca guarda ni envía nada: el clic final lo das tú.
// @author       Servicio Técnico Hanna Colombia
// @match        https://intranet.hannacolombia.com/stecnico/item/*
// @match        https://intranet.hannacolombia.com/stecnico/create*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/reingreso-otst.user.js
// @downloadURL  https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/reingreso-otst.user.js
// ==/UserScript==

(function () {
  'use strict';

  // Debe coincidir siempre con @version del header de arriba.
  const APP_VERSION = '1.2.0';

  // ─────────────────────────────────────────────
  // CONFIGURACIÓN
  // ─────────────────────────────────────────────
  // Texto que se antepone a las Observaciones de cada equipo, para que quede
  // trazabilidad de la OT original. {ot} se reemplaza por el número. Vacío = no
  // se agrega nada.
  const PREFIJO_OBSERVACIONES = 'REINGRESO OTST {ot}. ';
  // Copiar el Técnico Responsable de la OT original (si no, queda "Asignar
  // automáticamente").
  const COPIAR_TECNICO = true;

  const HASH_RE = /^#reingreso=(\d+)$/;
  const path = location.pathname.replace(/\/+$/, '');

  // ─────────────────────────────────────────────
  // UTILIDADES
  // ─────────────────────────────────────────────
  const norm = (s) => String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ').trim().toUpperCase();
  const normCodigo = (s) => norm(s).replace(/\s+/g, '');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(fn, timeout = 15000, every = 200) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try { const v = fn(); if (v) return v; } catch (e) { /* sigue */ }
      await sleep(every);
    }
    return null;
  }

  function setValor(el, valor) {
    if (!el) return;
    el.value = valor;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // Los selectores de la intranet escuchan con jQuery: un change nativo no
  // siempre basta, así que se dispara también por jQuery si está.
  function dispararChange(el) {
    const $ = window.jQuery;
    if ($) $(el).trigger('change');
    else el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function cerrarPopup() {
    try { if (window.jQuery && window.jQuery.fancybox) window.jQuery.fancybox.close(); } catch (e) { /* nada */ }
  }

  // ─────────────────────────────────────────────
  // 0) INGRESO DE DIAGNÓSTICO: copiar el diagnóstico de otra OTST
  //    (ver sección 3 al final del archivo)
  // ─────────────────────────────────────────────
  if (/^\/stecnico\/item\/\d+\/diagnosis$/.test(path)) {
    iniciarCopiaDiagnostico();
    return;
  }

  // ─────────────────────────────────────────────
  // 1) DETALLE DE LA OT: botón "Reingresar"
  // ─────────────────────────────────────────────
  if (/^\/stecnico\/item\/\d+$/.test(path)) {
    const ot = path.split('/').pop();
    const anular = [...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'Anular');
    const ancla = anular || [...document.querySelectorAll('a')].find((a) => a.textContent.trim() === 'Avance');
    if (!ancla) return;

    const btn = document.createElement('a');
    btn.href = '/stecnico/create#reingreso=' + ot;
    btn.target = '_blank';
    btn.rel = 'noopener';
    btn.textContent = '🔁 Reingresar';
    btn.title = 'Abre "Crear OT" prellenado con los datos de esta OTST (no la crea: el clic final es tuyo)';
    btn.className = ancla.className;
    btn.style.cssText = 'background:#e8f5e9;border-color:#66bb6a;color:#1b5e20;font-weight:600;';

    // Las acciones están en una lista (li > a) o sueltas; se respeta la forma.
    const li = ancla.closest('li');
    if (li) {
      const nuevoLi = li.cloneNode(false);
      nuevoLi.classList.remove('active');
      nuevoLi.appendChild(btn);
      li.parentNode.appendChild(nuevoLi);
    } else {
      ancla.parentNode.insertBefore(btn, ancla.nextSibling);
      btn.style.marginLeft = '8px';
    }
    return;
  }

  // ─────────────────────────────────────────────
  // 2) CREAR OT: prellenado
  // ─────────────────────────────────────────────
  if (path !== '/stecnico/create') return;
  const form = document.getElementById('stecnico-create');
  if (!form) return;

  // Panel de estado
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:99999;width:360px;max-height:70vh;overflow:auto;' +
    'background:#fff;border:1px solid #bbb;border-radius:8px;box-shadow:0 4px 18px rgba(0,0,0,.2);' +
    'font:13px/1.4 Arial,sans-serif;color:#222;padding:10px 12px;';
  panel.innerHTML =
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">' +
    '<strong>🔁 Reingreso de OTST</strong>' +
    '<span style="color:#888;font-size:11px">v' + APP_VERSION + ' <a href="#" data-x style="margin-left:6px;text-decoration:none">✕</a></span></div>' +
    '<div style="display:flex;gap:6px;margin-bottom:6px">' +
    '<input data-ot type="text" placeholder="N° OTST original" style="flex:1;padding:3px 6px">' +
    '<button data-go type="button">Prellenar</button></div>' +
    '<div data-log></div>';
  document.body.appendChild(panel);
  const $log = panel.querySelector('[data-log]');
  const $ot = panel.querySelector('[data-ot]');
  const $go = panel.querySelector('[data-go]');
  panel.querySelector('[data-x]').addEventListener('click', (e) => { e.preventDefault(); panel.remove(); });

  function log(icono, texto, color) {
    const d = document.createElement('div');
    d.style.cssText = 'margin:2px 0;' + (color ? 'color:' + color + ';' : '');
    d.textContent = icono + ' ' + texto;
    $log.appendChild(d);
    return d;
  }

  const m = location.hash.match(HASH_RE);
  if (m) $ot.value = m[1];
  else panel.style.width = '280px';

  let corriendo = false;
  $go.addEventListener('click', () => {
    const ot = $ot.value.replace(/\D/g, '');
    if (!ot) { $ot.focus(); return; }
    if (form.querySelector('input[name="equipo_codigo[]"]') || document.getElementById('nregist').value) {
      if (!confirm('El formulario ya tiene datos. Recarga la página para empezar limpio, o acepta para agregar encima.')) return;
    }
    prellenar(ot);
  });
  if (m) prellenar(m[1]);

  // ── Lectura de la OT original ──
  async function leerOT(ot) {
    const r = await fetch('/stecnico/item/' + ot, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('No se pudo abrir la OTST ' + ot + ' (HTTP ' + r.status + ')');
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');

    const filas = {};
    doc.querySelectorAll('table.detailData tr').forEach((tr) => {
      if (tr.cells.length < 2) return;
      filas[norm(tr.cells[0].textContent)] = tr.cells[1];
    });
    const celCliente = filas['CLIENTE'];
    if (!celCliente) throw new Error('La OTST ' + ot + ' no tiene la tabla de detalle esperada.');

    const tCliente = celCliente.textContent;
    const nit = (tCliente.match(/NIT:\s*([\d.\-]+)/) || [])[1] || '';
    const manager = (tCliente.match(/Manager:\s*(\d+)/) || [])[1] || '';
    const razon = (celCliente.querySelector('strong, b') || {}).textContent || '';

    const celContacto = filas['CONTACTO'];
    const tContacto = celContacto ? celContacto.textContent : '';
    const contacto = tContacto.split(/Editar|E-mail:|Tel[eé]fono:/)[0].trim();
    const email = (tContacto.match(/E-mail:\s*([^\s]+@[^\s]+)/) || [])[1] || '';

    const limpio = (cel) => { const t = cel ? cel.textContent.trim() : ''; return t === '-' ? '' : t; };
    // En el HTML original la etiqueta es "E-mails del cliente para copia de
    // notificaciones" (el script Lineamientos la renombra en pantalla a
    // "E-mails de Copia"), así que se busca por prefijo.
    const claveCopia = Object.keys(filas).find((k) => k.startsWith('E-MAILS'));
    const emailsCopia = limpio(claveCopia ? filas[claveCopia] : null);
    const tecnico = limpio(filas['TECNICO RESPONSABLE']);

    // Tabla de equipos: la que tiene encabezados Codigo + Serie
    const equipos = [];
    const tEq = [...doc.querySelectorAll('table')].find((t) => {
      const h = norm((t.tHead || t).querySelector('tr') ? (t.tHead || t).querySelector('tr').textContent : '');
      return h.includes('CODIGO') && h.includes('SERIE');
    });
    if (tEq) {
      const heads = [...tEq.querySelector('thead tr, tr').cells].map((c) => norm(c.textContent));
      const col = (n) => heads.findIndex((h) => h.startsWith(n));
      const iC = col('CODIGO'), iS = col('SERIE'), iA = col('ACCESORIOS'), iO = col('OBSERVACIONES'), iD = col('DESCRIPCION');
      tEq.querySelectorAll('tbody tr').forEach((tr) => {
        const c = tr.cells;
        if (!c[iC]) return;
        const codigo = c[iC].textContent.trim();
        if (!codigo) return;
        equipos.push({
          codigo,
          descripcion: iD >= 0 && c[iD] ? c[iD].textContent.trim() : '',
          serie: iS >= 0 && c[iS] ? c[iS].textContent.trim() : '',
          accesorios: iA >= 0 && c[iA] ? c[iA].textContent.trim() : '',
          observaciones: iO >= 0 && c[iO] ? c[iO].textContent.trim() : '',
        });
      });
    }
    // Archivos de "Registro Fotográfico de Equipos en la creación de la OTST"
    const filaFotos = [...doc.querySelectorAll('tr')].find((tr) =>
      tr.cells.length > 1 && norm(tr.cells[0].textContent).startsWith('REGISTRO FOTOGRAFICO DE EQUIPOS'));
    const archivos = filaFotos
      ? [...filaFotos.cells[1].querySelectorAll('a[href]')].map((a) => new URL(a.getAttribute('href'), location.href))
        .filter((u) => u.origin === location.origin).map((u) => u.pathname)
      : [];

    return { ot, nit, manager, razon: razon.trim(), contacto, email, emailsCopia, tecnico, equipos, archivos };
  }

  // ── Fotos / archivos del ingreso ──
  // Se descargan de la intranet y se ponen en los campos "Fotografía 1..4"
  // (el formulario solo tiene 4). El nombre pierde el prefijo de fecha que le
  // agregó la intranet al subirlo (20261125115629…), para no acumularlos.
  async function copiarArchivos(d) {
    if (!d.archivos.length) return;
    const inputs = [...form.querySelectorAll('input[type="file"][name="fotografias_ingreso[]"]')];
    const libres = inputs.filter((i) => !i.files || !i.files.length);
    const aCopiar = d.archivos.slice(0, libres.length);
    for (let i = 0; i < aCopiar.length; i++) {
      const ruta = aCopiar[i];
      const nombre = decodeURIComponent(ruta.split('/').pop()).replace(/^\d{14}/, '') || 'archivo';
      try {
        const r = await fetch(ruta, { credentials: 'same-origin' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const blob = await r.blob();
        const dt = new DataTransfer();
        dt.items.add(new File([blob], nombre, { type: blob.type }));
        libres[i].files = dt.files;
        libres[i].dispatchEvent(new Event('change', { bubbles: true }));
        log('✅', 'Archivo: ' + nombre + ' (' + Math.round(blob.size / 1024) + ' KB)');
      } catch (e) {
        log('❌', 'No pude copiar ' + nombre + ' (' + e.message + '); súbelo a mano.', '#c62828');
      }
    }
    const sobran = d.archivos.slice(aCopiar.length);
    if (sobran.length) {
      log('⚠️', 'No caben ' + sobran.length + ' archivo(s) (solo hay 4 campos): ' +
        sobran.map((s) => decodeURIComponent(s.split('/').pop())).join(', '), '#b26a00');
    }
  }

  // ── Cliente ──
  async function seleccionarCliente(d) {
    const nitBase = d.nit.split('.')[0];
    setValor(document.getElementById('cliente_search'), nitBase || d.razon);
    document.getElementById('btGetCliente').click();

    // O aparece el popup con varias sucursales, o se selecciona solo.
    const res = await waitFor(() => {
      const link = document.getElementById('cliente_nreguist_' + d.manager);
      if (link) return { link };
      if (document.getElementById('nregist').value) return { directo: true };
      return null;
    }, 25000);
    if (!res) throw new Error('No apareció el cliente (N° Manager ' + d.manager + '). Selecciónalo a mano y vuelve a dar Prellenar.');
    if (res.link) res.link.click();

    const ok = await waitFor(() => document.getElementById('nregist').value, 15000);
    if (!ok) throw new Error('El cliente no quedó seleccionado.');
    if (d.manager && ok !== d.manager) {
      throw new Error('Se seleccionó el N° Manager ' + ok + ' y la OT original es ' + d.manager + '. Corrígelo a mano.');
    }
  }

  // ── Contacto ──
  async function seleccionarContacto(d) {
    const sel = document.getElementById('contacto_ID');
    const listo = await waitFor(() => sel.options.length > 1, 15000);
    if (!listo) return log('⚠️', 'El cliente no cargó contactos; elige/crea el contacto a mano.', '#b26a00');

    const objetivo = norm(d.contacto);
    const opts = [...sel.options].filter((o) => o.value);
    let op = opts.find((o) => norm(o.text) === objetivo) ||
      opts.find((o) => norm(o.text).includes(objetivo) || objetivo.includes(norm(o.text)));
    if (!op) {
      // Último intento: todas las palabras del nombre presentes
      const palabras = objetivo.split(' ').filter((w) => w.length > 2);
      op = opts.find((o) => palabras.every((w) => norm(o.text).includes(w)));
    }
    if (!op) return log('⚠️', 'No encontré el contacto "' + d.contacto + '" en este cliente; selecciónalo a mano.', '#b26a00');

    sel.value = op.value;
    dispararChange(sel);
    await waitFor(() => document.getElementById('contacto_EMAIL2').value, 5000);
    const emailForm = document.getElementById('contacto_EMAIL2').value.trim().toLowerCase();
    if (d.email && emailForm && emailForm !== d.email.toLowerCase()) {
      log('⚠️', 'Contacto ' + op.text + ': el e-mail actual (' + emailForm + ') no es el de la OT original (' + d.email + ').', '#b26a00');
    } else {
      log('✅', 'Contacto: ' + op.text);
    }
  }

  // ── Equipos ──
  const filasEquipo = () => [...form.querySelectorAll('#equipos input[name="equipo_codigo[]"]')].map((i) => i.closest('tr'));

  async function agregarEquipo(eq, conObsoletos) {
    const antes = filasEquipo().length;
    const buscar = form.querySelector('input[name="producto_search"]');
    const obs = document.getElementById('incluirObsoletos');
    if (obs && obs.checked !== !!conObsoletos) obs.click();
    setValor(buscar, eq.codigo);
    form.querySelector('input[name="btGetProducto"]').click();

    const objetivo = normCodigo(eq.codigo);
    const res = await waitFor(() => {
      if (filasEquipo().length > antes) return { directo: true };
      const links = [...document.querySelectorAll('a.selectLinkProducto')];
      if (links.length) {
        const link = links.find((a) => {
          const tr = a.closest('tr');
          return tr && tr.cells[0] && normCodigo(tr.cells[0].textContent) === objetivo;
        });
        return { link, hayPopup: true };
      }
      return null;
    }, 15000);

    if (res && res.link) {
      res.link.click();
      await waitFor(() => filasEquipo().length > antes, 8000);
    } else if (res && res.hayPopup) {
      cerrarPopup();
    }
    if (filasEquipo().length <= antes) return null;
    return filasEquipo()[filasEquipo().length - 1];
  }

  async function cargarEquipos(d) {
    for (const eq of d.equipos) {
      let tr = await agregarEquipo(eq, false);
      if (!tr) tr = await agregarEquipo(eq, true);
      if (!tr) {
        log('❌', 'Equipo ' + eq.codigo + ' (serie ' + (eq.serie || '-') + '): no lo encontré en la búsqueda; agrégalo a mano.', '#c62828');
        continue;
      }
      const q = (n) => tr.querySelector('[name="' + n + '"]');
      const prefijo = PREFIJO_OBSERVACIONES ? PREFIJO_OBSERVACIONES.replace('{ot}', d.ot) : '';
      setValor(q('equipo_serie[]'), eq.serie);
      setValor(q('equipo_accesorios[]'), eq.accesorios);
      setValor(q('equipo_observaciones[]'), (prefijo + eq.observaciones).trim());
      log('✅', 'Equipo ' + eq.codigo + ' · serie ' + (eq.serie || '-'));
      await sleep(300);
    }
    const obs = document.getElementById('incluirObsoletos');
    if (obs && obs.checked) obs.click();
  }

  // ── Otros datos ──
  function otrosDatos(d) {
    if (d.emailsCopia) {
      setValor(document.getElementById('edit-emails-cc'), d.emailsCopia);
      log('✅', 'E-mails de copia: ' + d.emailsCopia);
    }
    if (COPIAR_TECNICO && d.tecnico) {
      const sel = document.getElementById('tecnico_id_usuario');
      const op = sel && [...sel.options].find((o) => norm(o.text) === norm(d.tecnico));
      if (op) { sel.value = op.value; dispararChange(sel); log('✅', 'Técnico: ' + op.text); }
      else log('⚠️', 'El técnico "' + d.tecnico + '" no está en la lista; queda la asignación automática.', '#b26a00');
    }
  }

  // ── Orquestación ──
  async function prellenar(ot) {
    if (corriendo) return;
    corriendo = true;
    $go.disabled = true;
    $log.innerHTML = '';
    panel.style.width = '360px';
    const cargando = log('⏳', 'Leyendo OTST ' + ot + '…');
    try {
      const d = await leerOT(ot);
      cargando.textContent = '📄 OTST ' + ot + ': ' + d.razon + ' · NIT ' + d.nit + ' · Manager ' + d.manager + ' · ' + d.equipos.length + ' equipo(s)';
      if (!d.equipos.length) log('⚠️', 'La OT original no tiene equipos listados.', '#b26a00');

      const pCli = log('⏳', 'Seleccionando cliente…');
      await seleccionarCliente(d);
      pCli.textContent = '✅ Cliente: ' + d.razon + ' (Manager ' + d.manager + ')';

      await seleccionarContacto(d);
      await cargarEquipos(d);
      otrosDatos(d);
      await copiarArchivos(d);

      const submit = document.getElementById('edit-submit');
      if (submit) {
        submit.style.outline = '3px solid #43a047';
        submit.style.outlineOffset = '2px';
        submit.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      const fin = log('👉', 'Listo. Revisa los datos y haz clic en "Crear OT". No se envió nada.', '#1b5e20');
      fin.style.fontWeight = '700';
      fin.style.marginTop = '6px';
    } catch (e) {
      cargando.textContent = cargando.textContent.replace(/^⏳/, '⏹');
      log('❌', e.message, '#c62828');
    } finally {
      corriendo = false;
      $go.disabled = false;
    }
  }

  // ─────────────────────────────────────────────
  // 3) INGRESO DE DIAGNÓSTICO: copiar el diagnóstico de otra OTST
  // ─────────────────────────────────────────────
  // La intranet no guarda las respuestas del formulario de diagnóstico, así
  // que la fuente es el PDF "Informe Tecnico de Revisión <OT> Hanna
  // Instruments <N>.pdf" que generó (uno por Revisión). Se lee con pdf.js y se
  // reconstruye el texto con el mismo formato de las plantillas: negritas como
  // <b>, [OK]/[Atención]/[Crítico] como <mark> de colores, y el ✔/✘/Inestable
  // de las mediciones como lo pone el Panel de Diagnóstico.
  //
  // Dos modos:
  //  · "Solo diagnóstico" (nueva revisión): estado físico externo/interno,
  //    procedimiento efectuado, parámetros, método de verificación y
  //    observaciones. Las mediciones, soluciones y estado final se dejan
  //    vacíos para registrarlos de nuevo.
  //  · "Copia completa" (reingreso administrativo, ej. error en la
  //    aprobación): todo lo anterior + mediciones iniciales/finales,
  //    soluciones, estado final, adjuntos del diagnóstico y la cotización.
  // Nunca se presiona el botón de guardar.

  function cfgDiag() {
    return {
      PDFJS: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
      PDFJS_WORKER: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
      MARCAS: {
        OK: '<mark style="background-color: lightgreen;">[OK]</mark>',
        ATENCION: '<mark style="background-color: orange;">[Atención]</mark>',
        CRITICO: '<mark style="background-color: red; color: white;">[Crítico]</mark>',
      },
      RESULTADO: {
        OK: '<b><FONT COLOR="green">✔</FONT></b>',
        MAL: '<b><FONT COLOR="red">✘</FONT></b>',
        INESTABLE: '<b><FONT COLOR="orange">Inestable</FONT></b>',
      },
    };
  }

  // <parser-informe>  (bloque autocontenido: se prueba fuera del navegador)
  async function extraerPaginasPDF(pdf) {
    const paginas = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const pg = await pdf.getPage(p);
      const vp = pg.getViewport({ scale: 1 });
      const tc = await pg.getTextContent();
      paginas.push(tc.items.filter((it) => it.str && it.str.trim()).map((it) => ({
        s: it.str, x: it.transform[4], y: vp.height - it.transform[5], w: it.width,
        t: Math.abs(it.transform[0]) || it.height, f: it.fontName,
      })));
    }
    return paginas;
  }

  function parsearInforme(paginas) {
    const MARCAS = cfgDiag().MARCAS;
    const RES = cfgDiag().RESULTADO;
    const sinTilde = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
    const todos = [].concat(...paginas);

    // Fuentes: la negrita es la de la etiqueta "Nº OTST:", la normal la más
    // usada del resto, y cualquier otra (ZapfDingbats) son los ✔/✘.
    const etiquetaOT = todos.find((i) => /^N\S?\s*OTST:?$/i.test(i.s.trim()));
    if (!etiquetaOT) throw new Error('El PDF no parece un Informe Técnico de Revisión.');
    const fBold = etiquetaOT.f;
    const uso = {};
    todos.forEach((i) => { if (i.f !== fBold) uso[i.f] = (uso[i.f] || 0) + i.s.length; });
    const fReg = Object.keys(uso).sort((a, b) => uso[b] - uso[a])[0];
    const esBold = (i) => i.f === fBold;
    const esDing = (i) => i.f !== fBold && i.f !== fReg;
    const dingAHtml = (s) => (/[34]/.test(s) ? RES.OK : /[78]/.test(s) ? RES.MAL : '');

    // Líneas: ítems de la misma página con la misma altura (±2.5)
    const lineas = [];
    paginas.forEach((items, p) => {
      const orden = items.slice().sort((a, b) => a.y - b.y || a.x - b.x);
      let actual = null;
      orden.forEach((it) => {
        if (actual && Math.abs(it.y - actual.y) <= 2.5) actual.items.push(it);
        else { actual = { p, y: it.y, items: [it] }; lineas.push(actual); }
      });
    });
    lineas.forEach((l) => {
      l.items.sort((a, b) => a.x - b.x);
      l.x = l.items[0].x;
      l.fin = Math.max(...l.items.map((i) => i.x + i.w));
      l.texto = l.items.map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim();
      l.todoBold = l.items.every(esBold);
    });

    // Títulos de sección (en negrita, solos en su línea)
    const TITULOS = [
      ['EXT', /^Estado fisico externo:?$/i],
      ['INT', /^Estado fisico interno:?$/i],
      ['PROC', /^Descripcion del procedimiento efectuado:?$/i],
      ['PARAM', /^Parametros$/i],
      ['MET', /^Metodo de Verificacion:?$/i],
      ['MI', /^Mediciones Iniciales$/i],
      ['MF', /^Mediciones Finales$/i],
      ['SOL', /^Informacion de Soluciones/i],
      ['EF', /^Estado final del equipo/i],
      ['FOTO', /^Registro Fotografico$/i],
      ['OBS', /^Observaciones, recomendaciones y conclusiones:?$/i],
      ['FIN', /^Cualquier consulta no dude/i],
    ];
    const secciones = {};
    let clave = null, previa = null;
    lineas.forEach((l) => {
      const t = sinTilde(l.texto);
      const tit = l.todoBold ? TITULOS.find(([, re]) => re.test(t)) : null;
      if (tit) {
        let k = tit[0];
        if (k === 'PROC') k = previa === 'INT' || previa === 'EXT' ? 'DPPROC' : previa === 'MI' ? 'MIPROC' : 'PROC_' + previa;
        else previa = k;
        clave = k === 'FIN' ? null : k;
        if (clave) secciones[clave] = [];
        return;
      }
      if (clave) secciones[clave].push(l);
    });

    // ── Texto con formato ──
    const finesTexto = lineas.filter((l) => l.x < 40).map((l) => l.fin);
    const margenDer = finesTexto.length ? Math.max(...finesTexto) : 580;
    const ALTO = 12;

    function marcasEstado(html) {
      return html.replace(/\[\s*(OK|Atenci[oó]n|Cr[ií]tico)\s*\]/gi, (m, k) => {
        const n = sinTilde(k).toUpperCase();
        return MARCAS[n] || m;
      });
    }
    function lineaHtml(l) {
      let html = '', enBold = false, prevFin = null;
      l.items.forEach((it) => {
        let s = esDing(it) ? dingAHtml(it.s) : it.s;
        if (!s) return;
        const espacio = prevFin !== null && it.x - prevFin > 1 && !/\s$/.test(html) && !/^\s/.test(s);
        const b = esBold(it) && !esDing(it);
        if (b !== enBold) { html += (enBold ? '</b>' : '') + (espacio ? ' ' : '') + (b ? '<b>' : ''); enBold = b; }
        else if (espacio) html += ' ';
        html += s;
        prevFin = it.x + it.w;
      });
      if (enBold) html += '</b>';
      return marcasEstado(html.replace(/[ \t]+/g, ' ').trim());
    }
    function texto(ls) {
      if (!ls || !ls.length) return '';
      let out = lineaHtml(ls[0]);
      for (let i = 1; i < ls.length; i++) {
        const a = ls[i - 1], b = ls[i];
        const misma = a.p === b.p;
        const gap = misma ? b.y - a.y : ALTO;
        const ult = a.items[a.items.length - 1];
        const anchoChar = ult.s.length ? ult.w / ult.s.length : 4.5;
        const pri = b.items[0];
        const palabra = (pri.s.trim().split(/\s/)[0] || '').length * (pri.s.length ? pri.w / pri.s.length : 4.5);
        // Se considera renglón partido si la siguiente palabra no habría cabido
        // en la línea anterior; nunca si la línea siguiente empieza con viñeta.
        const vineta = /^\s*([-•·*]|\d+[.)]\s)/.test(b.texto);
        const partida = !vineta && gap < ALTO * 1.5 && b.x < 40 && a.fin + anchoChar + palabra > margenDer + 1;
        if (partida) out += ' ' + lineaHtml(b);
        else out += '\n'.repeat(1 + Math.max(0, Math.round(gap / ALTO) - 1)) + lineaHtml(b);
      }
      return out.replace(/\n{3,}/g, '\n\n').trim();
    }

    // ── Tablas (mediciones y soluciones) ──
    // xsDefecto: inicio de cada columna en el PDF estándar, por si el
    // encabezado de la tabla no trae una celda por columna.
    function tabla(ls, ncols, xsDefecto) {
      if (!ls || !ls.length) return [];
      const enc = ls[0];
      const xs = enc.items.length === ncols ? enc.items.map((i) => i.x) : xsDefecto.slice();
      const col = (it) => { let c = 0; xs.forEach((x, k) => { if (it.x >= x - 6) c = k; }); return c; };
      const filas = [{ p: enc.p, y: enc.y, celdas: xs.map(() => []) }];
      enc.items.forEach((it) => filas[0].celdas[col(it)].push(it));
      const resto = ls.slice(1);
      resto.forEach((l) => { if (l.items.some((it) => col(it) === 0)) filas.push({ p: l.p, y: l.y, celdas: xs.map(() => []) }); });
      resto.forEach((l) => {
        l.items.forEach((it) => {
          let mejor = null;
          filas.slice(1).forEach((f) => {
            if (f.p !== l.p) return;
            const d = Math.abs(f.y - l.y);
            if (!mejor || d < mejor.d) mejor = { f, d };
          });
          if (mejor) mejor.f.celdas[col(it)].push(Object.assign({ ly: l.y }, it));
        });
      });
      return filas.map((f) => f.celdas.map((items) => items.sort((a, b) => (a.ly || a.y) - (b.ly || b.y) || a.x - b.x)));
    }
    function celdaTexto(items) {
      return items.filter((i) => !esDing(i)).map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim();
    }
    function celdaMedicion(items, esEncabezado) {
      if (esEncabezado) return celdaTexto(items);
      let marca = '';
      const base = [];
      items.forEach((it, k) => {
        if (esDing(it)) { marca = dingAHtml(it.s) || marca; return; }
        if (k > 0 && esBold(it) && /^Inestable$/i.test(it.s.trim())) { marca = RES.INESTABLE; return; }
        base.push(it);
      });
      let t = base.map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim();
      if (t && base.length && base.every(esBold)) t = '<b>' + t + '</b>';
      return (t + (t && marca ? ' ' : '') + marca).trim();
    }
    function mediciones(ls) {
      return tabla(ls, 3, [31, 215, 400]).map((fila, r) => fila.map((items) => celdaMedicion(items, r === 0)));
    }
    function quitarFraseProcedimiento(t) {
      return t.replace(/^De acuerdo con los resultados obtenidos, fueron requeridas las siguientes acciones correctivas o preventivas:\s*/i, '');
    }

    const procDP = secciones.DPPROC ? quitarFraseProcedimiento(texto(secciones.DPPROC)) : null;
    const procMI = secciones.MIPROC ? quitarFraseProcedimiento(texto(secciones.MIPROC)) : null;
    const parametros = (secciones.PARAM || []).map((l) => l.texto.replace(/^[•·\-\s]+/, '').trim()).filter(Boolean);
    const soluciones = tabla(secciones.SOL, 4, [31, 164, 297, 430]).slice(1).map((f) => ({
      codigo: celdaTexto(f[0]), lote: celdaTexto(f[1]), fecha: celdaTexto(f[2]), descripcion: celdaTexto(f[3]),
    })).filter((s) => s.codigo || s.descripcion);

    return {
      externo: texto(secciones.EXT),
      interno: texto(secciones.INT),
      procDP,
      parametros,
      metodo: texto(secciones.MET),
      medIni: secciones.MI ? mediciones(secciones.MI) : [],
      procMI,
      medFin: secciones.MF ? mediciones(secciones.MF) : [],
      soluciones,
      estadoFinal: (secciones.EF || []).map((l) => l.texto).join(' ').trim(),
      observaciones: texto(secciones.OBS),
    };
  }
  // </parser-informe>

  // ── Lectura de la OT de origen (PDFs, adjuntos, cotización) ──
  async function leerOrigenDiagnostico(ot) {
    const r = await fetch('/stecnico/item/' + ot, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('No se pudo abrir la OTST ' + ot + ' (HTTP ' + r.status + ')');
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    const ruta = (a) => { const u = new URL(a.getAttribute('href'), location.href); return u.origin === location.origin ? u.pathname : null; };

    // La última fila "Diagnóstico" del avance tiene los PDFs y los adjuntos.
    const filas = [...doc.querySelectorAll('table.advance_table tr')]
      .filter((tr) => tr.cells.length > 2 && tr.cells[1].textContent.trim() === 'Diagnóstico');
    const aFecha = (tr) => {
      const m = tr.cells[0].textContent.match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):?(\d{2})?/);
      return m ? m[3] + m[2] + m[1] + m[4] + m[5] + (m[6] || '00') : '';
    };
    filas.sort((a, b) => aFecha(b).localeCompare(aFecha(a)));
    const fila = filas[0];
    const links = fila ? [...fila.querySelectorAll('a[href]')].map(ruta).filter(Boolean) : [];
    const informes = links.filter((l) => l.includes('/diagnosticosv2/informes/')).map((l) => {
      const nombre = decodeURIComponent(l.split('/').pop());
      const m = nombre.match(/(\d+)\.pdf$/i);
      return { ruta: l, nombre, n: m ? parseInt(m[1], 10) : 1 };
    }).sort((a, b) => a.n - b.n);
    const adjuntos = links.filter((l) => l.includes('/diagnosticosv2/attached/'));

    let cotizacion = null;
    doc.querySelectorAll('table.detailData tr').forEach((tr) => {
      if (tr.cells.length < 2 || norm(tr.cells[0].textContent) !== 'COTIZACION') return;
      const num = (tr.cells[1].textContent.match(/\d+/) || [])[0];
      const a = [...tr.cells[1].querySelectorAll('a[href]')].map(ruta).find((l) => l && /\.pdf$/i.test(l));
      if (num) cotizacion = { numero: num, ruta: a || null };
    });
    return { ot, informes, adjuntos, cotizacion };
  }

  // Detecta la OT de origen en la OT actual: el reingreso deja
  // "REINGRESO OTST 12345." en las observaciones de los equipos.
  async function detectarOrigen(otActual) {
    try {
      const h = await (await fetch('/stecnico/item/' + otActual, { credentials: 'same-origin' })).text();
      const m = h.match(/REINGRESO OTST\s*(\d{4,})/i);
      return m && m[1] !== otActual ? m[1] : '';
    } catch (e) { return ''; }
  }

  async function cargarPdfJs() {
    const C = cfgDiag();
    const cargar = (src) => new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar ' + src));
      document.head.appendChild(s);
    });
    if (!window.pdfjsLib) await cargar(C.PDFJS);
    // El "worker" se carga en la misma página (archivos chicos): así no hace
    // falta crear un Worker de otro dominio.
    if (!window.pdfjsWorker) await cargar(C.PDFJS_WORKER);
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = C.PDFJS_WORKER;
    return window.pdfjsLib;
  }

  async function leerInformePDF(pdfjsLib, rutaPdf) {
    const r = await fetch(rutaPdf, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('No se pudo descargar el PDF (HTTP ' + r.status + ')');
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await r.arrayBuffer()) }).promise;
    return parsearInforme(await extraerPaginasPDF(pdf));
  }

  async function ponerArchivo(input, rutaArchivo) {
    const nombre = decodeURIComponent(rutaArchivo.split('/').pop()).replace(/^\d{14}/, '') || 'archivo';
    const r = await fetch(rutaArchivo, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const blob = await r.blob();
    const dt = new DataTransfer();
    dt.items.add(new File([blob], nombre, { type: blob.type }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return nombre + ' (' + Math.round(blob.size / 1024) + ' KB)';
  }

  // ── Llenado de una Revisión (n = 1..5) ──
  async function llenarRevision(form, n, d, completa, log) {
    const q = (name) => form.querySelector('[name="' + name + '"]');
    const C = cfgDiag();
    const poner = (name, valor) => { const el = q(name); if (el && valor != null) setValor(el, valor); return !!el; };

    if (n > 1) {
      const usar = q('utilizar_informe[' + n + ']');
      if (usar && !usar.checked) { usar.click(); await sleep(400); }
    }

    poner('diagnostico_preliminar_estado_fisico_externo_' + n, d.externo);
    poner('diagnostico_preliminar_estado_fisico_interno_' + n, d.interno);
    const selDP = q('diagnostico_preliminar_se_requieren_acciones_correctivas_preventivas_' + n);
    if (selDP) {
      selDP.value = d.procDP != null ? '1' : '0';
      dispararChange(selDP);
      await sleep(200);
      if (d.procDP != null) poner('diagnostico_preliminar_procedimiento_efectuado_' + n, d.procDP);
    }

    // Parámetros
    const cajas = [...form.querySelectorAll('input[type="checkbox"][name^="parametros[' + n + ']"]')];
    const otro = cajas.find((c) => /^OTRO/.test(norm(c.value)));
    const sinMarcar = [];
    d.parametros.forEach((nombre) => {
      // En el PDF "Otro" sale como "Otro: Longitud de onda"
      const mOtro = nombre.match(/^Otro\s*:\s*(.*)$/i);
      if (mOtro) { if (mOtro[1].trim()) sinMarcar.push(mOtro[1].trim()); return; }
      const caja = cajas.find((c) => norm(c.value) === norm(nombre));
      if (caja) { if (!caja.checked) caja.click(); }
      else sinMarcar.push(nombre);
    });
    if (sinMarcar.length && otro) {
      if (!otro.checked) otro.click();
      const txt = form.querySelector('input[name^="parametros_text[' + n + ']"]');
      if (txt) setValor(txt, sinMarcar.join(', '));
    }

    poner('metodo_verificacion_' + n, d.metodo);
    poner('observaciones_recomendaciones_' + n, d.observaciones);

    const resumen = ['estado físico', 'parámetros (' + d.parametros.length + ')', 'método', 'observaciones'];
    if (d.procDP != null) resumen.splice(1, 0, 'procedimiento');

    if (completa) {
      const llenarTabla = (prefijo, filas, etiqueta) => {
        if (!filas.length) return;
        if (filas.length > 21) log('⚠️', etiqueta + ': el PDF tiene ' + (filas.length - 1) + ' filas y el formulario solo 20; sobran ' + (filas.length - 21) + '.', '#b26a00');
        filas.slice(0, 21).forEach((fila, r) => fila.forEach((v, c) => poner(prefijo + '[' + n + '][' + r + '][' + (c + 1) + ']', v)));
        resumen.push(etiqueta.toLowerCase() + ' (' + Math.min(filas.length - 1, 20) + ')');
      };
      llenarTabla('mediciones_iniciales', d.medIni, 'Mediciones iniciales');
      const selMI = q('mediciones_iniciales_se_requieren_acciones_correctivas_preventivas_' + n);
      if (selMI && d.medIni.length) {
        selMI.value = d.procMI != null ? '1' : '0';
        dispararChange(selMI);
        await sleep(200);
        if (d.procMI != null) poner('mediciones_iniciales_procedimiento_efectuado_' + n, d.procMI);
      }
      llenarTabla('mediciones_finales', d.medFin, 'Mediciones finales');

      if (d.soluciones.length > 10) log('⚠️', 'Soluciones: el PDF tiene ' + d.soluciones.length + ' y el formulario solo 10.', '#b26a00');
      d.soluciones.slice(0, 10).forEach((s, k) => {
        const i = k + 1;
        poner('soluciones_codigo[' + n + '][' + i + ']', s.codigo);
        poner('soluciones_lote[' + n + '][' + i + ']', s.lote);
        poner('soluciones_fecha[' + n + '][' + i + ']', s.fecha);
        poner('soluciones_descripcion[' + n + '][' + i + ']', s.descripcion);
      });
      if (d.soluciones.length) resumen.push('soluciones (' + Math.min(d.soluciones.length, 10) + ')');

      if (d.estadoFinal) {
        const radios = [...form.querySelectorAll('input[type="radio"][name="estado_final[' + n + ']"]')];
        const radio = radios.find((rd) => {
          const lab = norm((rd.id && document.querySelector('label[for="' + rd.id + '"]') || rd.closest('label') || rd.parentElement).textContent);
          return lab && (lab.startsWith(norm(d.estadoFinal)) || norm(d.estadoFinal).startsWith(lab));
        });
        if (radio) { radio.click(); resumen.push('estado final'); }
        else log('⚠️', 'Revisión ' + n + ': no reconocí el estado final "' + d.estadoFinal + '"; márcalo a mano.', '#b26a00');
      }
    }
    log('✅', 'Revisión ' + n + ': ' + resumen.join(', '));
  }

  function iniciarCopiaDiagnostico() {
    const form = document.getElementById('stecnico-diagnosis');
    const tipo = document.getElementById('tipo_informe');
    if (!form || !tipo) return;
    const otActual = path.split('/')[3];

    const caja = document.createElement('div');
    caja.style.cssText = 'margin:10px 0;padding:10px 12px;border:1px solid #9ccc9f;border-radius:6px;background:#f4fbf4;' +
      'font:13px/1.45 Arial,sans-serif;color:#222;max-width:820px;';
    caja.innerHTML =
      '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
      '<strong>📋 Copiar diagnóstico de la OTST</strong>' +
      '<input data-ot type="text" placeholder="N° OTST" style="width:90px;padding:2px 6px">' +
      '<label style="margin-left:6px"><input type="radio" name="hanna_modo_copia" value="textos" checked> Solo diagnóstico <span style="color:#666">(nueva revisión)</span></label>' +
      '<label><input type="radio" name="hanna_modo_copia" value="completa"> Copia completa <span style="color:#666">(con resultados, adjuntos y cotización)</span></label>' +
      '<button data-go type="button">Copiar</button>' +
      '<span style="color:#999;font-size:11px">v' + APP_VERSION + '</span></div>' +
      '<div data-log style="margin-top:6px"></div>';
    const ancla = tipo.closest('.form-item') || tipo.parentElement;
    ancla.parentNode.insertBefore(caja, ancla);

    const $ot = caja.querySelector('[data-ot]');
    const $go = caja.querySelector('[data-go]');
    const $log = caja.querySelector('[data-log]');
    // Los radios usan un name propio que el servidor ignora.
    const log = (icono, texto, color) => {
      const d = document.createElement('div');
      d.style.cssText = 'margin:2px 0;' + (color ? 'color:' + color + ';' : '');
      d.textContent = icono + ' ' + texto;
      $log.appendChild(d);
      return d;
    };

    detectarOrigen(otActual).then((ot) => {
      if (ot && !$ot.value) {
        $ot.value = ot;
        log('💡', 'Esta OT es reingreso de la OTST ' + ot + '. Elige el modo y da "Copiar".', '#1b5e20');
      }
    });

    let corriendo = false;
    $go.addEventListener('click', async () => {
      const ot = $ot.value.replace(/\D/g, '');
      if (!ot) { $ot.focus(); return; }
      if (ot === otActual) { alert('Esa es esta misma OTST.'); return; }
      if (corriendo) return;
      const completa = caja.querySelector('input[name="hanna_modo_copia"]:checked').value === 'completa';

      const conTexto = [...form.querySelectorAll('textarea')].filter((t) => t.value.trim() && /_(1|2|3|4|5)$/.test(t.name));
      if (conTexto.length && !confirm('Hay ' + conTexto.length + ' campo(s) de diagnóstico con texto. Se van a reemplazar con lo de la OTST ' + ot + '. ¿Continuar?')) return;

      corriendo = true; $go.disabled = true; $log.innerHTML = '';
      const paso = log('⏳', 'Leyendo la OTST ' + ot + '…');
      try {
        const origen = await leerOrigenDiagnostico(ot);
        if (!origen.informes.length) throw new Error('La OTST ' + ot + ' no tiene un Informe Técnico de Revisión (diagnóstico v2) para leer.');
        paso.textContent = '📄 OTST ' + ot + ': ' + origen.informes.length + ' informe(s) de diagnóstico';

        if (!tipo.value) {
          const op = [...tipo.options].find((o) => o.value === 'revision');
          if (op) { tipo.value = 'revision'; dispararChange(tipo); await sleep(600); }
        }

        const pdfjsLib = await cargarPdfJs();
        for (const inf of origen.informes) {
          if (inf.n > 5) { log('⚠️', 'Se omite ' + inf.nombre + ' (el formulario tiene 5 revisiones).', '#b26a00'); continue; }
          try {
            const datos = await leerInformePDF(pdfjsLib, inf.ruta);
            await llenarRevision(form, inf.n, datos, completa, log);
          } catch (e) {
            log('❌', inf.nombre + ': ' + e.message, '#c62828');
          }
        }

        if (completa) {
          const adj = [...form.querySelectorAll('input[type="file"][name^="files[attached_files_fid_"]')].filter((i) => !i.files.length);
          for (let i = 0; i < origen.adjuntos.length; i++) {
            if (!adj[i]) { log('⚠️', 'No caben más adjuntos: ' + decodeURIComponent(origen.adjuntos[i].split('/').pop()), '#b26a00'); continue; }
            try { log('✅', 'Adjunto: ' + await ponerArchivo(adj[i], origen.adjuntos[i])); }
            catch (e) { log('❌', 'Adjunto ' + decodeURIComponent(origen.adjuntos[i].split('/').pop()) + ': ' + e.message, '#c62828'); }
          }
          if (origen.cotizacion) {
            const num = form.querySelector('[name="n_cotizacion"]');
            if (num && !num.value) setValor(num, origen.cotizacion.numero);
            const arch = form.querySelector('input[type="file"][name="files[cotizacion_archivo]"]');
            let txt = 'Cotización N° ' + origen.cotizacion.numero;
            if (arch && origen.cotizacion.ruta && !arch.files.length) {
              try { txt += ' · ' + await ponerArchivo(arch, origen.cotizacion.ruta); }
              catch (e) { txt += ' (no pude adjuntar el PDF: ' + e.message + ')'; }
            }
            log('✅', txt + ' — confirma que es la cotización correcta para esta OT.');
          }
        }
        const fin = log('👉', 'Listo. Revisa cada Revisión' + (completa ? '' : ', registra mediciones/soluciones/estado final') +
          ', agrega el registro fotográfico y guarda tú. No se envió nada.', '#1b5e20');
        fin.style.fontWeight = '700';
      } catch (e) {
        paso.textContent = paso.textContent.replace(/^⏳/, '⏹');
        log('❌', e.message, '#c62828');
      } finally {
        corriendo = false; $go.disabled = false;
      }
    });
  }
})();
