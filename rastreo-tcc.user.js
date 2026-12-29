// ==UserScript==
// @name         Rastreo TCC desde el Pedido - Hanna Colombia
// @namespace    https://intranet.hannacolombia.com/
// @version      1.1.0
// @description  En el pedido (SGP) agrega "Rastrear en TCC" junto al Nº Orden Transporte y en la lista de Pedidos de Clientes señala el estado de cada guía. Abre TCC con la guía ya buscada, devuelve el estado al pedido (entregada, en camino o con novedad) y deja el comprobante listo con el NIT del remitente. Nunca presiona "Enviar".
// @author       Servicio Técnico Hanna Colombia
// @match        https://intranet.hannacolombia.com/sgp
// @match        https://intranet.hannacolombia.com/sgp?*
// @match        https://intranet.hannacolombia.com/sgp/item/*
// @match        https://tcc.com.co/rastreo*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/rastreo-tcc.user.js
// @downloadURL  https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/rastreo-tcc.user.js
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG = {
    nitRemitente: '900352772',
    urlRastreo: 'https://tcc.com.co/rastreo/',
    // Marca en la URL para actuar solo en pestañas abiertas desde un pedido.
    marca: '#hanna',
    // TCC busca sola al abrir el enlace, pero a veces no alcanza a hacerlo.
    esperaBuscar: 6000,   // sin resultado: presiona BUSCAR una única vez
    esperaAviso: 20000,   // sigue sin resultado: pide revisarlo a mano
    vigilancia: 600000,   // deja de mirar la página a los 10 minutos
    // Lista de pedidos: la guía se lee del detalle de cada uno y se recuerda.
    lecturasALaVez: 2,
    guiaVigente: 7 * 24 * 3600000,  // con guía: se relee a los 7 días
    sinGuiaVigente: 3600000,        // sin guía aún: se relee a la hora
  };

  const claveEstado = (guia) => 'tcc_estado_' + guia;
  const claveGuias = (pedido) => 'tcc_guias_' + pedido;
  const ETIQUETA_GUIA = /^N\S{0,2}\s*Orden (de )?Transporte:?$/i;
  const ETIQUETA_TRANSPORTADORA = /^Transportadora:?$/i;
  const limpiar = (t) => (t || '').replace(/\s+/g, ' ').trim();

  if (location.hostname === 'tcc.com.co') iniciarTcc();
  else if (/^\/sgp\/?$/.test(location.pathname)) iniciarLista();
  else iniciarPedido();

  // ─────────────────────────────────────────────
  // 1. PEDIDO (INTRANET)
  // ─────────────────────────────────────────────
  function iniciarPedido() {
    const ruta = location.pathname.match(/^\/sgp\/item\/(\d+)\/?$/);
    if (!ruta) return;

    const guias = leerGuias(document);
    GM_setValue(claveGuias(ruta[1]), { guias, ts: Date.now() });
    if (!guias.length) return;

    const celdaGuia = celdaDe(document, ETIQUETA_GUIA);
    agregarEstilos();

    guias.forEach((guia) => {
      const fila = document.createElement('div');
      fila.className = 'tcc-fila';

      const boton = document.createElement('a');
      boton.className = 'tcc-btn';
      boton.href = enlaceTcc(guia);
      boton.target = '_blank';
      boton.rel = 'noopener';
      boton.textContent = '🚚 Rastrear en TCC' + (guias.length > 1 ? ' ' + guia : '');

      const estado = document.createElement('span');
      const hora = document.createElement('span');
      hora.className = 'tcc-hora';

      fila.append(boton, estado, hora);
      celdaGuia.appendChild(fila);

      const pintar = (dato) => {
        const v = describir(dato);
        estado.className = 'tcc-estado ' + v.tipo;
        estado.textContent = v.texto;
        hora.textContent = v.detalle;
      };

      seguirEstado(guia, pintar);
    });
  }

  // ─────────────────────────────────────────────
  // 2. LISTA DE PEDIDOS (INTRANET)
  // Solo muestra lo ya consultado: nunca consulta TCC por su cuenta.
  // ─────────────────────────────────────────────
  function iniciarLista() {
    const pendientes = [];
    for (const tabla of document.querySelectorAll('table')) {
      const titulos = [...tabla.querySelectorAll('thead th')].map((th) => limpiar(th.textContent));
      const iId = titulos.indexOf('ID');
      const iTipo = titulos.findIndex((t) => /^Tipo Despacho$/i.test(t));
      if (iId < 0 || iTipo < 0) continue;
      for (const cuerpo of tabla.tBodies) {
        for (const fila of cuerpo.rows) {
          const pedido = limpiar(fila.cells[iId] && fila.cells[iId].textContent);
          const celda = fila.cells[iTipo];
          if (/^\d+$/.test(pedido) && celda && /Transporte Externo/i.test(limpiar(celda.textContent))) {
            pendientes.push({ pedido, celda });
          }
        }
      }
    }
    if (!pendientes.length) return;
    agregarEstilos();

    const trabajar = async () => {
      for (let p = pendientes.shift(); p; p = pendientes.shift()) {
        try {
          (await guiasDelPedido(p.pedido)).forEach((guia) => p.celda.appendChild(etiquetaLista(guia)));
        } catch (e) {
          console.warn('[Rastreo TCC] No se pudo leer el pedido ' + p.pedido + ':', e);
        }
      }
    };
    for (let i = 0; i < CONFIG.lecturasALaVez; i++) trabajar();
  }

  async function guiasDelPedido(pedido) {
    const previo = GM_getValue(claveGuias(pedido), null);
    if (previo) {
      const vigencia = previo.guias.length ? CONFIG.guiaVigente : CONFIG.sinGuiaVigente;
      if (Date.now() - previo.ts < vigencia) return previo.guias;
    }
    const r = await fetch('/sgp/item/' + pedido, { credentials: 'include' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const doc = new DOMParser().parseFromString(await r.text(), 'text/html');
    // Sin esta celda no es el detalle del pedido (p. ej. sesión vencida): no se recuerda.
    if (!celdaDe(doc, ETIQUETA_TRANSPORTADORA)) throw new Error('sin datos de despacho');
    const guias = leerGuias(doc);
    GM_setValue(claveGuias(pedido), { guias, ts: Date.now() });
    return guias;
  }

  function etiquetaLista(guia) {
    const enlace = document.createElement('a');
    enlace.href = enlaceTcc(guia);
    enlace.target = '_blank';
    enlace.rel = 'noopener';
    seguirEstado(guia, (dato) => {
      const v = describir(dato);
      enlace.className = 'tcc-estado ' + v.tipo;
      enlace.textContent = dato ? v.texto : '🚚\u00a0Rastrear';
      enlace.title = 'Guía TCC ' + guia + (v.detalle ? ' · ' + v.detalle : '') + ' · Clic para consultar';
    });
    return enlace;
  }

  // ─────────────────────────────────────────────
  // 3. COMÚN A PEDIDO Y LISTA
  // ─────────────────────────────────────────────
  function leerGuias(doc) {
    const transp = celdaDe(doc, ETIQUETA_TRANSPORTADORA);
    const guia = celdaDe(doc, ETIQUETA_GUIA);
    if (!transp || !guia || !/\bTCC\b/i.test(transp.textContent)) return [];
    return [...new Set(guia.textContent.match(/\d{6,}/g) || [])];
  }

  function enlaceTcc(guia) {
    return CONFIG.urlRastreo + '?documento=' + guia + CONFIG.marca;
  }

  // Pinta el último estado guardado y se actualiza solo cuando TCC devuelve otro.
  function seguirEstado(guia, pintar) {
    pintar(GM_getValue(claveEstado(guia), null));
    GM_addValueChangeListener(claveEstado(guia), (_k, _antes, nuevo) => pintar(nuevo));
  }

  function describir(dato) {
    if (!dato) return { tipo: '', texto: 'Sin consultar', detalle: '' };
    const tipo = clasificar(dato.estado);
    const icono = { entregada: '🟢\u00a0', camino: '🟡\u00a0', novedad: '🔴\u00a0' }[tipo];
    return {
      tipo,
      texto: icono + dato.estado,
      detalle: 'Consultado ' + fechaHora(dato.ts) +
        (dato.estimada && tipo !== 'entregada' ? ' · Entrega estimada ' + dato.estimada : ''),
    };
  }

  function agregarEstilos() {
    const estilo = document.createElement('style');
    estilo.textContent = `
      .tcc-fila { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 4px; font-family: Arial, sans-serif; }
      .tcc-fila a.tcc-btn { background: #c8102e; color: #fff; font-size: 11px; font-weight: 600; padding: 4px 9px; border-radius: 5px; text-decoration: none; white-space: nowrap; }
      .tcc-fila a.tcc-btn:hover { background: #9d0c24; }
      .tcc-estado { font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 5px; background: #e5e7eb; color: #374151; }
      .tcc-estado.entregada { background: #d1fae5; color: #065f46; }
      .tcc-estado.camino { background: #fef3c7; color: #78350f; }
      .tcc-estado.novedad { background: #fee2e2; color: #991b1b; }
      .tcc-hora { font-size: 10px; color: #6b7280; }
      a.tcc-estado { display: inline-block; margin-top: 4px; padding: 2px 5px; text-decoration: none; }
      a.tcc-estado:hover { text-decoration: underline; }
      @media print { .tcc-fila, a.tcc-estado { display: none !important; } }
    `;
    document.head.appendChild(estilo);
  }

  // Celda que sigue a la etiqueta (la fila tiene varios pares etiqueta/valor).
  function celdaDe(doc, etiqueta) {
    const celda = [...doc.querySelectorAll('td, th')]
      .find((c) => etiqueta.test(limpiar(c.textContent)));
    return celda ? celda.nextElementSibling : null;
  }

  function clasificar(texto) {
    const t = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/no (fue )?entregad|devoluci|devuelt|novedad|rezag|reclam|retenid|anulad|siniestr/.test(t)) return 'novedad';
    if (/\bentregad[oa]\b/.test(t)) return 'entregada';
    return 'camino';
  }

  function fechaHora(ts) {
    return new Date(ts).toLocaleString('es-CO', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  }

  // ─────────────────────────────────────────────
  // 4. PÁGINA DE TCC
  // ─────────────────────────────────────────────
  function iniciarTcc() {
    const guia = new URLSearchParams(location.search).get('documento') || '';
    if (location.hash !== CONFIG.marca || !/^\d{6,}$/.test(guia)) return;

    const inicio = Date.now();
    let reintento = false;
    let guardado = '';
    let comprobante = 'pendiente';

    mostrarAviso('🚚 Consultando la guía ' + guia + '…');

    const reloj = setInterval(() => {
      const pasado = Date.now() - inicio;
      if (pasado > CONFIG.vigilancia) { clearInterval(reloj); return; }

      const estado = leerEstado(guia);
      if (!estado) {
        const buscar = document.querySelector('#buscar-guia');
        if (!reintento && pasado > CONFIG.esperaBuscar && buscar && !buscar.disabled && !hayVentana()) {
          reintento = true;
          buscar.click();
        } else if (pasado > CONFIG.esperaAviso) {
          mostrarAviso('⚠️ TCC no mostró el estado de la guía ' + guia +
            '. Presiona BUSCAR o revisa el número; al aparecer, el estado se guarda en el pedido.');
        }
        return;
      }

      // La fecha estimada carga después que la tabla: se guarda de nuevo al llegar.
      const estimada = leerEstimada(guia);
      const firma = estado + '|' + estimada;
      if (firma !== guardado) {
        guardado = firma;
        GM_setValue(claveEstado(guia), { estado, estimada, ts: Date.now() });
        if (comprobante === 'pendiente') mostrarAviso('✅ Estado guardado en el pedido: ' + estado);
      }

      if (comprobante === 'pendiente') {
        const abrir = document.querySelector('#abrir-comprobante-guia');
        if (abrir) {
          comprobante = 'abierto';
          prepararComprobante(abrir, estado);
        }
      }
    }, 500);
  }

  function hayVentana() {
    return !!document.querySelector('#cerrar-modal-guia, #cerrar-modal-comprobante');
  }

  // Lee el estado en la tabla de resultados, ubicando las columnas por su título.
  function leerEstado(guia) {
    for (const tabla of document.querySelectorAll('table')) {
      const titulos = [...tabla.querySelectorAll('th')].map((th) => limpiar(th.textContent));
      const iGuia = titulos.findIndex((t) => /^gu[ií]a/i.test(t));
      const iEstado = titulos.findIndex((t) => /^estado/i.test(t));
      if (iGuia < 0 || iEstado < 0) continue;
      for (const fila of tabla.querySelectorAll('tbody tr')) {
        if (limpiar(fila.cells[iGuia] && fila.cells[iGuia].textContent) === guia) {
          return limpiar(fila.cells[iEstado] && fila.cells[iEstado].textContent);
        }
      }
    }
    return '';
  }

  // "Fecha estimada de entrega" solo aparece en la ventana de detalle de la guía.
  function leerEstimada(guia) {
    const ventana = document.querySelector('[class*="ModalGuide-module__Container"]');
    if (!ventana || !ventana.textContent.includes(guia)) return '';
    const titulo = [...ventana.querySelectorAll('span')]
      .find((s) => /^fecha estimada de entrega$/i.test(limpiar(s.textContent)));
    return limpiar(titulo && titulo.nextElementSibling && titulo.nextElementSibling.textContent);
  }

  // Abre "Comprobantes", elige Remitente y escribe el NIT. "Enviar" lo presiona la persona.
  async function prepararComprobante(abrir, estado) {
    const guardadoTxt = '✅ Estado guardado en el pedido: ' + estado + '. ';
    try {
      abrir.click();
      (await esperar('#seleccionar-remitente-comprobante')).click();
      const campo = await esperar('input[name="identificacion"]');
      await new Promise((r) => setTimeout(r, 300));
      // React ignora "campo.value = …"; hay que usar el setter nativo y avisarle.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
        .call(campo, CONFIG.nitRemitente);
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      mostrarAviso(guardadoTxt + 'Para ver el comprobante, presiona Enviar.');
    } catch (e) {
      console.warn('[Rastreo TCC] No se pudo preparar el comprobante:', e);
      mostrarAviso(guardadoTxt + 'El comprobante no se pudo prellenar: ábrelo a mano (Remitente, NIT ' +
        CONFIG.nitRemitente + ').');
    }
  }

  async function esperar(selector, limite = 5000) {
    const fin = Date.now() + limite;
    while (Date.now() < fin) {
      const el = document.querySelector(selector);
      if (el) return el;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('No apareció ' + selector);
  }

  function mostrarAviso(texto) {
    let caja = document.getElementById('hanna-tcc-aviso');
    if (!caja) {
      caja = document.createElement('div');
      caja.id = 'hanna-tcc-aviso';
      caja.setAttribute('role', 'status');
      caja.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;max-width:340px;' +
        'background:#1f2937;color:#fff;font:600 13px/1.4 Arial,sans-serif;padding:10px 14px;' +
        'border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.35);';
      document.body.appendChild(caja);
    }
    if (caja.textContent !== texto) caja.textContent = texto;
  }
})();
