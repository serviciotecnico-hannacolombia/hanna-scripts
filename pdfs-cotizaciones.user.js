// ==UserScript==
// @name         Descargar PDFs de Cotizaciones SGV - Hanna Colombia
// @namespace    https://intranet.hannacolombia.com/
// @version      1.0.0
// @description  En la lista de Cotizaciones (SGV): botón "📄 Descargar PDFs". Le pegas una lista de números de cotización (separados por coma, espacio o salto de línea, o desde un CSV/Excel), el script busca cada una con el filtro "N°" (la URL del PDF usa un ID interno distinto al número), descarga su PDF ("view_pdf") y entrega todo en un ZIP (o en archivos sueltos). Al terminar deja los filtros de la lista como estaban.
// @author       Servicio Técnico Hanna Colombia
// @match        https://intranet.hannacolombia.com/sgv/ingresos/cotizaciones*
// @require      https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js
// @require      https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/pdfs-cotizaciones.user.js
// @downloadURL  https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/pdfs-cotizaciones.user.js
// ==/UserScript==

(function () {
  'use strict';

  // Solo en la LISTA (no en /crear, /N/view, etc.)
  if (!/^\/sgv\/ingresos\/cotizaciones\/?$/.test(location.pathname)) return;

  const BASE = location.origin + '/sgv/ingresos/cotizaciones';
  const FORM_ID = 'sgv-ingresos-cotizaciones';
  const F = {
    vendedor: 'sgv_ingresos_cotizaciones_vendedor_NUMREG',
    prob: 'sgv_ingresos_cotizaciones_PROBABI',
    numero: 'sgv_ingresos_cotizaciones_cotizacion_NUMCOT',
    rut: 'sgv_ingresos_cotizaciones_RUT',
    razon: 'sgv_ingresos_cotizaciones_RAZSOC',
    tipo: 'sgv_ingresos_cotizaciones_general_tipo_entidad',
    desde: 'sgv_ingresos_cotizaciones_FECHA_inicio[date]',
    hasta: 'sgv_ingresos_cotizaciones_FECHA_fin[date]',
  };
  // Cuántos PDFs se descargan en paralelo. La búsqueda por N° va siempre de
  // una en una porque el filtro queda guardado en la sesión.
  const PDFS_EN_PARALELO = 3;
  // Pausa entre descargas sueltas para que el navegador no las bloquee.
  const PAUSA_SUELTOS_MS = 600;

  class ErrorFatal extends Error {}

  // ─────────────────────────────────────────────
  // Utilidades
  // ─────────────────────────────────────────────
  const limpiar = (s) => (s || '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
  const norm = (s) => limpiar(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.:°º]/g, '').trim();
  const parseHTML = (t) => new DOMParser().parseFromString(t, 'text/html');
  const unicos = (arr) => [...new Set(arr)];
  const esperar = (ms) => new Promise((res) => setTimeout(res, ms));

  // Nombre de archivo seguro para Windows
  function nombreSeguro(s, max = 60) {
    return limpiar(s)
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[\\/:*?"<>|]+/g, '')
      .replace(/\s+/g, '_')
      .slice(0, max)
      .replace(/[._]+$/, '');
  }

  async function reintentar(fn, intentos = 2) {
    for (let i = 0; ; i++) {
      try {
        return await fn();
      } catch (e) {
        if (e instanceof ErrorFatal || i >= intentos) throw e;
        await esperar(800 * (i + 1));
      }
    }
  }

  async function pedirHTML(url, opciones = {}, intentos = 2) {
    return reintentar(async () => {
      const r = await fetch(url, { credentials: 'include', ...opciones });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return parseHTML(await r.text());
    }, intentos);
  }

  async function pedirPDF(url) {
    return reintentar(async () => {
      const r = await fetch(url, { credentials: 'include' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const blob = await r.blob();
      // Si la sesión expiró el servidor devuelve la página de login (HTML)
      const cabecera = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
      if (cabecera !== '%PDF-') {
        if (/html/i.test(r.headers.get('content-type') || '')) {
          throw new ErrorFatal('El servidor devolvió una página en vez del PDF. ¿Se cerró la sesión? Recarga la página e inicia sesión.');
        }
        throw new Error('la respuesta no es un PDF');
      }
      return blob;
    });
  }

  // ─────────────────────────────────────────────
  // Formulario de filtros de la lista
  // ─────────────────────────────────────────────
  function formulario(doc) {
    const f = doc.getElementById(FORM_ID);
    if (!f) throw new ErrorFatal('No se encontró el formulario de filtros. ¿Se cerró la sesión? Recarga la página e inicia sesión.');
    return f;
  }
  function paramsDe(doc) {
    const p = new URLSearchParams();
    for (const e of formulario(doc).elements) {
      if (!e.name || e.type === 'submit' || e.type === 'button') continue;
      if ((e.type === 'checkbox' || e.type === 'radio') && !e.checked) continue;
      p.append(e.name, e.value);
    }
    p.set('op', 'Filtrar');
    return p;
  }
  // Solo los campos de filtro (sin tokens), para poder restaurarlos al final
  function filtrosActuales(doc) {
    const out = [];
    for (const e of formulario(doc).elements) {
      if (!e.name || !e.name.startsWith('sgv_ingresos_cotizaciones_')) continue;
      if ((e.type === 'checkbox' || e.type === 'radio') && !e.checked) continue;
      out.push([e.name, e.value]);
    }
    return out;
  }

  // Lee la tabla de resultados → [{numero, pdf, cliente}]
  function filasDeLista(doc) {
    const tabla = [...doc.querySelectorAll('table')].find(
      (t) => /Creaci/i.test(t.textContent) && t.querySelector('a[href$="/view_pdf"]')
    );
    if (!tabla) return [];
    const filaEnc = [...tabla.rows].find((r) => /Creaci/i.test(r.textContent) && r.querySelector('th'));
    const enc = filaEnc ? [...filaEnc.cells].map((c) => norm(c.textContent)) : [];
    const iCliente = enc.indexOf('cliente');
    return [...tabla.rows]
      .filter((r) => r.querySelector('a[href$="/view_pdf"]'))
      .map((r) => ({
        numero: limpiar(r.cells[0] && r.cells[0].textContent),
        pdf: new URL(r.querySelector('a[href$="/view_pdf"]').getAttribute('href'), location.origin).href,
        cliente: iCliente >= 0 && r.cells[iCliente] ? limpiar(r.cells[iCliente].textContent) : '',
      }));
  }

  // Busca UNA cotización por número (filtro N°, todos los vendedores, todas las probabilidades)
  async function buscar(numero, estado) {
    const p = paramsDe(estado.doc);
    p.set(F.vendedor, 'all');
    p.set(F.prob, 'all');
    p.set(F.numero, numero);
    p.set(F.rut, '');
    p.set(F.razon, '');
    p.set(F.tipo, '');
    p.set(F.desde, '');
    p.set(F.hasta, '');
    const doc = await pedirHTML(BASE, { method: 'POST', body: p });
    formulario(doc); // lanza ErrorFatal si la sesión expiró
    estado.doc = doc; // el siguiente POST usa el formulario recién recibido
    return filasDeLista(doc).find((f) => f.numero === numero) || null;
  }

  // ─────────────────────────────────────────────
  // Lectura de la lista de números (CSV / Excel / texto pegado)
  // ─────────────────────────────────────────────
  const RE_NUM = /\b\d{5,7}\b/g; // N° de cotización (los NIT tienen 9-10 dígitos y no entran)

  function parsearCSV(texto) {
    const primera = texto.split(/\r?\n/)[0] || '';
    const sep = [';', '\t', ','].sort((a, b) => primera.split(b).length - primera.split(a).length)[0];
    const filas = [];
    let fila = [], campo = '', comillas = false;
    for (let i = 0; i < texto.length; i++) {
      const ch = texto[i];
      if (comillas) {
        if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
        else if (ch === '"') comillas = false;
        else campo += ch;
      } else if (ch === '"') comillas = true;
      else if (ch === sep) { fila.push(campo); campo = ''; }
      else if (ch === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
      else if (ch !== '\r') campo += ch;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas;
  }

  // Usa la columna cuyo encabezado parezca "N°/Cotización"; si no hay, la primera.
  function numerosDeTabla(filas) {
    if (!filas.length) return [];
    const enc = filas[0].map((c) => norm(String(c == null ? '' : c)));
    let col = enc.findIndex((h) => /^(n|no|nro|num|numero|#|cot|numcot)$/.test(h) || /cotiz/.test(h) || /^(n|no|nro|numero) (de )?cot/.test(h));
    const desde = col >= 0 ? 1 : 0;
    if (col < 0) col = 0;
    const out = [];
    for (const f of filas.slice(desde)) out.push(...(String(f[col] == null ? '' : f[col]).match(RE_NUM) || []));
    return out;
  }

  async function leerArchivo(file) {
    if (/\.xlsx$/i.test(file.name)) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const ws = wb.worksheets[0];
      const filas = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        filas.push(row.values.slice(1).map((v) => (v && typeof v === 'object' ? v.text || v.result || '' : v)));
      });
      return numerosDeTabla(filas);
    }
    return numerosDeTabla(parsearCSV(await file.text()));
  }

  // ─────────────────────────────────────────────
  // Proceso principal
  // ─────────────────────────────────────────────
  async function procesar(numeros, opciones, ui) {
    const estado = { doc: await pedirHTML(BASE) };
    const originales = filtrosActuales(estado.doc);
    const resultados = new Array(numeros.length);
    const pendientes = new Set();
    let hechos = 0;
    const avanzar = () => { hechos++; ui.progreso(hechos, numeros.length); };

    try {
      for (let i = 0; i < numeros.length; i++) {
        if (ui.cancelado) { ui.log('⏹ Cancelado por el usuario. Se entrega lo que alcanzó a descargar.'); break; }
        const num = numeros[i];
        let hit;
        try {
          hit = await buscar(num, estado);
        } catch (e) {
          if (e instanceof ErrorFatal) throw e;
          resultados[i] = { numero: num, error: 'Error buscando: ' + e.message };
          ui.log(`✘ ${num}: error buscando (${e.message})`);
          avanzar();
          continue;
        }
        if (!hit) {
          resultados[i] = { numero: num, error: 'No encontrada en la lista' };
          ui.log(`✘ ${num}: no encontrada`);
          avanzar();
          continue;
        }
        const nombre = `Cotizacion_${num}` + (opciones.conCliente && hit.cliente ? '_' + nombreSeguro(hit.cliente) : '') + '.pdf';
        const p = pedirPDF(hit.pdf)
          .then((blob) => { resultados[i] = { ...hit, nombre, blob }; ui.log(`✔ ${num}: ${(blob.size / 1024).toFixed(0)} KB`); })
          .catch((e) => {
            if (e instanceof ErrorFatal) ui.fatal = e;
            resultados[i] = { ...hit, error: 'Error descargando el PDF: ' + e.message };
            ui.log(`✘ ${num}: error descargando el PDF (${e.message})`);
          })
          .finally(() => { pendientes.delete(p); avanzar(); });
        pendientes.add(p);
        while (pendientes.size >= PDFS_EN_PARALELO) await Promise.race(pendientes);
        if (ui.fatal) throw ui.fatal;
      }
      await Promise.all(pendientes);
    } finally {
      // Dejar los filtros de la lista como estaban antes de empezar
      try {
        const p = paramsDe(estado.doc);
        for (const [k, v] of originales) p.set(k, v);
        await pedirHTML(BASE, { method: 'POST', body: p }, 1);
      } catch (e) {
        ui.log('⚠ No se pudieron restaurar los filtros de la lista: ' + e.message);
      }
    }
    return resultados.filter(Boolean);
  }

  function marcaDeTiempo() {
    const a = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${a.getFullYear()}-${pad(a.getMonth() + 1)}-${pad(a.getDate())}_${pad(a.getHours())}${pad(a.getMinutes())}`;
  }

  async function armarZip(ok, malos) {
    const zip = new JSZip();
    for (const r of ok) zip.file(r.nombre, r.blob);
    if (malos.length) {
      zip.file('_no_descargadas.txt',
        'Cotizaciones que no se pudieron descargar:\r\n\r\n' +
        malos.map((r) => `${r.numero}\t${r.error}`).join('\r\n') + '\r\n');
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    return { url: URL.createObjectURL(blob), nombre: `PDFs-cotizaciones_${marcaDeTiempo()}.zip` };
  }

  function descargar(url, nombre) {
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // ─────────────────────────────────────────────
  // Interfaz
  // ─────────────────────────────────────────────
  const css = `
    #hpdf-btn{position:fixed;right:20px;bottom:66px;z-index:99998;background:#b71c1c;color:#fff;border:0;border-radius:22px;padding:10px 18px;font:600 13px Arial,sans-serif;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.25)}
    #hpdf-btn:hover{background:#8e1515}
    #hpdf-fondo{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:99999;display:flex;align-items:center;justify-content:center}
    #hpdf-panel{background:#fff;width:min(620px,94vw);max-height:90vh;overflow:auto;border-radius:8px;padding:18px 20px;font:13px Arial,sans-serif;color:#222;box-shadow:0 10px 30px rgba(0,0,0,.3)}
    #hpdf-panel h2{margin:0 0 6px;font-size:17px;color:#b71c1c}
    #hpdf-panel p{margin:4px 0 10px;color:#555;line-height:1.4}
    #hpdf-panel textarea{width:100%;box-sizing:border-box;height:90px;font:12px monospace;padding:6px;border:1px solid #bbb;border-radius:4px}
    #hpdf-panel .fila{display:flex;gap:8px;align-items:center;margin:8px 0;flex-wrap:wrap}
    #hpdf-panel label{display:flex;gap:5px;align-items:center;cursor:pointer}
    #hpdf-panel button{border:1px solid #b71c1c;background:#fff;color:#b71c1c;border-radius:4px;padding:6px 14px;cursor:pointer;font-weight:600}
    #hpdf-panel button.pri{background:#b71c1c;color:#fff}
    #hpdf-panel button:disabled{opacity:.45;cursor:default}
    #hpdf-cuenta{font-weight:600;color:#b71c1c}
    #hpdf-barra{height:10px;background:#e5e5e5;border-radius:5px;overflow:hidden;margin:10px 0 4px}
    #hpdf-barra div{height:100%;width:0;background:#2e7d32;transition:width .2s}
    #hpdf-log{height:150px;overflow:auto;background:#f7f7f7;border:1px solid #ddd;border-radius:4px;padding:6px;font:11px monospace;white-space:pre-wrap}
    #hpdf-descarga{display:none;background:#e8f5e9;border:1px solid #a5d6a7;border-radius:4px;padding:8px;margin-top:8px}
    #hpdf-descarga a{font-weight:700;color:#1b5e20}
  `;
  const st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  const btn = document.createElement('button');
  btn.id = 'hpdf-btn';
  btn.type = 'button';
  btn.textContent = '📄 Descargar PDFs';
  document.body.appendChild(btn);

  let corriendo = false;
  btn.addEventListener('click', abrirPanel);

  function abrirPanel() {
    if (document.getElementById('hpdf-fondo')) return;
    const fondo = document.createElement('div');
    fondo.id = 'hpdf-fondo';
    fondo.innerHTML = `
      <div id="hpdf-panel">
        <h2>📄 Descargar PDFs de cotizaciones</h2>
        <p>Pega los números de cotización separados por coma, espacio o salto de línea, o carga un <b>CSV</b>/<b>Excel (.xlsx)</b> (se usa la columna "N°"/"Cotización", o la primera).</p>
        <textarea id="hpdf-texto" placeholder="477159, 477153, 477066..."></textarea>
        <div class="fila"><input type="file" id="hpdf-archivo" accept=".csv,.txt,.xlsx"></div>
        <div class="fila"><span id="hpdf-cuenta">0 cotizaciones</span></div>
        <div class="fila">
          <label><input type="radio" name="hpdf-modo" value="zip" checked> Todo en un ZIP</label>
          <label><input type="radio" name="hpdf-modo" value="sueltos"> Archivos sueltos</label>
          <label><input type="checkbox" id="hpdf-cliente" checked> Nombre del cliente en el archivo</label>
        </div>
        <div class="fila">
          <button type="button" class="pri" id="hpdf-iniciar" disabled>Descargar</button>
          <button type="button" id="hpdf-cancelar" disabled>Cancelar</button>
          <button type="button" id="hpdf-cerrar">Cerrar</button>
        </div>
        <div id="hpdf-barra"><div></div></div>
        <div id="hpdf-estado" style="color:#555;margin-bottom:6px"></div>
        <div id="hpdf-log"></div>
        <div id="hpdf-descarga"></div>
      </div>`;
    document.body.appendChild(fondo);
    const $ = (id) => fondo.querySelector('#' + id);

    let delArchivo = [];
    const numeros = () => unicos([...delArchivo, ...(($('hpdf-texto').value.match(RE_NUM)) || [])]);
    const refrescar = () => {
      const n = numeros().length;
      $('hpdf-cuenta').textContent = `${n} cotización${n === 1 ? '' : 'es'} detectada${n === 1 ? '' : 's'}`;
      $('hpdf-iniciar').disabled = corriendo || !n;
    };

    const ui = {
      cancelado: false,
      fatal: null,
      log(m) { const l = $('hpdf-log'); l.textContent += m + '\n'; l.scrollTop = l.scrollHeight; },
      progreso(h, t) {
        $('hpdf-barra').firstElementChild.style.width = (100 * h / t).toFixed(1) + '%';
        $('hpdf-estado').textContent = `${h} de ${t} procesadas`;
      },
    };

    $('hpdf-archivo').addEventListener('change', async (ev) => {
      const f = ev.target.files[0];
      if (!f) { delArchivo = []; refrescar(); return; }
      try {
        delArchivo = unicos(await leerArchivo(f));
        ui.log(`Archivo "${f.name}": ${delArchivo.length} número(s) de cotización.`);
      } catch (e) {
        delArchivo = [];
        ui.log('✘ No se pudo leer el archivo: ' + e.message);
      }
      refrescar();
    });
    $('hpdf-texto').addEventListener('input', refrescar);
    $('hpdf-cerrar').addEventListener('click', () => {
      if (corriendo && !confirm('El proceso sigue corriendo. ¿Cancelar y cerrar?')) return;
      ui.cancelado = true;
      fondo.remove();
    });
    $('hpdf-cancelar').addEventListener('click', () => { ui.cancelado = true; $('hpdf-cancelar').disabled = true; });

    $('hpdf-iniciar').addEventListener('click', async () => {
      const lista = numeros();
      if (!lista.length) return;
      const modo = fondo.querySelector('input[name="hpdf-modo"]:checked').value;
      const opciones = { conCliente: $('hpdf-cliente').checked };
      corriendo = true;
      ui.cancelado = false;
      ui.fatal = null;
      const controles = [$('hpdf-archivo'), $('hpdf-texto'), $('hpdf-cliente'), ...fondo.querySelectorAll('input[name="hpdf-modo"]')];
      const bloquear = (si) => controles.forEach((c) => { c.disabled = si; });
      $('hpdf-iniciar').disabled = true;
      $('hpdf-cancelar').disabled = false;
      bloquear(true);
      $('hpdf-descarga').style.display = 'none';
      ui.progreso(0, lista.length);
      ui.log(`── Iniciando: ${lista.length} cotización(es) ──`);
      const t0 = Date.now();
      try {
        const res = await procesar(lista, opciones, ui);
        const ok = res.filter((r) => r.blob);
        const malos = res.filter((r) => !r.blob);
        if (!ok.length) { ui.log('No se descargó ningún PDF.'); return; }
        const resumen = `✔ ${ok.length} PDF(s)` + (malos.length ? `, ${malos.length} no descargada(s): ${malos.map((r) => r.numero).join(', ')}` : '') +
          ` en ${Math.round((Date.now() - t0) / 1000)} s. `;
        $('hpdf-descarga').innerHTML = '';
        if (modo === 'zip') {
          ui.log('Armando el ZIP…');
          const { url, nombre } = await armarZip(ok, malos);
          const a = document.createElement('a');
          a.href = url;
          a.download = nombre;
          a.textContent = '⬇ Descargar ' + nombre;
          $('hpdf-descarga').append(resumen, a);
          a.click();
        } else {
          $('hpdf-descarga').append(resumen, 'Si el navegador pregunta, permite "descargar varios archivos".');
          for (const r of ok) {
            const url = URL.createObjectURL(r.blob);
            descargar(url, r.nombre);
            setTimeout(() => URL.revokeObjectURL(url), 60000);
            await esperar(PAUSA_SUELTOS_MS);
          }
        }
        $('hpdf-descarga').style.display = 'block';
        ui.log('── Listo ──');
      } catch (e) {
        ui.log('✘ ' + e.message);
      } finally {
        corriendo = false;
        $('hpdf-cancelar').disabled = true;
        bloquear(false);
        refrescar();
      }
    });
  }
})();
