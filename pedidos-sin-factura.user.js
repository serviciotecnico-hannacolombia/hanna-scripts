// ==UserScript==
// @name         Pedidos sin factura – conteo, montos y Excel
// @namespace    automatizaciones-pedidos
// @version      1.5
// @description  Libro de trabajo: conteo de pedidos sin factura, montos, meta y Excel; y filtros y orden en "Pedidos con OTST" y "Cotizaciones abiertas", con enlaces a la OT.
// @author       Servicio Técnico Hanna Colombia
// @match        https://intranet.hannacolombia.com/stecnico/libro_trabajo*
// @require      https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/pedidos-sin-factura.user.js
// @downloadURL  https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/pedidos-sin-factura.user.js
// ==/UserScript==

// Son dos partes independientes: si una falla, la otra sigue funcionando.

// ==================================================================
// REGLAS QUE USAN LAS DOS PARTES
// ==================================================================
const REGLAS_PEDIDO = {
  // Sin factura = no tiene número de factura en la columna FV (aunque la columna Facturado traiga fecha)
  sinFactura: (f) => esVacio(f.fv) || esVacio(f.facturado),
  // Con remisión = columna RMV con número
  conRemision: (f) => !esVacio(f.rmv),
  // Listo para facturar = pendiente cuya etapa actual ya es de facturación
  listoParaFacturar: (f) => /^facturaci[oó]n/i.test(f.proceso),
  // Alertas por días desde la creación del pedido
  diasAlerta: 30, diasCritico: 90,
  // Fondo de la fila
  colorSinFactura: '#fff3cd', colorConRemision: '#d4edda',
  colorPorCerrar: '#e8e0f5', // facturados que siguen en la tabla (por cerrar)
  // Borde izquierdo de los pendientes antiguos
  colorAlerta: '#f0ad4e', colorCritico: '#d9534f',
};
const esVacio = (v) => { const t = (v || '').trim(); return t === '' || t === '-' || t === '--'; };
// Fechas de la tabla: dd.mm.aaaa, dd/mm/aaaa o dd-mm-aaaa
const partesFecha = (t) => (t || '').match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/);
const diasDesde = (t) => { const m = partesFecha(t); return m ? Math.floor((Date.now() - new Date(+m[3], +m[2] - 1, +m[1])) / 864e5) : null; };

