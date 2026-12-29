// ==UserScript==
// @name         Cola de Llamadas Sync - Hanna Colombia
// @namespace    https://intranet.hannacolombia.com/
// @version      0.9.0
// @description  Conecta la intranet con la app de Servicio Técnico (módulo Llamadas). En el Libro de Trabajo: envía la lista "Esperando Llamada Seguimiento Diagnóstico" completa (y la relee cada 10 min con cualquier pestaña de la intranet abierta; si tu Libro está en «Sólo items de hoy», pide «Todos los items» y lo deja como estaba). En el formulario "Llamada de Seguimiento Diagnóstico": fecha sugerida con la carga real del equipo, calendario con festivos, mensajes rápidos compartidos, avisos de prioritaria y de quién está llamando, llamada agrupada por cliente, avisos de la cotización en SGV (cerrada o con seguimiento del asesor), resultado de la llamada al reprogramar (contestó, no contesta, buzón o gestionado por otro; con aviso de intentos seguidos sin respuesta y reintento al siguiente día hábil) y registro de la llamada en la bitácora al dar Continuar. Lee las «Acciones sobre cotización en SGV» de cada OTST (al abrirla y en segundo plano). Módulo Diagnósticos: cada 10 min lee la lista de OTST en «Diagnóstico» y «Regularización de Morosidad» (deja el filtro de la lista como estaba) y las fichas de esas OTST (equipos y fecha real del diagnóstico). Nunca presiona Continuar por ti (salvo el cierre automático del grupo, si lo activas en la app). En el reporte "Facturación Servicio Técnico In-situ": envía la facturación del mes a Indicadores (y la relee cada 15 min).
// @author       Servicio Técnico Hanna Colombia
// @match        https://intranet.hannacolombia.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @connect      mmawukdxoryswwnjhydl.supabase.co
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/cola-llamadas-sync.user.js
// @downloadURL  https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/cola-llamadas-sync.user.js
// ==/UserScript==

// Diseño: docs/llamadas-tiempo-real.md (fases 1 y 3).
// Este archivo es la fuente; se publica copiándolo tal cual a
// serviciotecnico-hannacolombia/hanna-scripts (cola-llamadas-sync.user.js), de
// donde Tampermonkey lo actualiza. Sube @version y VERSION en cada cambio: si no
// sube, Tampermonkey no lo actualiza.
// Configuración: menú de Tampermonkey → "Configurar token de llamadas". El token
// se genera en la app (módulo Llamadas) y es personal: identifica quién envió la
// lectura o registró la llamada. Se guarda en Tampermonkey, no en la intranet.
// Reemplaza a los userscripts "Planificador de Llamadas" y "Llamada de
// Seguimiento Diagnóstico": desactívalos para que no dupliquen el calendario.

