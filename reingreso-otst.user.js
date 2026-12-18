// ==UserScript==
// @name         Reingreso de OTST (duplicar OT) - Hanna Colombia
// @namespace    https://intranet.hannacolombia.com/
// @version      1.1.0
// @description  Botón "🔁 Reingresar" en el detalle de una OTST: abre "Crear OT Servicio Técnico" y lo deja prellenado con el mismo cliente (sucursal exacta por N° Manager), contacto, equipos (código, serie, accesorios, observaciones), e-mails de copia, técnico y las fotos/archivos del ingreso. Nunca presiona "Crear OT": el clic final lo das tú.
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
  const APP_VERSION = '1.1.0';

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
    const emailsCopia = limpio(filas['E-MAILS DE COPIA']);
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
})();