// ==================================================================
// PARTE 1: PEDIDOS SIN FACTURA
// ==================================================================
try {
(function () {
  'use strict';

  // ======================= CONFIGURACIÓN =======================
  const CONFIG = {
    columnas: { id: 'ID', creado: 'Creado', facturado: 'Facturado', cot: 'COT', otst: 'OTST', oc: 'OC',
      nv: 'NV', fv: 'FV', rmv: 'RMV', cliente: 'Cliente', vendedor: 'Vendedor', proceso: 'Proceso Actual', tiempo: 'Tiempo Restante' },
    urlNV: (nv) => `/basefunctions/documentos/view?tipo=NV&NUMERO=${nv}`,
    urlPedido: (id) => `/sgp/item/${id}`,
    ...REGLAS_PEDIDO, // sinFactura, conRemision, listoParaFacturar, días de alerta y colores: se cambian arriba
    // ¿A qué pedidos se les consulta el monto en la NV? 'sin_factura' o 'todos'
    consultarMontoDe: 'sin_factura',
    // Códigos de producto que cuentan para la meta de servicios (empiezan por…)
    prefijosServicio: ['RV', 'CAL', 'MAN', '70001'],
    // Tipos de servicio para los filtros (el primero que coincida gana)
    tiposServicio: [
      { nombre: 'Reparaciones', prefijos: ['70001'] },
      { nombre: 'Mantenimiento', prefijos: ['MAN'] },
      { nombre: 'Calibraciones', prefijos: ['RV', 'CAL'] },
    ],
    consultasEnParalelo: 3,
    cacheHoras: 12,
    borrarCacheDias: 7,    // olvida los pedidos que ya no están en la tabla y llevan estos días sin consultarse
    // Meta del mes: se lee del reporte "Facturación de Mantenimientos" (filas Meta y Venta, columna del mes actual)
    urlReporteMeta: '/sgv/reportes/facturacion_mantenimientos',
    refrescarMetaCadaMin: 5,
    animacion: 'edificio', // 'edificio' o 'carrito'
    pisosEdificio: 10,     // cada piso = 10% de la meta
  };
  // ==============================================================

  const LS_CACHE = 'tm_cache_pedidos_v12';
  const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

  const norm = (t) => (t || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const pesos = (n) => n == null ? '' : '$ ' + Math.round(n).toLocaleString('es-CO');
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function parseMonto(t) {
    if (!t) return null;
    let s = t.replace(/[^\d.,-]/g, '');
    if (!s) return null;
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');      // 1.234.567,89
    else if (/\.\d{1,2}$/.test(s)) s = s.replace(/,/g, '');                  // 1,234,567.89
    else s = s.replace(/[.,]/g, '');                                         // 1.234.567
    const n = parseFloat(s);
    return isNaN(n) ? null : n;
  }

  // ---------- Caché (para no consultar lo mismo cada vez) ----------
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(LS_CACHE) || '{}'); } catch (e) { cache = {}; }
  const guardarCache = () => { try { localStorage.setItem(LS_CACHE, JSON.stringify(cache)); } catch (e) { console.warn('[Pedidos] No pude guardar la caché', e); } };
  const vigente = (c) => c && (Date.now() - c.t) < CONFIG.cacheHoras * 3600e3;
  function limpiarCache(filas) {
    const enTabla = new Set(filas.map((f) => f.id)), limite = Date.now() - CONFIG.borrarCacheDias * 864e5;
    for (const id of Object.keys(cache)) if (!cache[id]?.items || (!enTabla.has(id) && !(cache[id].t > limite))) delete cache[id];
  }
  // Cachés de versiones anteriores del script
  Object.keys(localStorage).filter((k) => k.startsWith('tm_cache_pedidos_v') && k !== LS_CACHE).forEach((k) => localStorage.removeItem(k));

  // ---------- Lectura de la tabla principal ----------
  // Texto de un encabezado sin botones/filtros/íconos que otros scripts le agreguen
  function textoEncabezado(th) {
    const limpio = th.cloneNode(true);
    limpio.querySelectorAll('select,option,button,input,svg').forEach((x) => x.remove());
    return norm(limpio.textContent).replace(/[^a-záéíóúñ0-9 ]/gi, '').trim();
  }

  // Fila de encabezado: la que tiene "Facturado", "FV" y "Vendedor" (sean th o td).
  function encontrarTabla() {
    for (const tr of document.querySelectorAll('tr')) {
      const heads = [...tr.children].map(textoEncabezado);
      if (heads.includes('facturado') && heads.includes('fv') && heads.includes('vendedor')) return tr;
    }
    return null;
  }

  // Filas de datos: en la misma tabla del encabezado, o (si la página separa encabezado y cuerpo
  // en dos tablas, como DataTables) en la tabla más cercana que tenga filas con datos.
  function filasDeDatos(trHead) {
    const n = trHead.children.length;
    const deTabla = (t) => [...t.querySelectorAll('tr')].filter((tr) => tr !== trHead && tr.querySelectorAll('td').length >= n - 2);
    const propia = trHead.closest('table');
    let filas = deTabla(propia);
    if (filas.length) return filas;
    let cont = propia.parentElement;
    for (let nivel = 0; cont && nivel < 6; nivel++, cont = cont.parentElement) {
      for (const t of cont.querySelectorAll('table')) {
        if (t === propia) continue;
        filas = deTabla(t);
        if (filas.length) return filas;
      }
    }
    return [];
  }

  // Lo guardado de un pedido, si corresponde a su NV actual
  const datoNV = (f) => { const c = cache[f.id]; return c && (!c.nv || c.nv === f.nv) ? c : null; };

  function leerFilas(trHead) {
    const ths = [...trHead.children];
    const idx = {};
    ths.forEach((th, i) => {
      const n = textoEncabezado(th);
      for (const [k, nombre] of Object.entries(CONFIG.columnas)) if (n === norm(nombre)) idx[k] = i;
    });
    const filas = [];
    for (const tr of filasDeDatos(trHead)) {
      const tds = tr.children;
      const f = { tr, tdId: tds[idx.id] };
      for (const k of Object.keys(CONFIG.columnas)) f[k] = idx[k] != null && tds[idx[k]] ? tds[idx[k]].textContent.replace(/\s+/g, ' ').trim() : '';
      f.id = (f.id.match(/\d+/) || [''])[0];
      f.nv = (f.nv.match(/\d+/) || [''])[0];
      if (!f.id) continue;
      f.sinFactura = CONFIG.sinFactura(f);
      f.conRemision = CONFIG.conRemision(f);
      f.listo = f.sinFactura && CONFIG.listoParaFacturar(f);
      f.dias = diasDesde(f.creado);
      // La columna "Facturado" ya trae la fecha. Sin FV solo indica que se generó la remisión: sigue pendiente.
      const ff = f.sinFactura ? null : partesFecha(f.facturado);
      f.fechaFact = ff ? `${ff[1].padStart(2, '0')}/${ff[2].padStart(2, '0')}/${ff[3]}` : 'Pendiente';
      f.mesFact = ff ? `${MESES[+ff[2] - 1]} ${ff[3]}` : 'Pendiente';
      const c = datoNV(f) || {};
      f.monto = c.monto; f.items = c.items || [];
      f.servicios = f.items.filter((it) => it.servicio);
      f.montoServicios = f.servicios.reduce((a, it) => a + (it.valor || 0), 0);
      filas.push(f);
    }
    // ¿Cuántos pedidos comparten la misma NV? El monto se reparte entre ellos para no sumarlo dos veces.
    const veces = {};
    filas.forEach((f) => { if (f.nv) veces[f.nv] = (veces[f.nv] || 0) + 1; });
    filas.forEach((f) => { f.vecesNV = f.nv ? veces[f.nv] : 0; f.peso = f.vecesNV > 1 ? 1 / f.vecesNV : 1; });
    return filas;
  }

  // ---------- Consultas a otras páginas ----------
  async function traerHTML(url) {
    const r = await fetch(url, { credentials: 'include' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    // Con la sesión vencida la intranet puede responder la página de ingreso como si todo estuviera bien
    if (doc.querySelector('input[type="password"]') || (r.redirected && /login|signin/i.test(new URL(r.url).pathname))) {
      throw Object.assign(new Error('la sesión de la intranet venció'), { sesion: true });
    }
    return doc;
  }

  const esServicio = (cod) => CONFIG.prefijosServicio.some((p) => (cod || '').toUpperCase().startsWith(p.toUpperCase()));
  const tipoDe = (cod) => (CONFIG.tiposServicio.find((t) => t.prefijos.some((p) => (cod || '').toUpperCase().startsWith(p.toUpperCase()))) || { nombre: 'Otros' }).nombre;

  // Página de la NV: líneas de producto. Busca la tabla cuyo encabezado tenga "Código"/"Referencia"
  // y toma código, descripción, cantidad y valor total de cada línea.
  function leerItemsNV(doc) {
    for (const tabla of doc.querySelectorAll('table')) {
      const filaHead = [...tabla.querySelectorAll('tr')].find((tr) => /c[oó]digo|referencia|item/i.test(tr.textContent) && tr.querySelectorAll('th,td').length >= 3);
      if (!filaHead) continue;
      const heads = [...filaHead.querySelectorAll('th,td')].map((c) => norm(c.textContent));
      const col = (re) => heads.findIndex((h) => re.test(h));
      const iCod = col(/c[oó]digo|referencia|^item/);
      if (iCod < 0) continue;
      const iDesc = col(/descrip|producto|nombre/);
      const iCant = col(/cant/);
      const filas = [...tabla.querySelectorAll('tr')].filter((r) => r !== filaHead && filaHead.compareDocumentPosition(r) & 4)
        .map((r) => [...r.querySelectorAll('td')]).filter((tds) => tds.length >= heads.length - 1)
        .filter((tds) => { const c = (tds[iCod]?.textContent || '').trim(); return c && !/total/i.test(c); });
      if (!filas.length) continue;
      // Columna del valor: la que diga "valor total"/"total"/"subtotal"; si no trae números, la columna
      // numérica más a la derecha con valores grandes (pesos).
      const suma = (i) => filas.reduce((a, tds) => a + (parseMonto(tds[i]?.textContent) || 0), 0);
      let iVal = col(/(valor|precio|vr\.?|vlr\.?)\s*(total|neto)|^total|^subtotal|^importe/);
      // NV de Hanna: Cantidad · Precio (unitario) · D% → valor = cantidad × precio × (1 − D%)
      const iPrecio = heads.findIndex((h) => /precio|unitario|valor\s*unit|vr\.?\s*unit/.test(h) && !/total|neto/.test(h));
      const iDcto = heads.findIndex((h) => /^d\s*%$|^%\s*d|dcto|^dto|descuento/.test(h));
      const pct = (t) => { const n = parseFloat(String(t || '').replace('%', '').replace(',', '.').trim()); return isNaN(n) ? 0 : n; };
      if ((iVal < 0 || suma(iVal) === 0) && iPrecio >= 0) {
        return filas.map((tds) => {
          const codigo = tds[iCod].textContent.trim();
          const cantidad = iCant >= 0 ? parseMonto(tds[iCant].textContent) || 0 : 1;
          const precio = parseMonto(tds[iPrecio]?.textContent) || 0;
          const dcto = iDcto >= 0 ? pct(tds[iDcto]?.textContent) : 0;
          return { codigo, descripcion: iDesc >= 0 ? tds[iDesc].textContent.trim() : '', cantidad, precio, dcto,
            valor: cantidad * precio * (1 - dcto / 100), servicio: esServicio(codigo), tipo: tipoDe(codigo) };
        });
      }
      if (iVal < 0 || suma(iVal) === 0) {
        iVal = -1;
        for (let i = heads.length - 1; i >= 0; i--) {
          if (i === iCod || i === iCant || i === iDesc || /%|desc|iva|impuesto/.test(heads[i])) continue;
          if (filas.some((tds) => (parseMonto(tds[i]?.textContent) || 0) >= 1000)) { iVal = i; break; }
        }
      }
      const items = filas.map((tds) => {
        const codigo = tds[iCod].textContent.trim();
        return { codigo, descripcion: iDesc >= 0 ? tds[iDesc].textContent.trim() : '',
          cantidad: iCant >= 0 ? parseMonto(tds[iCant].textContent) || 0 : 1,
          valor: iVal >= 0 ? parseMonto(tds[iVal]?.textContent) || 0 : 0, servicio: esServicio(codigo), tipo: tipoDe(codigo) };
      });
      return items;
    }
    return [];
  }

  // Página de la NV: busca la etiqueta "Total" y toma el número a su lado.
  function leerMontoNV(doc) {
    // Primero el valor NETO (etiqueta "Neto $", "Neto", "Valor neto"); si no existe, el total.
    const reNeto = /^(valor\s+|total\s+|subtotal\s+)?neto\s*(\$|cop)?\s*:?$/i;
    let neto = null;
    for (const el of doc.querySelectorAll('td,th,span,b,strong,label,div,p')) {
      if (el.children.length > 2 || !reNeto.test(el.textContent.trim())) continue;
      let sig = el.nextElementSibling;
      while (sig && parseMonto(sig.textContent) == null) sig = sig.nextElementSibling;
      if (!sig && el.parentElement && el.parentElement.tagName !== 'TR') {
        sig = el.parentElement.nextElementSibling;
        while (sig && parseMonto(sig.textContent) == null) sig = sig.nextElementSibling;
      }
      if (sig) neto = parseMonto(sig.textContent);
    }
    if (neto != null) return neto;
    const etiquetas = /^(valor\s+)?total(\s+(a\s+pagar|general|neto|nv))?\s*:?$/i;
    let candidato = null;
    for (const el of doc.querySelectorAll('td,th,span,b,strong,label,div,p')) {
      if (el.children.length > 2) continue;
      if (!etiquetas.test(el.textContent.trim())) continue;
      let sig = el.nextElementSibling;
      while (sig && parseMonto(sig.textContent) == null) sig = sig.nextElementSibling;
      if (sig) candidato = parseMonto(sig.textContent); // se queda con el último "Total" (suele ser el general)
    }
    if (candidato != null) return candidato;
    const m = [...doc.body.innerText.matchAll(/total[^\d$]{0,30}\$?\s*([\d.,]{4,})/gi)];
    return m.length ? parseMonto(m[m.length - 1][1]) : null;
  }

  // Lee la NV de cada pedido pendiente. forzar = true vuelve a leer todas, aunque estén en caché.
  // Devuelve { total, errores, sesion }.
  async function consultar(filas, alAvanzar, forzar = false) {
    const necesitaNV = (f) => f.nv && (CONFIG.consultarMontoDe === 'todos' || f.sinFactura);
    const falta = (f) => { const c = datoNV(f); return !vigente(c) || c.error || !c.items || c.monto == null; };
    const tareas = filas.filter((f) => necesitaNV(f) && (forzar || falta(f)));
    const total = tareas.length;
    let hechas = 0, errores = 0, sesion = false;
    // Varios pedidos pueden compartir la NV: se descarga una sola vez por consulta
    const nvs = new Map();
    const leerNV = async (nv) => {
      const d = await traerHTML(CONFIG.urlNV(nv));
      const items = leerItemsNV(d);
      let monto = leerMontoNV(d);
      if (monto == null && items.length) monto = items.reduce((a, it) => a + it.valor, 0);
      return { items, monto };
    };
    const pedirNV = (nv) => { if (!nvs.has(nv)) nvs.set(nv, leerNV(nv)); return nvs.get(nv); };
    const trabajar = async () => {
      while (tareas.length) {
        const f = tareas.shift();
        // Si algo falla se conserva el último dato bueno, pero marcado con error para reintentarlo
        const c = Object.assign({}, datoNV(f), { t: Date.now(), nv: f.nv, error: false });
        try { Object.assign(c, await pedirNV(f.nv)); }
        catch (e) {
          if (e.sesion) { sesion = true; tareas.length = 0; return; } // sesión vencida: se detiene sin guardar nada de este pedido
          c.error = true;
        }
        cache[f.id] = c;
        if (falta(f)) errores++;
        hechas++; alAvanzar(hechas, hechas + tareas.length);
        if (hechas % 10 === 0) guardarCache();
      }
    };
    await Promise.all(Array.from({ length: CONFIG.consultasEnParalelo }, trabajar));
    limpiarCache(filas);
    guardarCache();
    return { total, errores, sesion };
  }

  // ---------- Agrupaciones ----------
  function agrupar(lista, clave) {
    const m = new Map();
    for (const f of lista) {
      const k = f[clave] || '(vacío)';
      const g = m.get(k) || { nombre: k, cantidad: 0, conRemision: 0, monto: 0, ids: [] };
      g.cantidad++; if (f.conRemision) g.conRemision++; g.monto += (f.monto || 0) * f.peso; g.ids.push(f.id);
      m.set(k, g);
    }
    return [...m.values()].sort((a, b) => b.cantidad - a.cantidad);
  }

  // ---------- Meta del mes desde el reporte ----------
  const LS_VENTA_PREV = 'tm_venta_mes_prev';
  let metaMes = null; // { mes, meta, venta, hora, meses } o { error }
  const LS_VISTA = 'tm_vista_meta';
  let vistaAno = localStorage.getItem(LS_VISTA) === 'ano';
  let carritoPct = null, celebrar = null, subida = null, pisosMostrados = null;

  let ultimaMeta = 0;
  async function actualizarMetaMes() {
    ultimaMeta = Date.now();
    try {
      const doc = await traerHTML(CONFIG.urlReporteMeta);
      const mesActual = MESES[new Date().getMonth()].toLowerCase();
      let iMes = -1, meta = null, venta = null, meses = [];
      for (const tr of doc.querySelectorAll('tr')) {
        const celdas = [...tr.children].map((c) => norm(c.textContent));
        if (celdas[0] === 'mes') {
          iMes = celdas.indexOf(mesActual);
          meses = MESES.map((nombre) => ({ nombre, i: celdas.indexOf(nombre.toLowerCase()), meta: 0, venta: 0 })).filter((m) => m.i > 0);
        }
        if (celdas[0] === 'meta' || celdas[0] === 'venta') meses.forEach((m) => { m[celdas[0]] = parseMonto(tr.children[m.i]?.textContent) || 0; });
        if (iMes >= 0 && celdas[0] === 'meta') meta = parseMonto(tr.children[iMes]?.textContent);
        else if (iMes >= 0 && celdas[0] === 'venta') venta = parseMonto(tr.children[iMes]?.textContent);
      }
      if (iMes < 0 || meta == null) throw new Error('no encontré la tabla Meta/Venta');
      venta = venta || 0;
      const hoy = new Date(), clave = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`; // hora local, no UTC
      let prev = null;
      try { prev = JSON.parse(localStorage.getItem(LS_VENTA_PREV)); } catch (e) {}
      if (prev && prev.mes === clave && venta > prev.venta) celebrar = { subio: venta - prev.venta, cumplida: prev.venta < meta && venta >= meta };
      localStorage.setItem(LS_VENTA_PREV, JSON.stringify({ mes: clave, venta }));
      metaMes = { mes: MESES[new Date().getMonth()], meta, venta, meses, hora: new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) };
    } catch (e) {
      metaMes = { error: e.message };
    }
    render();
  }

  // Estilos de la animación (una sola vez)
  const estilos = document.createElement('style');
  estilos.textContent = `
    @keyframes tmRebote { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-3px) } }
    @keyframes tmHumo { 0% { opacity:.8; transform: translate(0,0) scale(.6) } 100% { opacity:0; transform: translate(-18px,-10px) scale(1.4) } }
    @keyframes tmSube { 0% { opacity:0; transform: translateY(6px) } 15% { opacity:1 } 100% { opacity:0; transform: translateY(-40px) } }
    @keyframes tmConfeti { 0% { transform: translateY(-10px) rotate(0) ; opacity:1 } 100% { transform: translateY(110vh) rotate(720deg); opacity:.7 } }
    @keyframes tmBrillo { 0%,100% { transform: scale(1) } 50% { transform: scale(1.25) } }
    .tm-carrito { position:absolute; bottom:8px; font-size:26px; transition:left 2.5s cubic-bezier(.25,.8,.3,1); transform:scaleX(-1) }
    .tm-carrito span { display:inline-block; animation: tmRebote .5s infinite }
    .tm-humo { position:absolute; bottom:12px; font-size:12px; animation: tmHumo 1s infinite }
    .tm-sube { position:absolute; top:-4px; right:6px; font-weight:bold; color:#28a745; animation: tmSube 3s forwards; white-space:nowrap }
    @keyframes tmPiso { 0% { transform: translateY(-60px); opacity:0 } 70% { transform: translateY(3px); opacity:1 } 100% { transform: translateY(0) } }
    @keyframes tmGrua { 0%,100% { transform: rotate(-3deg) } 50% { transform: rotate(3deg) } }
    @keyframes tmObrero { 0%,100% { transform: translateX(0) } 50% { transform: translateX(6px) } }
    .tm-piso-nuevo { animation: tmPiso .8s ease-out both }
    .tm-confeti { position:fixed; top:-20px; z-index:100001; font-size:20px; pointer-events:none; animation: tmConfeti linear forwards }`;
  document.head.appendChild(estilos);

  function lluviaConfeti(n) {
    const piezas = ['🎉', '🎊', '💰', '⭐', '✨', '💵'];
    for (let i = 0; i < n; i++) {
      const c = document.createElement('span');
      c.className = 'tm-confeti';
      c.textContent = piezas[i % piezas.length];
      c.style.left = Math.random() * 100 + 'vw';
      c.style.animationDuration = (2 + Math.random() * 2.5) + 's';
      c.style.animationDelay = Math.random() * .8 + 's';
      document.body.appendChild(c);
      setTimeout(() => c.remove(), 6000);
    }
  }

  function edificioMeta() {
    const { mes, meta, venta, hora } = metaMes;
    const pct = meta > 0 ? Math.round(venta / meta * 100) : 0;
    const N = CONFIG.pisosEdificio, porPiso = 100 / N;
    const llenos = Math.min(N, Math.floor(Math.min(100, pct) / porPiso));
    const avancePiso = Math.min(100, pct) >= 100 ? 0 : Math.round((Math.min(100, pct) % porPiso) / porPiso * 100);
    const cumplida = venta >= meta;
    const anteriores = pisosMostrados == null ? 0 : pisosMostrados; // al abrir la página el edificio se construye desde cero
    const ventanas = (luz) => Array.from({ length: 4 }, () => `<span style="display:inline-block;width:7px;height:6px;margin:0 3px;background:${luz ? '#ffd54f' : '#90a4ae'};border-radius:1px"></span>`).join('');
    let pisos = '';
    for (let i = 0; i < N; i++) {
      const nuevo = i >= anteriores && i < llenos;
      if (i < llenos) {
        pisos += `<div class="${nuevo ? 'tm-piso-nuevo' : ''}" style="height:12px;margin-top:1px;background:${i % 2 ? '#5c7a99' : '#4f6d8a'};border-radius:2px;display:flex;align-items:center;justify-content:center;${nuevo ? `animation-delay:${(i - anteriores) * .35}s` : ''}">${ventanas(true)}</div>`;
      } else if (i === llenos && !cumplida) {
        pisos += `<div style="height:12px;margin-top:1px;border:1px dashed #f0ad4e;border-radius:2px;position:relative;background:linear-gradient(90deg,#ffe0a3 ${avancePiso}%,transparent ${avancePiso}%)">
          <span style="position:absolute;left:4px;top:-5px;font-size:12px;animation:tmObrero 1.2s infinite">👷</span></div>`;
      } else {
        pisos += `<div style="height:12px;margin-top:1px;border:1px dotted #ddd;border-radius:2px"></div>`;
      }
    }
    const techo = cumplida ? '<div style="text-align:center;font-size:20px;line-height:20px;animation:tmBrillo 1s infinite">🏆</div>'
      : `<div style="text-align:right;font-size:22px;line-height:20px;transform-origin:bottom right;animation:tmGrua 3s infinite">🏗️</div>`;
    return `<div style="margin:8px 0 4px"><div style="display:flex;justify-content:space-between"><b>Mantenimientos ${mes}</b><b>${pct}%</b></div>
      <div style="display:flex;gap:12px;align-items:flex-end;margin-top:4px;position:relative">
        <div style="width:120px;flex:none">
          ${techo}
          <div style="display:flex;flex-direction:column-reverse">${pisos}</div>
          <div style="height:4px;background:#8d6e63;border-radius:2px"></div>
        </div>
        <div style="flex:1;font-size:12px;line-height:1.5">
          <div>Piso <b>${Math.min(N, llenos + (cumplida ? 0 : 1))}</b> de ${N}</div>
          <div>Venta: <b>${pesos(venta)}</b></div>
          <div>Meta: <b>${pesos(meta)}</b></div>
          <div style="color:${cumplida ? '#28a745' : '#555'}">${cumplida ? '<b>¡Edificio terminado! 🎉</b>' : `Faltan <b>${pesos(Math.max(0, meta - venta))}</b>`}</div>
          <small style="color:#999">actualizado ${hora}</small>
        </div>
        <div id="tm-sube-slot"></div>
      </div></div>`;
  }

  // Venta de cada mes (barra) frente a su meta (línea). Al pasar por un mes se lee su detalle debajo.
  const textoMes = (m) => `<b>${m.nombre}</b>: ${pesos(m.venta)} de ${pesos(m.meta)}${m.meta > 0 ? ` · <b>${Math.round(m.venta / m.meta * 100)}%</b>` : ''}`;
  function graficaMeta() {
    const { meses, mes, hora } = metaMes, alto = 80;
    const tope = Math.max(1, ...meses.map((m) => Math.max(m.meta, m.venta)));
    const pasados = meses.filter((m) => MESES.indexOf(m.nombre) <= MESES.indexOf(mes)), cumplidos = pasados.filter((m) => m.meta > 0 && m.venta >= m.meta);
    const columnas = meses.map((m, i) => {
      const actual = m.nombre === mes, cumplida = m.meta > 0 && m.venta >= m.meta;
      return `<div data-mes="${i}" tabindex="0" role="img" aria-label="${m.nombre}: venta ${pesos(m.venta)}, meta ${pesos(m.meta)}" style="flex:1;text-align:center;cursor:default">
        <div style="height:14px;line-height:14px;font-size:11px;color:#1e7e34">${cumplida ? '✓' : ''}</div>
        <div style="position:relative;height:${alto}px;border-bottom:1px solid #ccc">
          <div style="position:absolute;bottom:0;left:50%;width:12px;margin-left:-6px;height:${Math.round(m.venta / tope * alto)}px;background:#1f6fb2;border-radius:3px 3px 0 0"></div>
          ${m.meta > 0 ? `<div style="position:absolute;left:1px;right:1px;bottom:${Math.round(m.meta / tope * alto) - 1}px;height:2px;background:#222;box-shadow:0 0 0 1px #fff"></div>` : ''}
        </div>
        <div style="font-size:11px;color:${actual ? '#222' : '#666'};${actual ? 'font-weight:bold' : ''}">${m.nombre[0]}</div></div>`;
    }).join('');
    return `<div style="margin:8px 0 4px;position:relative"><div style="display:flex;justify-content:space-between"><b>Mantenimientos ${new Date().getFullYear()}</b><span>Meta cumplida: <b>${cumplidos.length} de ${pasados.length}</b></span></div>
      <div id="tm-meses" style="display:flex;gap:2px;margin-top:4px">${columnas}</div>
      <div id="tm-mes-info" style="margin-top:4px;min-height:17px">${textoMes(meses.find((m) => m.nombre === mes))}</div>
      <div style="font-size:11px;color:#666"><span style="display:inline-block;width:9px;height:9px;background:#1f6fb2;border-radius:2px"></span> Venta &nbsp; <span style="display:inline-block;width:12px;height:2px;background:#222;vertical-align:middle"></span> Meta &nbsp; <span style="color:#1e7e34">✓</span> Cumplida · actualizado ${hora}</div>
      <div id="tm-sube-slot"></div></div>`;
  }

  function pistaMeta() {
    if (!metaMes) return '<div style="color:#888;margin:6px 0">Cargando meta del mes…</div>';
    if (metaMes.error) return `<div style="color:#b00;margin:6px 0">No pude leer la meta del reporte (${esc(metaMes.error)}).</div>`;
    if (CONFIG.animacion === 'edificio') return edificioMeta();
    const { mes, meta, venta, hora } = metaMes;
    const pct = meta > 0 ? Math.round(venta / meta * 100) : 0;
    const pos = Math.min(100, pct);
    const falta = Math.max(0, meta - venta);
    const cumplida = venta >= meta;
    const hitos = [25, 50, 75].map((h) => `<div style="position:absolute;left:${h}%;bottom:4px;width:1px;height:10px;background:${pos >= h ? '#28a745' : '#bbb'}"></div>
      <div style="position:absolute;left:calc(${h}% - 10px);bottom:-14px;font-size:9px;color:#888">${h}%</div>`).join('');
    return `<div style="margin:8px 0 4px"><div style="display:flex;justify-content:space-between"><b>Mantenimientos ${mes}</b><b>${pct}%</b></div>
      <div id="tm-pista" style="position:relative;height:46px;margin:4px 6px 16px 0;background:linear-gradient(#eaf4ff,#fff);border-radius:6px;overflow:visible">
        <div style="position:absolute;left:0;right:0;bottom:6px;height:3px;background:repeating-linear-gradient(90deg,#999 0 8px,transparent 8px 14px)"></div>
        <div style="position:absolute;left:0;bottom:6px;height:3px;width:${pos}%;background:#28a745;transition:width 2.5s"></div>
        ${hitos}
        <div style="position:absolute;right:-6px;bottom:6px;font-size:24px;${cumplida ? 'animation:tmBrillo 1s infinite' : ''}">${cumplida ? '🏆' : '🏁'}</div>
        <div id="tm-carrito" class="tm-carrito" style="left:calc(${carritoPct ?? 0}% - 14px)"><span>🛒</span></div>
        <div id="tm-sube-slot"></div>
      </div>
      <div style="display:flex;justify-content:space-between"><span>Venta: <b>${pesos(venta)}</b></span><span>Meta: <b>${pesos(meta)}</b></span></div>
      <div style="color:${cumplida ? '#28a745' : '#555'}">${cumplida ? '¡Meta cumplida! 🎉' : `Faltan <b>${pesos(falta)}</b>`} <small style="color:#999">· actualizado ${hora}</small></div></div>`;
  }

  function animarCarrito() {
    if (!metaMes || metaMes.error) return;
    if (CONFIG.animacion === 'edificio') {
      const pct = metaMes.meta > 0 ? metaMes.venta / metaMes.meta * 100 : 0;
      pisosMostrados = Math.min(CONFIG.pisosEdificio, Math.floor(Math.min(100, pct) / (100 / CONFIG.pisosEdificio)));
    }
    const destino = Math.min(100, metaMes.meta > 0 ? metaMes.venta / metaMes.meta * 100 : 0);
    const car = panel.querySelector('#tm-carrito');
    if (car && carritoPct !== destino) {
      requestAnimationFrame(() => requestAnimationFrame(() => { car.style.left = `calc(${destino}% - 14px)`; }));
      if (carritoPct != null && destino > carritoPct) {
        const humo = document.createElement('div'); humo.className = 'tm-humo'; humo.textContent = '💨';
        car.appendChild(humo); setTimeout(() => humo.remove(), 2600);
      }
      carritoPct = destino;
    }
    if (celebrar) {
      subida = { texto: `+${pesos(celebrar.subio)} 🎉`, inicio: Date.now() };
      lluviaConfeti(celebrar.cumplida ? 80 : 25);
      celebrar = null;
    }
    // Si el panel se redibuja a mitad de la animación, el aviso continúa donde iba
    const pasado = subida ? Date.now() - subida.inicio : Infinity;
    const slot = panel.querySelector('#tm-sube-slot');
    if (slot && pasado < 3000) {
      const t = document.createElement('div');
      t.className = 'tm-sube'; t.textContent = subida.texto; t.style.animationDelay = `-${pasado}ms`;
      slot.appendChild(t);
    }
  }

  // ---------- Panel flotante ----------
  const panel = document.createElement('div');
  panel.id = 'tm-panel-pedidos';
  panel.style.cssText = 'position:fixed;z-index:99999;width:320px;background:#fff;border:1px solid #ccc;' +
    'border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.2);font:13px Arial,sans-serif;color:#222';
  let colapsado = false, estadoConsulta = '', consultando = false;

  // Posición: por defecto abajo a la IZQUIERDA. Se puede arrastrar desde la barra azul y se recuerda.
  const LS_POS = 'tm_pos_panel_pedidos';
  function aplicarPosicion() {
    let pos = null;
    try { pos = JSON.parse(localStorage.getItem(LS_POS)); } catch (e) {}
    if (pos) {
      // Se ajusta a la ventana con el alto real: contraído queda donde se dejó y al abrirlo sube lo necesario
      const x = Math.max(0, Math.min(pos.x, window.innerWidth - (panel.offsetWidth || 320) - 4));
      const y = Math.max(0, Math.min(pos.y, window.innerHeight - (panel.offsetHeight || 40) - 4));
      Object.assign(panel.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' });
    } else Object.assign(panel.style, { left: '16px', bottom: '16px', right: 'auto', top: 'auto' });
  }
  aplicarPosicion();
  let arrastrado = false, moviendo = false;
  panel.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#tm-hdr')) return;
    e.preventDefault();
    const r = panel.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, x0 = e.clientX, y0 = e.clientY;
    arrastrado = false; moviendo = true;
    const mover = (ev) => {
      if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 4) arrastrado = true;
      if (!arrastrado) return;
      Object.assign(panel.style, { left: (ev.clientX - dx) + 'px', top: (ev.clientY - dy) + 'px', right: 'auto', bottom: 'auto' });
    };
    const soltar = () => {
      moviendo = false;
      document.removeEventListener('mousemove', mover); document.removeEventListener('mouseup', soltar);
      if (arrastrado) { const r2 = panel.getBoundingClientRect(); localStorage.setItem(LS_POS, JSON.stringify({ x: r2.left, y: r2.top })); aplicarPosicion(); }
    };
    document.addEventListener('mousemove', mover); document.addEventListener('mouseup', soltar);
  });
  panel.addEventListener('dblclick', (e) => { if (e.target.closest('#tm-hdr')) { localStorage.removeItem(LS_POS); aplicarPosicion(); } });
  window.addEventListener('resize', () => { if (localStorage.getItem(LS_POS)) aplicarPosicion(); });

  const barra = (valor, total, color, texto, fmt = (n) => n) => {
    const pct = total > 0 ? Math.min(100, Math.round(valor / total * 100)) : 0;
    return `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between"><span>${texto}</span><b>${fmt(valor)} / ${fmt(total)} (${pct}%)</b></div>
      <div style="background:#eee;border-radius:4px;height:10px"><div style="width:${pct}%;background:${color};height:10px;border-radius:4px"></div></div></div>`;
  };

  function render() {
    const tabla = encontrarTabla();
    if (!tabla) { panel.remove(); return; }
    if (!panel.isConnected) document.body.appendChild(panel);
    const filas = leerFilas(tabla);
    const sin = filas.filter((f) => f.sinFactura);
    const sinConRmv = sin.filter((f) => f.conRemision);
    const facturados = filas.length - sin.length;
    const porCerrar = filas.filter((f) => !f.sinFactura);
    const etapasCierre = agrupar(porCerrar, 'proceso');
    const montoPend = sin.reduce((s, f) => s + (f.monto || 0) * f.peso, 0);
    const montoConRmv = sinConRmv.reduce((s, f) => s + (f.monto || 0) * f.peso, 0);
    const hayMontos = sin.some((f) => f.monto != null);
    const conMonto = sin.filter((f) => f.monto != null).length, sinNV = sin.filter((f) => !f.nv).length;
    const sinConServ = sin.filter((f) => f.servicios.length);
    const montoServ = sin.reduce((a, f) => a + f.montoServicios * f.peso, 0);
    const hayItems = sin.some((f) => f.items.length);

    const listos = sin.filter((f) => f.listo);
    const montoListos = listos.reduce((a, f) => a + (f.monto || 0) * f.peso, 0);
    const servListos = listos.reduce((a, f) => a + f.montoServicios * f.peso, 0);
    const criticos = sin.filter((f) => f.dias > CONFIG.diasCritico), enAlerta = sin.filter((f) => f.dias > CONFIG.diasAlerta);
    const masViejo = Math.max(0, ...sin.map((f) => f.dias || 0));
    // Meta del mes si se facturan los servicios de los pedidos listos, y si se factura todo lo pendiente
    let proyeccion = '';
    if (metaMes && !metaMes.error && metaMes.meta > 0 && hayItems) {
      const pct = (extra) => Math.round((metaMes.venta + extra) / metaMes.meta * 100);
      const falta = metaMes.meta - metaMes.venta - servListos;
      proyeccion = `<div>Con los servicios listos (${pesos(servListos)}): <b style="color:${falta <= 0 ? '#28a745' : '#a15c00'}">${pct(servListos)}%</b>${metaMes.venta >= metaMes.meta ? '' : falta <= 0 ? ' · alcanza la meta' : ` · faltarían ${pesos(falta)}`}</div>
        <div style="color:#555">Con todos los servicios pendientes: <b>${pct(montoServ)}%</b></div>`;
    }

    filas.forEach((f) => {
      if (!f.tdId) return;
      const color = !f.sinFactura ? '' : f.dias > CONFIG.diasCritico ? CONFIG.colorCritico : f.dias > CONFIG.diasAlerta ? CONFIG.colorAlerta : '';
      f.tdId.style.boxShadow = color ? `inset 5px 0 ${color}` : '';
      f.tdId.title = color ? `Pendiente hace ${f.dias} días` : '';
    });
    filas.forEach((f) => { f.tr.style.background = !f.sinFactura ? CONFIG.colorPorCerrar : f.conRemision ? CONFIG.colorConRemision : CONFIG.colorSinFactura; });

    const hayAno = !!(metaMes && metaMes.meses?.some((m) => m.nombre === metaMes.mes)), verAno = vistaAno && hayAno;
    const scroll = panel.querySelector('#tm-cuerpo')?.scrollTop || 0;
    panel.innerHTML = `
      <div id="tm-hdr" style="padding:8px 10px;background:#1f6fb2;color:#fff;border-radius:8px 8px 0 0;cursor:move;user-select:none;display:flex;justify-content:space-between" title="Arrastra para mover · clic para contraer · doble clic para volver a la posición inicial">
        <b>Por facturar: ${sin.length} de ${filas.length}</b><span>${colapsado ? '▲' : '▼'}</span></div>
      <div id="tm-cuerpo" style="padding:10px;max-height:calc(100vh - 80px);overflow:auto;box-sizing:border-box;${colapsado ? 'display:none' : ''}">
        ${barra(facturados, filas.length, '#1f6fb2', 'Facturados')}
        ${barra(sinConRmv.length, sin.length, '#28a745', 'Pendientes que ya tienen remisión (RMV)')}
        ${sin.length && !sinConRmv.length ? '<small style="color:#888">Ninguno de los pendientes tiene número en la columna RMV.</small>' : ''}
        ${verAno ? graficaMeta() : pistaMeta()}
        ${hayAno ? `<button id="tm-vista" style="font-size:11px;margin-bottom:4px">${verAno ? 'Ver solo este mes' : 'Ver los 12 meses'}</button>` : ''}
        ${proyeccion}
        <div style="margin-top:6px"><b>Listos para facturar: ${listos.length} de ${sin.length}</b>${hayMontos ? ` · <b>${pesos(montoListos)}</b>` : ''}</div>
        <div>Monto por facturar: <b>${hayMontos ? pesos(montoPend) : '—'}</b></div>
        <div>…de eso con remisión: <b>${hayMontos ? pesos(montoConRmv) : '—'}</b></div>
        <div>Servicios por facturar: <b>${hayItems ? `${sinConServ.length} pedidos · ${pesos(montoServ)}` : '—'}</b></div>
        ${sin.length ? `<div style="color:${conMonto < sin.length ? '#a15c00' : '#28a745'}">${conMonto < sin.length ? '⚠ Montos incompletos: ' : 'Montos completos: '}${conMonto} de ${sin.length} pedidos${sinNV ? ` (${sinNV} sin NV)` : ''}</div>` : ''}
        ${enAlerta.length ? `<div id="tm-antiguos" title="Clic para ver la lista" style="margin-top:6px;padding:4px 6px;border-left:4px solid ${criticos.length ? CONFIG.colorCritico : CONFIG.colorAlerta};background:#fdf3f2;cursor:pointer">${criticos.length ? `<b>${criticos.length}</b> con más de ${CONFIG.diasCritico} días · ` : ''}<b>${enAlerta.length}</b> con más de ${CONFIG.diasAlerta} · el más antiguo: ${masViejo} días</div>` : ''}
        <div style="margin-top:8px;padding-top:6px;border-top:1px solid #eee"><b style="background:${CONFIG.colorPorCerrar};padding:0 4px">Facturados por cerrar: ${porCerrar.length}</b>
          ${etapasCierre.slice(0, 5).map((g) => `<div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(g.nombre)}</span><b>${g.cantidad}</b></div>`).join('')}</div>
        <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">
          <button id="tm-consultar" ${consultando ? 'disabled' : ''} title="Lee en las NV los montos que faltan, los vencidos y los que dieron error">Consultar montos</button>
          <button id="tm-forzar" ${consultando ? 'disabled' : ''} title="Vuelve a leer la NV de todos los pendientes, aunque ya esté guardada">Actualizar todo</button>
          <button id="tm-listos">Listos para facturar</button>
          <button id="tm-detalle">Ver detalle</button>
          <button id="tm-cierre">Por cerrar</button>
          <button id="tm-excel">Excel</button>
          ${filas.length ? '' : '<button id="tm-diag" title="Copia el HTML de la tabla para enviarlo">Copiar diagnóstico</button>'}
        </div>
        <small id="tm-estado" style="color:#666">${esc(estadoConsulta)}</small>
      </div>`;

    panel.querySelector('#tm-hdr').onclick = () => { if (arrastrado) { arrastrado = false; return; } colapsado = !colapsado; render(); };
    panel.querySelector('#tm-cuerpo').scrollTop = scroll;
    if (!moviendo) aplicarPosicion();
    animarCarrito();
    panel.querySelector('#tm-cierre').onclick = () => abrirDetalle(leerFilas(tabla), { estado: 'fact', pestana: 'Facturados por cerrar' });
    const vista = panel.querySelector('#tm-vista');
    if (vista) vista.onclick = () => { vistaAno = !vistaAno; localStorage.setItem(LS_VISTA, vistaAno ? 'ano' : 'mes'); render(); };
    const grafica = panel.querySelector('#tm-meses');
    if (grafica) {
      const info = panel.querySelector('#tm-mes-info'), actual = info.innerHTML;
      const mostrar = (e) => { const c = e.target.closest('[data-mes]'); if (c) info.innerHTML = textoMes(metaMes.meses[+c.dataset.mes]); };
      grafica.onmouseover = mostrar;
      grafica.addEventListener('focusin', mostrar);
      grafica.onmouseleave = () => { info.innerHTML = actual; };
    }
    panel.querySelector('#tm-listos').onclick = () => abrirDetalle(leerFilas(tabla), { estado: 'listo', pestana: 'Detalle' });
    const antiguos = panel.querySelector('#tm-antiguos');
    if (antiguos) antiguos.onclick = () => abrirDetalle(leerFilas(tabla), { estado: 'pend', pestana: 'Por antigüedad' });
    panel.querySelector('#tm-detalle').onclick = () => abrirDetalle(leerFilas(tabla));
    const diag = panel.querySelector('#tm-diag');
    if (diag) diag.onclick = () => {
      const t = tabla.closest('table');
      const txt = 'URL: ' + location.href + '\nFilas de datos: ' + filasDeDatos(tabla).length +
        '\nTablas en página: ' + document.querySelectorAll('table').length + '\n\n' + t.outerHTML.slice(0, 6000) +
        '\n\n--- siguiente elemento ---\n' + (t.parentElement.nextElementSibling ? t.parentElement.nextElementSibling.outerHTML.slice(0, 3000) : '(nada)');
      navigator.clipboard.writeText(txt).then(() => { diag.textContent = '¡Copiado! Pégalo en el chat'; });
    };
    panel.querySelector('#tm-excel').onclick = () => exportarExcel(leerFilas(tabla), filtroInicial());
    const lanzar = async (forzar) => {
      if (consultando) return;
      consultando = true; estadoConsulta = 'Consultando…';
      render();
      try {
        const { total, errores, sesion } = await consultar(filas, (h, t) => {
          estadoConsulta = `Consultando… ${h}/${t}`;
          const s = panel.querySelector('#tm-estado'); if (s) s.textContent = estadoConsulta;
        }, forzar);
        estadoConsulta = sesion ? 'Consulta detenida: la sesión de la intranet venció. Ingresa de nuevo y repite la consulta.'
          : !total ? 'Los montos ya estaban al día. Usa "Actualizar todo" para volver a leerlos.'
          : 'Consulta terminada ' + new Date().toLocaleTimeString('es-CO') + (errores ? ` · ${errores} con error o sin datos (vuelve a consultar para reintentar)` : '');
      } catch (e) {
        console.error('[Pedidos]', e); estadoConsulta = 'La consulta falló: ' + e.message;
      } finally { consultando = false; render(); }
    };
    panel.querySelector('#tm-consultar').onclick = () => lanzar(false);
    panel.querySelector('#tm-forzar').onclick = () => lanzar(true);
  }

  // ---------- Ventana de detalle ----------
  const fechaMes = (t) => { const m = partesFecha(t); return m ? `${m[3]}-${m[2].padStart(2, '0')}` : ''; };
  const nombreMes = (k) => k ? `${MESES[+k.slice(5) - 1]} ${k.slice(0, 4)}` : '';
  const mesFactKey = (f) => fechaMes(f.fechaFact);

  // Aplica filtros: tipo de servicio y mes/año (por creación o facturación)
  function filtrar(filas, fl) {
    return filas.map((f) => {
      const items = fl.tipo === 'todos' ? f.items : fl.tipo === 'servicios' ? f.items.filter((it) => it.servicio) : f.items.filter((it) => (it.tipo || tipoDe(it.codigo)) === fl.tipo);
      return Object.assign(Object.create(null), f, { itemsF: items, montoF: items.reduce((a, it) => a + (it.valor || 0), 0) * f.peso });
    }).filter((f) => {
      if (fl.tipo !== 'todos' && !f.itemsF.length) return false;
      if (fl.mes) { const k = fl.base === 'fact' ? mesFactKey(f) : fechaMes(f.creado); if (k !== fl.mes) return false; }
      if (fl.estado === 'pend' && !f.sinFactura) return false;
      if (fl.estado === 'listo' && !f.listo) return false;
      if (fl.estado === 'fact' && f.sinFactura) return false;
      if (fl.vendedor && f.vendedor !== fl.vendedor) return false;
      if (fl.buscar) { const q = fl.buscar.toLowerCase(); if (![f.id, f.nv, f.fv, f.rmv, f.cliente, f.vendedor].some((v) => (v || '').toLowerCase().includes(q))) return false; }
      return true;
    });
  }

  const redondo = (n) => Math.round(n * 100) / 100;

  // Cada hoja es una función: se calcula solo cuando se muestra o se exporta
  function hojas(filasTodas, fl) {
    const filas = filtrar(filasTodas, fl);
    const tipoTxt = (f) => [...new Set(f.itemsF.filter((it) => it.servicio).map((it) => it.tipo || tipoDe(it.codigo)))].join(', ');
    const porClave = (clave) => {
      const m = new Map();
      for (const f of filas) {
        const k = clave(f) || '(vacío)';
        const g = m.get(k) || { k, n: 0, rmv: 0, serv: 0, monto: 0, montoF: 0, ids: [], nvs: new Map() };
        g.n++; if (f.nv) g.nvs.set(f.nv, (g.nvs.get(f.nv) || 0) + 1); if (f.conRemision) g.rmv++; if (f.itemsF.some((it) => it.servicio)) g.serv++;
        g.monto += (f.monto || 0) * f.peso; g.montoF += f.montoF; g.ids.push(f.id); m.set(k, g);
      }
      return [...m.values()];
    };
    const etiquetaMonto = fl.tipo === 'todos' ? 'Monto ítems' : `Monto ${fl.tipo}`;
    return {
      'Por vendedor': () => [['Vendedor', 'Pedidos', 'NV distintas', 'Con remisión', 'Con servicios', 'Monto NV', etiquetaMonto, 'Números de NV', 'NV repetidas'],
        ...porClave((f) => f.vendedor).sort((a, b) => b.n - a.n).map((g) => [g.k, g.n, g.nvs.size, g.rmv, g.serv, Math.round(g.monto), Math.round(g.montoF),
          [...g.nvs.keys()].join(', '), [...g.nvs].filter(([, v]) => v > 1).map(([nv, v]) => `${nv} (x${v})`).join(', ')])],
      'NV repetidas': () => {
        const m = new Map();
        // Con un vendedor elegido se listan sus NV, pero con todos los pedidos que las comparten
        const conEstado = Object.assign({}, fl, { estado: 'todos' }), nvs = new Set(filtrar(filasTodas, conEstado).map((f) => f.nv));
        for (const f of filtrar(filasTodas, Object.assign(conEstado, { vendedor: '' }))) {
          if (!f.nv || f.vecesNV < 2 || !nvs.has(f.nv)) continue;
          const g = m.get(f.nv) || { nv: f.nv, ped: [], cliente: f.cliente, vendedor: f.vendedor, monto: f.monto, pend: 0 };
          g.ped.push(f.id); if (f.sinFactura) g.pend++; m.set(f.nv, g);
        }
        return [['NV', 'Veces repetida', 'Pedidos', 'Pedidos sin factura', 'Cliente', 'Vendedor', 'Monto NV'],
          ...[...m.values()].sort((a, b) => b.ped.length - a.ped.length).map((g) => [g.nv, g.ped.length, g.ped.join(', '), g.pend, g.cliente, g.vendedor, g.monto != null ? Math.round(g.monto) : ''])];
      },
      'Por antigüedad': () => [['Pedido', 'Días', 'Creado', 'NV', 'Cliente', 'Vendedor', 'Proceso actual', 'Tiempo restante', 'Listo para facturar', 'Monto NV'],
        ...filas.filter((f) => f.sinFactura).sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1))
          .map((f) => [f.id, f.dias ?? '', f.creado, f.nv, f.cliente, f.vendedor, f.proceso, f.tiempo, f.listo ? 'Sí' : 'No', f.monto != null ? Math.round(f.monto) : ''])],
      'Códigos NV': () => {
        const m = new Map();
        for (const f of filas) for (const it of f.itemsF) {
          const g = m.get(it.codigo) || { codigo: it.codigo, desc: it.descripcion, tipo: it.servicio ? (it.tipo || tipoDe(it.codigo)) : 'No es servicio', cant: 0, valor: 0, ped: new Set() };
          g.cant += it.cantidad * f.peso; g.valor += it.valor * f.peso; g.ped.add(f.id); m.set(it.codigo, g);
        }
        return [['Código', 'Descripción', 'Tipo', 'Cantidad', 'Monto', 'N° pedidos', 'Pedidos'],
          ...[...m.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) || b.cant - a.cant)
            .map((g) => [g.codigo, g.desc, g.tipo, redondo(g.cant), Math.round(g.valor), g.ped.size, [...g.ped].join(', ')])];
      },
      'Por tipo de servicio': () => {
        const m = new Map();
        for (const f of filas) for (const it of f.itemsF.filter((x) => x.servicio)) {
          const t = it.tipo || tipoDe(it.codigo);
          const g = m.get(t) || { t, cant: 0, valor: 0, ped: new Set() };
          g.cant += it.cantidad * f.peso; g.valor += it.valor * f.peso; g.ped.add(f.id); m.set(t, g);
        }
        return [['Tipo', 'Pedidos', 'Cantidad de ítems', 'Monto'], ...[...m.values()].map((g) => [g.t, g.ped.size, redondo(g.cant), Math.round(g.valor)])];
      },
      'Por mes': () => [['Mes/año (creación)', 'Pedidos', 'Con remisión', 'Con servicios', 'Monto NV', etiquetaMonto],
        ...porClave((f) => fechaMes(f.creado)).sort((a, b) => a.k.localeCompare(b.k)).map((g) => [nombreMes(g.k) || g.k, g.n, g.rmv, g.serv, Math.round(g.monto), Math.round(g.montoF)])],
      'Por mes facturación': () => [['Mes/año facturación', 'Pedidos'],
        ...porClave((f) => mesFactKey(f) || 'Pendiente').sort((a, b) => a.k.localeCompare(b.k)).map((g) => [/^\d{4}-/.test(g.k) ? nombreMes(g.k) : g.k, g.n])],
      'Facturados por cerrar': () => {
        const fc = filtrar(filasTodas, Object.assign({}, fl, { estado: 'fact' }));
        return [['Pedido', 'Cliente', 'Vendedor', 'Facturado', 'FV', 'RMV', 'Etapa actual', 'Tiempo restante', 'Días desde factura', 'Monto NV'],
          ...fc.map((f) => [f.id, f.cliente, f.vendedor, f.facturado, f.fv, f.rmv, f.proceso, f.tiempo, diasDesde(f.facturado) ?? '', f.monto != null ? Math.round(f.monto) : ''])];
      },
      'Cierre por etapa': () => [['Etapa actual (facturados)', 'Pedidos', 'Con remisión', 'Pedidos (códigos)'],
        ...agrupar(filtrar(filasTodas, Object.assign({}, fl, { estado: 'fact' })), 'proceso').map((g) => [g.nombre, g.cantidad, g.conRemision, g.ids.join(', ')])],
      'Por proceso': () => [['Proceso actual', 'Pedidos', 'Con remisión', 'Monto NV'],
        ...porClave((f) => f.proceso).sort((a, b) => b.n - a.n).map((g) => [g.k, g.n, g.rmv, Math.round(g.monto)])],
      'Productos por NV': () => {
        const vistas = new Set(), pedidosDe = new Map(), out = [['NV', 'Pedido(s)', 'Cliente', 'Vendedor', 'Código', 'Descripción', 'Tipo', 'Cantidad', 'Precio unit.', 'D%', 'Monto línea']];
        for (const f of filas) if (f.nv) pedidosDe.set(f.nv, [...(pedidosDe.get(f.nv) || []), f.id]);
        for (const f of filas) {
          if (!f.nv || vistas.has(f.nv)) continue; // una NV repetida se lista una sola vez
          vistas.add(f.nv);
          const peds = pedidosDe.get(f.nv).join(', ');
          for (const it of f.itemsF) out.push([f.nv, peds, f.cliente, f.vendedor, it.codigo, it.descripcion, it.servicio ? (it.tipo || tipoDe(it.codigo)) : 'Producto',
            it.cantidad, it.precio != null ? Math.round(it.precio) : '', it.dcto ?? '', Math.round(it.valor)]);
        }
        return out;
      },
      'Detalle': () => [['Pedido', 'Días', 'Creado', 'Facturado', 'COT', 'OTST', 'OC', 'NV', 'Veces NV', 'FV', 'RMV', 'Cliente', 'Vendedor', 'Proceso actual', 'Fecha facturación', 'Mes facturación', 'Monto NV', 'Tipo servicio', 'Códigos', 'Cantidad ítems', 'Cantidad servicios', etiquetaMonto, 'Estado', 'Listo para facturar'],
        ...filas.map((f) => [f.id, f.dias ?? '', f.creado, f.facturado, f.cot, f.otst, f.oc, f.nv, f.vecesNV > 1 ? `${f.vecesNV} (repetida)` : f.vecesNV, f.fv || '(vacía)', f.rmv, f.cliente, f.vendedor, f.proceso,
          f.fechaFact || '', f.mesFact || '', f.monto != null ? Math.round(f.monto) : '', tipoTxt(f),
          f.itemsF.map((it) => `${it.codigo} (x${it.cantidad})`).join(', '), f.itemsF.reduce((a, it) => a + it.cantidad, 0),
          f.itemsF.filter((it) => it.servicio).reduce((a, it) => a + it.cantidad, 0), Math.round(f.montoF),
          !f.sinFactura ? 'Facturado' : f.conRemision ? 'Por facturar (con remisión)' : 'Por facturar', f.listo ? 'Sí' : 'No'])],
    };
  }

  const filtroInicial = () => ({ tipo: 'todos', mes: '', base: 'creado', estado: 'pend', vendedor: '', buscar: '' });
  const filtroActual = filtroInicial(); // lo recuerda "Ver detalle" mientras la página esté abierta

  // Cuántos pedidos del filtro tienen leídas las líneas de su NV (sin contar el filtro de tipo, que los ocultaría)
  function cobertura(filas, fl) {
    const base = filtrar(filas, Object.assign({}, fl, { tipo: 'todos' }));
    return { con: base.filter((f) => f.items.length).length, total: base.length };
  }

  // Números de pedido y de NV como enlaces. Las columnas de cantidades traen números, no texto, y quedan igual.
  function enlazar(columna, v) {
    const url = /^pedidos?(\(s\))?( \(códigos\))?$/i.test(columna) ? CONFIG.urlPedido : /^(nv|números de nv)$/i.test(columna) ? CONFIG.urlNV : null;
    if (!url || typeof v !== 'string') return esc(v);
    return v.split(', ').map((n) => /^\d+$/.test(n) ? `<a href="${url(n)}" target="_blank" rel="noopener">${n}</a>` : esc(n)).join(', ');
  }

  // Texto para pegar en un mensaje: pedidos agrupados por vendedor, los más antiguos primero
  function textoLista(lista, fl) {
    const titulo = { pend: 'Pedidos por facturar', listo: 'Pedidos listos para facturar', fact: 'Pedidos facturados por cerrar', todos: 'Pedidos' }[fl.estado];
    const montoDe = (f) => fl.tipo === 'todos' ? (f.monto == null ? null : f.monto * f.peso) : f.montoF;
    const grupos = new Map();
    for (const f of lista) { const k = f.vendedor || '(sin vendedor)'; grupos.set(k, [...(grupos.get(k) || []), f]); }
    return [...grupos].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true })).map(([vendedor, fs]) => {
      const leidos = fs.filter((f) => montoDe(f) != null), total = leidos.reduce((a, f) => a + montoDe(f), 0);
      const lineas = [...fs].sort((a, b) => (b.dias ?? -1) - (a.dias ?? -1)).map((f) => ['• Pedido ' + f.id, f.nv ? 'NV ' + f.nv : 'sin NV', f.cliente, f.proceso,
        f.dias != null ? `${f.dias} ${f.dias === 1 ? 'día' : 'días'}` : '', montoDe(f) != null ? pesos(montoDe(f)) + (f.vecesNV > 1 ? ' (NV compartida)' : '') : 'monto sin leer'].filter(Boolean).join(' · '));
      return `${titulo} – ${vendedor}: ${fs.length}${leidos.length ? ` · ${pesos(total)}${leidos.length < fs.length ? ` (montos de ${leidos.length} de ${fs.length})` : ''}` : ''}\n${lineas.join('\n')}`;
    }).join('\n\n');
  }

  function abrirDetalle(filas, opc = {}) {
    document.getElementById('tm-modal')?.remove();
    // "Por cerrar" abre con su propio filtro, para no cambiar el de "Ver detalle"
    const fl = opc.estado ? Object.assign(filtroInicial(), { estado: opc.estado }) : filtroActual;
    let pestana = opc.pestana ? Math.max(0, Object.keys(hojas(filas, fl)).indexOf(opc.pestana)) : 0, orden = { col: -1, asc: true };
    const meses = (base) => [...new Set(filas.map((f) => base === 'fact' ? mesFactKey(f) : fechaMes(f.creado)).filter(Boolean))].sort().reverse();
    const vendedores = [...new Set(filas.map((f) => f.vendedor).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
    const sel = 'padding:3px;margin-right:8px';
    const modal = document.createElement('div');
    modal.id = 'tm-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;font:13px Arial,sans-serif';
    modal.innerHTML = `<div style="background:#fff;width:min(1250px,96vw);max-height:92vh;display:flex;flex-direction:column;border-radius:8px">
      <div style="padding:10px 14px;background:#1f6fb2;color:#fff;border-radius:8px 8px 0 0;display:flex;justify-content:space-between;align-items:center">
        <b>Detalle de pedidos</b>
        <span><button id="tm-m-diagnv" title="Copia el HTML de una NV para revisar el monto">Diagnóstico NV</button> <button id="tm-m-copiar" title="Copia como texto los pedidos que cumplen los filtros, para pegarlos en un mensaje. Elige un vendedor para copiar solo los suyos.">Copiar lista</button> <button id="tm-m-excel">Exportar Excel (con filtros)</button> <button id="tm-m-cerrar">Cerrar</button></span></div>
      <div style="padding:8px 14px;border-bottom:1px solid #eee">
        Estado: <select id="tm-f-estado" style="${sel}"><option value="pend">Por facturar</option><option value="listo">Listos para facturar</option><option value="fact">Facturados</option><option value="todos">Todos</option></select>
        Tipo: <select id="tm-f-tipo" style="${sel}"><option value="todos">Todos los ítems</option><option value="servicios">Solo servicios</option>
          ${CONFIG.tiposServicio.map((t) => `<option value="${t.nombre}">${t.nombre} (${t.prefijos.join('/')})</option>`).join('')}</select>
        Mes/año de: <select id="tm-f-base" style="${sel}"><option value="creado">Creación</option><option value="fact">Facturación</option></select>
        <select id="tm-f-mes" style="${sel}"></select>
        Vendedor: <select id="tm-f-vendedor" style="${sel}"><option value="">Todos</option>${vendedores.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}</select>
        <input id="tm-f-buscar" placeholder="Buscar pedido, NV, cliente…" style="padding:3px;width:180px;margin-right:8px">
        <span id="tm-f-res" style="color:#555"></span>
      </div>
      <div id="tm-m-tabs" style="padding:8px 14px;display:flex;gap:6px;flex-wrap:wrap"></div>
      <div id="tm-m-cuerpo" style="padding:0 14px 14px;overflow:auto"></div></div>`;
    document.body.appendChild(modal);
    const $ = (q) => modal.querySelector(q);
    const llenarMeses = () => { $('#tm-f-mes').innerHTML = '<option value="">Todos los meses</option>' + meses(fl.base).map((k) => `<option value="${k}">${nombreMes(k)}</option>`).join(''); $('#tm-f-mes').value = fl.mes; if ($('#tm-f-mes').value !== fl.mes) fl.mes = ''; };
    $('#tm-f-estado').value = fl.estado; $('#tm-f-tipo').value = fl.tipo; $('#tm-f-base').value = fl.base; llenarMeses();
    $('#tm-f-vendedor').value = fl.vendedor; if ($('#tm-f-vendedor').value !== fl.vendedor) fl.vendedor = $('#tm-f-vendedor').value = '';

    const pintar = () => {
      const h = hojas(filas, fl), nombres = Object.keys(h);
      $('#tm-m-tabs').innerHTML = nombres.map((p, i) => `<button data-p="${i}" style="${i === pestana ? 'font-weight:bold' : ''}">${p}</button>`).join('');
      $('#tm-m-tabs').querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => { pestana = +b.dataset.p; orden = { col: -1, asc: true }; pintar(); }; });
      const filtradas = filtrar(filas, fl);
      const cob = cobertura(filas, fl);
      $('#tm-f-res').textContent = `${filtradas.length} pedidos · ${pesos(filtradas.reduce((a, f) => a + f.montoF, 0))}` + (cob.con < cob.total ? ` · ⚠ montos de ${cob.con} de ${cob.total}` : '');
      const rows = h[nombres[pestana]](), cab = rows[0];
      let cuerpo = rows.slice(1);
      if (orden.col >= 0) cuerpo = [...cuerpo].sort((a, b) => {
        const x = a[orden.col], y = b[orden.col];
        const r = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true });
        return orden.asc ? r : -r;
      });
      const montos = cab.map((c, i) => /monto/i.test(c) ? i : -1).filter((i) => i >= 0);
      // En la hoja de antigüedad (solo pendientes) los días van con el color de la alerta
      const iDias = nombres[pestana] === 'Por antigüedad' ? cab.indexOf('Días') : -1;
      const colorDias = (v, i) => i !== iDias ? '' : v > CONFIG.diasCritico ? `;font-weight:bold;color:${CONFIG.colorCritico}` : v > CONFIG.diasAlerta ? ';font-weight:bold;color:#a15c00' : '';
      $('#tm-m-cuerpo').innerHTML = `<table style="border-collapse:collapse;width:100%">
        <thead><tr>${cab.map((c, i) => `<th data-c="${i}" style="text-align:left;border-bottom:2px solid #1f6fb2;padding:4px 6px;cursor:pointer;position:sticky;top:0;background:#fff">${esc(c)} ${orden.col === i ? (orden.asc ? '▲' : '▼') : '↕'}</th>`).join('')}</tr></thead>
        <tbody>${cuerpo.map((r) => `<tr>${r.map((v, i) => `<td style="border-bottom:1px solid #eee;padding:4px 6px${colorDias(v, i)}">${montos.includes(i) && v !== '' ? esc(pesos(v)) : enlazar(cab[i], v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      $('#tm-m-cuerpo').querySelectorAll('[data-c]').forEach((th) => { th.onclick = () => { const c = +th.dataset.c; orden = { col: c, asc: orden.col === c ? !orden.asc : true }; pintar(); }; });
    };
    $('#tm-f-estado').onchange = (e) => { fl.estado = e.target.value; pintar(); };
    $('#tm-f-tipo').onchange = (e) => { fl.tipo = e.target.value; pintar(); };
    $('#tm-f-base').onchange = (e) => { fl.base = e.target.value; fl.mes = ''; llenarMeses(); pintar(); };
    $('#tm-f-mes').onchange = (e) => { fl.mes = e.target.value; pintar(); };
    $('#tm-f-vendedor').onchange = (e) => { fl.vendedor = e.target.value; pintar(); };
    let esperaBuscar;
    $('#tm-f-buscar').value = fl.buscar || '';
    $('#tm-f-buscar').oninput = (e) => { fl.buscar = e.target.value.trim(); clearTimeout(esperaBuscar); esperaBuscar = setTimeout(pintar, 200); };
    $('#tm-m-cerrar').onclick = () => modal.remove();
    $('#tm-m-diagnv').onclick = async (e) => {
      const f = filas.find((x) => x.nv && x.items && x.items.length) || filas.find((x) => x.nv);
      if (!f) return;
      const doc = await traerHTML(CONFIG.urlNV(f.nv));
      const t = [...doc.querySelectorAll('table')].find((x) => /c[oó]digo|referencia/i.test(x.textContent));
      const txt = `NV ${f.nv}\nItems leídos: ${JSON.stringify(leerItemsNV(doc).slice(0, 3))}\nMonto leído: ${leerMontoNV(doc)}\n\n` + (t ? t.outerHTML.slice(0, 8000) : doc.body.innerHTML.slice(0, 8000));
      await navigator.clipboard.writeText(txt);
      e.target.textContent = '¡Copiado! Pégalo en el chat';
    };
    $('#tm-m-copiar').onclick = async (e) => {
      const b = e.target, lista = filtrar(filas, fl);
      try {
        if (lista.length) await navigator.clipboard.writeText(textoLista(lista, fl));
        b.textContent = lista.length ? `¡Copiados ${lista.length} pedidos!` : 'No hay pedidos para copiar';
      } catch (err) { b.textContent = 'No se pudo copiar'; }
      setTimeout(() => { b.textContent = 'Copiar lista'; }, 2500);
    };
    $('#tm-m-excel').onclick = () => exportarExcel(filas, fl);
    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    pintar();
  }

  // ---------- Exportar a Excel ----------
  function exportarExcel(filas, fl) {
    if (typeof XLSX === 'undefined') { alert('No se cargó la librería de Excel. Revisa la línea @require del script.'); return; }
    const libro = XLSX.utils.book_new();
    const cob = cobertura(filas, fl);
    const resumen = [['Filtros del archivo', 'Valor'],
      ['Estado', { pend: 'Por facturar', listo: 'Listos para facturar', fact: 'Facturados', todos: 'Todos' }[fl.estado]],
      ['Tipo', fl.tipo === 'todos' ? 'Todos los ítems' : fl.tipo],
      ['Mes', fl.mes ? `${nombreMes(fl.mes)} (${fl.base === 'fact' ? 'facturación' : 'creación'})` : 'Todos'],
      ['Vendedor', fl.vendedor || 'Todos'],
      ['Búsqueda', fl.buscar || '(ninguna)'],
      ['Pedidos con montos leídos', `${cob.con} de ${cob.total}`],
      ['Aviso', cob.con < cob.total ? 'Montos incompletos: los pedidos sin leer suman $0' : 'Montos completos']];
    for (const [nombre, calcular] of Object.entries(Object.assign({ 'Filtros y avisos': () => resumen }, hojas(filas, fl)))) {
      const rows = calcular();
      const hoja = XLSX.utils.aoa_to_sheet(rows);
      hoja['!cols'] = rows[0].map((c) => ({ wch: Math.max(12, c.length + 2) }));
      XLSX.utils.book_append_sheet(libro, hoja, nombre);
    }
    const d = new Date();
    XLSX.writeFile(libro, `pedidos_${{ pend: 'por_facturar', listo: 'listos_para_facturar', fact: 'facturados', todos: 'todos' }[fl.estado]}_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.xlsx`);
  }

  // Re-lee la tabla cuando la página cambia (filtros, paginación, AJAX)
  let t;
  const esConfeti = (m) => [...m.addedNodes, ...m.removedNodes].every((n) => n.classList?.contains('tm-confeti'));
  new MutationObserver((muts) => {
    if (muts.every((m) => esConfeti(m) || panel.contains(m.target) || m.target.closest?.('.tm-filtros, #tm-cot') || document.getElementById('tm-modal')?.contains(m.target))) return;
    clearTimeout(t); t = setTimeout(render, 500);
  }).observe(document.body, { childList: true, subtree: true });
  render();
  actualizarMetaMes();
  // Con la pestaña en segundo plano no se consulta; al volver, se actualiza si ya tocaba
  const cadaMeta = CONFIG.refrescarMetaCadaMin * 60e3;
  setInterval(() => { if (!document.hidden) actualizarMetaMes(); }, cadaMeta);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - ultimaMeta >= cadaMeta) actualizarMetaMes(); });
})();
} catch (e) { console.error('[Pedidos]', e); }

// ==================================================================
// PARTE 2: FILTROS Y ORDEN EN COTIZACIONES ABIERTAS Y PEDIDOS CON OTST
// ==================================================================
try {
(function () {
  'use strict';

  // ======================= CONFIGURACIÓN =======================
  const CONFIG = {
    // Dirección de una OT, con {OT} donde va el número. Vacío = se copia de los enlaces
    // que ya trae la columna OTST de la tabla "Pedidos con OTST" de esta misma página.
    urlOT: '',
    abrirEnPestanaNueva: true,
  };
  // ==============================================================

  const LS_URL = 'tm_cot_url_ot';
  // Columnas de cada tabla y cómo se ordena cada una
  const COLUMNAS_COT = {
    'n': 'numero', 'creación': 'fecha', 'vendedor': 'texto', 'cliente': 'texto', 'contacto': 'texto',
    'probabilidad': 'nivel', 'otst': 'numero', 'total': 'numero', 'estado': 'texto', 'seguimiento': 'fecha', 'cierre': 'fecha',
  };
  const COLUMNAS_PED = {
    'id': 'numero', 'creado': 'fecha', 'facturado': 'fecha', 'cot': 'numero', 'otst': 'numero', 'oc': 'texto', 'nv': 'numero', 'fv': 'numero', 'rmv': 'numero',
    'doc envío': 'texto', 'cliente': 'texto', 'vendedor': 'texto', 'proceso actual': 'texto', 'tiempo restante': 'tiempo', 'estado': 'texto',
  };
  const NIVELES = { baja: 1, media: 2, alta: 3 };

  const limpio = (t) => (t || '').replace(/\s+/g, ' ').trim();
  const sinTildes = (t) => limpio(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const pesos = (n) => '$ ' + Math.round(n).toLocaleString('es-CO');
  const comparar = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;

  // "$3.084.444" → 3084444 · "$3.084.444,50" → 3084444.5
  function numero(t) {
    const s = (t || '').replace(/[^\d.,-]/g, '').replace(/\./g, '').replace(',', '.');
    const n = parseFloat(s);
    return isNaN(n) ? null : n;
  }
  function fecha(t) {
    const m = (t || '').match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
    return m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : null;
  }
  // "atrasado en 43h 46m 43s" → segundos en negativo, para que lo más atrasado quede primero
  function tiempo(t) {
    const unidad = { sem: 604800, d: 86400, h: 3600, m: 60, s: 1 };
    const partes = [...(t || '').matchAll(/(\d+)\s*(sem|d|h|m|s)/gi)];
    const total = partes.reduce((a, p) => a + p[1] * unidad[p[2].toLowerCase()], 0);
    return partes.length ? (/atrasad/i.test(t) ? -total : total) : null;
  }
  function valorOrden(texto, tipo) {
    if (tipo === 'numero') return numero(texto);
    if (tipo === 'fecha') return fecha(texto);
    if (tipo === 'tiempo') return tiempo(texto);
    if (tipo === 'nivel') return NIVELES[sinTildes(texto)] || null;
    return esVacio(texto) ? null : limpio(texto);
  }

  // ---------- Lectura de tablas ----------
  function encabezados(tr) {
    return [...tr.children].map((c) => limpio(c.textContent).toLowerCase().replace(/[^a-záéíóúñ0-9 ]/g, '').trim());
  }
  function filasDe(trHead) {
    const n = trHead.children.length;
    return [...trHead.closest('table').querySelectorAll('tr')]
      .filter((tr) => tr !== trHead && tr.querySelectorAll(':scope > td').length >= n - 1);
  }
  // Puede haber dos encabezados iguales: el real y una copia fija que la página muestra al bajar.
  function buscarTabla(requeridas) {
    const heads = [];
    for (const tr of document.querySelectorAll('tr')) {
      if (tr.children.length < requeridas.length) continue;
      const h = encabezados(tr);
      if (requeridas.every((c) => h.includes(c))) heads.push(tr);
    }
    const head = heads.find((tr) => filasDe(tr).length);
    return head ? { head, heads, columnas: encabezados(head), filas: filasDe(head) } : null;
  }

  // ---------- Enlaces a la OT ----------
  // Mira los enlaces de la columna OTST en "Pedidos con OTST" y deduce la dirección.
  function aprenderEnlaces() {
    const exactos = new Map(), votos = new Map();
    const t = buscarTabla(['otst', 'facturado', 'nv']);
    if (t) {
      const i = t.columnas.indexOf('otst');
      for (const tr of t.filas) {
        const a = tr.children[i] && tr.children[i].querySelector('a[href]');
        const ot = a && limpio(a.textContent);
        if (!ot || !/^\d+$/.test(ot) || !/^https?:$/.test(a.protocol)) continue;
        exactos.set(ot, a.href);
        const plantilla = a.href.replace(new RegExp(`(?<!\\d)${ot}(?!\\d)`, 'g'), '{OT}');
        if (plantilla !== a.href) votos.set(plantilla, (votos.get(plantilla) || 0) + 1);
      }
    }
    let plantilla = CONFIG.urlOT;
    if (!plantilla && votos.size) {
      plantilla = [...votos].sort((a, b) => b[1] - a[1])[0][0];
      localStorage.setItem(LS_URL, plantilla);
    }
    if (!plantilla) plantilla = localStorage.getItem(LS_URL) || '';
    return (ot) => (!CONFIG.urlOT && exactos.get(ot)) || (plantilla ? plantilla.split('{OT}').join(ot) : '');
  }

  // Devuelve cuántas OT quedaron sin enlace
  function ponerEnlaces(t) {
    const i = t.columnas.indexOf('otst');
    const pendientes = t.filas.map((tr) => tr.children[i])
      .filter((td) => td && !td.querySelector('a') && /^[1-9]\d*$/.test(limpio(td.textContent)));
    if (!pendientes.length) return 0;
    const urlDe = aprenderEnlaces();
    let faltan = 0;
    for (const td of pendientes) {
      const ot = limpio(td.textContent), url = urlDe(ot);
      if (!url) { faltan++; continue; }
      const a = document.createElement('a');
      a.href = url;
      a.textContent = ot;
      a.title = 'Abrir la OT ' + ot;
      if (CONFIG.abrirEnPestanaNueva) { a.target = '_blank'; a.rel = 'noopener'; }
      td.replaceChildren(a);
    }
    return faltan;
  }

  // ---------- Barra de filtros ----------
  const estilos = document.createElement('style');
  estilos.textContent = `
    .tm-filtros { display:flex; flex-wrap:wrap; gap:8px; align-items:center; padding:8px; margin:6px 0; background:#f3f7fb; border:1px solid #cfe0ee; border-radius:5px; font-size:12px; }
    .tm-filtros label { display:inline-flex; gap:4px; align-items:center; margin:0; font-weight:normal; }
    .tm-filtros select, .tm-filtros input { font-size:12px; padding:2px 4px; margin:0; width:auto; max-width:220px; }
    .tm-filtros input.tm-valor { width:95px; }
    .tm-filtros .tm-aviso { color:#a15c00; flex-basis:100%; }
    .tm-filtros .tm-aviso:empty { display:none; }
    .tm-leyenda { flex-basis:100%; display:flex; flex-wrap:wrap; gap:4px 14px; align-items:center; color:#444; }
    .tm-leyenda span { display:inline-flex; gap:5px; align-items:center; }
    .tm-leyenda i { display:inline-block; width:16px; height:12px; border:1px solid #bbb; box-sizing:border-box; }
    .tm-leyenda i.tm-borde { width:5px; height:14px; border:0; }
    .tm-ordenable { cursor:pointer; }
    .tm-ordenable:hover { text-decoration:underline; }
    .tm-ordenable::after { content:' ↕'; color:#9db4c6; font-weight:normal; }
    .tm-ordenable[data-tm-orden="1"]::after { content:' ▲'; color:#1f6fb2; }
    .tm-ordenable[data-tm-orden="-1"]::after { content:' ▼'; color:#1f6fb2; }
    tr.tm-oculta { display:none !important; }`;
  document.head.appendChild(estilos);

  const poner = (el, texto) => { if (el.textContent !== texto) el.textContent = texto; };

  // Pone la barra de filtros y el orden por columna a una tabla. Opciones:
  //   id, requeridas (encabezados que identifican la tabla), columnas (tipo de orden de cada una), campos (HTML de los filtros),
  //   listas (columnas con lista desplegable: { todos, comparar }), buscarEn (columnas del buscador),
  //   pasa(val, filtro) = filtros propios, resumen(visibles) = texto extra del conteo, preparar(t) = devuelve un aviso o ''.
  function tablaConFiltros(op) {
    const filtro = {}, orden = { col: null, dir: 1 }, posicionOriginal = new WeakMap();
    let contador = 0, retirado = false, espera = null;

    const barra = document.createElement('div');
    barra.id = op.id;
    barra.className = 'tm-filtros';
    barra.innerHTML = `${op.campos}
      <button type="button">Limpiar</button>
      <b class="tm-cuenta"></b>
      <span class="tm-aviso"></span>${op.leyenda || ''}`;
    const campos = [...barra.querySelectorAll('[data-f]')];
    campos.forEach((c) => { filtro[c.dataset.f] = ''; });
    const cambio = (e) => {
      e.stopPropagation();
      if (!e.target.dataset.f) return;
      filtro[e.target.dataset.f] = e.target.value;
      aplicar();
    };
    barra.addEventListener('input', cambio);
    barra.addEventListener('change', cambio);
    barra.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });
    barra.querySelector('button').addEventListener('click', () => {
      campos.forEach((c) => { c.value = ''; filtro[c.dataset.f] = ''; });
      orden.col = null;
      aplicar();
    });

    function llenarLista(nombre, textos, { todos, comparar: comparador }) {
      const sel = barra.querySelector(`[data-f="${nombre}"]`);
      const cuenta = new Map();
      textos.forEach((x) => { if (x) cuenta.set(x, (cuenta.get(x) || 0) + 1); });
      if (filtro[nombre] && !cuenta.has(filtro[nombre])) cuenta.set(filtro[nombre], 0);
      const opciones = [...cuenta].sort((a, b) => comparador(a[0], b[0]));
      const firma = JSON.stringify(opciones);
      if (sel.dataset.firma === firma) return;
      sel.dataset.firma = firma;
      sel.replaceChildren(new Option(todos, ''), ...opciones.map(([v, n]) => new Option(`${v} (${n})`, v)));
      sel.value = filtro[nombre];
    }

    // Si sigue instalado el script separado de cotizaciones, esta barra se retira para no duplicarla.
    function hayOtraCopia() {
      const otra = [...document.querySelectorAll('#' + op.id)].find((b) => b !== barra);
      if (!otra) return false;
      retirado = true;
      observador.disconnect();
      barra.remove();
      const aviso = document.createElement('span');
      aviso.style.cssText = 'color:#b00;flex-basis:100%';
      aviso.textContent = 'Tienes instalado también el script separado "Cotizaciones abiertas". Elimínalo en Tampermonkey y recarga: ya viene incluido en el de pedidos.';
      otra.appendChild(aviso);
      return true;
    }

    function aplicar() {
      if (retirado || hayOtraCopia()) return;
      const t = buscarTabla(op.requeridas);
      if (!t) return;
      const tabla = t.head.closest('table');
      if (barra.nextElementSibling !== tabla) tabla.before(barra);

      const aviso = op.preparar ? op.preparar(t) : '';

      // Encabezados con clic para ordenar
      for (const head of t.heads) {
        [...head.children].forEach((th, i) => {
          const col = t.columnas[i];
          if (!op.columnas[col]) return;
          if (!th.classList.contains('tm-ordenable')) {
            th.classList.add('tm-ordenable');
            th.title = 'Clic para ordenar';
            th.addEventListener('click', (e) => {
              e.preventDefault();
              if (orden.col !== col) { orden.col = col; orden.dir = 1; }
              else if (orden.dir === 1) orden.dir = -1;
              else orden.col = null; // tercer clic: orden original
              aplicar();
            });
          }
          th.dataset.tmOrden = orden.col === col ? orden.dir : 0;
        });
      }

      const texto = (tr, col) => limpio(tr.children[t.columnas.indexOf(col)]?.textContent);
      t.filas.forEach((tr) => { if (!posicionOriginal.has(tr)) posicionOriginal.set(tr, contador++); });
      for (const [col, lista] of Object.entries(op.listas)) llenarLista(col, t.filas.map((tr) => texto(tr, col)), lista);

      // Ordenar (los vacíos siempre al final)
      const tipo = op.columnas[orden.col];
      const claves = new Map(t.filas.map((tr) => [tr, orden.col ? valorOrden(texto(tr, orden.col), tipo) : null]));
      const ordenadas = [...t.filas].sort((a, b) => {
        const x = claves.get(a), y = claves.get(b);
        let r = 0;
        if (x === null || y === null) r = (x === null) - (y === null);
        else r = (tipo === 'texto' ? comparar(x, y) : x - y) * orden.dir;
        return r || posicionOriginal.get(a) - posicionOriginal.get(b);
      });
      if (ordenadas.some((tr, i) => tr !== t.filas[i])) {
        const marca = document.createComment('');
        t.filas[0].before(marca);
        marca.before(...ordenadas);
        marca.remove();
      }

      // Filtrar
      const palabras = sinTildes(filtro.buscar).split(' ').filter(Boolean);
      const visibles = [];
      for (const tr of ordenadas) {
        const val = (col) => texto(tr, col);
        const todo = sinTildes(op.buscarEn.map(val).join(' '));
        const pasa = palabras.every((p) => todo.includes(p))
          && Object.keys(op.listas).every((c) => !filtro[c] || val(c) === filtro[c])
          && op.pasa(val, filtro);
        tr.classList.toggle('tm-oculta', !pasa);
        if (!pasa) continue;
        // Si la página alterna colores con clases odd/even, se reparten de nuevo
        if (tr.classList.contains('odd') || tr.classList.contains('even')) {
          tr.classList.toggle('odd', visibles.length % 2 === 0);
          tr.classList.toggle('even', visibles.length % 2 === 1);
        }
        visibles.push(val);
      }
      poner(barra.querySelector('.tm-cuenta'), `${visibles.length} de ${t.filas.length}${op.resumen(visibles)}`);
      poner(barra.querySelector('.tm-aviso'), aviso);
    }

    // La página puede cargar o cambiar las tablas después de abrir
    const observador = new MutationObserver((muts) => {
      if (muts.every((m) => m.target.closest?.('.tm-filtros, #tm-panel-pedidos, #tm-modal'))) return;
      clearTimeout(espera); espera = setTimeout(aplicar, 300);
    });
    observador.observe(document.body, { childList: true, subtree: true });
    espera = setTimeout(aplicar, 300);
  }

  // ---------- Cotizaciones abiertas ----------
  tablaConFiltros({
    id: 'tm-cot',
    requeridas: ['vendedor', 'cliente', 'probabilidad', 'otst', 'total'],
    columnas: COLUMNAS_COT,
    campos: `
      <label>Buscar <input type="text" data-f="buscar" placeholder="cliente, contacto, N°, OT…"></label>
      <label>Vendedor <select data-f="vendedor"></select></label>
      <label>Cliente <select data-f="cliente"></select></label>
      <label>Probabilidad <select data-f="probabilidad"></select></label>
      <label>OT <select data-f="ot"><option value="">Todas</option><option value="con">Con OT</option><option value="sin">Sin OT</option></select></label>
      <label>Total desde <input type="text" inputmode="numeric" class="tm-valor" data-f="min"></label>
      <label>hasta <input type="text" inputmode="numeric" class="tm-valor" data-f="max"></label>`,
    listas: {
      vendedor: { todos: 'Todos', comparar },
      cliente: { todos: 'Todos', comparar },
      probabilidad: { todos: 'Todas', comparar: (a, b) => (NIVELES[sinTildes(b)] || 0) - (NIVELES[sinTildes(a)] || 0) },
    },
    buscarEn: ['n', 'vendedor', 'cliente', 'contacto', 'otst'],
    pasa: (val, f) => {
      const total = numero(val('total')) || 0, conOT = (numero(val('otst')) || 0) > 0;
      const min = numero(f.min), max = numero(f.max);
      return (!f.ot || (f.ot === 'con') === conOT) && (min === null || total >= min) && (max === null || total <= max);
    },
    resumen: (visibles) => ` · ${pesos(visibles.reduce((a, val) => a + (numero(val('total')) || 0), 0))}`,
    preparar: (t) => {
      const sinEnlace = ponerEnlaces(t);
      return sinEnlace ? `${sinEnlace} OT sin enlace: no encontré la dirección de las OT en la tabla "Pedidos con OTST" de esta página.` : '';
    },
  });

  // ---------- Pedidos con OTST ----------
  // Los filtros solo ocultan filas: el panel sigue contando todos los pedidos de la tabla.
  const pedidoDe = (val) => ({ fv: val('fv'), facturado: val('facturado'), rmv: val('rmv'), proceso: val('proceso actual') });
  tablaConFiltros({
    id: 'tm-ped',
    requeridas: ['id', 'facturado', 'fv', 'vendedor', 'proceso actual', 'tiempo restante'],
    columnas: COLUMNAS_PED,
    campos: `
      <label>Buscar <input type="text" data-f="buscar" placeholder="pedido, NV, OC, OTST, cliente…"></label>
      <label>Situación <select data-f="situacion"><option value="">Todas</option><option value="pend">Por facturar</option><option value="listo">Listos para facturar</option><option value="fact">Facturados</option></select></label>
      <label>Etapa <select data-f="proceso actual"></select></label>
      <label>Vendedor <select data-f="vendedor"></select></label>
      <label>Remisión <select data-f="remision"><option value="">Todas</option><option value="con">Con RMV</option><option value="sin">Sin RMV</option></select></label>
      <label>Plazo <select data-f="plazo"><option value="">Todos</option><option value="tarde">Atrasados</option><option value="bien">A tiempo</option></select></label>
      <label title="Días desde la columna Creado">Creado hace <select data-f="dias"><option value="">Todos</option><option value="${REGLAS_PEDIDO.diasAlerta}">Más de ${REGLAS_PEDIDO.diasAlerta} días</option><option value="${REGLAS_PEDIDO.diasCritico}">Más de ${REGLAS_PEDIDO.diasCritico} días</option></select></label>`,
    leyenda: `
      <div class="tm-leyenda"><b>Fila:</b>
        <span><i style="background:${REGLAS_PEDIDO.colorSinFactura}"></i>Por facturar, sin remisión</span>
        <span><i style="background:${REGLAS_PEDIDO.colorConRemision}"></i>Por facturar, con remisión</span>
        <span><i style="background:${REGLAS_PEDIDO.colorPorCerrar}"></i>Facturado, falta cerrar</span>
        <b>Borde:</b>
        <span><i class="tm-borde" style="background:${REGLAS_PEDIDO.colorAlerta}"></i>Pendiente de más de ${REGLAS_PEDIDO.diasAlerta} días</span>
        <span><i class="tm-borde" style="background:${REGLAS_PEDIDO.colorCritico}"></i>Pendiente de más de ${REGLAS_PEDIDO.diasCritico} días</span></div>`,
    listas: {
      'proceso actual': { todos: 'Todas', comparar },
      vendedor: { todos: 'Todos', comparar },
    },
    buscarEn: ['id', 'cot', 'otst', 'oc', 'nv', 'fv', 'rmv', 'cliente', 'vendedor'],
    pasa: (val, f) => {
      const p = pedidoDe(val), pendiente = REGLAS_PEDIDO.sinFactura(p);
      if (f.situacion === 'pend' && !pendiente) return false;
      if (f.situacion === 'listo' && !(pendiente && REGLAS_PEDIDO.listoParaFacturar(p))) return false;
      if (f.situacion === 'fact' && pendiente) return false;
      if (f.remision && (f.remision === 'con') !== REGLAS_PEDIDO.conRemision(p)) return false;
      if (f.plazo) { const t = tiempo(val('tiempo restante')); if (t === null || (f.plazo === 'tarde') !== (t < 0)) return false; }
      return !f.dias || diasDesde(val('creado')) > +f.dias;
    },
    resumen: (visibles) => ` · ${visibles.filter((val) => REGLAS_PEDIDO.sinFactura(pedidoDe(val))).length} por facturar`,
  });
})();
} catch (e) { console.error('[Filtros]', e); }