(function () {
  'use strict';

  const VERSION = '0.9.0';
  const ENDPOINT = 'https://mmawukdxoryswwnjhydl.supabase.co/functions/v1/llamadas-sync';
  const ENDPOINT_DIAG = 'https://mmawukdxoryswwnjhydl.supabase.co/functions/v1/diagnosticos-sync';
  const URL_LIBRO = '/stecnico/libro_trabajo';
  const ES_LIBRO = location.pathname.startsWith(URL_LIBRO);
  const ES_LLAMADA = /^\/stecnico\/item\/\d+\/diagnosiscall/.test(location.pathname);
  const ES_ITEM = /^\/stecnico\/item\/\d+\/?$/.test(location.pathname); // «Ver detalle» de la OTST
  const CADA_MS = 10 * 60 * 1000;     // relectura en segundo plano
  const REVISAR_MS = 60 * 1000;       // cada cuánto una pestaña mira si ya toca
  const BLOQUEO_MS = 2 * 60 * 1000;   // una sola pestaña lee a la vez

  const G = {
    token: 'hll_token', ultima: 'hll_ultima_lectura', bloqueo: 'hll_bloqueo', estado: 'hll_estado',
    libroModo: 'hll_libro_modo',      // 'today' = una lectura dejó el Libro en «Todos los items» y falta devolverlo
    pendientes: 'hll_pendientes',     // llamadas registradas aún no confirmadas por la app
    grupo: 'hll_grupo_aviso',         // llamada agrupada en curso: OTST que faltan por registrar
    factUltima: 'hll_fact_ultima',    // última lectura del reporte de facturación (segundo plano)
    factBloqueo: 'hll_fact_bloqueo',  // una sola pestaña lee el reporte a la vez
    factEstado: 'hll_fact_estado',    // resultado de la última lectura (indicador en el reporte)
    factPausa: 'hll_fact_pausa',      // sin acceso al reporte o a Indicadores: no reintentar hasta esta hora
    sgvUltima: 'hll_sgv_ultima',      // última lectura de SGV en segundo plano
    sgvBloqueo: 'hll_sgv_bloqueo',    // una sola pestaña lee SGV a la vez
    sgvEstado: 'hll_sgv_estado',      // resultado de la última lectura de SGV (indicador en el Libro)
    diagUltima: 'hll_diag_ultima',    // última lectura de la cola de Diagnóstico
    diagBloqueo: 'hll_diag_bloqueo',  // una sola pestaña lee la cola de Diagnóstico a la vez
    diagEstado: 'hll_diag_estado',
    diagFiltro: 'hll_diag_filtro',    // filtro de la lista /stecnico de la persona, mientras una lectura lo tiene cambiado
    fichasUltima: 'hll_fichas_ultima', // fichas de OTST del módulo Diagnósticos
    fichasBloqueo: 'hll_fichas_bloqueo',
    fichasEstado: 'hll_fichas_estado',
  };

  // ─────────────────────────────────────────────
  // Utilidades
  // ─────────────────────────────────────────────
  const norm = (t) => (t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
  const pad = (n) => String(n).padStart(2, '0');
  const clave = (f) => `${f.getFullYear()}-${pad(f.getMonth() + 1)}-${pad(f.getDate())}`;
  const deClave = (k) => { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d); };
  const d0 = (f) => new Date(f.getFullYear(), f.getMonth(), f.getDate());
  const mismoDia = (a, b) => a && b && clave(a) === clave(b);

  function parsear(txt) {
    const m = (txt || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!m) return null;
    const d = new Date(+m[3], +m[2] - 1, +m[1]);
    return d.getMonth() === +m[2] - 1 ? d : null;
  }
  // El sitio usa DD/MM/AAAA
  const formatear = (f) => `${pad(f.getDate())}/${pad(f.getMonth() + 1)}/${f.getFullYear()}`;

  // "19sem 5d 16h 59m" / "1d 23h 42m" / "21h 39m" -> días enteros
  function diasDe(txt) {
    const n = (re) => +((txt.match(re) || [])[1] || 0);
    return Math.floor(n(/(\d+)\s*sem/) * 7 + n(/(\d+)\s*d\b/) + n(/(\d+)\s*h\b/) / 24);
  }

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    }));

  // ── Festivos de Colombia (igual que src/lib/colombiaCalendar.ts de la app) ──
  function pascua(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const x = h + l - 7 * m + 114;
    return new Date(y, Math.floor(x / 31) - 1, (x % 31) + 1);
  }
  const cacheFestivos = {};
  function festivos(y) {
    if (cacheFestivos[y]) return cacheFestivos[y];
    const s = new Set();
    const add = (f) => s.add(clave(f));
    const alLunes = (f) => { const r = d0(f); while (r.getDay() !== 1) r.setDate(r.getDate() + 1); return r; };
    [[0, 1], [4, 1], [6, 20], [7, 7], [11, 8], [11, 25]].forEach(([m, d]) => add(new Date(y, m, d)));
    const trasladables = [[0, 6], [2, 19], [5, 29], [7, 15], [9, 12], [10, 1], [10, 11]];
    if (y >= 2026) trasladables.push([6, 9]); // Ley 2578 de 2026
    trasladables.forEach(([m, d]) => add(alLunes(new Date(y, m, d))));
    const p = pascua(y);
    [-3, -2].forEach((n) => { const r = new Date(p); r.setDate(r.getDate() + n); add(r); });
    [39, 59, 70].forEach((n) => { const r = new Date(p); r.setDate(r.getDate() + n); add(alLunes(r)); });
    return (cacheFestivos[y] = s);
  }
  const esFinDeSemana = (f) => f.getDay() === 0 || f.getDay() === 6;
  const esFestivo = (f) => festivos(f.getFullYear()).has(clave(f));
  const esHabil = (f) => !esFinDeSemana(f) && !esFestivo(f);
  function sigHabil(f) { const r = d0(f); do { r.setDate(r.getDate() + 1); } while (!esHabil(r)); return r; }
  function sumarHabiles(f, n) { let r = d0(f); for (let i = 0; i < n; i++) r = sigHabil(r); return r; }
  function ajustarHabil(f) { const r = d0(f); while (!esHabil(r)) r.setDate(r.getDate() + 1); return r; }

  // ─────────────────────────────────────────────
  // Lectura de la tabla del Libro (se ubica por el texto de los encabezados)
  // ─────────────────────────────────────────────
  function tablaLlamadas(raiz) {
    return [...raiz.querySelectorAll('table')].find((t) =>
      t.rows.length > 1 && !t.classList.contains('sticky-header') && /fecha próximo contacto/i.test(t.rows[0].textContent)) || null;
  }

  function leerFilas(t) {
    const cab = [...t.rows[0].cells].map((c) => norm(c.textContent));
    const col = (re) => cab.findIndex((h) => re.test(h));
    const iO = col(/^otst/), iE = col(/estado/), iT = col(/^tiempo/), iF = col(/próximo contacto/),
      iC = col(/^cliente/), iTec = col(/técnico/), iG = col(/garant/);
    if (iO < 0) throw new Error('la tabla no tiene columna OTST (¿cambió la intranet?)');
    return [...t.rows].slice(1).map((r) => {
      const c = r.cells;
      const tx = (i) => (i >= 0 && c[i] ? limpio(c[i].textContent) : '');
      const otst = (tx(iO).match(/\d+/) || [])[0];
      if (!otst) return null;
      const f = parsear(tx(iF));
      const sem = iE >= 0 && c[iE] ? c[iE].querySelector('[class*="semaforo_"]') : null;
      return {
        otst,
        cliente: tx(iC),
        tecnico: tx(iTec),
        garantia: iG >= 0 && !/^no$/i.test(tx(iG)),
        proximo_contacto: f ? clave(f) : null,
        dias: iT >= 0 ? diasDe(tx(iT)) : null,
        semaforo: sem ? (sem.className.match(/semaforo_(\w+)/) || [])[1] || '' : '',
      };
    }).filter(Boolean);
  }

  // Filtro "Modo" del Libro de Trabajo: se guarda en la sesión de la intranet (la URL
  // no cambia) y aplica también a la lectura en segundo plano. El desplegable NO es
  // confiable: Drupal lo pinta en "Sólo items de hoy" aunque la lista muestre todos.
  // Por eso el modo se deduce de los datos:
  //   - "Sólo items de hoy" solo trae OTST con fecha de hoy o sin fecha.
  //   - "Todos los items" trae también vencidas y futuras.
  // Completa = hay alguna fecha distinta de hoy Y el número del encabezado
  // "Esperando Llamada Seguimiento Diagnóstico (N)" (si se encuentra) coincide con
  // las filas leídas. Ante la duda es parcial, que nunca marca salidas.
  // soloHoy = todas las fechas son de hoy (o no hay filas): la sesión está en «Sólo
  // items de hoy» y vale la pena pedir «Todos los items» (leerLibroFresco).
  function totalDeclarado(doc) {
    const m = (doc.body ? doc.body.textContent : '').match(/Esperando Llamada Seguimiento Diagn\S*\s*\((\d+)\)/i);
    return m ? +m[1] : null;
  }

  function deducirModo(doc, filas) {
    const hoy = clave(new Date());
    const fueraDeHoy = filas.filter((f) => f.proximo_contacto && f.proximo_contacto !== hoy).length;
    const declarado = totalDeclarado(doc);
    const cuadra = declarado === null || declarado === filas.length;
    const completa = fueraDeHoy > 0 && cuadra;
    const modo = completa ? 'Todos los items (detectado)'
      : !cuadra ? `Parcial: ${filas.length} de ${declarado} filas`
      : 'Sólo items de hoy (detectado)';
    return { modo, completa, soloHoy: fueraDeHoy === 0 };
  }

  // { filas, vacia, modo, completa, soloHoy } o lanza error si la página no es la esperada
  function leerDocumento(doc) {
    const t = tablaLlamadas(doc);
    if (t) {
      const filas = leerFilas(t);
      return { filas, vacia: false, ...deducirModo(doc, filas) };
    }
    if (/Esperando Llamada Seguimiento Diagn/i.test(doc.body ? doc.body.textContent : '')) {
      return { filas: [], vacia: true, modo: 'Lista vacía', completa: false, soloHoy: true };
    }
    throw new Error('no se encontró la lista (¿se cerró la sesión de la intranet?)');
  }

  // ── Filtro «Modo» del Libro (formulario stecnico-libro-trabajo) ──
  // Se envía como lo hace el botón Filtrar; el modo queda en la sesión de la intranet.
  const CAMPO_MODO = 'stecnico_libro_trabajo_modo'; // all = «Todos los items», today = «Sólo items de hoy»
  const formLibro = (doc) => doc.getElementById('stecnico-libro-trabajo')
    || [...doc.forms].find((f) => f.elements[CAMPO_MODO]) || null;

  async function filtrarLibro(form, modo) {
    const datos = new URLSearchParams(new FormData(form));
    datos.set(CAMPO_MODO, modo);
    datos.set('op', 'Filtrar');
    const destino = new URL(form.getAttribute('action') || URL_LIBRO, location.origin).href;
    return aDoc(await pedirIntranet(destino, { method: 'POST', body: datos }));
  }

  async function devolverLibroAHoy(form) {
    try { await filtrarLibro(form, 'today'); GM_setValue(G.libroModo, null); }
    catch (e) { /* queda pendiente: lo devuelve la próxima lectura */ }
  }

  // Lee el Libro desde la intranet (no de la pestaña abierta). Si la sesión está en
  // «Sólo items de hoy», la lectura sería parcial: no marca las OTST que salieron ni
  // ve las reprogramadas a otro día, y la cola de la app se queda vieja. Entonces
  // pide «Todos los items», lee y deja el filtro como estaba. Si algo de eso falla,
  // se queda con la lectura parcial (como antes).
  async function leerLibroFresco() {
    const doc = await aDoc(await pedirIntranet(URL_LIBRO));
    const l = leerDocumento(doc);
    const devolver = GM_getValue(G.libroModo, null) === 'today';
    if (l.completa ? !devolver : !l.soloHoy) return l;
    const form = formLibro(doc);
    if (!form) return l;
    if (l.completa) {
      // Una lectura anterior se cortó con el filtro cambiado: se devuelve a «Sólo items de hoy»
      await devolverLibroAHoy(form);
      return l;
    }
    GM_setValue(G.libroModo, 'today');
    let todo = null;
    let formFinal = form;
    try {
      const doc2 = await filtrarLibro(form, 'all');
      formFinal = formLibro(doc2) || form;
      todo = leerDocumento(doc2);
    } catch (e) {
      if (e instanceof TypeError) throw e; // corte de red o cambio de página: lo devuelve la próxima lectura
    }
    await devolverLibroAHoy(formFinal);
    return todo && todo.completa ? { ...todo, modo: 'Todos los items (pedido por el script)' } : l;
  }

  // La lista de la pestaña abierta solo se usa si se cargó hace poco. Una página que
  // lleva horas abierta, enviada como lectura completa (clic en el indicador o desde
  // el menú), revertía fechas ya reprogramadas, sacaba de la cola las OTST que
  // entraron después y devolvía a la cola las que ya habían salido, sin su atribución.
  const CARGADA = Date.now();
  const PAGINA_FRESCA_MS = 2 * 60 * 1000;
  async function lecturaDelLibro() {
    if (ES_LIBRO && Date.now() - CARGADA < PAGINA_FRESCA_MS) {
      const l = leerDocumento(document);
      if (l.completa || !l.soloHoy) return l;
    }
    return leerLibroFresco();
  }

  // ─────────────────────────────────────────────
  // Envío a llamadas-sync
  // ─────────────────────────────────────────────
  function enviar(cuerpo, url = ENDPOINT) {
    const token = GM_getValue(G.token, '');
    if (!token) return Promise.reject(new Error('falta configurar el token (menú de Tampermonkey)'));
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'POST',
        url,
        headers: { 'Content-Type': 'application/json', 'x-llamadas-token': token },
        data: JSON.stringify(cuerpo),
        timeout: 30000,
        onload: (r) => {
          let d = null;
          try { d = JSON.parse(r.responseText); } catch (e) { /* respuesta no JSON */ }
          if (r.status >= 200 && r.status < 300 && d && d.ok) { resolve(d); return; }
          const err = new Error((d && d.error) || `HTTP ${r.status}`);
          err.rechazada = !!(d && d.rechazada);
          // Un 401 (token revocado o sin acceso) NO es definitivo: las llamadas pendientes
          // se conservan hasta que se configure un token válido (o venzan a los 7 días)
          err.definitivo = !!(d && d.definitivo);
          reject(err);
        },
        onerror: () => reject(new Error('sin conexión con la app')),
        ontimeout: () => reject(new Error('la app no respondió a tiempo')),
      });
    });
  }

  function guardarEstado(e) {
    GM_setValue(G.estado, { ...e, ts: Date.now() });
    pintar();
  }

  // lectura = { filas, vacia, modo, completa } (leerDocumento / lecturaDelLibro)
  async function sincronizar(lectura, forzar = false) {
    const { filas, vacia, modo, completa } = lectura;
    if (forzar && !completa) throw new Error(`para forzar, la lista debe estar completa (${modo})`);
    let r;
    try {
      r = await enviar({ accion: 'cola', completa, modo, vacia, filas, forzar, version: VERSION });
    } catch (e) {
      if (e.rechazada) {
        guardarEstado({ ok: false, texto: `Lectura rechazada: ${e.message}. Si es correcto, usa «Forzar envío» en el menú de Tampermonkey.` });
        return null;
      }
      throw e;
    }
    GM_setValue(G.ultima, Date.now());
    guardarEstado({
      ok: true,
      texto: completa
        ? `${r.total} OTST enviadas (+${r.entraron} / −${r.salieron})`
        : `${r.total} OTST enviadas como parcial (${modo}): no marca las que salieron. Si se repite, recarga el Libro de Trabajo`,
    });
    // Con la cola al día, leer SGV de inmediato (primero las OTST que acaban de entrar)
    setTimeout(() => quizasLeerSgv(true), 3000);
    return r;
  }

  // La próxima lectura (de esta u otra pestaña) en 2 min, no en 10
  const reintentarLibroPronto = () => GM_setValue(G.ultima, Date.now() - CADA_MS + 2 * 60 * 1000);

  // Si la persona cambia de página a mitad de la lectura, el navegador corta las
  // peticiones («Failed to fetch»): otra pestaña la retoma pronto.
  let leyendoLibro = false;
  window.addEventListener('pagehide', () => {
    if (!leyendoLibro) return;
    GM_setValue(G.bloqueo, 0);
    reintentarLibroPronto();
  });

  // Lectura en segundo plano: una sola pestaña a la vez, y solo si ya pasó el intervalo
  async function quizasReleer() {
    if (!GM_getValue(G.token, '')) return;
    const ahora = Date.now();
    if (ahora - GM_getValue(G.ultima, 0) < CADA_MS) return;
    if (ahora - GM_getValue(G.bloqueo, 0) < BLOQUEO_MS) return;
    GM_setValue(G.bloqueo, ahora);
    GM_setValue(G.ultima, ahora); // si falla (sesión cerrada…), no se reintenta hasta el próximo intervalo
    leyendoLibro = true;
    try {
      await sincronizar(await leerLibroFresco());
    } catch (e) {
      const corte = e instanceof TypeError; // fetch cortado: cambio de página o red
      if (corte) reintentarLibroPronto();
      guardarEstado({ ok: false, texto: corte ? 'la lectura se cortó (¿cambiaste de página?) · se reintenta en 2 min' : e.message });
    } finally {
      leyendoLibro = false;
      GM_setValue(G.bloqueo, 0);
    }
  }

  // ─────────────────────────────────────────────
  // Indicador en el Libro de Trabajo
  // ─────────────────────────────────────────────
  function pintar() {
    if (!ES_LIBRO) return;
    let el = document.getElementById('hll-estado');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hll-estado';
      el.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483000;padding:7px 12px;border-radius:16px;'
        + 'font:12px Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.2);cursor:pointer;max-width:360px';
      el.title = 'Cola de llamadas → app de Servicio Técnico. Clic para enviar de nuevo.';
      el.addEventListener('click', () => enviarEstaPagina());
      document.body.appendChild(el);
    }
    const e = GM_getValue(G.estado, null);
    const token = GM_getValue(G.token, '');
    const ok = token && e && e.ok;
    el.style.background = !token ? '#fff1c2' : ok ? '#e3f4e8' : e ? '#f8d0cc' : '#eef3f9';
    el.style.color = !token ? '#8a6100' : ok ? '#1e6b3a' : e ? '#8c1d12' : '#0b3d78';
    const minDe = (x) => Math.max(0, Math.round((Date.now() - x.ts) / 60000));
    const hace = e ? minDe(e) : 0;
    const s = GM_getValue(G.sgvEstado, null);
    const linea = (x) => (x ? `\n${x.ok ? '✓' : '⚠'} ${x.texto}${minDe(x) ? ` · hace ${minDe(x)} min` : ''}` : '');
    el.style.whiteSpace = 'pre-line';
    el.textContent = !token ? '☎ Llamadas: falta el token (menú de Tampermonkey)'
      : (!e ? '☎ Llamadas: enviando…'
        : `☎ ${e.ok ? '✓' : '⚠'} ${e.texto}${hace ? ` · hace ${hace} min` : ''}`)
        + linea(s) + linea(GM_getValue(G.diagEstado, null)) + linea(GM_getValue(G.fichasEstado, null));
  }

  // Desde el Libro de Trabajo (al abrirlo, clic en el indicador o menú). Si la página
  // lleva rato abierta, se lee de nuevo de la intranet (lecturaDelLibro).
  async function enviarEstaPagina(forzar = false, lectura = null) {
    guardarEstado({ ok: true, texto: 'enviando…' });
    try {
      await sincronizar(lectura || await lecturaDelLibro(), forzar);
    } catch (e) {
      guardarEstado({ ok: false, texto: e.message });
    }
  }

  // ═════════════════════════════════════════════
  // Acciones sobre la cotización en SGV (página «Ver detalle» de la OTST)
  // Tabla que llenan los asesores: Fecha, Tipo, Comentario, Prox. Seguimiento,
  // Usuario. Se lee al abrir la OTST, en el formulario de llamada y en segundo
  // plano (las OTST de la cola que la app pide releer), y se envía a la app.
  // ═════════════════════════════════════════════
  const SGV_CADA_MS = 10 * 60 * 1000;
  const SGV_POR_VUELTA = 20;
  const SGV_PAUSA_MS = 1500;          // entre páginas, para no cargar la intranet
  const SGV_BLOQUEO_MS = 5 * 60 * 1000;
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));

  // "19/11/2026 11:49:57" (hora de Colombia) -> "2026-11-19T11:49:57-05:00"
  function fechaHoraIso(t) {
    const m = (t || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (!m) return null;
    return `${m[3]}-${pad(m[2])}-${pad(m[1])}T${pad(m[4] || 0)}:${m[5] || '00'}:${m[6] || '00'}-05:00`;
  }
  // "23.10.2026" -> "2026-10-23"; "-" -> null
  function proxIso(t) {
    const m = (t || '').match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
    if (!m) return null;
    const f = new Date(+m[3], +m[2] - 1, +m[1]);
    return f.getMonth() === +m[2] - 1 ? clave(f) : null;
  }

  // { otst, cotizacion, sin_cotizacion, acciones: [{ fecha, tipo, comentario, prox, usuario }] }
  // o lanza error si la página no es la OTST (sesión cerrada) o la tabla cambió
  function leerSgv(doc, otst) {
    const filaCot = [...doc.querySelectorAll('tr')].find((r) => r.cells[0] && /^\s*cotizaci[oó]n\s*$/i.test(r.cells[0].textContent));
    const cotizacion = filaCot && filaCot.cells[1] ? ((filaCot.cells[1].textContent.match(/\d+/) || [])[0] || '') : '';
    const h = [...doc.querySelectorAll('h2, h3, h4')].find((x) => /acciones sobre cotizaci/i.test(x.textContent));
    if (!h) {
      const titulo = `${doc.title} ${doc.querySelector('h1') ? doc.querySelector('h1').textContent : ''}`;
      if (!new RegExp(`OTST\\s*${otst}\\b`).test(titulo)) throw new Error('no se encontró la OTST (¿se cerró la sesión de la intranet?)');
      return { otst, cotizacion, sin_cotizacion: !cotizacion, acciones: [] };
    }
    const t = h.parentElement.querySelector('table');
    if (!t) return { otst, cotizacion, sin_cotizacion: false, acciones: [] }; // «No existen acciones para esta cotización»
    const cab = [...((t.tHead && t.tHead.rows[0]) || t.rows[0]).cells].map((c) => norm(c.textContent));
    const col = (re) => cab.findIndex((x) => re.test(x));
    const i = { fecha: col(/^fecha/), tipo: col(/^tipo/), comentario: col(/^comentario/), prox: col(/^prox/), usuario: col(/^usuario/) };
    if (i.fecha < 0 || i.tipo < 0) throw new Error('la tabla de SGV no tiene Fecha o Tipo (¿cambió la intranet?)');
    const filas = t.tBodies.length ? [...t.tBodies].flatMap((b) => [...b.rows]) : [...t.rows].slice(1);
    const acciones = filas.map((r) => {
      const tx = (k) => (i[k] >= 0 && r.cells[i[k]] ? limpio(r.cells[i[k]].textContent) : '');
      return { fecha: fechaHoraIso(tx('fecha')), tipo: tx('tipo'), comentario: tx('comentario'), prox: proxIso(tx('prox')), usuario: tx('usuario') };
    }).filter((a) => a.fecha || a.tipo);
    return { otst, cotizacion, sin_cotizacion: false, acciones };
  }

  // Lo mismo que calcula la app (llamadas_sgv_aplicar): cierre = última acción sin
  // contar Ediciones; seguimiento del asesor = acción más reciente con Prox. Seguimiento
  function resumirSgv(l) {
    const orden = l.acciones.map((a, i) => ({ a, i }))
      .sort((x, y) => (x.a.fecha || '').localeCompare(y.a.fecha || '') || x.i - y.i).map((x) => x.a);
    const ult = orden.filter((a) => !/^edici/i.test(a.tipo)).pop();
    const prox = orden.filter((a) => a.prox).pop();
    const cerrada = !!ult && /^cierre/i.test(ult.tipo);
    return {
      cotizacion: l.cotizacion, cerrada,
      cierre_fecha: cerrada ? ult.fecha : null, cierre_comentario: cerrada ? ult.comentario : '', cierre_usuario: cerrada ? ult.usuario : '',
      prox_asesor: prox ? prox.prox : null, prox_usuario: prox ? prox.usuario : '', prox_comentario: prox ? prox.comentario : '',
    };
  }

  async function leerSgvDeOtst(o) {
    const r = await fetch(`/stecnico/item/${o}`, { credentials: 'same-origin' });
    return leerSgv(new DOMParser().parseFromString(await r.text(), 'text/html'), o);
  }

  const enviarSgv = (lecturas) => enviar({ accion: 'sgv', lecturas });

  // Segundo plano: la app dice qué OTST de la cola toca leer (las nuevas primero,
  // luego las de hoy y vencidas leídas hace > 2 h, luego el resto con > 6 h);
  // una pestaña a la vez, una página cada 1,5 s. Corre cada 10 min y justo después
  // de cada lectura de la cola (forzar), para que las OTST que entran se lean ya.
  const guardarSgvEstado = (e) => { GM_setValue(G.sgvEstado, { ...e, ts: Date.now() }); pintar(); };

  async function quizasLeerSgv(forzar = false) {
    if (!GM_getValue(G.token, '')) return;
    const ahora = Date.now();
    if (!forzar && ahora - GM_getValue(G.sgvUltima, 0) < SGV_CADA_MS) return;
    if (ahora - GM_getValue(G.sgvBloqueo, 0) < SGV_BLOQUEO_MS) return;
    GM_setValue(G.sgvBloqueo, ahora);
    GM_setValue(G.sgvUltima, ahora);
    try {
      const { otsts } = await enviar({ accion: 'sgv_pendientes', limite: SGV_POR_VUELTA });
      // La lista llega como ["42380", …]; se acepta también [{ llamadas_sgv_pendientes: "42380" }, …]
      const ids = (otsts || []).map((o) => String(o && typeof o === 'object' ? Object.values(o)[0] : o))
        .filter((o) => /^\d+$/.test(o));
      if (!ids.length) { guardarSgvEstado({ ok: true, texto: 'SGV al día' }); return; }
      const lecturas = [];
      let fallo = '';
      for (const o of ids) {
        try { lecturas.push(await leerSgvDeOtst(o)); } catch (e) {
          fallo = `OTST ${o}: ${e.message}`;
          if (/sesión/.test(e.message)) break;
        }
        await espera(SGV_PAUSA_MS);
      }
      if (lecturas.length) await enviarSgv(lecturas);
      const cerradas = lecturas.filter((l) => resumirSgv(l).cerrada).length;
      guardarSgvEstado({
        ok: !!lecturas.length || !fallo,
        texto: `SGV: ${lecturas.length} de ${ids.length} OTST leídas${cerradas ? ` (${cerradas} ${cerradas === 1 ? 'cerrada' : 'cerradas'})` : ''}${fallo ? ` · ⚠ ${fallo}` : ''}`,
      });
    } catch (e) {
      // sin conexión o sin acceso: se intenta en el próximo intervalo
      guardarSgvEstado({ ok: false, texto: `SGV: ${e.message}` });
    } finally {
      GM_setValue(G.sgvBloqueo, 0);
    }
  }

  // ═════════════════════════════════════════════
  // Módulo Diagnósticos (docs/diagnosticos-tiempo-real.md)
  // Cola: la lista /stecnico filtrada en «Diagnóstico» (100) y «Regularización de
  // Morosidad» (150). El filtro de esa lista se guarda en la sesión de la intranet,
  // así que se lee el filtro actual, se cambia, se leen todas las páginas y al final
  // se deja como estaba. La paginación de la intranet no es estable (OTST creadas a la
  // misma hora se repiten o se saltan entre páginas): si faltan OTST frente al total
  // que declara la lista, se vuelve a leer por técnico.
  // Fichas: equipos y «Acciones sobre la Orden de Trabajo» de cada OTST, de a 20.
  // ═════════════════════════════════════════════
  const DIAG_CADA_MS = 10 * 60 * 1000;
  const DIAG_BLOQUEO_MS = 3 * 60 * 1000;
  const DIAG_REINTENTO_MS = 2 * 60 * 1000; // tras una lectura cortada no se esperan los 10 min
  const FICHAS_POR_VUELTA = 20;
  const ESTADOS_DIAG = [['100', 'diagnostico'], ['150', 'moroso']];

  function tablaStecnico(doc) {
    return [...doc.querySelectorAll('table')].find((t) => !t.classList.contains('sticky-header')
      && /t[eé]cnico asignado/i.test((t.tHead || t).textContent) && /creaci[oó]n/i.test((t.tHead || t).textContent));
  }

  // [{ otst, cliente, tecnico, creacion, garantia, semaforo }]
  function leerListaStecnico(doc) {
    const t = tablaStecnico(doc);
    if (!t) {
      // Lista vacía: la página trae el filtro pero no la tabla
      if (doc.querySelector('#edit-stecnico-list-estado')) return [];
      throw new Error('no se encontró la lista de OTST (¿se cerró la sesión de la intranet?)');
    }
    const cab = [...((t.tHead && t.tHead.rows[0]) || t.rows[0]).cells].map((c) => norm(c.textContent));
    const col = (re) => cab.findIndex((x) => re.test(x));
    const i = { otst: col(/^otst/), estado: col(/^estado/), creacion: col(/^creaci/), cliente: col(/^cliente/), tecnico: col(/t[eé]cnico/), garantia: col(/garant/) };
    if (i.otst < 0 || i.tecnico < 0) throw new Error('la lista de OTST no tiene OTST o Técnico (¿cambió la intranet?)');
    const filas = t.tBodies.length ? [...t.tBodies].flatMap((b) => [...b.rows]) : [...t.rows].slice(1);
    return filas.map((r) => {
      const tx = (k) => (i[k] >= 0 && r.cells[i[k]] ? limpio(r.cells[i[k]].textContent) : '');
      const otst = tx('otst');
      if (!/^\d+$/.test(otst)) return null;
      const f = parsear(tx('creacion'));
      const sem = i.estado >= 0 && r.cells[i.estado] ? r.cells[i.estado].querySelector('[class*="semaforo_"]') : null;
      return {
        otst, cliente: tx('cliente'), tecnico: tx('tecnico'), creacion: f ? clave(f) : null,
        garantia: /^s[ií]/i.test(tx('garantia')),
        semaforo: sem ? ((sem.className.match(/semaforo_(\w+)/) || [])[1] || '') : '',
      };
    }).filter(Boolean);
  }

  function ultimaPagina(doc) {
    const hrefs = [...doc.querySelectorAll('.pager a')].map((a) => a.getAttribute('href') || '');
    return hrefs.reduce((m, h) => Math.max(m, +((h.match(/[?&]page=(\d+)/) || [])[1] || 0)), 0);
  }

  const aDoc = async (r) => new DOMParser().parseFromString(await r.text(), 'text/html');

  // Un corte de red momentáneo («Failed to fetch») se reintenta una vez. Si la
  // pestaña cambió de página, el script se detiene igual y reintenta otra pestaña.
  async function pedirIntranet(url, opciones = {}) {
    const o = { credentials: 'same-origin', ...opciones };
    try { return await fetch(url, o); } catch (e) {
      await espera(2000);
      return fetch(url, o);
    }
  }

  async function formularioStecnico() {
    const doc = await aDoc(await pedirIntranet('/stecnico'));
    const f = doc.getElementById('stecnico-list') || [...doc.forms].find((x) => /stecnico_list/.test(x.innerHTML));
    if (!f) throw new Error('no se encontró el filtro de la lista de OTST (¿se cerró la sesión de la intranet?)');
    const valores = new URLSearchParams(new FormData(f));
    valores.set('op', 'Filtrar');
    const tecnicos = {};
    const sel = f.querySelector('[name="stecnico_list_tecnico_id_usuario"]');
    if (sel) [...sel.options].forEach((o) => { if (o.value !== 'all') tecnicos[norm(o.textContent)] = o.value; });
    return { valores, tecnicos };
  }

  const postStecnico = async (params) =>
    aDoc(await pedirIntranet('/stecnico', { method: 'POST', body: params }));

  // Campos del filtro (sin form_build_id ni token, que cambian en cada página)
  const camposFiltro = (v) => [...v].filter(([k]) => k.startsWith('stecnico_list_'));
  // ¿El filtro actual es el que deja una lectura de Diagnósticos a medias?
  const esFiltroDeLectura = (v) => ['100', '150'].includes(v.get('stecnico_list_estado')) && !v.get('stecnico_list_searchtext');

  // Lee todas las páginas de un filtro. total = lo que declara la lista (páginas × tamaño)
  async function leerFiltro(valores, estado, tecnico = 'all') {
    const p = new URLSearchParams(valores);
    p.set('stecnico_list_estado', estado);
    p.set('stecnico_list_tecnico_id_usuario', tecnico);
    p.set('stecnico_list_searchtext', '');
    const doc = await postStecnico(p);
    if (doc.querySelector('#edit-stecnico-list-estado') && doc.querySelector('#edit-stecnico-list-estado').value !== estado) {
      throw new Error('la intranet no aplicó el filtro de estado');
    }
    const primera = leerListaStecnico(doc);
    const ultima = ultimaPagina(doc);
    let filas = primera;
    let enUltima = primera.length;
    for (let pg = 1; pg <= ultima; pg++) {
      const pag = leerListaStecnico(await aDoc(await pedirIntranet(`/stecnico?page=${pg}`)));
      filas = filas.concat(pag);
      enUltima = pag.length;
    }
    return { filas, total: ultima ? ultima * primera.length + enUltima : primera.length };
  }

  // { filas: [... con estado], completa, vacia, resumen }
  async function leerColaDiagnostico() {
    const { valores, tecnicos } = await formularioStecnico();
    // Si una lectura anterior se cortó con la lista filtrada en Diagnóstico, el
    // filtro «original» de la persona es el que se guardó entonces
    const pendiente = GM_getValue(G.diagFiltro, null);
    if (Array.isArray(pendiente) && esFiltroDeLectura(valores)) pendiente.forEach(([k, x]) => valores.set(k, x));
    GM_setValue(G.diagFiltro, camposFiltro(valores));
    const filas = [];
    let completa = true;
    const resumen = {};
    try {
      for (const [codigo, estado] of ESTADOS_DIAG) {
        const r = await leerFiltro(valores, codigo);
        const vistas = new Map(r.filas.map((f) => [f.otst, f]));
        if (vistas.size < r.total) {
          // Faltan OTST por la paginación: por técnico las listas son cortas y salen completas
          const ids = [...new Set(r.filas.map((f) => tecnicos[norm(f.tecnico)]).filter(Boolean))];
          for (const id of ids) {
            const rt = await leerFiltro(valores, codigo, id);
            rt.filas.forEach((f) => vistas.set(f.otst, f));
          }
        }
        if (vistas.size < r.total) completa = false;
        resumen[estado] = vistas.size;
        vistas.forEach((f) => filas.push({ ...f, estado }));
      }
    } finally {
      // El filtro de la lista vuelve a quedar como lo tenía la persona
      try {
        await postStecnico(valores);
        GM_setValue(G.diagFiltro, null);
      } catch (e) { /* queda guardado: lo restaura la próxima lectura */ }
    }
    return { filas, completa, vacia: !filas.length, resumen };
  }

  const guardarDiagEstado = (e) => { GM_setValue(G.diagEstado, { ...e, ts: Date.now() }); pintar(); };
  // La próxima vuelta (de esta u otra pestaña) en DIAG_REINTENTO_MS, no en 10 min
  const reintentarDiagPronto = () => GM_setValue(G.diagUltima, Date.now() - DIAG_CADA_MS + DIAG_REINTENTO_MS);

  // La lectura hace ~10 peticiones seguidas (~15 s) desde la pestaña en uso: si
  // la persona cambia de página a mitad, el navegador las corta («Failed to fetch»).
  let leyendoDiag = false;
  window.addEventListener('pagehide', () => {
    if (!leyendoDiag) return;
    GM_setValue(G.diagBloqueo, 0);
    reintentarDiagPronto();
  });

  async function quizasLeerDiagnosticos(forzar = false, forzarEnvio = false) {
    if (!GM_getValue(G.token, '')) return;
    const ahora = Date.now();
    if (!forzar && ahora - GM_getValue(G.diagUltima, 0) < DIAG_CADA_MS) return;
    if (ahora - GM_getValue(G.diagBloqueo, 0) < DIAG_BLOQUEO_MS) return;
    GM_setValue(G.diagBloqueo, ahora);
    GM_setValue(G.diagUltima, ahora);
    leyendoDiag = true;
    try {
      const { filas, completa, vacia, resumen } = await leerColaDiagnostico();
      let r;
      try {
        r = await enviar({ accion: 'cola', filas, completa, vacia, forzar: forzarEnvio, version: VERSION }, ENDPOINT_DIAG);
      } catch (e) {
        if (e.rechazada) {
          guardarDiagEstado({ ok: false, texto: `Diagnóstico: lectura rechazada (${e.message}). Si es correcto, usa «Diagnósticos: forzar envío».` });
          return;
        }
        throw e;
      }
      guardarDiagEstado({
        ok: true,
        texto: `Diagnóstico: ${resumen.diagnostico || 0} en cola · ${resumen.moroso || 0} morosos`
          + (completa ? ` (+${r.entraron} / −${r.salieron})` : ' · lectura parcial (faltaron OTST de la paginación)'),
      });
      setTimeout(() => quizasLeerFichasDiag(true), 3000);
    } catch (e) {
      const corte = e instanceof TypeError; // fetch cortado: cambio de página o red
      if (corte) reintentarDiagPronto();
      guardarDiagEstado({
        ok: false,
        texto: corte ? 'Diagnóstico: la lectura se cortó (¿cambiaste de página?) · se reintenta en 2 min'
          : `Diagnóstico: ${e.message}`,
      });
    } finally {
      leyendoDiag = false;
      GM_setValue(G.diagBloqueo, 0);
    }
  }

  // { otst, tecnico_responsable, equipos: [{ codigo, descripcion, serie }], acciones: [{ fecha, tipo, usuario }] }
  function leerFichaDiag(doc, otst) {
    const titulo = `${doc.title} ${doc.querySelector('h1') ? doc.querySelector('h1').textContent : ''}`;
    if (!new RegExp(`OTST\\s*${otst}\\b`).test(titulo)) throw new Error('no se encontró la OTST (¿se cerró la sesión de la intranet?)');
    const cabecera = (t) => [...((t.tHead && t.tHead.rows[0]) || t.rows[0] || { cells: [] }).cells].map((c) => norm(c.textContent));
    const cuerpo = (t) => (t.tBodies.length ? [...t.tBodies].flatMap((b) => [...b.rows]) : [...t.rows].slice(1));

    const tEq = [...doc.querySelectorAll('table')].find((t) => /^codigo$|^código$/.test(cabecera(t)[0] || ''));
    let equipos = [];
    if (tEq) {
      const cab = cabecera(tEq);
      const i = { codigo: 0, descripcion: cab.findIndex((x) => /^descrip/.test(x)), serie: cab.findIndex((x) => /^serie/.test(x)) };
      equipos = cuerpo(tEq).map((r) => {
        const tx = (k) => (i[k] >= 0 && r.cells[i[k]] ? limpio(r.cells[i[k]].textContent) : '');
        return { codigo: tx('codigo'), descripcion: tx('descripcion'), serie: tx('serie') };
      }).filter((e) => e.codigo);
    }

    const filaTec = [...doc.querySelectorAll('tr')].find((r) => r.cells[0] && /t[eé]cnico responsable/i.test(r.cells[0].textContent));
    const tecnico_responsable = filaTec && filaTec.cells[1] ? limpio(filaTec.cells[1].textContent) : '';

    const tAcc = doc.querySelector('table.advance_table_otst')
      || [...doc.querySelectorAll('table')].find((t) => { const c = cabecera(t); return c.includes('acción') && c.some((x) => /^informaci/.test(x)); });
    if (!tAcc) throw new Error('la ficha no tiene «Acciones sobre la Orden de Trabajo» (¿cambió la intranet?)');
    const cab = cabecera(tAcc);
    const ia = { fecha: cab.findIndex((x) => /^fecha/.test(x)), tipo: cab.findIndex((x) => /^acci/.test(x)), usuario: cab.findIndex((x) => /^usuario/.test(x)) };
    const acciones = cuerpo(tAcc).map((r) => {
      const tx = (k) => (ia[k] >= 0 && r.cells[ia[k]] ? limpio(r.cells[ia[k]].textContent) : '');
      return { fecha: fechaHoraIso(tx('fecha')), tipo: tx('tipo'), usuario: tx('usuario') };
    }).filter((a) => a.fecha || a.tipo);
    return { otst, tecnico_responsable, equipos, acciones };
  }

  const enviarFichas = (lecturas) => enviar({ accion: 'fichas', lecturas }, ENDPOINT_DIAG);

  async function quizasLeerFichasDiag(forzar = false) {
    if (!GM_getValue(G.token, '')) return;
    const ahora = Date.now();
    if (!forzar && ahora - GM_getValue(G.fichasUltima, 0) < DIAG_CADA_MS) return;
    if (ahora - GM_getValue(G.fichasBloqueo, 0) < SGV_BLOQUEO_MS) return;
    GM_setValue(G.fichasBloqueo, ahora);
    GM_setValue(G.fichasUltima, ahora);
    try {
      const { otsts } = await enviar({ accion: 'fichas_pendientes', limite: FICHAS_POR_VUELTA }, ENDPOINT_DIAG);
      const ids = (otsts || []).map(String).filter((o) => /^\d+$/.test(o));
      if (!ids.length) { guardarFichasEstado({ ok: true, texto: 'Fichas de diagnóstico al día' }); return; }
      const lecturas = [];
      let fallo = '';
      for (const o of ids) {
        try {
          const doc = await aDoc(await fetch(`/stecnico/item/${o}`, { credentials: 'same-origin' }));
          lecturas.push(leerFichaDiag(doc, o));
        } catch (e) {
          fallo = `OTST ${o}: ${e.message}`;
          if (/sesión/.test(e.message)) break;
        }
        await espera(SGV_PAUSA_MS);
      }
      if (lecturas.length) await enviarFichas(lecturas);
      guardarFichasEstado({ ok: !!lecturas.length || !fallo, texto: `Fichas: ${lecturas.length} de ${ids.length} leídas${fallo ? ` · ⚠ ${fallo}` : ''}` });
    } catch (e) {
      guardarFichasEstado({ ok: false, texto: `Fichas: ${e.message}` });
    } finally {
      GM_setValue(G.fichasBloqueo, 0);
    }
  }
  const guardarFichasEstado = (e) => { GM_setValue(G.fichasEstado, { ...e, ts: Date.now() }); pintar(); };

  // ═════════════════════════════════════════════
  // Registro de llamadas (bitácora)
  // Al dar Continuar la llamada se guarda en Tampermonkey y se envía cuando carga
  // la página siguiente: si esa página es otra vez el formulario con un error de
  // la intranet, se descarta (la llamada no se guardó allá). Lo que no se pueda
  // enviar se reintenta cada minuto en cualquier pestaña de la intranet.
  // ═════════════════════════════════════════════
  const leerPendientes = () => { const p = GM_getValue(G.pendientes, []); return Array.isArray(p) ? p : []; };

  function encolarLlamada(l) {
    const p = leerPendientes().filter((x) => x.id !== l.id);
    p.push({ ...l, encolada: Date.now() });
    GM_setValue(G.pendientes, p.slice(-200));
  }

  function hayErrorDeFormulario() {
    return [...document.querySelectorAll('.messages.error, .messages--error, .alert-danger, .error-message')]
      .some((e) => limpio(e.textContent).length > 0);
  }

  let enviandoPendientes = false;
  async function enviarPendientes() {
    if (enviandoPendientes || !GM_getValue(G.token, '')) return;
    enviandoPendientes = true;
    try {
      for (const l of leerPendientes()) {
        if (Date.now() - l.encolada < 3000) continue;
        try {
          const { encolada, ...llamada } = l; // eslint-disable-line no-unused-vars
          await enviar({ accion: 'llamada', llamada });
          GM_setValue(G.pendientes, leerPendientes().filter((x) => x.id !== l.id));
        } catch (e) {
          // Rechazo definitivo (datos inválidos) o más de 7 días sin poder enviarla: se descarta
          if (e.definitivo || Date.now() - l.encolada > 7 * 864e5) {
            GM_setValue(G.pendientes, leerPendientes().filter((x) => x.id !== l.id));
          }
          if (!e.definitivo) break; // sin conexión o token sin acceso: se intenta más tarde
        }
      }
    } finally {
      enviandoPendientes = false;
    }
  }

  // Al volver al mismo formulario con un error de la intranet, la llamada no se guardó:
  // se descarta lo encolado para esta OTST en los últimos 2 minutos.
  function descartarSiFallo() {
    if (!ES_LLAMADA || !hayErrorDeFormulario()) return;
    const otst = otstActual();
    GM_setValue(G.pendientes, leerPendientes().filter((x) => !(x.otst === otst && Date.now() - x.encolada < 2 * 60000)));
  }

  // Aviso flotante de la llamada agrupada en curso (en cualquier página de la intranet)
  function pintarAvisoGrupo() {
    const g = GM_getValue(G.grupo, null);
    const viejo = !g || Date.now() - g.ts > 12 * 3600e3;
    const faltan = viejo ? [] : (g.faltan || []).filter((o) => o !== (ES_LLAMADA ? otstActual() : ''));
    let el = document.getElementById('hll-grupo');
    if (!faltan.length) { if (el) el.remove(); if (viejo && g) GM_setValue(G.grupo, null); return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'hll-grupo';
      el.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:2147483000;padding:9px 12px;border-radius:10px;'
        + 'font:12.5px Arial,sans-serif;background:#f8f4ff;color:#4a2a85;border:1px solid #c9b8ea;border-left:4px solid #6b3fb5;'
        + 'box-shadow:0 2px 10px rgba(0,0,0,.15);max-width:420px';
      document.body.appendChild(el);
    }
    el.innerHTML = '';
    const b = document.createElement('b'); b.textContent = `🔗 Llamada agrupada${g.cliente ? ' — ' + g.cliente : ''}: `;
    el.append(b, `faltan ${faltan.length} por registrar: `);
    faltan.forEach((o, i) => {
      const a = document.createElement('a'); a.href = `/stecnico/item/${o}/diagnosiscall`; a.textContent = o; a.style.fontWeight = '700';
      el.append(i ? ', ' : '', a);
    });
    const x = document.createElement('a'); x.href = '#'; x.textContent = ' ✕'; x.title = 'Ocultar (no vuelve a aparecer para este grupo)';
    x.style.cssText = 'color:#8a97a6;text-decoration:none;margin-left:6px';
    x.addEventListener('click', (e) => { e.preventDefault(); GM_setValue(G.grupo, null); el.remove(); });
    el.append(x);
  }

  // ═════════════════════════════════════════════
  // Formulario "Llamada de Seguimiento Diagnóstico" (/stecnico/item/N/diagnosiscall)
  // ═════════════════════════════════════════════
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const DIAS = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
  const ESTADO_LLAMADA = /llamada seguimiento diagn/i;
  const RE_ENCABEZADO = /Orden relacionada con las? OTST\s*([\d\s,y.]+?)\s*\.?\s*Se deja (?:el )?seguimiento en (?:la )?(?:OTST\s*)?(\d+)\.?/i;
  const otstActual = () => (location.pathname.match(/item\/(\d+)/) || [])[1] || '';
  const ordenar = (l) => [...new Set(l.map(String))].sort((a, b) => +a - +b);
  const textoEncabezado = (otsts, seg) => `Orden relacionada con la OTST ${otsts.join(', ')}. Se deja seguimiento en ${seg}`;

  function leerEncabezado(texto) {
    const m = (texto || '').match(RE_ENCABEZADO);
    if (!m) return null;
    return { otsts: ordenar((m[1].match(/\d{3,}/g) || []).concat(m[2])), seguimiento: m[2] };
  }

  function disparar(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function selectAccion() {
    for (const s of document.querySelectorAll('select')) {
      if ([...s.options].some((o) => /contactar nuevamente/i.test(o.text))) return s;
    }
    return null;
  }
  const opcion = (select, re) => [...select.options].find((o) => re.test(o.text)) || null;
  const esEfectivo = (select) => /contacto con el cliente fue efectivo/i.test(select.options[select.selectedIndex]?.text || '');

  // Primer <input> de texto que aparece DESPUÉS de una etiqueta con ese texto
  function inputTrasEtiqueta(texto) {
    const t = norm(texto);
    const etiquetas = [...document.querySelectorAll('label, b, strong, span, div, td, th')].filter(
      (el) => el.children.length <= 2 && norm(el.textContent).replace(/[:*\s]+$/, '').startsWith(t) && norm(el.textContent).length < t.length + 8
    );
    for (const et of etiquetas) {
      for (const inp of document.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio])')) {
        if (et.compareDocumentPosition(inp) & Node.DOCUMENT_POSITION_FOLLOWING) return inp;
      }
    }
    return null;
  }

  function botonContinuar() {
    for (const b of document.querySelectorAll('button, input[type=submit], input[type=button], a.button')) {
      if (/^continuar$/i.test((b.value || b.textContent || '').trim())) return b;
    }
    return null;
  }

  const areaObservacion = (select) => (select.form || document).querySelector('textarea');

  function elegirAccion(select, efectivo) {
    const op = opcion(select, efectivo ? /contacto con el cliente fue efectivo/i : /contactar nuevamente/i);
    if (!op || select.value === op.value) return;
    select.value = op.value;
    try { const $ = window.jQuery; if ($) $(select).trigger('change'); } catch (e) { /* no crítico */ }
    disparar(select);
  }

  function estilos() {
    if (document.getElementById('hll-ls-styles')) return;
    const s = document.createElement('style');
    s.id = 'hll-ls-styles';
    s.textContent = `
      #ui-datepicker-div { display: none !important; }
      #hll-fila { display: flex; align-items: flex-start; gap: 18px; }
      #hll-fila > .hll-bloque { flex: 1 1 auto; min-width: 0; }
      #hll-fila > #hll-cal { flex: 0 0 296px; }
      #hll-fila textarea { min-height: 190px; box-sizing: border-box; }
      #hll-cal { margin: 0 0 14px; padding: 8px 10px; width: 296px; box-sizing: border-box; background: #fff;
        border: 1px solid #cfd8e3; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,40,90,.12); font-family: Arial, sans-serif; }
      #hll-cal .c-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px; }
      #hll-cal .c-titulo { font-weight: 700; color: #0b3d78; font-size: 13px; }
      #hll-cal .c-nav { border: 0; background: #eef3f9; color: #0b3d78; width: 22px; height: 22px; border-radius: 50%; cursor: pointer; font-size: 13px; line-height: 1; }
      #hll-cal .c-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
      #hll-cal .c-dow { text-align: center; font-size: 10px; font-weight: 700; color: #6b7a8c; padding: 1px 0; }
      #hll-cal .c-dia { border: 0; background: #f6f8fb; border-radius: 6px; height: 19px; line-height: 1; padding: 0; font-size: 11px; color: #1f2d3d; cursor: pointer; }
      #hll-cal .c-dia:hover { background: #d8e6f5; }
      #hll-cal .c-dia.finde { color: #a5b0bd; background: #fafbfc; }
      #hll-cal .c-dia.festivo { color: #c0392b; background: #fafbfc; text-decoration: line-through; }
      #hll-cal .c-dia.libre { background: #dceafa; }
      #hll-cal .c-dia.sug { background: #e3f4e8; color: #1e6b3a; font-weight: 700; }
      #hll-cal .c-dia.tope { background: #fff1c2; color: #8a6100; }
      #hll-cal .c-dia.pasado-tope { background: #f8d0cc; color: #8c1d12; font-weight: 700; }
      #hll-cal .c-dia.hoy { outline: 2px solid #f0c040; outline-offset: -2px; }
      #hll-cal .c-dia.pasado { opacity: .35; cursor: not-allowed; background: #f6f8fb; color: #1f2d3d; }
      #hll-cal .c-dia.sel { background: #0b6fd6; color: #fff; font-weight: 700; }
      #hll-cal .c-vacio { visibility: hidden; }
      #hll-cal .c-atajos { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 6px; }
      #hll-cal .c-atajo { border: 1px solid #b7cbe3; background: #fff; color: #0b3d78; border-radius: 12px; padding: 2px 6px; font-size: 10.5px; cursor: pointer; white-space: nowrap; }
      #hll-cal .c-atajo.sug { background: #e3f4e8; border-color: #8fc9a1; color: #1e6b3a; font-weight: 700; }
      #hll-cal .c-atajo.ase { background: #f3edff; border-color: #b9a2e6; color: #4a2a85; font-weight: 700; }
      #hll-cal .c-asesor { font-size: 11px; color: #4a2a85; margin-top: 6px; line-height: 1.35; font-weight: 700; }
      #hll-sgv { border: 1px solid #c8d6e8; border-left: 4px solid #0b6fd6; background: #f3f8fd; color: #0b3d78; }
      #hll-cal .c-resumen { font-size: 11px; color: #6b7a8c; margin-top: 6px; line-height: 1.35; }
      #hll-cal .c-resumen.alerta { color: #c0392b; font-weight: 700; }
      #hll-msgs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 2px 0 8px; font-family: Arial, sans-serif; }
      #hll-msgs .m-tit { font-size: 12px; color: #6b7a8c; margin-right: 2px; }
      #hll-msgs .m-chip { display: inline-flex; align-items: center; border: 1px solid #b7cbe3; background: #f3f8fd; border-radius: 14px; overflow: hidden; }
      #hll-msgs .m-chip.equipo { border-color: #8fc9a1; background: #eef8f1; }
      #hll-msgs .m-chip button { border: 0; background: transparent; cursor: pointer; font-size: 12px; color: #0b3d78; padding: 5px 10px; max-width: 360px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      #hll-msgs .m-chip .m-x { padding: 5px 8px 5px 4px; color: #8a97a6; }
      #hll-msgs .m-guardar { border: 1px dashed #8fb0d6; background: #fff; color: #0b3d78; border-radius: 14px; padding: 5px 10px; font-size: 12px; cursor: pointer; }
      #hll-res { margin: 4px 0 10px; padding: 9px 12px; border: 1px solid #c8d6e8; border-left: 4px solid #0b6fd6; border-radius: 8px; background: #f7faff; font-family: Arial, sans-serif; font-size: 13px; color: #1f2d3d; }
      #hll-res.falta { border-color: #f1b8b0; border-left-color: #c0392b; background: #fff8f6; }
      #hll-res .r-tit { font-weight: 700; color: #0b3d78; margin-bottom: 6px; }
      #hll-res .r-tit small { font-weight: 400; color: #6b7a8c; }
      #hll-res .r-btns { display: flex; flex-wrap: wrap; gap: 6px; }
      #hll-res .r-btn { border: 1px solid #b7cbe3; background: #fff; color: #0b3d78; border-radius: 14px; padding: 5px 12px; font-size: 12.5px; cursor: pointer; }
      #hll-res .r-btn:hover { background: #eef3f9; }
      #hll-res .r-btn.sel { background: #0b6fd6; border-color: #0b6fd6; color: #fff; font-weight: 700; }
      #hll-res .r-btn.sin.sel { background: #c56a00; border-color: #c56a00; }
      #hll-res .r-nota { margin-top: 6px; font-size: 11.5px; color: #6b7a8c; }
      #hll-res .r-racha { margin-top: 7px; font-size: 12.5px; color: #7a5a00; }
      #hll-res .r-racha.amarillo { color: #8a6100; font-weight: 700; }
      #hll-res .r-racha.rojo { color: #c0392b; font-weight: 700; }
      #hll-res .r-op { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 7px; font-size: 12.5px; font-weight: 400; cursor: pointer; }
      #hll-res .r-op input[type=checkbox] { margin: 0; width: auto; }
      #hll-caso { margin-top: 10px; padding-top: 9px; border-top: 1px dashed #c8d6e8; }
      #hll-caso input[type=date], #hll-caso input[type=text] { border: 1px solid #b7cbe3; border-radius: 6px; padding: 5px 8px; font-size: 12.5px; max-width: 100%; box-sizing: border-box; }
      #hll-caso input[type=text] { width: 420px; }
      #hll-res .r-falta { margin-top: 6px; color: #c0392b; font-weight: 700; }
      #hll-res .r-falta:empty { display: none; }
      #hll-cal .c-atajo.rei { background: #fff4e5; border-color: #f0b46a; color: #8a4b00; font-weight: 700; }
      #hll-cal .c-reintento { font-size: 11px; color: #8a4b00; margin-top: 6px; line-height: 1.35; font-weight: 700; }
      .hll-aviso { margin: 4px 0 10px; padding: 8px 12px; border-radius: 8px; font-family: Arial, sans-serif; font-size: 13px; }
      .hll-aviso small { color: #6b7a8c; }
      #hll-prio { border: 1px solid #f1b8b0; border-left: 4px solid #c0392b; background: #fff8f6; color: #a52a1a; }
      #hll-tomada { border: 1px solid #f0d58a; border-left: 4px solid #d69e00; background: #fffaeb; color: #7a5a00; }
      #hll-grupo-form { margin: 4px 0 10px; padding: 9px 12px; border: 1px solid #c9b8ea; border-left: 4px solid #6b3fb5; border-radius: 8px; background: #f8f4ff; font-family: Arial, sans-serif; font-size: 12.5px; color: #1f2d3d; }
      #hll-grupo-form .g-tit { font-weight: 700; color: #4a2a85; margin-bottom: 5px; }
      #hll-grupo-form .g-estado { margin-bottom: 6px; }
      #hll-grupo-form .g-otsts { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-bottom: 7px; }
      #hll-grupo-form label { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; white-space: nowrap; }
      #hll-grupo-form label small { color: #6b7a8c; }
      #hll-grupo-form label.g-seg { font-weight: 700; color: #4a2a85; }
      #hll-grupo-form .g-acciones { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
      #hll-grupo-form button { border: 1px solid #6b3fb5; background: #6b3fb5; color: #fff; border-radius: 14px; padding: 4px 12px; font-size: 12px; cursor: pointer; font-weight: 700; }
      #hll-grupo-form .g-nota { color: #6b7a8c; font-size: 11.5px; }
      #hll-grupo-form .g-ok { color: #2f855a; font-weight: 700; }
      #hll-grupo-form .g-gar { background: #fff1c2; color: #8a6100; border-radius: 8px; padding: 0 6px; font-size: 11px; }
      #hll-overlay { position: fixed; inset: 0; background: rgba(15,25,40,.55); z-index: 2147483000; display: flex; align-items: center; justify-content: center; }
      #hll-modal { background: #fff; border-radius: 12px; padding: 24px 26px; max-width: 460px; width: calc(100% - 32px); box-shadow: 0 10px 40px rgba(0,0,0,.35); font-family: Arial, sans-serif; }
      #hll-modal h3 { margin: 0 0 10px; font-size: 18px; color: #0b3d78; }
      #hll-modal p { margin: 0 0 18px; font-size: 15px; color: #1f2d3d; line-height: 1.45; }
      #hll-modal ul { list-style: none; margin: 0 0 16px; padding: 0; font-size: 14px; }
      #hll-modal ul li { padding: 6px 0; border-bottom: 1px solid #eef2f7; }
      #hll-modal ul li .e { float: right; font-size: 12.5px; color: #6b7a8c; }
      #hll-modal ul li .e.ok { color: #2f855a; font-weight: 700; }
      #hll-modal ul li .e.mal { color: #c0392b; font-weight: 700; float: none; display: block; }
      #hll-modal .btns { display: flex; justify-content: flex-end; gap: 10px; }
      #hll-modal button { border-radius: 8px; padding: 9px 16px; font-size: 14px; cursor: pointer; border: 1px solid #b7cbe3; background: #fff; color: #0b3d78; }
      #hll-modal button.ok { background: #0b6fd6; border-color: #0b6fd6; color: #fff; font-weight: 700; }
    `;
    document.head.appendChild(s);
  }

  // ── Contexto desde la app (cola, carga, prioritaria, reserva, mensajes, grupo) ──
  let ctx = null;          // respuesta de 'contexto' (null si no hay token o falló)
  let plan = null;         // { carga, cupoEq, sugerida }

  // Seguimientos del equipo por día hábil, desde mañana: lo programado de verdad,
  // sin redistribuir (mismo cálculo que la gráfica de la app, planificar() en
  // src/modules/llamadas/agenda/plan.ts). Hoy y lo vencido no cuentan (nunca se
  // reprograma para el mismo día); lo agendado en fin de semana o festivo cuenta
  // en el siguiente día hábil.
  // Sugerida = primer día hábil desde mañana por debajo del tope del equipo.
  function calcularCarga(c) {
    const ahora = new Date();
    const hoyK = clave(ahora);
    const cupoEq = Math.max(1, (c.config && c.config.cupo_seguimiento_equipo) || 10);
    const carga = {};
    c.cola.forEach((f) => {
      if (f.salio_en || !f.proximo_contacto || f.proximo_contacto <= hoyK) return;
      const d = deClave(f.proximo_contacto);
      const k = clave(esHabil(d) ? d : sigHabil(d));
      carga[k] = (carga[k] || 0) + 1;
    });
    let s = sigHabil(ahora);
    for (let i = 0; i < 250 && (carga[clave(s)] || 0) >= cupoEq; i++) s = sigHabil(s);
    return { carga, cupoEq, sugerida: s };
  }
  const cargaDe = (f) => (plan ? plan.carga[clave(f)] || 0 : 0);

  // Cotización en SGV de esta OTST (leída de su página; si falla, la que tiene la app)
  let sgvRes = null;
  // Seguimiento del asesor desde mañana: manda sobre la sugerida del equipo
  function fechaAsesor() {
    if (!sgvRes || sgvRes.cerrada || !sgvRes.prox_asesor) return null;
    const f = deClave(sgvRes.prox_asesor);
    return f > d0(new Date()) ? ajustarHabil(f) : null;
  }
  // Si no contestó, manda el reintento (siguiente día hábil); luego el asesor, luego el equipo
  const fuenteSugerida = () => (fechaReintento() ? 'reintento' : fechaAsesor() ? 'asesor' : plan ? 'equipo' : 'local');
  const fechaSugerida = () => fechaReintento() || fechaAsesor() || (plan ? plan.sugerida : sumarHabiles(new Date(), 2));

  // ── Calendario propio, al lado del cuadro de Observación ──
  const cal = { vista: null, input: null };

  function actualizarInput(input, fecha) {
    input.dataset.hllSugerida = 'usuario'; // elegida a mano: ninguna sugerida la vuelve a cambiar
    input.value = formatear(fecha);
    disparar(input);
    try {
      const $ = window.jQuery;
      if ($ && $.fn && $.fn.datepicker && $(input).data('datepicker')) $(input).datepicker('setDate', input.value);
    } catch (e) { /* no crítico */ }
    dibujarCalendario();
  }

  function dibujarCalendario() {
    const el = document.getElementById('hll-cal');
    if (!el || !cal.input) return;
    const input = cal.input;
    const sel = parsear(input.value);
    const hoy = d0(new Date());
    if (!cal.vista) cal.vista = new Date((sel || hoy).getFullYear(), (sel || hoy).getMonth(), 1);
    const v = cal.vista;
    el.innerHTML = '';
    const mk = (txt, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = txt; b.addEventListener('click', fn); return b; };
    const head = document.createElement('div'); head.className = 'c-head';
    const titulo = document.createElement('span'); titulo.className = 'c-titulo'; titulo.textContent = `${MESES[v.getMonth()]} ${v.getFullYear()}`;
    head.append(
      mk('‹', () => { cal.vista = new Date(v.getFullYear(), v.getMonth() - 1, 1); dibujarCalendario(); }, 'c-nav'),
      titulo,
      mk('›', () => { cal.vista = new Date(v.getFullYear(), v.getMonth() + 1, 1); dibujarCalendario(); }, 'c-nav'));
    el.appendChild(head);

    const grid = document.createElement('div'); grid.className = 'c-grid';
    DIAS.forEach((d) => { const e = document.createElement('div'); e.className = 'c-dow'; e.textContent = d; grid.appendChild(e); });
    const offset = (new Date(v.getFullYear(), v.getMonth(), 1).getDay() + 6) % 7;
    for (let i = 0; i < offset; i++) { const e = document.createElement('span'); e.className = 'c-vacio'; grid.appendChild(e); }
    const total = new Date(v.getFullYear(), v.getMonth() + 1, 0).getDate();
    for (let d = 1; d <= total; d++) {
      const f = new Date(v.getFullYear(), v.getMonth(), d);
      const b = document.createElement('button'); b.type = 'button';
      let carga = '';
      if (esFestivo(f) && !esFinDeSemana(f)) { carga = ' festivo'; b.title = 'Festivo'; }
      else if (plan && f > hoy && esHabil(f)) {
        // Mismos colores que la app: azul con espacio, verde sugerida, amarillo en el tope, rojo pasado del tope
        const n = cargaDe(f);
        const sug = mismoDia(f, plan.sugerida);
        carga = n > plan.cupoEq ? ' pasado-tope' : n === plan.cupoEq ? ' tope' : sug ? ' sug' : n > 0 ? ' libre' : '';
        b.title = `${n}/${plan.cupoEq} seguimientos programados (equipo)`
          + (n > plan.cupoEq ? ` · ${n - plan.cupoEq} por encima del tope` : n === plan.cupoEq ? ' · en el tope' : ` · caben ${plan.cupoEq - n} más`)
          + (sug ? ' · fecha sugerida' : '');
      }
      b.className = 'c-dia' + (esFinDeSemana(f) ? ' finde' : '') + carga + (mismoDia(f, hoy) ? ' hoy' : '') + (f < hoy ? ' pasado' : '') + (mismoDia(f, sel) ? ' sel' : '');
      b.textContent = d;
      if (f >= hoy) b.addEventListener('click', () => actualizarInput(input, f));
      grid.appendChild(b);
    }
    el.appendChild(grid);

    const atajos = document.createElement('div'); atajos.className = 'c-atajos';
    const lista = [['Mañana', () => sumarHabiles(hoy, 1)], ['2 días háb.', () => sumarHabiles(hoy, 2)],
      ['1 semana', () => { const r = new Date(hoy); r.setDate(r.getDate() + 7); return ajustarHabil(r); }],
      ['2 semanas', () => { const r = new Date(hoy); r.setDate(r.getDate() + 14); return ajustarHabil(r); }]];
    if (plan) { const s = plan.sugerida; lista.unshift([`Sugerida ${pad(s.getDate())}/${pad(s.getMonth() + 1)}`, () => s, 'sug']); }
    const ase = fechaAsesor();
    if (ase) lista.unshift([`Asesor ${pad(ase.getDate())}/${pad(ase.getMonth() + 1)}`, () => ase, 'ase']);
    const rei = fechaReintento();
    if (rei) lista.unshift([`Reintento ${pad(rei.getDate())}/${pad(rei.getMonth() + 1)}`, () => rei, 'rei']);
    lista.forEach(([txt, fn, cls]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'c-atajo' + (cls ? ' ' + cls : ''); b.textContent = txt;
      if (cls === 'sug') b.title = 'Primer día hábil desde mañana por debajo del tope de seguimientos del equipo';
      if (cls === 'ase') b.title = `Prox. Seguimiento que dejó ${sgvRes.prox_usuario || 'el asesor'} en SGV`;
      if (cls === 'rei') b.title = resultado === 'mensaje' ? 'Si a los 2 días hábiles no ha respondido el mensaje, toca llamar' : 'No contestó: siguiente día hábil, en otra franja del día';
      b.addEventListener('click', () => { const f = fn(); cal.vista = new Date(f.getFullYear(), f.getMonth(), 1); actualizarInput(input, f); });
      atajos.appendChild(b);
    });
    el.appendChild(atajos);

    const res = document.createElement('div'); res.className = 'c-resumen';
    if (rei) {
      const a = document.createElement('div'); a.className = 'c-reintento';
      a.textContent = `📵 No contestó: reintenta el ${formatear(rei)}, ${franjaReintento()}.`;
      el.appendChild(a);
    }
    if (ase) {
      const a = document.createElement('div'); a.className = 'c-asesor';
      a.textContent = `📅 ${sgvRes.prox_usuario || 'El asesor'} tiene seguimiento en SGV el ${formatear(ase)}.`;
      el.appendChild(a);
    }
    if (!sel) res.textContent = 'Elige una fecha';
    else if (!esHabil(sel)) { res.className += ' alerta'; res.textContent = `⚠ ${formatear(sel)} no es día hábil${esFestivo(sel) ? ' (festivo)' : ''}.`; }
    else if (plan && cargaDe(sel) >= plan.cupoEq) {
      res.className += ' alerta';
      res.textContent = `⚠ El ${formatear(sel)} ya tiene ${cargaDe(sel)}/${plan.cupoEq} seguimientos`
        + `${cargaDe(sel) > plan.cupoEq ? ' (pasado del tope)' : ' (en el tope)'}. Sugerida: ${formatear(plan.sugerida)}.`;
    } else if (plan) res.textContent = `${formatear(sel)}: ${cargaDe(sel)}/${plan.cupoEq} seguimientos del equipo. Azul = con espacio, verde = sugerida, amarillo = en el tope, rojo = pasado del tope.`;
    else res.textContent = GM_getValue(G.token, '') ? 'Cargando la carga del equipo…' : 'Configura el token de llamadas para ver la carga del equipo.';
    el.appendChild(res);
  }

  const visible = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));

  function ubicarCalendario(el, input, select) {
    const area = areaObservacion(select);
    if (!area) { if (el.previousElementSibling !== input) input.insertAdjacentElement('afterend', el); return; }
    let fila = document.getElementById('hll-fila');
    if (!fila) {
      const bloque = area.closest('.resizable-textarea, .form-textarea-wrapper') || area.parentElement;
      fila = document.createElement('div'); fila.id = 'hll-fila';
      bloque.parentNode.insertBefore(fila, bloque);
      fila.appendChild(bloque);
      bloque.classList.add('hll-bloque');
    }
    if (el.parentNode !== fila) fila.appendChild(el);
  }

  function asegurarCalendario(select) {
    const input = inputTrasEtiqueta('Fecha para Próximo Contacto');
    const existente = document.getElementById('hll-cal');
    const mostrar = input && visible(input) && /contactar nuevamente/i.test(select.options[select.selectedIndex]?.text || '');
    if (!mostrar) { if (existente && existente.style.display !== 'none') existente.style.display = 'none'; return; }
    cal.input = input;
    // Fecha sugerida solo si está vacía o la puso una sugerida de menos peso (nunca pisa
    // lo elegido a mano ni la del grupo): local < equipo < asesor < reintento. Si se quita
    // el «no contesta», la del reintento vuelve a la sugerida que toque.
    const peso = { local: 0, equipo: 1, asesor: 2, reintento: 3 };
    const fuente = fuenteSugerida();
    const actual = input.dataset.hllSugerida;
    if ((!input.value.trim() && !actual)
      || (actual in peso && (peso[fuente] > peso[actual] || (actual === 'reintento' && fuente !== 'reintento')))) {
      input.dataset.hllSugerida = fuente;
      input.value = formatear(fechaSugerida());
      disparar(input);
    }
    let el = existente;
    if (!el) {
      el = document.createElement('div'); el.id = 'hll-cal';
      input.addEventListener('input', () => { cal.vista = null; dibujarCalendario(); });
      input.addEventListener('change', () => { cal.vista = null; dibujarCalendario(); });
      input.addEventListener('keydown', () => { input.dataset.hllSugerida = 'usuario'; });
    }
    ubicarCalendario(el, input, select);
    if (el.style.display) el.style.display = '';
    const estado = fuente;
    if (el.dataset.dibujado !== estado) { el.dataset.dibujado = estado; cal.vista = null; dibujarCalendario(); }
  }

  // ── Mensajes rápidos (equipo + personales, guardados en la app) ──
  function cargarMensaje(area, texto) {
    area.value = area.value.trim() ? `${area.value.replace(/\s+$/, '')} ${texto}` : texto;
    disparar(area);
    area.focus();
  }

  function dibujarMensajes(barra, area) {
    barra.innerHTML = '';
    const tit = document.createElement('span'); tit.className = 'm-tit'; tit.textContent = 'Mensajes rápidos:';
    barra.appendChild(tit);
    if (!ctx) {
      const s = document.createElement('span'); s.className = 'm-tit';
      s.textContent = GM_getValue(G.token, '') ? 'cargando…' : '(configura el token de llamadas)';
      barra.appendChild(s);
      return;
    }
    ctx.mensajes.forEach((m) => {
      const chip = document.createElement('span'); chip.className = 'm-chip' + (m.equipo ? ' equipo' : '');
      const b = document.createElement('button'); b.type = 'button'; b.textContent = m.texto;
      b.title = `${m.equipo ? 'Del equipo' : 'Tuyo'}: ${m.texto}`;
      b.addEventListener('click', () => cargarMensaje(area, m.texto));
      const x = document.createElement('button'); x.type = 'button'; x.className = 'm-x'; x.textContent = '×';
      x.title = m.equipo ? 'Eliminar este mensaje del equipo (para todos)' : 'Eliminar este mensaje';
      x.addEventListener('click', async () => {
        if (m.equipo && !confirm('Este mensaje es del equipo: se borra para todos. ¿Eliminarlo?')) return;
        try { await enviar({ accion: 'mensaje_borrar', id: m.id }); ctx.mensajes = ctx.mensajes.filter((y) => y.id !== m.id); }
        catch (e) { alert(`No se pudo eliminar: ${e.message}`); }
        dibujarMensajes(barra, area);
      });
      chip.append(b, x); barra.appendChild(chip);
    });
    const guardar = (equipo) => {
      const g = document.createElement('button'); g.type = 'button'; g.className = 'm-guardar';
      g.textContent = equipo ? '+ Guardar para el equipo' : '+ Guardar el texto actual';
      g.title = equipo ? 'Guarda lo escrito en Observación como mensaje rápido para todo el equipo' : 'Guarda lo escrito en Observación como mensaje rápido tuyo';
      g.addEventListener('click', async () => {
        const txt = area.value.replace(RE_ENCABEZADO, '').replace(/\s+/g, ' ').trim();
        if (!txt) { g.textContent = 'Escribe primero algo en Observación'; setTimeout(() => dibujarMensajes(barra, area), 1800); return; }
        if (ctx.mensajes.some((m) => m.texto === txt)) return;
        try { const r = await enviar({ accion: 'mensaje_guardar', texto: txt, equipo }); ctx.mensajes.push({ id: r.id, texto: txt, equipo }); }
        catch (e) { alert(`No se pudo guardar: ${e.message}`); }
        dibujarMensajes(barra, area);
      });
      return g;
    };
    barra.append(guardar(false), guardar(true));
  }

  function asegurarMensajes(select) {
    const area = areaObservacion(select);
    if (!area) return;
    let barra = document.getElementById('hll-msgs');
    if (!barra) {
      barra = document.createElement('div'); barra.id = 'hll-msgs';
      const ref = document.getElementById('hll-fila') || area.closest('.resizable-textarea, .form-textarea-wrapper') || area.parentElement;
      ref.parentNode.insertBefore(barra, ref);
    }
    const estado = ctx ? 'ctx' : 'sin';
    if (barra.dataset.estado !== estado) { barra.dataset.estado = estado; dibujarMensajes(barra, area); }
  }

  // ── Resultado de la llamada (al reprogramar) ──
  // La intranet solo distingue «efectivo» de «contactar nuevamente»: al reprogramar se
  // pide qué pasó, para medir los clientes que no contestan (docs/llamadas-tiempo-real.md).
  // Obligatorio; se preselecciona por el texto de la observación (mismas frases que
  // llamadas_resultado_de_texto en la base) y, en una llamada agrupada, por el resultado
  // de la primera OTST del grupo.
  const RESULTADOS = [
    ['contesto', '💬 Contestó', 'Habló con el cliente (o su contacto) y quedó otra fecha'],
    ['no_contesta', '📵 No contesta', 'Se llamó y nadie contestó'],
    ['buzon', '📭 Buzón / apagado / número errado', 'Entra a buzón, está apagado o el número no sirve'],
    ['mensaje', '✉️ Mensaje enviado', 'No se llamó: se le escribió por WhatsApp o correo. No cuenta como llamada'],
    ['respondio_mensaje', '✉️ Respondió por escrito', 'El cliente contestó por WhatsApp o correo. No cuenta como llamada'],
    ['sin_llamada', '↪ Gestionado por otro', 'No se llamó: lo gestionó otra persona (p. ej. el comercial). No cuenta como llamada'],
  ];
  const SIN_RESPUESTA = ['no_contesta', 'buzon'];
  const TEXTO_NO_CONTESTA = 'Cliente no atiende a las llamadas. Se deja mensaje por WhatsApp.';
  let resultado = null;          // el elegido o preseleccionado
  let resultadoOrigen = '';      // 'usuario' | 'texto' | 'grupo'

  function resultadoDeTexto(t) {
    const s = (t || '').replace(RE_ENCABEZADO, '');
    if (/buz[oó]n|apagad|fuera de servicio|no timbra|n[uú]mero (errado|equivocado|no existe|incorrecto)/i.test(s)) return 'buzon';
    if (/no\s*(contesta|contest[oó]|responde|respondi[oó]|atiende|atendi[oó])|sin respuesta|no hay respuesta|no se obtiene respuesta|no fue posible (el )?contact|no se logr[oó] (el )?contact/i.test(s)) return 'no_contesta';
    if (/no se realiz[aó] (el )?contacto/i.test(s)) return 'sin_llamada';
    return null;
  }

  const pideResultado = (select) => /contactar nuevamente/i.test(select.options[select.selectedIndex]?.text || '');

  // Intentos seguidos sin respuesta con este cliente (la OTST con más) y si ya hubo uno hoy
  function rachaCliente() {
    if (!ctx) return null;
    const yo = ctx.cola.find((f) => f.otst === otstActual());
    if (!yo) return null;
    const hoyK = clave(new Date());
    const filas = ctx.cola.filter((f) => !f.salio_en && f.cliente === yo.cliente && f.garantia === yo.garantia);
    const n = Math.max(0, ...filas.map((f) => f.sin_respuesta || 0));
    const hoy = filas.some((f) => f.sin_respuesta_ultimo && clave(new Date(f.sin_respuesta_ultimo)) === hoyK);
    const ultimo = filas.map((f) => f.sin_respuesta_ultimo).filter(Boolean).sort().pop() || null;
    return { n, hoy, ultimo };
  }

  // No contestó: reintentar el siguiente día hábil, en la otra franja del día. Mensaje
  // enviado: si a los 2 días hábiles no ha respondido, toca llamar.
  const fechaReintento = () => (!resultado ? null : SIN_RESPUESTA.includes(resultado) ? sigHabil(new Date())
    : resultado === 'mensaje' ? sumarHabiles(new Date(), 2) : null);
  const franjaReintento = () => (new Date().getHours() < 12 ? 'en la tarde' : 'en la mañana');

  function elegirResultado(r, origen, select) {
    resultado = r; resultadoOrigen = origen;
    const area = areaObservacion(select);
    // 📵 con la observación vacía: el texto estándar (el mismo que usa el equipo)
    if (origen === 'usuario' && r === 'no_contesta' && area && !area.value.replace(RE_ENCABEZADO, '').trim()) cargarMensaje(area, TEXTO_NO_CONTESTA);
    dibujarResultado(select);
    asegurarCalendario(select);
  }

  // ── Mensaje escrito y caso de la OTST (docs/primer-contacto-despachos.md) ──
  // Cotización pide la fecha de programación; devolución y garantía, la dirección y la
  // aprobación del despacho. El caso es obligatorio cuando el cliente respondió; sus
  // datos no, porque puede que el cliente todavía no los tenga.
  const RESPONDIO = ['contesto', 'respondio_mensaje'];
  const CASOS = [['cotizacion', 'Cotización'], ['devolucion', 'Devolución'], ['garantia', 'Garantía']];
  const caso = { tipo: null, garantia_negada: false, fecha: '', direccion: '', aprobado: false };
  let mensajeEscrito = null;     // null = sin tocar: se deduce del texto de la observación
  const dejoMensaje = (area) => (mensajeEscrito !== null ? mensajeEscrito
    : /(deja|dej[oó]|env[ií]a|envi[oó]) (un )?(mensaje|correo|whatsapp)/i.test(area ? area.value : ''));

  function casilla(txt, marcada, alCambiar) {
    const l = document.createElement('label'); l.className = 'r-op';
    const c = document.createElement('input'); c.type = 'checkbox'; c.checked = marcada;
    c.addEventListener('change', () => alCambiar(c.checked));
    l.append(c, txt);
    return l;
  }

  function dibujarMensajeYCaso(caja, select) {
    const area = areaObservacion(select);
    const redibujar = () => dibujarResultado(select);
    if (!esEfectivo(select) && SIN_RESPUESTA.includes(resultado)) {
      caja.appendChild(casilla('También le dejé un mensaje escrito (WhatsApp o correo)', dejoMensaje(area), (v) => { mensajeEscrito = v; }));
    }
    const motivo = ctx && ctx.exige_llamada ? 'Es un titulador o un IRIS' : caso.garantia_negada ? 'La garantía fue negada' : '';
    if (motivo && !esEfectivo(select) && (resultado === 'mensaje' || resultado === 'respondio_mensaje')) {
      const r = document.createElement('div'); r.className = 'r-racha rojo';
      r.textContent = `📞 ${motivo}: el primer contacto debe ser una llamada. El mensaje queda registrado, pero falta llamar.`;
      caja.appendChild(r);
    }
    const efectivo = esEfectivo(select);
    if (!efectivo && (!resultado || resultado === 'sin_llamada')) return;
    const bloque = document.createElement('div'); bloque.id = 'hll-caso';
    const tit = document.createElement('div'); tit.className = 'r-tit'; tit.textContent = '¿Qué caso es? ';
    const peq = document.createElement('small'); peq.textContent = efectivo || RESPONDIO.includes(resultado) ? '(obligatorio para continuar)' : '(opcional)';
    tit.appendChild(peq);
    const fila = document.createElement('div'); fila.className = 'r-btns';
    CASOS.forEach(([v, txt]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = txt;
      b.className = 'r-btn' + (caso.tipo === v ? ' sel' : '');
      b.addEventListener('click', () => { caso.tipo = caso.tipo === v ? null : v; redibujar(); });
      fila.appendChild(b);
    });
    bloque.append(tit, fila, casilla('La garantía fue negada (exige llamada)', caso.garantia_negada, (v) => { caso.garantia_negada = v; redibujar(); }));
    const campo = (tipo, etiqueta, dato) => {
      const l = document.createElement('label'); l.className = 'r-op';
      const i = document.createElement('input'); i.type = tipo; i.value = caso[dato]; if (tipo === 'text') i.maxLength = 300;
      i.addEventListener('input', () => { caso[dato] = i.value; });
      l.append(etiqueta, i); bloque.appendChild(l);
    };
    if (caso.tipo === 'cotizacion') campo('date', 'Fecha de programación', 'fecha');
    if (caso.tipo === 'devolucion' || caso.tipo === 'garantia') {
      campo('text', 'Dirección de despacho', 'direccion');
      bloque.appendChild(casilla('El cliente aprobó el despacho', caso.aprobado, (v) => { caso.aprobado = v; }));
    }
    caja.appendChild(bloque);
  }

  const datosDelCaso = (area) => {
    const conDespacho = caso.tipo === 'devolucion' || caso.tipo === 'garantia';
    return {
      mensaje_escrito: SIN_RESPUESTA.includes(resultado) && dejoMensaje(area),
      caso: caso.tipo, garantia_negada: caso.garantia_negada,
      fecha_programacion: caso.tipo === 'cotizacion' ? caso.fecha || null : null,
      direccion_despacho: conDespacho ? caso.direccion.trim() || null : null,
      despacho_aprobado: conDespacho ? caso.aprobado : null,
    };
  };

  function dibujarResultado(select) {
    const caja = document.getElementById('hll-res');
    if (!caja) return;
    caja.innerHTML = '';
    // Contacto efectivo: ya se sabe qué pasó, solo se pide el caso
    if (esEfectivo(select)) {
      dibujarMensajeYCaso(caja, select);
      const f = document.createElement('div'); f.className = 'r-falta'; f.id = 'hll-res-falta';
      caja.appendChild(f);
      return;
    }
    const tit = document.createElement('div'); tit.className = 'r-tit';
    tit.textContent = '¿Qué pasó en el contacto? ';
    const req = document.createElement('small'); req.textContent = '(obligatorio para continuar)';
    tit.appendChild(req);
    const fila = document.createElement('div'); fila.className = 'r-btns';
    RESULTADOS.forEach(([v, txt, ayuda]) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.title = ayuda;
      b.className = 'r-btn' + (resultado === v ? ' sel' : '') + (SIN_RESPUESTA.includes(v) ? ' sin' : '');
      b.addEventListener('click', () => elegirResultado(v, 'usuario', select));
      fila.appendChild(b);
    });
    caja.append(tit, fila);
    const nota = document.createElement('div'); nota.className = 'r-nota';
    if (resultado && resultadoOrigen !== 'usuario') {
      nota.textContent = resultadoOrigen === 'grupo' ? 'Preseleccionado: es el resultado que registraste en la primera OTST de este cliente.'
        : 'Preseleccionado por el texto de la observación. Cámbialo si no es así.';
    }
    const racha = rachaCliente();
    if (racha && resultado && SIN_RESPUESTA.includes(resultado)) {
      const n = racha.hoy ? racha.n : racha.n + 1;
      const f = fechaReintento();
      const r = document.createElement('div'); r.className = 'r-racha' + (n >= 3 ? ' rojo' : n >= 2 ? ' amarillo' : '');
      r.textContent = `📵 ${n === 1 ? 'Primer intento' : `${n}.º intento seguido`} sin respuesta con este cliente.`
        + (n >= 3 ? ' Escala al asesor o aplica el protocolo.' : n >= 2 ? ' Cambia de canal (WhatsApp, correo) o de hora.' : '')
        + ` Se sugiere reintentar el ${formatear(f)}, ${franjaReintento()}.`;
      caja.appendChild(r);
    } else if (racha && racha.n > 0 && !racha.hoy) {
      const r = document.createElement('div'); r.className = 'r-racha' + (racha.n >= 3 ? ' rojo' : racha.n >= 2 ? ' amarillo' : '');
      r.textContent = `📵 Este cliente lleva ${racha.n} ${racha.n === 1 ? 'intento' : 'intentos seguidos'} sin respuesta`
        + (racha.ultimo ? ` (el último el ${formatear(new Date(racha.ultimo))} a las ${pad(new Date(racha.ultimo).getHours())}:${pad(new Date(racha.ultimo).getMinutes())})` : '') + '.';
      caja.appendChild(r);
    }
    if (nota.textContent) caja.appendChild(nota);
    dibujarMensajeYCaso(caja, select);
    const falta = document.createElement('div'); falta.className = 'r-falta'; falta.id = 'hll-res-falta';
    caja.appendChild(falta);
  }

  function asegurarResultado(select) {
    let caja = document.getElementById('hll-res');
    if (!pideResultado(select) && !esEfectivo(select)) { if (caja) caja.style.display = 'none'; return; }
    const area = areaObservacion(select);
    if (!caja) {
      caja = document.createElement('div'); caja.id = 'hll-res';
      insertarAntesDelFormulario(caja, select);
      // Preselección: el resultado de la primera OTST del grupo, o el texto
      const g = GM_getValue(G.grupo, null);
      if (g && g.resultado && (g.faltan || []).includes(otstActual())) { resultado = g.resultado; resultadoOrigen = 'grupo'; }
      if (area) area.addEventListener('input', () => {
        if (resultadoOrigen === 'usuario' || resultadoOrigen === 'grupo') return;
        const r = resultadoDeTexto(area.value);
        if (r !== resultado) { resultado = r; resultadoOrigen = r ? 'texto' : ''; dibujarResultado(select); asegurarCalendario(select); }
      });
      if (!resultado && area) { const r = resultadoDeTexto(area.value); if (r) { resultado = r; resultadoOrigen = 'texto'; } }
      caja.dataset.estado = '';
    }
    caja.style.display = '';
    const estado = `${esEfectivo(select)}|${resultado}|${resultadoOrigen}|${ctx ? 'ctx' : ''}`;
    if (caja.dataset.estado !== estado) { caja.dataset.estado = estado; dibujarResultado(select); }
  }

  // Sin resultado (al reprogramar) o sin caso (si el cliente respondió) no se puede continuar
  function exigirResultado(e, select) {
    const efectivo = esEfectivo(select);
    const faltaCaso = (efectivo || RESPONDIO.includes(resultado)) && !caso.tipo;
    if (efectivo ? !faltaCaso : !pideResultado(select) || (resultado && !faltaCaso)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const caja = document.getElementById('hll-res');
    const falta = document.getElementById('hll-res-falta');
    if (falta) falta.textContent = faltaCaso ? '⚠ Elige qué caso es para poder continuar.' : '⚠ Elige qué pasó en el contacto para poder continuar.';
    if (caja) { caja.classList.add('falta'); caja.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  }

  // ── Avisos: prioritaria y reserva de otra persona ──
  function insertarAntesDelFormulario(el, select) {
    const area = areaObservacion(select);
    const ref = document.getElementById('hll-grupo-form') || document.getElementById('hll-msgs') || document.getElementById('hll-fila')
      || (area && (area.closest('.resizable-textarea, .form-textarea-wrapper') || area.parentElement));
    if (ref) ref.parentNode.insertBefore(el, ref);
  }

  function asegurarAvisos(select) {
    if (!ctx) return;
    const hora = (iso) => { const f = new Date(iso); return `${pad(f.getHours())}:${pad(f.getMinutes())}`; };
    if (ctx.prioritaria && !document.getElementById('hll-prio')) {
      const p = ctx.prioritaria;
      const caja = document.createElement('div'); caja.id = 'hll-prio'; caja.className = 'hll-aviso';
      const b = document.createElement('b'); b.textContent = '🚩 OTST prioritaria';
      const s = document.createElement('small'); s.textContent = ` (marcada por ${p.por || '¿?'})`;
      caja.append(b, ` — ${p.nota || 'atención especial'}`, s);
      insertarAntesDelFormulario(caja, select);
    }
    if (ctx.tomada && !ctx.tomada.mia && !document.getElementById('hll-tomada')) {
      const caja = document.createElement('div'); caja.id = 'hll-tomada'; caja.className = 'hll-aviso';
      const b = document.createElement('b'); b.textContent = `⚠ ${ctx.tomada.nombre || 'Otra persona'} está llamando a este cliente`;
      caja.append(b, ` (lo reservó a las ${hora(ctx.tomada.tomada_en)}). Revisa con esa persona antes de registrar.`);
      insertarAntesDelFormulario(caja, select);
    }
  }

  // Aviso de la cotización en SGV: cerrada (con su comentario) o con seguimiento del asesor
  function asegurarAvisoSgv(select) {
    const caja = document.getElementById('hll-sgv');
    const ase = fechaAsesor();
    const firma = !sgvRes ? '' : sgvRes.cerrada ? `c${sgvRes.cierre_fecha}` : ase ? `a${clave(ase)}` : '';
    if (caja && caja.dataset.firma === firma) return;
    if (caja) caja.remove();
    if (!firma) return;
    const c = document.createElement('div'); c.id = 'hll-sgv'; c.className = 'hll-aviso'; c.dataset.firma = firma;
    const b = document.createElement('b');
    const s = document.createElement('small');
    const cot = sgvRes.cotizacion ? ` ${sgvRes.cotizacion}` : '';
    if (sgvRes.cerrada) {
      const f = sgvRes.cierre_fecha ? new Date(sgvRes.cierre_fecha) : null;
      b.textContent = `🔒 Cotización${cot} cerrada en SGV${f ? ` el ${formatear(f)}` : ''}`;
      c.append(b, sgvRes.cierre_comentario ? `: «${sgvRes.cierre_comentario}»` : ' (sin comentario)');
      s.textContent = ` ${sgvRes.cierre_usuario ? `(${sgvRes.cierre_usuario}) ` : ''}— confirma con el cliente y cierra la comunicación.`;
    } else {
      b.textContent = `📅 ${sgvRes.prox_usuario || 'El asesor'} tiene seguimiento en SGV el ${formatear(ase)}`;
      c.append(b, sgvRes.prox_comentario ? `: «${sgvRes.prox_comentario}»` : '');
      s.textContent = ' — se sugiere esa fecha para el próximo contacto.';
    }
    c.append(s);
    insertarAntesDelFormulario(c, select);
  }

  // ── Llamada agrupada por cliente ──
  // Con una llamada se atienden todas las OTST del cliente (mismo tipo de garantía):
  // todas llevan el mismo texto ("Orden relacionada con la OTST x1, …, xn. Se deja
  // seguimiento en xn" + lo que se habló), la mayor (xn) se reprograma y las demás se
  // cierran con «contacto efectivo». Opción A (por defecto): se registra una por una;
  // al abrir cada OTST del grupo el texto, el contacto y la acción ya vienen listos.
  // Opción B (si la activas en la app → Mi cupo): al registrar la xn, las demás se
  // cierran solas por detrás.
  const filaDe = (o) => (ctx ? ctx.cola.find((f) => f.otst === o) || null : null);
  const registradasHoy = () => new Set([...(ctx ? ctx.registradasHoy : []), ...leerPendientes().map((x) => x.otst)]);

  // Grupo en curso hoy (de tus llamadas registradas) que incluye esta OTST
  function grupoEnCurso(otst) {
    if (!ctx) return null;
    const entradas = ctx.bitacora.filter((e) => e.grupo && (e.otsts_grupo || []).includes(otst));
    if (!entradas.length) return null;
    const ultima = entradas[entradas.length - 1];
    const delGrupo = ctx.bitacora.filter((e) => e.grupo === ultima.grupo);
    const seg = delGrupo.find((e) => e.otst === ultima.grupo);
    return {
      seguimiento: ultima.grupo, otsts: ordenar(ultima.otsts_grupo), texto: ultima.observacion, contacto: ultima.contacto,
      fecha: seg ? seg.proximo_contacto : null, hechas: ordenar(delGrupo.map((e) => e.otst)),
    };
  }

  // OTST del cliente aún por atender (mismo tipo de garantía que esta)
  function otstsDelCliente(otst) {
    const yo = filaDe(otst);
    if (!yo) return null;
    const hoyK = clave(new Date());
    const filas = ctx.cola.filter((f) => f.cliente === yo.cliente && !!f.garantia === !!yo.garantia && !f.salio_en
      && (f.otst === otst || !(f.atendida_en && clave(new Date(f.atendida_en)) === hoyK)));
    return { cliente: yo.cliente, filas };
  }

  function ponerEncabezado(area, texto) {
    const lineas = area.value.split(/\r?\n/);
    const resto = RE_ENCABEZADO.test(lineas[0] || '') ? lineas.slice(1) : lineas;
    area.value = resto.join('').trim() ? [texto, ...resto].join('\n') : texto + '\n';
    disparar(area);
    area.focus();
    area.setSelectionRange(area.value.length, area.value.length);
  }

  function prellenarGrupo(select, area, g, otst) {
    if (!area.value.trim() && g.texto) { area.value = g.texto; disparar(area); }
    const contacto = inputTrasEtiqueta('Nombre Contacto');
    if (contacto && !contacto.value.trim() && g.contacto) { contacto.value = g.contacto; disparar(contacto); }
    const esSeg = otst === g.seguimiento;
    elegirAccion(select, !esSeg);
    if (esSeg && g.fecha) {
      setTimeout(() => {
        const input = inputTrasEtiqueta('Fecha para Próximo Contacto');
        if (!input) return;
        input.dataset.hllSugerida = 'grupo';
        input.value = formatear(deClave(g.fecha));
        disparar(input);
        asegurarCalendario(select);
      }, 200);
    }
  }

  function asegurarGrupo(select) {
    const area = areaObservacion(select);
    if (!ctx || !area || document.getElementById('hll-grupo-form')) return;
    const otst = otstActual();
    const g = grupoEnCurso(otst);
    const regs = registradasHoy();
    const pendiente = g && !regs.has(otst) ? g : null;
    const cli = otstsDelCliente(otst);
    if (!pendiente && (!cli || cli.filas.length < 2)) return;

    const info = {};
    (cli ? cli.filas : []).forEach((f) => { info[f.otst] = f; });
    const todas = ordenar([...Object.keys(info), ...(pendiente ? pendiente.otsts : []), otst]);
    const marcadas = new Set(pendiente ? pendiente.otsts : todas);
    const hoyK = clave(new Date());

    const caja = document.createElement('div'); caja.id = 'hll-grupo-form';
    const ref = document.getElementById('hll-msgs') || document.getElementById('hll-fila') || area.closest('.resizable-textarea, .form-textarea-wrapper') || area.parentElement;
    ref.parentNode.insertBefore(caja, ref);
    if (pendiente) prellenarGrupo(select, area, pendiente, otst);

    const tit = document.createElement('div'); tit.className = 'g-tit';
    tit.textContent = `🔗 Llamada agrupada${cli && cli.cliente ? ' — ' + cli.cliente : ''}: ${todas.length} OTST`;
    const est = document.createElement('div'); est.className = 'g-estado';
    const cont = document.createElement('div'); cont.className = 'g-otsts';
    const checks = todas.map((o) => {
      const l = document.createElement('label');
      const c = document.createElement('input'); c.type = 'checkbox'; c.value = o; c.checked = marcadas.has(o);
      if (o === otst) { c.disabled = true; c.checked = true; }
      const f = info[o];
      const det = regs.has(o) && o !== otst ? '✅ registrada hoy'
        : !f ? '' : f.proximo_contacto ? (f.proximo_contacto < hoyK ? 'vencida ' : '') + f.proximo_contacto.split('-').reverse().slice(0, 2).join('/') : 'sin contacto';
      const sm = document.createElement('small'); sm.textContent = o === otst ? `(esta${det ? ', ' + det : ''})` : det ? `(${det})` : '';
      l.append(c, ` ${o} `, sm);
      if (f && f.garantia) { const gt = document.createElement('span'); gt.className = 'g-gar'; gt.textContent = '🛡 garantía'; l.append(' ', gt); }
      c.addEventListener('change', pintarGrupo);
      cont.appendChild(l);
      return { c, l };
    });
    const acc = document.createElement('div'); acc.className = 'g-acciones';
    const b = document.createElement('button'); b.type = 'button';
    const nota = document.createElement('span'); nota.className = 'g-nota';
    acc.append(b, nota);
    caja.append(tit, est, cont, acc);

    const auto = !!(ctx.config && ctx.config.auto_cierre_grupo);
    const elegidas = () => ordenar(checks.filter((x) => x.c.checked).map((x) => x.c.value));
    function pintarGrupo() {
      const sel = elegidas();
      const seg = sel[sel.length - 1];
      checks.forEach((x) => x.l.classList.toggle('g-seg', x.c.value === seg));
      const accion = otst === seg ? 'aquí queda el seguimiento (Contactar nuevamente + fecha)' : 'se cierra con «contacto efectivo»';
      est.textContent = '';
      if (pendiente) {
        const faltan = sel.filter((o) => !regs.has(o) && o !== otst);
        const ok = document.createElement('span'); ok.className = 'g-ok';
        ok.textContent = `Grupo iniciado hoy (${pendiente.hechas.length} de ${pendiente.otsts.length} registradas). `;
        est.append(ok, `Esta OTST: ${accion}. ${faltan.length ? 'Después faltan: ' + faltan.join(', ') + '.' : 'Es la última del grupo.'}`);
      } else {
        est.textContent = `¿Con esta llamada atiendes varias? Marca cuáles. El seguimiento queda en la mayor (${seg}); las demás se cierran. Esta OTST: ${accion}.`;
      }
      b.textContent = pendiente ? 'Actualizar encabezado' : 'Insertar encabezado';
      const otras = sel.filter((o) => o !== otst);
      const porAbrir = otras.filter((o) => !regs.has(o));
      nota.textContent = `«${textoEncabezado(sel, seg)}» — escribe debajo lo que se habló. `
        + (sel.length < 2 ? 'Se registra solo esta.'
          : auto && otst === seg ? `Al dar Continuar, las demás (${otras.join(', ')}) se cierran solas con «contacto efectivo» y este mismo texto.`
          : porAbrir.length ? `Al dar Continuar, abre las demás (${porAbrir.join(', ')}): llegan con el texto listo.`
          : 'Es la última del grupo: al dar Continuar queda completo.');
    }
    b.addEventListener('click', () => {
      const sel = elegidas();
      const seg = sel[sel.length - 1];
      ponerEncabezado(area, textoEncabezado(sel, seg));
      elegirAccion(select, otst !== seg);
    });
    pintarGrupo();
  }

  // ── Modales ──
  function abrirModal(construir) {
    const ov = document.createElement('div'); ov.id = 'hll-overlay';
    const m = document.createElement('div'); m.id = 'hll-modal';
    ov.appendChild(m); document.body.appendChild(ov);
    let bloqueado = false;
    const cerrar = () => { if (bloqueado) return; document.removeEventListener('keydown', tecla, true); ov.remove(); };
    const tecla = (e) => { if (e.key === 'Escape') { e.preventDefault(); cerrar(); } };
    document.addEventListener('keydown', tecla, true);
    ov.addEventListener('click', (e) => { if (e.target === ov) cerrar(); });
    construir(m, cerrar, (v) => { bloqueado = v; });
  }

  function boton(texto, clase, fn) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = texto; if (clase) b.className = clase;
    b.addEventListener('click', fn); return b;
  }

  function avisoModal(texto) {
    abrirModal((m, cerrar) => {
      const p = document.createElement('p'); p.textContent = texto;
      const btns = document.createElement('div'); btns.className = 'btns';
      const ok = boton('Entendido', 'ok', cerrar);
      btns.append(ok); m.append(p, btns); ok.focus();
    });
  }

  function modalConfirmar(nombre, alAceptar) {
    abrirModal((m, cerrar) => {
      const h = document.createElement('h3'); h.textContent = 'Cerrar la comunicación';
      const p = document.createElement('p'); p.append('Se cerrará la comunicación con ');
      const b = document.createElement('b'); b.textContent = nombre || 'esta persona'; p.append(b, '. ¿Estás seguro?');
      const btns = document.createElement('div'); btns.className = 'btns';
      const ok = boton('Sí, cerrar', 'ok', () => { cerrar(); alAceptar(); });
      btns.append(boton('Cancelar', '', cerrar), ok);
      m.append(h, p, btns); ok.focus();
    });
  }

  // ── Opción B: cierre automático de las demás OTST del grupo ──
  async function estadoOtst(o) {
    const h = await (await fetch(`/stecnico/item/${o}`, { credentials: 'same-origin' })).text();
    const d = new DOMParser().parseFromString(h, 'text/html');
    const p = [...d.querySelectorAll('p')].find((x) => /^\s*Estado:/.test(x.textContent));
    return p ? p.textContent.replace(/\s+/g, ' ').replace(/^\s*Estado:\s*/, '').replace(/\s*Tiempo Restante.*$/i, '').trim() : '';
  }

  // Envía el formulario de llamada de otra OTST con «contacto efectivo». Devuelve su nuevo estado.
  async function cerrarOtst(o, texto, contacto) {
    const url = `/stecnico/item/${o}/diagnosiscall`;
    const doc = new DOMParser().parseFromString(await (await fetch(url, { credentials: 'same-origin' })).text(), 'text/html');
    const ta = doc.querySelector('textarea');
    const form = ta && ta.form;
    const sel = form && [...form.querySelectorAll('select')].find((s) => [...s.options].some((x) => /contacto con el cliente fue efectivo/i.test(x.text)));
    if (!form || !sel) {
      const ya = await estadoOtst(o);
      if (ya && !ESTADO_LLAMADA.test(ya)) return { est: ya, ya: true };
      throw new Error('no se encontró el formulario de llamada');
    }
    const datos = new URLSearchParams();
    for (const el of form.elements) {
      if (!el.name || el.disabled || el.type === 'submit' || el.type === 'button') continue;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
      datos.append(el.name, el.value);
    }
    datos.set(sel.name, [...sel.options].find((x) => /contacto con el cliente fue efectivo/i.test(x.text)).value);
    datos.set(ta.name, texto);
    const textos = [...form.elements].filter((el) => el.type === 'text' && el.name);
    const inContacto = textos.find((el) => /contacto/i.test(el.name) && !/fecha/i.test(el.name));
    if (inContacto) datos.set(inContacto.name, contacto);
    textos.filter((el) => /fecha/i.test(el.name)).forEach((el) => datos.set(el.name, ''));
    const btn = [...form.elements].find((el) => el.type === 'submit' && /continuar/i.test(el.value || ''));
    if (btn && btn.name) datos.set(btn.name, btn.value);
    const destino = new URL(form.getAttribute('action') || url, location.origin + url).href;
    const resp = await fetch(destino, { method: 'POST', credentials: 'same-origin', body: datos });
    const rd = new DOMParser().parseFromString(await resp.text(), 'text/html');
    const err = rd.querySelector('.messages.error, .messages--error, .alert-danger');
    if (err && err.textContent.trim()) throw new Error(err.textContent.replace(/\s+/g, ' ').trim().slice(0, 160));
    const est = await estadoOtst(o);
    if (!est || ESTADO_LLAMADA.test(est)) throw new Error('la intranet no la cambió de estado');
    return { est, ya: false };
  }

  // OTST del encabezado que faltan por cerrar (solo si esta es la del seguimiento)
  function pendientesDelGrupo(area) {
    const otst = otstActual();
    const enc = area ? leerEncabezado(area.value) : null;
    if (!enc || enc.seguimiento !== otst || !enc.otsts.includes(otst)) return null;
    const regs = registradasHoy();
    const otras = enc.otsts.filter((o) => o !== otst && !regs.has(o));
    return otras.length ? { enc, otras } : null;
  }

  let grupoListo = false;
  let confirmado = false;

  function autoGrupo(e, select) {
    if (grupoListo || !ctx || !ctx.config.auto_cierre_grupo) return;
    const area = areaObservacion(select);
    const pend = pendientesDelGrupo(area);
    if (!pend) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (document.getElementById('hll-overlay')) return;
    const efectivo = esEfectivo(select);
    const inFecha = inputTrasEtiqueta('Fecha para Próximo Contacto');
    const fechaTxt = !efectivo && inFecha ? inFecha.value.trim() : '';
    if (!efectivo && !fechaTxt) { avisoModal('Elige primero la fecha de próximo contacto de esta OTST (donde queda el seguimiento). Las demás se cierran al dar Continuar.'); return; }
    if (area.value.replace(RE_ENCABEZADO, '').trim().length < 3) { avisoModal('Escribe debajo del encabezado lo que se habló: ese texto queda en todas las OTST del grupo.'); return; }
    const inContacto = inputTrasEtiqueta('Nombre Contacto');
    const contacto = inContacto ? inContacto.value.trim() : '';
    const otst = otstActual();
    const texto = area.value;

    abrirModal((m, cerrar, bloquear) => {
      const h = document.createElement('h3'); h.textContent = 'Llamada agrupada: cerrar las demás OTST';
      const p = document.createElement('p'); p.textContent = `Se cerrarán con «contacto efectivo», el mismo texto${contacto ? ` y el contacto ${contacto}` : ''}. Después se registra esta.`;
      const ul = document.createElement('ul');
      const estados = {};
      const item = (o, txt) => {
        const li = document.createElement('li'); const b = document.createElement('b'); b.textContent = o;
        const s = document.createElement('span'); s.className = 'e'; li.append(b, ` — ${txt}`, s); ul.appendChild(li); estados[o] = s;
      };
      pend.otras.forEach((o) => item(o, 'se cierra (contacto efectivo)'));
      item(otst, efectivo ? 'esta: se cierra (contacto efectivo)' : `esta: Contactar nuevamente → ${fechaTxt}`);
      const btns = document.createElement('div'); btns.className = 'btns';
      const no = boton('Cancelar', '', cerrar);
      const ok = boton(`Sí, cerrar ${pend.otras.length} y continuar`, 'ok', async () => {
        bloquear(true); ok.disabled = no.disabled = true;
        const fallas = [];
        for (const o of pend.otras) {
          estados[o].className = 'e'; estados[o].textContent = '⏳ cerrando…';
          try {
            const r = await cerrarOtst(o, texto, contacto);
            if (!r.ya) {
              encolarLlamada({ id: uuid(), otst: o, accion: 'efectiva', proximo_contacto: null, observacion: texto, contacto,
                grupo: pend.enc.seguimiento, otsts_grupo: pend.enc.otsts, automatica: true });
            }
            estados[o].className = 'e ok'; estados[o].textContent = r.ya ? `✔ ya estaba: ${r.est}` : `✅ ${r.est}`;
          } catch (err) {
            fallas.push(o);
            estados[o].className = 'e mal'; estados[o].textContent = `❌ ${err.message.replace(/\.+$/, '')}. `;
            const a = document.createElement('a'); a.href = `/stecnico/item/${o}/diagnosiscall`; a.target = '_blank'; a.textContent = 'Hacerla a mano';
            estados[o].appendChild(a);
          }
        }
        enviarPendientes();
        bloquear(false);
        const continuar = () => {
          cerrar();
          grupoListo = true; confirmado = true;
          const btn = botonContinuar();
          if (btn) btn.click(); else if (select.form) select.form.requestSubmit();
          setTimeout(() => { grupoListo = false; confirmado = false; }, 1500);
        };
        if (!fallas.length) { estados[otst].className = 'e ok'; estados[otst].textContent = '⏳ registrando…'; setTimeout(continuar, 700); return; }
        p.textContent = `No se pudo${fallas.length > 1 ? 'n' : ''} cerrar ${fallas.join(', ')}. Esta OTST aún no se ha registrado.`;
        no.disabled = false; no.textContent = 'Revisar';
        ok.disabled = false; ok.textContent = 'Registrar solo esta';
        const ok2 = ok.cloneNode(true); ok.replaceWith(ok2);
        ok2.addEventListener('click', continuar);
      });
      btns.append(no, ok);
      m.append(h, p, ul, btns); ok.focus();
    });
  }

  // Confirmación antes de cerrar la comunicación («contacto efectivo»)
  function proteger(e, select) {
    if (confirmado || !esEfectivo(select)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const campo = inputTrasEtiqueta('Nombre Contacto');
    modalConfirmar((campo && campo.value.trim()) || '', () => {
      confirmado = true;
      const btn = botonContinuar();
      if (btn) btn.click();
      setTimeout(() => { confirmado = false; }, 1500);
    });
  }

  // Al enviar el formulario (si nadie lo canceló): la llamada queda encolada y se
  // envía a la app cuando carga la página siguiente.
  let registrado = false;
  function registrarLlamada(e, select) {
    if (registrado || e.defaultPrevented) return;
    registrado = true;
    const otst = otstActual();
    const efectivo = esEfectivo(select);
    const inFecha = inputTrasEtiqueta('Fecha para Próximo Contacto');
    const fecha = !efectivo && inFecha ? parsear(inFecha.value) : null;
    const area = areaObservacion(select);
    const inContacto = inputTrasEtiqueta('Nombre Contacto');
    const enc = area ? leerEncabezado(area.value) : null;
    const enGrupo = enc && enc.otsts.includes(otst);
    encolarLlamada({
      id: uuid(), otst, accion: efectivo ? 'efectiva' : 'reprogramada', resultado: efectivo ? null : resultado,
      proximo_contacto: fecha ? clave(fecha) : null,
      observacion: area ? area.value : '', contacto: inContacto ? inContacto.value.trim() : '',
      grupo: enGrupo ? enc.seguimiento : null, otsts_grupo: enGrupo ? enc.otsts : [], automatica: false,
      ...datosDelCaso(area), ...(efectivo ? { mensaje_escrito: false } : {}),
    });
    // Llamada agrupada guiada: aviso de las OTST que faltan por registrar
    if (enGrupo) {
      const regs = registradasHoy();
      const faltan = enc.otsts.filter((o) => o !== otst && !regs.has(o)
        && !(ctx && ctx.config.auto_cierre_grupo && otst === enc.seguimiento));
      const fila = filaDe(otst);
      // El resultado se recuerda para preseleccionarlo en las demás OTST del cliente
      GM_setValue(G.grupo, faltan.length ? { faltan, cliente: fila ? fila.cliente : '', ts: Date.now(), resultado: efectivo ? null : resultado } : null);
    } else {
      const g = GM_getValue(G.grupo, null);
      if (g && g.faltan) GM_setValue(G.grupo, { ...g, faltan: g.faltan.filter((o) => o !== otst) });
    }
  }

  // ── Preparación del formulario (idempotente: se repite cuando la página cambia) ──
  let primeraVez = true;
  function prepararFormulario() {
    const select = selectAccion();
    if (!select) return;
    estilos();
    if (primeraVez) {
      primeraVez = false;
      if (!select.value) elegirAccion(select, false); // por defecto «Contactar nuevamente»
      select.addEventListener('change', () => setTimeout(() => { asegurarResultado(select); asegurarCalendario(select); }, 60));
      const btn = botonContinuar();
      // Primero el resultado (obligatorio al reprogramar), luego el cierre automático del
      // grupo (opción B) y la confirmación de «contacto efectivo»
      if (btn) btn.addEventListener('click', (e) => exigirResultado(e, select), true);
      if (btn) btn.addEventListener('click', (e) => autoGrupo(e, select), true);
      if (btn) btn.addEventListener('click', (e) => proteger(e, select), true);
      if (select.form) {
        select.form.addEventListener('submit', (e) => exigirResultado(e, select), true);
        select.form.addEventListener('submit', (e) => autoGrupo(e, select), true);
        select.form.addEventListener('submit', (e) => proteger(e, select), true);
        // Fase de burbuja: solo registra si nadie canceló el envío
        select.form.addEventListener('submit', (e) => registrarLlamada(e, select));
      }
    }
    asegurarMensajes(select);
    asegurarResultado(select);
    asegurarCalendario(select);
    asegurarGrupo(select);
    asegurarAvisos(select);
    asegurarAvisoSgv(select);
  }

  async function iniciarFormulario() {
    prepararFormulario();
    let t = null;
    new MutationObserver(() => { clearTimeout(t); t = setTimeout(prepararFormulario, 150); })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
    const hayToken = !!GM_getValue(G.token, '');
    // SGV fresco desde la página de la OTST (no necesita la app; si hay token, se envía)
    leerSgvDeOtst(otstActual()).then((l) => {
      sgvRes = resumirSgv(l);
      prepararFormulario();
      if (hayToken) enviarSgv([l]).catch(() => { /* lo relee el segundo plano */ });
    }).catch(() => { /* sin la página: se usa lo que tenga la app */ });
    if (!hayToken) return;
    try {
      ctx = await enviar({ accion: 'contexto', otst: otstActual() });
      plan = calcularCarga(ctx);
      if (!sgvRes && ctx.sgv) sgvRes = ctx.sgv;
      prepararFormulario();
    } catch (e) {
      const barra = document.getElementById('hll-msgs');
      if (barra) barra.textContent = `Mensajes rápidos: no se pudo cargar desde la app (${e.message}).`;
    }
  }

  // ═════════════════════════════════════════════
  // Indicadores: reporte "Facturación Servicio Técnico In-situ"
  // (/sgv/reportes/facturacion_st_insitu). Se lee el mes completo y se envía a
  // indicadores-sync, que reemplaza ese mes. Como el filtro de fechas se guarda
  // en la sesión de la intranet, pedir un mes cambia el rango que verás al abrir
  // el reporte (queda en el mes actual).
  // ═════════════════════════════════════════════
  const ENDPOINT_IND = 'https://mmawukdxoryswwnjhydl.supabase.co/functions/v1/indicadores-sync';
  const URL_FACT = '/sgv/reportes/facturacion_st_insitu';
  const ES_FACT = location.pathname.startsWith(URL_FACT);
  const FACT_CADA_MS = 15 * 60 * 1000;
  const FACT_PAUSA_MS = 24 * 3600 * 1000;

  const aIso = (dmy) => { const f = parsear(dmy); return f ? clave(f) : ''; };
  const aDmy = (f) => `${pad(f.getDate())}/${pad(f.getMonth() + 1)}/${f.getFullYear()}`;
  // "$-1.400.000" / "$1.570.000" / "1.570.000,50" -> entero en pesos
  const dinero = (t) => {
    const n = String(t || '').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
    return Number.isFinite(parseFloat(n)) ? Math.round(parseFloat(n)) : 0;
  };

  function formularioFacturacion(doc) {
    return [...doc.forms].find((f) => [...f.elements].some((e) => e.name === 'form_id' && /facturacion_st_insitu/i.test(e.value))) || null;
  }

  function camposFecha(form) {
    const els = [...form.elements];
    return {
      inicio: els.find((e) => /fecha_inicio/i.test(e.name || '')),
      fin: els.find((e) => /fecha_fin/i.test(e.name || '')),
    };
  }

  // { desde, hasta, filas } de una página del reporte (o lanza error si no es el reporte)
  function leerFacturacion(doc) {
    const form = formularioFacturacion(doc);
    if (!form) throw new Error('no se encontró el reporte (¿sin sesión o sin acceso en la intranet?)');
    const { inicio, fin } = camposFecha(form);
    const desde = aIso(inicio && inicio.value), hasta = aIso(fin && fin.value);
    const tabla = [...doc.querySelectorAll('table')].reverse()
      .find((t) => t.rows.length && /total\s*ítem/i.test(t.rows[0].textContent));
    if (!tabla) return { desde, hasta, filas: [] };
    const cab = [...tabla.rows[0].cells].map((c) => norm(c.textContent));
    const col = (re) => cab.findIndex((h) => re.test(h));
    const i = {
      zona: col(/^zona/), depto: col(/^departamento/), ciudad: col(/^ciudad/), tipo: col(/documento\s*tipo/),
      num: col(/documento\s*n/), fecha: col(/documento\s*fecha/), nit: col(/^nit/), cliente: col(/raz[oó]n social/),
      vcod: col(/vendedor\s*c[oó]digo/), vnom: col(/vendedor\s*nombre/), codigo: col(/^c[oó]digo$/),
      desc: col(/^descripci/), cant: col(/^cantidad/), precio: col(/precio/), total: col(/total\s*ítem/),
    };
    if (i.codigo < 0 || i.total < 0) throw new Error('la tabla no tiene Código o Total ítem (¿cambió la intranet?)');
    const filas = [...tabla.rows].slice(1).map((r) => {
      const tx = (k) => (i[k] >= 0 && r.cells[i[k]] ? limpio(r.cells[i[k]].textContent) : '');
      if (!tx('codigo') && !tx('total')) return null;
      return {
        zona: tx('zona'), departamento: tx('depto'), ciudad: tx('ciudad'), doc_tipo: tx('tipo'), doc_numero: tx('num'),
        doc_fecha: (tx('fecha').match(/^\d{4}-\d{2}-\d{2}/) || [''])[0], nit: tx('nit'), cliente: tx('cliente'),
        vendedor_codigo: tx('vcod'), vendedor_nombre: tx('vnom'), codigo: tx('codigo'), descripcion: tx('desc'),
        cantidad: tx('cant').replace(/\./g, '').replace(',', '.') || '0',
        precio_unitario: dinero(tx('precio')), total: dinero(tx('total')),
      };
    }).filter(Boolean);
    return { desde, hasta, filas };
  }

  // Pide el reporte de un mes: envía el formulario de la intranet con las fechas
  async function pedirMes(anio, mes) {
    const base = new DOMParser().parseFromString(await (await fetch(URL_FACT, { credentials: 'same-origin' })).text(), 'text/html');
    const form = formularioFacturacion(base);
    if (!form) throw new Error('no se encontró el reporte (¿sin sesión o sin acceso en la intranet?)');
    const { inicio, fin } = camposFecha(form);
    if (!inicio || !fin) throw new Error('el reporte no tiene los campos de fecha (¿cambió la intranet?)');
    const datos = new URLSearchParams();
    for (const el of form.elements) {
      if (!el.name || el.disabled || el.type === 'button') continue;
      if (el.type === 'submit' && !/filtrar/i.test(el.value || '')) continue;
      datos.append(el.name, el.value);
    }
    datos.set(inicio.name, aDmy(new Date(anio, mes - 1, 1)));
    datos.set(fin.name, aDmy(new Date(anio, mes, 0)));
    const destino = new URL(form.getAttribute('action') || URL_FACT, location.origin).href;
    const resp = await fetch(destino, { method: 'POST', credentials: 'same-origin', body: datos });
    const doc = new DOMParser().parseFromString(await resp.text(), 'text/html');
    const lectura = leerFacturacion(doc);
    const esperado = `${anio}-${pad(mes)}`;
    if (lectura.desde !== `${esperado}-01` || lectura.hasta.slice(0, 7) !== esperado) {
      throw new Error(`la intranet no aplicó el filtro de ${esperado}`);
    }
    return lectura;
  }

  function guardarEstadoFact(e) {
    GM_setValue(G.factEstado, { ...e, ts: Date.now() });
    pintarFact();
  }

  const fmtPesos = (n) => '$' + Math.round(n).toLocaleString('es-CO');

  async function enviarFacturacion(lectura, forzar = false) {
    try {
      const r = await enviar({ accion: 'facturacion', ...lectura, forzar, version: VERSION }, ENDPOINT_IND);
      guardarEstadoFact({ ok: true, texto: `${pad(r.mes)}/${r.anio}: ${r.filas} ítems · Mant. ${fmtPesos(r.mantenimiento)} · Calib. ${fmtPesos(r.calibracion)}` });
      return r;
    } catch (e) {
      // Sin acceso al módulo Indicadores (o token revocado): no insistir hoy
      if (/Indicadores|Token/i.test(e.message) && !e.rechazada) GM_setValue(G.factPausa, Date.now() + FACT_PAUSA_MS);
      guardarEstadoFact({ ok: false, texto: e.rechazada ? `Lectura rechazada: ${e.message}` : e.message });
      throw e;
    }
  }

  // Segundo plano: mes actual (y el anterior los primeros 5 días, por notas crédito tardías).
  // El mes anterior va primero para que la sesión de la intranet quede en el mes actual.
  async function quizasLeerFacturacion() {
    if (!GM_getValue(G.token, '')) return;
    const ahora = Date.now();
    if (ahora < GM_getValue(G.factPausa, 0)) return;
    if (ahora - GM_getValue(G.factUltima, 0) < FACT_CADA_MS) return;
    if (ahora - GM_getValue(G.factBloqueo, 0) < BLOQUEO_MS) return;
    GM_setValue(G.factBloqueo, ahora);
    GM_setValue(G.factUltima, ahora);
    const hoy = new Date();
    const meses = [[hoy.getFullYear(), hoy.getMonth() + 1]];
    if (hoy.getDate() <= 5) { const a = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1); meses.unshift([a.getFullYear(), a.getMonth() + 1]); }
    try {
      for (const [anio, mes] of meses) await enviarFacturacion(await pedirMes(anio, mes));
    } catch (e) {
      if (/no se encontró el reporte/.test(e.message)) GM_setValue(G.factPausa, Date.now() + FACT_PAUSA_MS);
      if (!GM_getValue(G.factEstado, null) || GM_getValue(G.factEstado, null).ok) guardarEstadoFact({ ok: false, texto: e.message });
    } finally {
      GM_setValue(G.factBloqueo, 0);
    }
  }

  // Indicador en la página del reporte
  function pintarFact() {
    if (!ES_FACT) return;
    let el = document.getElementById('hll-fact');
    if (!el) {
      el = document.createElement('div');
      el.id = 'hll-fact';
      el.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483000;padding:7px 12px;border-radius:16px;'
        + 'font:12px Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.2);cursor:pointer;max-width:420px';
      el.title = 'Facturación → Indicadores de la app de Servicio Técnico. Clic para enviar de nuevo.';
      el.addEventListener('click', () => enviarFacturacionPagina());
      document.body.appendChild(el);
    }
    const e = GM_getValue(G.factEstado, null);
    const token = GM_getValue(G.token, '');
    el.style.background = !token ? '#fff1c2' : e && e.ok ? '#e3f4e8' : e ? '#f8d0cc' : '#eef3f9';
    el.style.color = !token ? '#8a6100' : e && e.ok ? '#1e6b3a' : e ? '#8c1d12' : '#0b3d78';
    const hace = e ? Math.max(0, Math.round((Date.now() - e.ts) / 60000)) : 0;
    el.textContent = !token ? '📊 Indicadores: falta el token (menú de Tampermonkey)'
      : !e ? '📊 Indicadores: enviando…'
      : `📊 ${e.ok ? '✓' : '⚠'} ${e.texto}${hace ? ` · hace ${hace} min` : ''}`;
  }

  // La página abierta: se envía solo si el rango filtrado es un mes completo
  async function enviarFacturacionPagina(forzar = false) {
    let lectura;
    try { lectura = leerFacturacion(document); } catch (e) { guardarEstadoFact({ ok: false, texto: e.message }); return; }
    const [y, m] = lectura.desde.split('-').map(Number);
    const completo = lectura.desde.endsWith('-01') && y && lectura.hasta === clave(new Date(y, m, 0));
    if (!completo) {
      guardarEstadoFact({ ok: false, texto: 'Rango parcial: para Indicadores filtra un mes completo (del 1 al último día)' });
      return;
    }
    guardarEstadoFact({ ok: true, texto: 'enviando…' });
    try { await enviarFacturacion(lectura, forzar); } catch (e) { /* ya quedó en el indicador */ }
  }

  // ─────────────────────────────────────────────
  // Configuración
  // ─────────────────────────────────────────────
  GM_registerMenuCommand('Configurar token de llamadas', async () => {
    const actual = GM_getValue(G.token, '');
    const nuevo = prompt('Pega tu token personal (lo generas en la app → Llamadas → Conectar intranet).\nDéjalo vacío para quitarlo.', actual ? `${actual.slice(0, 10)}…` : '');
    if (nuevo === null || nuevo.endsWith('…')) return;
    const t = nuevo.trim();
    if (t && !/^hll_[0-9a-f]{48}$/.test(t)) { alert('Ese no parece un token válido (empieza por hll_).'); return; }
    GM_setValue(G.token, t);
    if (!t) { pintar(); return; }
    try {
      const r = await enviar({ accion: 'ping' });
      alert(`Conectado como ${r.usuario || 'usuario sin nombre'}.`);
      GM_setValue(G.ultima, 0);
      if (ES_LIBRO) enviarEstaPagina(); else quizasReleer();
      enviarPendientes();
    } catch (e) {
      alert(`No se pudo conectar: ${e.message}`);
    }
  });

  GM_registerMenuCommand('Enviar la cola ahora', () => {
    GM_setValue(G.ultima, 0);
    if (ES_LIBRO) enviarEstaPagina(); else quizasReleer();
  });

  GM_registerMenuCommand('SGV: leer ahora las OTST pendientes', () => {
    GM_setValue(G.sgvBloqueo, 0);
    quizasLeerSgv(true);
  });

  GM_registerMenuCommand('Diagnósticos: leer ahora la cola y las fichas', () => {
    GM_setValue(G.diagBloqueo, 0);
    quizasLeerDiagnosticos(true);
  });

  GM_registerMenuCommand('Diagnósticos: forzar envío (la cola sí bajó)', () => {
    if (!confirm('Se leerá la lista de Diagnóstico y se enviará aunque haya bajado de golpe. Las OTST que no estén se marcarán como salidas. ¿Continuar?')) return;
    GM_setValue(G.diagBloqueo, 0);
    quizasLeerDiagnosticos(true, true);
  });

  // Para cuando la cola sí bajó de golpe (p. ej. cierre masivo) y el servidor rechazó la lectura
  GM_registerMenuCommand('Forzar envío (la cola sí bajó)', async () => {
    if (!ES_LIBRO) { alert('Abre el Libro de Trabajo y vuelve a usar esta opción.'); return; }
    // Si la página lleva rato abierta se lee de nuevo: el conteo que se confirma es el actual
    let lectura;
    try { lectura = await lecturaDelLibro(); } catch (e) { alert(`No se pudo leer la lista: ${e.message}`); return; }
    if (!lectura.completa) { alert(`La lista no parece completa (${lectura.modo}). Recarga el Libro de Trabajo, pon Modo en «Todos los items», dale Filtrar y vuelve a intentarlo.`); return; }
    const n = lectura.filas.length;
    if (!confirm(`Se enviarán ${n} OTST como la cola completa. Las que no estén en esta lista se marcarán como salidas. ¿Continuar?`)) return;
    enviarEstaPagina(true, lectura);
  });

  GM_registerMenuCommand('Indicadores: enviar la facturación ahora', () => {
    GM_setValue(G.factUltima, 0); GM_setValue(G.factPausa, 0);
    if (ES_FACT) enviarFacturacionPagina(); else quizasLeerFacturacion();
  });

  GM_registerMenuCommand('Indicadores: forzar envío (el mes sí bajó)', () => {
    if (!ES_FACT) { alert('Abre el reporte Facturación Servicio Técnico In-situ filtrado por el mes completo y vuelve a usar esta opción.'); return; }
    if (!confirm('Se reemplazará el mes en Indicadores con lo que ves en esta página. ¿Continuar?')) return;
    enviarFacturacionPagina(true);
  });

  // ─────────────────────────────────────────────
  // Inicio
  // ─────────────────────────────────────────────
  descartarSiFallo();
  enviarPendientes();
  setTimeout(enviarPendientes, 4000);
  pintarAvisoGrupo();
  if (ES_LLAMADA) iniciarFormulario();
  // Al abrir la OTST, su tabla de SGV va a la app al instante
  if (ES_ITEM && GM_getValue(G.token, '')) {
    try { enviarSgv([leerSgv(document, otstActual())]).catch(() => { /* lo relee el segundo plano */ }); } catch (e) { /* no es la página esperada */ }
    // y su ficha al módulo Diagnósticos (la app la ignora si la OTST no está en su cola)
    try { enviarFichas([leerFichaDiag(document, otstActual())]).catch(() => { /* lo relee el segundo plano */ }); } catch (e) { /* no es la página esperada */ }
  }

  if (ES_LIBRO && GM_getValue(G.token, '')) {
    GM_setValue(G.bloqueo, Date.now());
    enviarEstaPagina().finally(() => GM_setValue(G.bloqueo, 0));
  } else {
    pintar();
    quizasReleer();
  }
  if (ES_FACT && GM_getValue(G.token, '')) { GM_setValue(G.factUltima, Date.now()); enviarFacturacionPagina(); }
  else setTimeout(quizasLeerFacturacion, 20000); // no compite con la lectura del Libro al cargar
  pintarFact();
  setTimeout(quizasLeerSgv, 45000); // después de la cola y la facturación
  setTimeout(quizasLeerDiagnosticos, 30000);
  setTimeout(quizasLeerFichasDiag, 75000);
  setInterval(() => {
    quizasReleer(); pintar(); enviarPendientes(); pintarAvisoGrupo(); quizasLeerFacturacion(); pintarFact(); quizasLeerSgv();
    quizasLeerDiagnosticos(); quizasLeerFichasDiag();
  }, REVISAR_MS);
})();
