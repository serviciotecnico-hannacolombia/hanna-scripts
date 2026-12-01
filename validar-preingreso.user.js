// ==UserScript==
// @name         Validar Contacto del Pre-Ingreso - Hanna Colombia
// @namespace    https://intranet.hannacolombia.com/
// @version      1.0.0
// @description  En "Ingresar Pre-Ingreso a ST" compara el contacto del pre-ingreso (nombre, email, teléfono, ciudad) con los clientes/contactos de Manager del mismo NIT y con lo que se escribe en el formulario. Sugiere la sucursal correcta, avisa si el contacto ya existe (para no duplicarlo), detecta errores de digitación y formatos inválidos. Nunca envía el formulario.
// @author       Servicio Técnico Hanna Colombia
// @match        https://intranet.hannacolombia.com/stecnico/pre_ingreso/item/*/ingresar_st*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/validar-preingreso.user.js
// @downloadURL  https://raw.githubusercontent.com/serviciotecnico-hannacolombia/hanna-scripts/main/validar-preingreso.user.js
// ==/UserScript==

(function () {
  'use strict';

  // Debe coincidir siempre con @version del header de arriba.
  const APP_VERSION = '1.0.0';

  const FORM_ID = 'stecnico-pre-ingreso-ingresar-st';
  const PANEL_ID = 'vp-panel';

  // Campos del contacto en el formulario (los llena la intranet al elegir un
  // contacto de la lista, o se escriben a mano si es "Nuevo Contacto").
  const CAMPOS = {
    nombre: 'contacto_NOMBRE',
    apellido: 'contacto_APELLIDO',
    email: 'contacto_EMAIL2',
    fono: 'contacto_FONO2',
    cc: 'edit-emails-cc',
  };

  // Dominios mal escritos frecuentes → dominio correcto.
  const DOMINIOS_TYPO = {
    'gmial.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmai.com': 'gmail.com',
    'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com',
    'gmail.con': 'gmail.com', 'gmaill.com': 'gmail.com',
    'hotmal.com': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com',
    'hotmail.co': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'homail.com': 'hotmail.com',
    'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.co': 'outlook.com',
    'yaho.com': 'yahoo.com', 'yahoo.co': 'yahoo.com', 'yahooo.com': 'yahoo.com',
  };
  const TLD_TYPO = /\.(con|cmo|ocm|comm|cm|om|vom|xom|co\.co|com\.com)$/;

  // ─────────────────────────────────────────────
  // UTILIDADES
  // ─────────────────────────────────────────────
  const $id = (id) => document.getElementById(id);

  function norm(s) {
    return String(s || '')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function lev(a, b) {
    a = a || ''; b = b || '';
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = d[0];
      d[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = d[j];
        d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return d[b.length];
  }

  // Extrae los teléfonos de un texto ("322 2499772 / (604) 444-1234 ext 12")
  // y los deja solo en dígitos, sin el indicativo +57.
  function telefonos(texto) {
    const s = String(texto || '').replace(/\b(ext|extensi[oó]n|ext\.)\s*\d+/gi, ' ');
    const out = [];
    const re = /\+?\d[\d\s().-]{5,}\d/g;
    let m;
    while ((m = re.exec(s))) {
      let d = m[0].replace(/\D/g, '');
      if (d.length === 12 && d.startsWith('57')) d = d.slice(2);
      if (d.length >= 7) out.push(d);
    }
    return out;
  }

  function emails(texto) {
    return (String(texto || '').match(/[^\s,;<>()]+@[^\s,;<>()]+/g) || []).map((e) => e.trim());
  }

  function partirEmail(e) {
    const n = norm(e);
    const i = n.lastIndexOf('@');
    return i < 0 ? [n, ''] : [n.slice(0, i), n.slice(i + 1)];
  }

  // Problemas de formato de un email. Devuelve lista de textos.
  function problemasEmail(e) {
    const p = [];
    const v = String(e || '').trim();
    if (!v) return p;
    if (/\s/.test(v)) p.push('tiene espacios');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) p.push('formato inválido');
    if (/\.\./.test(v) || /@\./.test(v) || /\.@/.test(v)) p.push('puntos seguidos o junto a la @');
    const dom = partirEmail(v)[1];
    if (DOMINIOS_TYPO[dom]) p.push('¿quisiste decir @' + DOMINIOS_TYPO[dom] + '?');
    else if (TLD_TYPO.test(dom)) p.push('terminación sospechosa ".' + dom.split('.').pop() + '"');
    return p;
  }

  // Problemas de formato de un teléfono colombiano (ya en dígitos).
  function problemasTel(d) {
    if (!d) return [];
    if (d.length === 10 && d.startsWith('3')) return [];        // celular
    if (d.length === 10 && d.startsWith('60')) return [];       // fijo nuevo (60X + 7)
    if (d.length === 7) return ['fijo de 7 dígitos: falta el indicativo (60X)'];
    if (d.length === 10) return ['10 dígitos pero no empieza por 3 (celular) ni 60 (fijo)'];
    if (d.length > 10) return [d.length + ' dígitos: ¿indicativo extranjero o dígito de más?'];
    return [d.length + ' dígitos: incompleto'];
  }

  function nombreCompleto(c) {
    return [c.nombre, c.apellido].filter(Boolean).join(' ');
  }

  // Cuántas palabras de "a" están en "b" (ignorando tildes/mayúsculas).
  function palabrasEnComun(a, b) {
    const ta = norm(a).split(' ').filter((w) => w.length > 1);
    const tb = new Set(norm(b).split(' '));
    return { comunes: ta.filter((w) => tb.has(w)).length, total: ta.length };
  }

  // ─────────────────────────────────────────────
  // 1. DATOS DEL PRE-INGRESO (tabla "Datos del Pre-Ingreso")
  // ─────────────────────────────────────────────
  function leerPreingreso() {
    const datos = {};
    document.querySelectorAll('table.detailData td.key').forEach((td) => {
      if (td.closest('#datosContacto')) return;
      const val = td.nextElementSibling;
      if (val) datos[td.textContent.trim()] = val.textContent.trim();
    });
    const ciudadTxt = datos['Ciudad'] || '';
    const mCiudad = ciudadTxt.match(/\(ID\s*(\d+)\)/i);
    return {
      nit: (datos['NIT'] || '').replace(/[^\dkK-]/g, '').split('-')[0],
      razon: datos['Razón Social'] || '',
      nombre: datos['Contacto Nombre'] || '',
      email: (emails(datos['Contacto Email'])[0] || '').trim(),
      tels: telefonos(datos['Contacto Teléfono']),
      telTexto: datos['Contacto Teléfono'] || '',
      ciudad: ciudadTxt.replace(/\(ID\s*\d+\)/i, '').trim(),
      ciudadId: mCiudad ? parseInt(mCiudad[1], 10) : null,
      extras: emails(datos['Emails de contacto adicionales']),
    };
  }

  // ─────────────────────────────────────────────
  // 2. CLIENTES Y CONTACTOS DE MANAGER PARA EL NIT
  //    Es la misma consulta que hace el botón "Seleccionar Cliente".
  //    Solo se guardan los campos que se usan (la respuesta trae más datos,
  //    algunos sensibles, que este script nunca muestra ni guarda).
  // ─────────────────────────────────────────────
  async function consultarNit(nit) {
    const url = '/basefunctions/listaClientesxRutRazsoc?cliente_search=' +
      encodeURIComponent(nit) + '&anticache=' + Date.now();
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const arr = await r.json();
    return (Array.isArray(arr) ? arr : []).map((c) => ({
      nreg: String(c.NREGUIST),
      razon: c.RAZSOC || '',
      rut: String(c.RUT || ''),
      ciudad: c.CIUDAD || '',
      ciudadId: c.ciudad_id != null ? parseInt(c.ciudad_id, 10) : null,
      contactos: (c.contactos || []).map((x) => ({
        id: String(x.ID),
        nombre: (x.NOMBRE || '').trim(),
        apellido: (x.APELLIDO || '').trim(),
        email: (x.EMAIL2 || '').trim(),
        fonoTexto: x.FONO2 || '',
        tels: telefonos(x.FONO2),
      })),
    }));
  }

  // ─────────────────────────────────────────────
  // 3. COMPARACIÓN de un contacto "buscado" contra los de Manager
  //    exactos: mismo email o mismo teléfono
  //    parecidos: posibles errores de digitación
  // ─────────────────────────────────────────────
  function buscarEnManager(buscado, clientes) {
    const exactos = [];
    const parecidos = [];
    const [bl, bd] = partirEmail(buscado.email);
    clientes.forEach((cli) => {
      cli.contactos.forEach((c) => {
        const [cl, cd] = partirEmail(c.email);
        const motivos = [];
        let exacto = false;

        if (bl && cl) {
          if (bl === cl && bd === cd) { exacto = true; motivos.push('mismo email'); }
          else if (bl === cl) motivos.push('mismo usuario de correo con otro dominio (@' + cd + ')');
          else if (bd === cd && lev(bl, cl) <= 2) motivos.push('email casi igual (' + c.email + ')');
        }
        buscado.tels.forEach((t) => {
          c.tels.forEach((ct) => {
            if (t.slice(-10) === ct.slice(-10)) {
              if (!motivos.includes('mismo teléfono')) motivos.push('mismo teléfono');
              exacto = true;
            } else if (t.length === ct.length && t.length >= 7 && lev(t, ct) <= 2) {
              motivos.push('teléfono casi igual (' + ct + ')');
            }
          });
        });
        if (buscado.nombre) {
          const pc = palabrasEnComun(buscado.nombre, nombreCompleto(c));
          if (pc.total && pc.comunes === pc.total) motivos.push('mismo nombre');
          else if (pc.comunes >= 2) motivos.push('nombre parecido (' + nombreCompleto(c) + ')');
        }

        if (exacto) exactos.push({ cli, c, motivos });
        else if (motivos.length) parecidos.push({ cli, c, motivos });
      });
    });
    return { exactos, parecidos };
  }

  // ─────────────────────────────────────────────
  // 4. ESTADO DEL FORMULARIO
  // ─────────────────────────────────────────────
  function leerFormulario() {
    const v = (id) => ($id(id) ? $id(id).value.trim() : '');
    const sel = $id('contacto_ID');
    return {
      nreg: v('nregist'),
      contactoId: sel ? sel.value : '',
      contactoTexto: sel && sel.selectedOptions[0] ? sel.selectedOptions[0].text : '',
      editar: $id('contacto_editar') ? $id('contacto_editar').checked : false,
      nombre: v(CAMPOS.nombre),
      apellido: v(CAMPOS.apellido),
      email: v(CAMPOS.email),
      fono: v(CAMPOS.fono),
      cc: v(CAMPOS.cc),
    };
  }

  // ─────────────────────────────────────────────
  // 5. ACCIONES (solo llenan el formulario en pantalla; nunca lo envían)
  // ─────────────────────────────────────────────
  function seleccionarSucursal(nreg) {
    const oculto = $id('cliente_search_NREGUIST');
    const boton = $id('btGetCliente');
    if (!oculto || !boton) return;
    oculto.value = nreg;
    boton.click(); // la intranet hace la búsqueda (síncrona) y llena todo
    oculto.value = '';
  }

  function usarContacto(nreg, contactoId) {
    if (leerFormulario().nreg !== nreg) seleccionarSucursal(nreg);
    const sel = $id('contacto_ID');
    if (!sel) return;
    sel.value = contactoId;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function partirNombre(completo) {
    const w = String(completo || '').trim().split(/\s+/).filter(Boolean);
    if (w.length <= 1) return [w.join(' '), ''];
    if (w.length === 2) return [w[0], w[1]];
    if (w.length === 3) return [w[0] + ' ' + w[1], w[2]];
    return [w.slice(0, -2).join(' '), w.slice(-2).join(' ')];
  }

  function llenarDesdePreingreso(pre) {
    const [nom, ape] = partirNombre(pre.nombre);
    const valores = {
      [CAMPOS.nombre]: nom,
      [CAMPOS.apellido]: ape,
      [CAMPOS.email]: pre.email,
      [CAMPOS.fono]: pre.tels[0] || '',
    };
    Object.entries(valores).forEach(([id, val]) => {
      const el = $id(id);
      if (el && !el.readOnly && !el.disabled && !el.value.trim() && val) {
        el.value = val;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
  }

  // ─────────────────────────────────────────────
  // 6. VALIDACIÓN EN VIVO del formulario contra el pre-ingreso y Manager
  //    nivel: 'ok' | 'warn' | 'err'
  // ─────────────────────────────────────────────
  function validarFormulario(pre, clientes, f) {
    const campos = {}; // id → [{nivel, texto}]
    const generales = [];
    const add = (id, nivel, texto) => (campos[id] = campos[id] || []).push({ nivel, texto });

    // Sucursal elegida vs ciudad del pre-ingreso
    const cli = clientes.find((c) => c.nreg === f.nreg);
    if (f.nreg && cli && pre.ciudadId && cli.ciudadId && cli.ciudadId !== pre.ciudadId) {
      const otra = clientes.find((c) => c.ciudadId === pre.ciudadId);
      generales.push({
        nivel: 'warn',
        texto: 'La sucursal elegida es de <b>' + esc(cli.ciudad) + '</b> pero el pre-ingreso es de <b>' +
          esc(pre.ciudad) + '</b>' + (otra ? ' (existe la sucursal nº ' + esc(otra.nreg) + ' en esa ciudad).' : '.'),
      });
    }
    if (f.nreg && pre.nit && cli && cli.rut.replace(/\D/g, '').indexOf(pre.nit.replace(/\D/g, '')) !== 0) {
      generales.push({ nivel: 'err', texto: 'El NIT del cliente elegido (' + esc(cli.rut) + ') no es el del pre-ingreso (' + esc(pre.nit) + ').' });
    }

    const hayContacto = f.nombre || f.apellido || f.email || f.fono;
    if (hayContacto) {
      // Nombre
      if (pre.nombre) {
        const pc = palabrasEnComun(pre.nombre, f.nombre + ' ' + f.apellido);
        if (pc.total && pc.comunes === pc.total) add(CAMPOS.nombre, 'ok', 'Coincide con el pre-ingreso');
        else if (pc.comunes > 0) add(CAMPOS.nombre, 'warn', 'Parecido al pre-ingreso: "' + esc(pre.nombre) + '"');
        else add(CAMPOS.nombre, 'err', 'Distinto al pre-ingreso: "' + esc(pre.nombre) + '"');
      }

      // Email
      if (f.email) {
        problemasEmail(f.email).forEach((p) => add(CAMPOS.email, 'err', p));
        const [fl, fd] = partirEmail(f.email);
        const [pl, pd] = partirEmail(pre.email);
        if (pre.email) {
          if (fl === pl && fd === pd) add(CAMPOS.email, 'ok', 'Coincide con el pre-ingreso');
          else if (pre.extras.some((e) => norm(e) === norm(f.email))) add(CAMPOS.email, 'warn', 'Es un email adicional del pre-ingreso, no el principal (' + esc(pre.email) + ')');
          else if (fl === pl) add(CAMPOS.email, 'err', 'Mismo usuario, distinto dominio: pre-ingreso dice @' + esc(pd));
          else if (fd === pd && lev(fl, pl) <= 2) add(CAMPOS.email, 'err', '¿Error de digitación? Pre-ingreso: ' + esc(pre.email));
          else add(CAMPOS.email, 'warn', 'Distinto al pre-ingreso: ' + esc(pre.email));
        }
        // Dominio distinto al resto de contactos del cliente
        const dominios = new Set();
        clientes.forEach((c) => c.contactos.forEach((x) => { const d = partirEmail(x.email)[1]; if (d) dominios.add(d); }));
        if (pd) dominios.add(pd);
        if (fd && dominios.size && !dominios.has(fd)) {
          const parecido = [...dominios].find((d) => lev(d, fd) <= 2);
          if (parecido) add(CAMPOS.email, 'err', 'Dominio @' + esc(fd) + ' parecido a @' + esc(parecido) + ' que usa el cliente');
        }
      } else {
        add(CAMPOS.email, 'warn', 'Vacío' + (pre.email ? ' (pre-ingreso: ' + esc(pre.email) + ')' : ''));
      }

      // Teléfono
      const ftels = telefonos(f.fono);
      if (f.fono && !ftels.length) add(CAMPOS.fono, 'err', 'No se reconoce ningún número');
      ftels.forEach((t) => problemasTel(t).forEach((p) => add(CAMPOS.fono, 'warn', t + ': ' + p)));
      if (ftels.length && pre.tels.length) {
        const coincide = ftels.some((t) => pre.tels.some((p) => p.slice(-10) === t.slice(-10)));
        const casi = !coincide && ftels.some((t) => pre.tels.some((p) => p.length === t.length && lev(p, t) <= 2));
        if (coincide) add(CAMPOS.fono, 'ok', 'Coincide con el pre-ingreso');
        else if (casi) add(CAMPOS.fono, 'err', '¿Error de digitación? Pre-ingreso: ' + esc(pre.telTexto));
        else add(CAMPOS.fono, 'warn', 'Distinto al pre-ingreso: ' + esc(pre.telTexto));
      } else if (!f.fono) {
        add(CAMPOS.fono, 'warn', 'Vacío' + (pre.telTexto ? ' (pre-ingreso: ' + esc(pre.telTexto) + ')' : ''));
      }

      // Contacto nuevo que ya existe en Manager → duplicado
      if (f.contactoId === '' || f.contactoId === 'new') {
        const { exactos } = buscarEnManager({ nombre: '', email: f.email, tels: ftels }, clientes);
        exactos.forEach(({ cli: c2, c, motivos }) => {
          const misma = c2.nreg === f.nreg;
          generales.push({
            nivel: misma ? 'err' : 'warn',
            texto: 'Vas a crear un contacto nuevo pero <b>' + esc(nombreCompleto(c)) + '</b> ya existe en ' +
              (misma ? 'esta sucursal' : 'la sucursal nº ' + esc(c2.nreg) + ' (' + esc(c2.ciudad) + ')') +
              ' (' + esc(motivos.join(', ')) + '). ' +
              '<button type="button" class="vp-btn" data-accion="usar" data-nreg="' + esc(c2.nreg) + '" data-id="' + esc(c.id) + '">Usar ese contacto</button>',
          });
        });
      }
    }

    // Emails adicionales (CC)
    emails(f.cc).forEach((e) => {
      problemasEmail(e).forEach((p) => add(CAMPOS.cc, 'err', esc(e) + ': ' + p));
    });

    return { campos, generales };
  }

  // ─────────────────────────────────────────────
  // 7. INTERFAZ
  // ─────────────────────────────────────────────
  const COLORES = {
    ok: { borde: '#2e7d32', fondo: '#e8f5e9', icono: '✅' },
    warn: { borde: '#f9a825', fondo: '#fff8e1', icono: '⚠️' },
    err: { borde: '#c62828', fondo: '#ffebee', icono: '⛔' },
    info: { borde: '#1565c0', fondo: '#e3f2fd', icono: 'ℹ️' },
  };

  function inyectarEstilos() {
    if ($id('vp-estilos')) return;
    const st = document.createElement('style');
    st.id = 'vp-estilos';
    st.textContent = `
      #${PANEL_ID}{border:1px solid #b0bec5;border-radius:6px;margin:10px 0;background:#fafafa;font-size:13px;line-height:1.45}
      #${PANEL_ID} .vp-head{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;background:#eceff1;border-bottom:1px solid #cfd8dc;border-radius:6px 6px 0 0;cursor:pointer}
      #${PANEL_ID} .vp-head b{font-size:14px}
      #${PANEL_ID} .vp-body{padding:8px 10px}
      #${PANEL_ID} .vp-item{border-left:4px solid;padding:4px 8px;margin:4px 0;border-radius:3px}
      #${PANEL_ID} table{border-collapse:collapse;margin:4px 0;width:100%}
      #${PANEL_ID} td,#${PANEL_ID} th{padding:2px 6px;border-bottom:1px solid #e0e0e0;text-align:left;vertical-align:top}
      #${PANEL_ID} tr.vp-sug{background:#e8f5e9}
      #${PANEL_ID} small{color:#607d8b}
      .vp-btn{font-size:12px;padding:1px 8px;margin-left:4px;cursor:pointer;border:1px solid #90a4ae;border-radius:3px;background:#fff}
      .vp-btn:hover{background:#e3f2fd}
      .vp-msg{font-size:11px;line-height:1.3;margin-top:2px}
      .vp-msg div{margin:1px 0}
    `;
    document.head.appendChild(st);
  }

  function item(nivel, html) {
    const c = COLORES[nivel];
    return '<div class="vp-item" style="border-color:' + c.borde + ';background:' + c.fondo + '">' + c.icono + ' ' + html + '</div>';
  }

  function crearPanel() {
    let panel = $id(PANEL_ID);
    if (panel) return panel;
    panel = document.createElement('div');
    panel.id = PANEL_ID;
    panel.innerHTML =
      '<div class="vp-head"><b>🔎 Validación del contacto del pre-ingreso</b><small>v' + APP_VERSION + ' · clic para ocultar</small></div>' +
      '<div class="vp-body"><div id="vp-manager">Consultando Manager…</div><div id="vp-vivo"></div></div>';
    const ancla = $id('ErrorBox') || $id('ClienteSearchWrapper');
    if (ancla) ancla.parentNode.insertBefore(panel, ancla);
    else $id(FORM_ID).prepend(panel);
    panel.querySelector('.vp-head').addEventListener('click', () => {
      const b = panel.querySelector('.vp-body');
      b.style.display = b.style.display === 'none' ? '' : 'none';
    });
    panel.addEventListener('click', onClickPanel);
    return panel;
  }

  let PRE = null;
  let CLIENTES = [];
  let ultimoEstado = '';
  let hayErrores = false;

  function onClickPanel(ev) {
    const b = ev.target.closest('button.vp-btn');
    if (!b) return;
    ev.preventDefault();
    ev.stopPropagation();
    const accion = b.dataset.accion;
    if (accion === 'sucursal') seleccionarSucursal(b.dataset.nreg);
    else if (accion === 'usar') usarContacto(b.dataset.nreg, b.dataset.id);
    else if (accion === 'llenar') llenarDesdePreingreso(PRE);
    ultimoEstado = '';
    refrescar();
  }

  // Resumen fijo: pre-ingreso vs Manager (se calcula una vez)
  function renderManager() {
    const pre = PRE;
    let h = '';

    // Formato de los datos del propio pre-ingreso
    problemasEmail(pre.email).forEach((p) => (h += item('err', 'Email del pre-ingreso <b>' + esc(pre.email) + '</b>: ' + esc(p))));
    pre.extras.forEach((e) => problemasEmail(e).forEach((p) => (h += item('err', 'Email adicional <b>' + esc(e) + '</b>: ' + esc(p)))));
    if (!pre.tels.length && pre.telTexto) h += item('err', 'Teléfono del pre-ingreso no reconocido: "' + esc(pre.telTexto) + '"');
    pre.tels.forEach((t) => problemasTel(t).forEach((p) => (h += item('warn', 'Teléfono del pre-ingreso ' + esc(t) + ': ' + esc(p)))));

    if (!CLIENTES.length) {
      h += item('err', 'No hay clientes en Manager con el NIT <b>' + esc(pre.nit) + '</b>. Revisa el NIT del pre-ingreso.');
      $id('vp-manager').innerHTML = h;
      return;
    }

    // Sucursales
    const sugerida = CLIENTES.find((c) => pre.ciudadId && c.ciudadId === pre.ciudadId) ||
      CLIENTES.find((c) => norm(c.ciudad) === norm(pre.ciudad));
    h += '<div><b>Sucursales en Manager con NIT ' + esc(pre.nit) + ':</b></div><table><tr><th>nº Manager</th><th>Razón social</th><th>Ciudad</th><th>Contactos</th><th></th></tr>';
    CLIENTES.forEach((c) => {
      const esSug = sugerida && c.nreg === sugerida.nreg;
      h += '<tr class="' + (esSug ? 'vp-sug' : '') + '"><td>' + esc(c.nreg) + '</td><td>' + esc(c.razon) + '</td><td>' + esc(c.ciudad) +
        (esSug ? ' ✅ <small>misma ciudad del pre-ingreso</small>' : '') + '</td><td>' + c.contactos.length + '</td>' +
        '<td><button type="button" class="vp-btn" data-accion="sucursal" data-nreg="' + esc(c.nreg) + '">Seleccionar</button></td></tr>';
    });
    h += '</table>';
    if (CLIENTES.length > 1 && !sugerida) h += item('warn', 'Ninguna sucursal está en ' + esc(pre.ciudad) + '. Confirma con el cliente cuál usar.');

    // Contacto del pre-ingreso en Manager
    const { exactos, parecidos } = buscarEnManager({ nombre: pre.nombre, email: pre.email, tels: pre.tels }, CLIENTES);
    const quien = '<b>' + esc(pre.nombre || '(sin nombre)') + '</b> · ' + esc(pre.email || 'sin email') + ' · ' + esc(pre.telTexto || 'sin teléfono');
    if (exactos.length) {
      exactos.forEach(({ cli, c, motivos }) => {
        const avisos = [];
        if (pre.email && c.email && norm(c.email) !== norm(pre.email)) avisos.push('en Manager el email es <b>' + esc(c.email) + '</b>');
        if (pre.tels.length && c.tels.length && !pre.tels.some((t) => c.tels.some((x) => x.slice(-10) === t.slice(-10)))) avisos.push('en Manager el teléfono es <b>' + esc(c.fonoTexto) + '</b>');
        const pc = palabrasEnComun(pre.nombre, nombreCompleto(c));
        if (pc.total && pc.comunes < pc.total) avisos.push('en Manager el nombre es <b>' + esc(nombreCompleto(c)) + '</b>');
        h += item(avisos.length ? 'warn' : 'ok',
          'El contacto ' + quien + ' <b>ya existe</b> en la sucursal nº ' + esc(cli.nreg) + ' (' + esc(cli.ciudad) + ') como <b>' +
          esc(nombreCompleto(c)) + '</b> (' + esc(motivos.join(', ')) + ').' +
          (avisos.length ? '<br>Diferencias: ' + avisos.join('; ') + '. Si el pre-ingreso tiene el dato nuevo, marca "Editar?" y corrígelo.' : '') +
          ' <button type="button" class="vp-btn" data-accion="usar" data-nreg="' + esc(cli.nreg) + '" data-id="' + esc(c.id) + '">Usar este contacto</button>');
      });
    } else {
      h += item('info', 'El contacto ' + quien + ' <b>no existe</b> en Manager para este NIT: se creará al ingresar. ' +
        '<button type="button" class="vp-btn" data-accion="llenar">Llenar campos vacíos con el pre-ingreso</button>' +
        '<br><small>Revisa cómo quedan divididos nombre y apellido; Saludo y Cargo hay que elegirlos.</small>');
    }
    parecidos.slice(0, 6).forEach(({ cli, c, motivos }) => {
      h += item('warn', '¿Es el mismo? <b>' + esc(nombreCompleto(c)) + '</b> · ' + esc(c.email) + ' · ' + esc(c.fonoTexto) +
        ' (sucursal ' + esc(cli.ciudad) + '): ' + esc(motivos.join(', ')) + '. Posible error de digitación en el pre-ingreso o en Manager.' +
        ' <button type="button" class="vp-btn" data-accion="usar" data-nreg="' + esc(cli.nreg) + '" data-id="' + esc(c.id) + '">Usar este contacto</button>');
    });

    // Emails adicionales que ya son contactos
    pre.extras.forEach((e) => {
      const hallado = CLIENTES.flatMap((cli) => cli.contactos.map((c) => ({ cli, c }))).find(({ c }) => norm(c.email) === norm(e));
      if (hallado) h += '<div><small>Email adicional ' + esc(e) + ' = contacto ' + esc(nombreCompleto(hallado.c)) + ' (' + esc(hallado.cli.ciudad) + ')</small></div>';
    });

    $id('vp-manager').innerHTML = h;
  }

  function pintarCampo(id, mensajes) {
    const el = $id(id);
    if (!el) return;
    let box = $id('vp-msg-' + id);
    if (!box) {
      box = document.createElement('div');
      box.id = 'vp-msg-' + id;
      box.className = 'vp-msg';
      el.insertAdjacentElement('afterend', box);
    }
    if (!mensajes || !mensajes.length) {
      el.style.outline = '';
      box.innerHTML = '';
      return;
    }
    const peor = mensajes.some((m) => m.nivel === 'err') ? 'err' : mensajes.some((m) => m.nivel === 'warn') ? 'warn' : 'ok';
    el.style.outline = '2px solid ' + COLORES[peor].borde;
    box.innerHTML = mensajes.map((m) => '<div style="color:' + COLORES[m.nivel].borde + '">' + COLORES[m.nivel].icono + ' ' + m.texto + '</div>').join('');
  }

  function refrescar() {
    if (!PRE) return;
    const f = leerFormulario();
    const estado = JSON.stringify(f) + '|' + ($id('contacto_ID') ? $id('contacto_ID').options.length : 0) + '|' + CLIENTES.length;
    if (estado === ultimoEstado) return;
    ultimoEstado = estado;

    const { campos, generales } = validarFormulario(PRE, CLIENTES, f);
    Object.values(CAMPOS).forEach((id) => pintarCampo(id, campos[id]));

    let h = '';
    if (!f.nreg) {
      h += item('info', 'Aún no se ha seleccionado el cliente en el formulario. Usa "Seleccionar" en la sucursal sugerida.');
    }
    generales.forEach((g) => (h += item(g.nivel, g.texto)));
    const todos = generales.concat(...Object.values(campos));
    hayErrores = todos.some((m) => m.nivel === 'err');
    if (f.nreg && (f.nombre || f.email || f.fono)) {
      if (hayErrores) h += item('err', '<b>Hay datos del contacto que no cuadran.</b> Revisa los campos marcados en rojo antes de ingresar.');
      else if (todos.some((m) => m.nivel === 'warn')) h += item('warn', 'Revisa los avisos en amarillo antes de ingresar.');
      else h += item('ok', 'El contacto del formulario coincide con el pre-ingreso.');
    }
    const vivo = $id('vp-vivo');
    if (vivo) vivo.innerHTML = h ? '<div style="margin-top:6px"><b>Formulario:</b></div>' + h : '';
  }

  // Al ingresar, si hay errores en rojo, pide confirmación (no bloquea).
  function protegerEnvio() {
    const form = $id(FORM_ID);
    if (!form) return;
    form.addEventListener('submit', (ev) => {
      ultimoEstado = '';
      refrescar();
      if (hayErrores && !window.confirm('Hay datos del contacto que no coinciden con el pre-ingreso (marcados en rojo).\n\n¿Ingresar de todas formas?')) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        $id(PANEL_ID).scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, true);
  }

  // ─────────────────────────────────────────────
  // 8. ARRANQUE
  // ─────────────────────────────────────────────
  async function iniciar() {
    if (!$id(FORM_ID) || $id(PANEL_ID)) return;
    PRE = leerPreingreso();
    inyectarEstilos();
    crearPanel();
    protegerEnvio();

    if (!PRE.nit) {
      $id('vp-manager').innerHTML = item('warn', 'No se encontró el NIT en los datos del pre-ingreso.');
    } else {
      try {
        CLIENTES = await consultarNit(PRE.nit);
        renderManager();
      } catch (e) {
        console.warn('[Validar Pre-Ingreso] Error consultando el NIT:', e);
        $id('vp-manager').innerHTML = item('err', 'No se pudo consultar Manager (' + esc(e.message) + '). Recarga la página.');
      }
    }

    refrescar();
    // La intranet cambia los campos con .val() (sin eventos), así que además
    // de escuchar lo que escribe el usuario se revisa el estado cada 700 ms.
    document.addEventListener('input', refrescar, true);
    document.addEventListener('change', refrescar, true);
    setInterval(refrescar, 700);
  }

  iniciar();
})();
