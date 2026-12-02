/* ============================================================
   KPIs de Seguridad — Vilamarina
   Módulo autocontenido. Calcula y muestra los KPIs de seguridad
   dinámicamente a partir del array global "incidencies".
   No requiere modificar app.js: crea su propio panel y se
   redibuja automáticamente.
   ============================================================ */
(function () {
  'use strict';

  var EXCLUIR = { 'Operativa': 1, 'Incidencia Leve': 1, 'Mantenimiento': 1 };

  function esNocturno(hora) {
    var hh = parseInt(String(hora || '').split(':')[0], 10);
    return hh >= 23 || hh < 9;
  }

  // La hoja no tiene columna de ubicación estructurada (el campo
  // "ubicacion" del frontend viene fijo a "Vilamarina" para las
  // incidencias que llegan de la Sheet), así que la única forma de
  // aproximar "qué zona concentra más incidentes" es buscar nombres de
  // zona conocidos en el texto libre (resum/descripcion) — igual que la
  // red de palabras clave de clasificación del Apps Script. Es una
  // aproximación: si el texto no menciona ninguna zona reconocida, esa
  // incidencia simplemente no cuenta para ninguna zona.
  var ZONAS = [
    { nombre: 'Gimnasio / aparcabicis', patrones: ['gimnasio', 'aparcabicis', 'aparca bicis', 'aparcabicicletas'] },
    { nombre: 'Parking / aparcamiento', patrones: ['parking', 'párking', 'aparcamiento'] },
    { nombre: 'Zona Renfe / accesos exteriores', patrones: ['renfe', 'estación', 'estacion'] },
    { nombre: 'Muelles de carga', patrones: ['muelle'] },
    { nombre: 'Mercadona', patrones: ['mercadona'] },
    { nombre: 'Zona de restauración', patrones: ['restauracion', 'restauración', 'foodcourt', 'food court'] },
    { nombre: 'Ascensores', patrones: ['ascensor'] },
    { nombre: 'Escaleras mecánicas', patrones: ['escalera mecanica', 'escalera mecánica', 'escaleras mecanicas', 'escaleras mecánicas'] },
    { nombre: 'Aseos / lavabos', patrones: ['baño', 'baños', 'lavabo', 'lavabos', 'aseo', 'aseos'] }
  ];
  function detectarZona(texto) {
    var t = (texto || '').toLowerCase();
    for (var i = 0; i < ZONAS.length; i++) {
      if (ZONAS[i].patrones.some(function (p) { return t.indexOf(p) !== -1; })) return ZONAS[i].nombre;
    }
    return null;
  }

  // Consejo de prevención asociado a cada categoría, usado por la
  // categoría que resulte ser realmente la más frecuente (antes estaba
  // fijo en "Daños" sin comprobar los datos).
  var CONSEJO_CATEGORIA = {
    'Robo': 'Reforzar la vigilancia en sala y la coordinación con el personal de los locales durante la apertura, y el CCTV con visión nocturna en accesos exteriores fuera de horario.',
    'Daños': 'Revisar mantenimiento y protección del mobiliario y las zonas más afectadas.',
    'Accidente CC': 'Revisar señalización y estado del suelo en las zonas con más accidentes dentro del centro.',
    'Accidente Parking': 'Revisar señalización, iluminación y estado del pavimento del parking.'
  };

  function computeKPIs() {
    var inc = (typeof incidencies !== 'undefined' && incidencies) ? incidencies : [];
    var rel = inc.filter(function (i) { return !EXCLUIR[i.categoria]; });
    var robosArr = rel.filter(function (i) { return i.categoria === 'Robo'; });
    var robos = robosArr.length;
    var robosNoct = robosArr.filter(function (i) { return esNocturno(i.hora); }).length;
    var danys = rel.filter(function (i) { return i.categoria === 'Daños'; }).length;
    var accCC = rel.filter(function (i) { return i.categoria === 'Accidente CC'; }).length;
    var accParking = rel.filter(function (i) { return i.categoria === 'Accidente Parking'; }).length;

    var zonaConteo = {};
    rel.forEach(function (i) {
      var zona = detectarZona((i.resum || '') + ' ' + (i.descripcion || ''));
      if (zona) zonaConteo[zona] = (zonaConteo[zona] || 0) + 1;
    });
    var zonaTop = null, zonaTopCount = 0;
    Object.keys(zonaConteo).forEach(function (z) {
      if (zonaConteo[z] > zonaTopCount) { zonaTop = z; zonaTopCount = zonaConteo[z]; }
    });

    // Igual que zonaTop, pero calculado SOLO sobre los robos: la zona con
    // más incidencias en general (ej. aseos por daños) puede tapar un
    // patrón real de robos concentrados en otra zona (ej. el parking) si
    // solo se mira el total mezclando todas las categorías.
    var zonaRobosConteo = {};
    robosArr.forEach(function (i) {
      var zona = detectarZona((i.resum || '') + ' ' + (i.descripcion || ''));
      if (zona) zonaRobosConteo[zona] = (zonaRobosConteo[zona] || 0) + 1;
    });
    var zonaTopRobos = null, zonaTopRobosCount = 0;
    Object.keys(zonaRobosConteo).forEach(function (z) {
      if (zonaRobosConteo[z] > zonaTopRobosCount) { zonaTopRobos = z; zonaTopRobosCount = zonaRobosConteo[z]; }
    });

    var categorias = [
      { nombre: 'Robo', label: 'Robos', val: robos },
      { nombre: 'Daños', label: 'Daños', val: danys },
      { nombre: 'Accidente CC', label: 'Accidentes en el centro', val: accCC },
      { nombre: 'Accidente Parking', label: 'Accidentes en el parking', val: accParking }
    ];
    var categoriaTop = categorias.reduce(function (a, b) { return b.val > a.val ? b : a; });

    return {
      total: rel.length,
      gravAlta: inc.filter(function (i) { return i.gravedad === 'Alta'; }).length,
      robos: robos,
      danys: danys,
      accCC: accCC,
      accParking: accParking,
      robosNoct: robosNoct,
      robosCom: robos - robosNoct,
      zonaTop: zonaTop,
      zonaTopCount: zonaTopCount,
      zonaTopRobos: zonaTopRobos,
      zonaTopRobosCount: zonaTopRobosCount,
      categoriaTop: categoriaTop
    };
  }

  // Una celda de la fila de cifras: un <button> cuando abre el listado
  // detrás del número, un <div> de solo lectura si no.
  function card(label, val, onclick) {
    var tag = onclick ? 'button' : 'div';
    var attrs = onclick ? ' type="button" class="kpi-figure" onclick="' + onclick + '"' : ' class="kpi-figure"';
    return '<' + tag + attrs + '>' +
      '<span class="kpi-figure-label">' + label + '</span>' +
      '<span class="kpi-figure-value">' + val + '</span></' + tag + '>';
  }

  // Devuelve la lista de incidencias detrás de cada tarjeta de KPI,
  // usando exactamente el mismo filtro que computeKPIs(), y abre el modal
  // genérico de listado que expone app.js (window.mostrarListadoIncidenciasModal).
  function verListaKPI(tipo) {
    var inc = (typeof incidencies !== 'undefined' && incidencies) ? incidencies : [];
    var rel = inc.filter(function (i) { return !EXCLUIR[i.categoria]; });
    var titulos = {
      total: 'Total relevantes',
      gravAlta: 'Gravedad alta',
      robos: 'Robos',
      danys: 'Daños',
      accCC: 'Accidentes en el centro',
      accParking: 'Accidentes en el parking'
    };
    var listas = {
      total: rel,
      gravAlta: inc.filter(function (i) { return i.gravedad === 'Alta'; }),
      robos: rel.filter(function (i) { return i.categoria === 'Robo'; }),
      danys: rel.filter(function (i) { return i.categoria === 'Daños'; }),
      accCC: rel.filter(function (i) { return i.categoria === 'Accidente CC'; }),
      accParking: rel.filter(function (i) { return i.categoria === 'Accidente Parking'; })
    };
    if (typeof window.mostrarListadoIncidenciasModal === 'function') {
      window.mostrarListadoIncidenciasModal(titulos[tipo] || 'Incidencias', listas[tipo] || []);
    }
  }
  window.verListaKPI = verListaKPI;

  // Colores de categoría: los mismos tokens que usa la barra de temas de
  // Informes (js/app.js, INF_COLORS_WEB), para que una categoría se lea
  // igual en toda la aplicación.
  var COLOR_BARRA = { danys: 'var(--color-cat-danys)', robos: 'var(--color-cat-robo)', accCC: 'var(--color-cat-acccc)', accParking: 'var(--color-cat-accparking)' };

  function bar(label, val, max, colorVar) {
    var w = max > 0 ? Math.round(val / max * 100) : 0;
    return '<div class="kpi-bar-row"><div class="kpi-bar-row__head">' +
      '<span>' + label + '</span><span class="kpi-bar-row__value">' + val + '</span></div>' +
      '<div class="kpi-bar-track"><div class="kpi-bar-fill" style="width:' + w + '%;background:' + colorVar + '"></div></div></div>';
  }

  function bodyHTML(k) {
    var catMax = Math.max(k.danys, k.robos, k.accCC, k.accParking, 1);
    var ctxMax = Math.max(k.robosCom, k.robosNoct, 1);
    var puntoCaliente = k.zonaTop
      ? '<li><strong>Puntos calientes:</strong> la zona de <strong>' + k.zonaTop + '</strong> concentra el mayor número de incidencias detectadas por texto (' + k.zonaTopCount + '). Reforzar CCTV y rondas específicas ahí.</li>'
      : '<li><strong>Puntos calientes:</strong> no se ha detectado ninguna zona repetida en el texto de las incidencias. Conviene registrar la ubicación de forma más sistemática (planta, zona, comercio) para poder identificar puntos calientes.</li>';
    // Patrón de robos por zona, calculado solo entre los robos (no se ve
    // tapado por otras categorías con más incidencias en otra zona, a
    // diferencia de "Puntos calientes" de arriba). Solo se muestra si esa
    // zona es distinta de la ya señalada en "Puntos calientes", para no
    // repetir la misma zona dos veces con la misma cifra.
    var robosEnZona = (k.zonaTopRobos && k.zonaTopRobos !== k.zonaTop)
      ? '<li><strong>Robos concentrados en ' + k.zonaTopRobos + ' (' + k.zonaTopRobosCount + '):</strong> reforzar vigilancia, CCTV e iluminación específicamente en esa zona.</li>'
      : '';
    var robosNocturnosBullet = k.robosNoct > 0
      ? '<li><strong>Robos nocturnos en el exterior (' + k.robosNoct + '):</strong> con el centro cerrado, ocurren en zonas exteriores (aparcabicis, gimnasio). Priorizar CCTV con visión nocturna, iluminación y coordinación con Mossos/112.</li>'
      : '';
    var robosComercialBullet = k.robosCom > 0
      ? '<li><strong>Robos/hurtos en horario comercial (' + k.robosCom + '):</strong> se producen dentro de tiendas y restauración durante la apertura. Reforzar vigilancia en sala y coordinación con el personal de los locales.</li>'
      : '';
    var categoriaMasFrecuente = k.categoriaTop.val > 0
      ? '<li><strong>' + k.categoriaTop.label + ' (' + k.categoriaTop.val + '):</strong> es la categoría más frecuente del periodo. ' + (CONSEJO_CATEGORIA[k.categoriaTop.nombre] || '') + '</li>'
      : '';
    return '' +
      '<div class="kpi-figures">' +
        card('Total relevantes', k.total, "verListaKPI('total')") + card('Gravedad alta', k.gravAlta, "verListaKPI('gravAlta')") +
        card('Robos', k.robos, "verListaKPI('robos')") + card('Daños', k.danys, "verListaKPI('danys')") + card('Accid. CC', k.accCC, "verListaKPI('accCC')") + card('Accid. Parking', k.accParking, "verListaKPI('accParking')") +
      '</div>' +
      '<div class="kpi-panels">' +
        '<div class="kpi-sub-panel">' +
          '<div class="kpi-sub-panel-title">Por categoría</div>' +
          bar('Daños', k.danys, catMax, COLOR_BARRA.danys) + bar('Robo', k.robos, catMax, COLOR_BARRA.robos) + bar('Accidente CC', k.accCC, catMax, COLOR_BARRA.accCC) + bar('Accidente Parking', k.accParking, catMax, COLOR_BARRA.accParking) +
        '</div>' +
        '<div class="kpi-sub-panel">' +
          '<div class="kpi-sub-panel-title">Robos según contexto</div>' +
          bar('En horario comercial (apertura)', k.robosCom, ctxMax, 'var(--color-cool)') + bar('Nocturnos / exterior (cerrado)', k.robosNoct, ctxMax, 'var(--color-cool)') +
          '<div class="kpi-note">Los robos nocturnos ocurren en zonas exteriores; el centro está cerrado.</div>' +
        '</div>' +
      '</div>' +
      '<div class="kpi-callout">' +
        '<div class="kpi-callout-title">Propuestas de mejora y prevención</div>' +
        '<ul class="kpi-callout-list">' +
          puntoCaliente +
          robosEnZona +
          robosNocturnosBullet +
          robosComercialBullet +
          categoriaMasFrecuente +
          '<li><strong>Calidad del registro:</strong> conviene separar tareas operativas nocturnas (retirada de protocolo, incidencias técnicas) de las incidencias de seguridad, y añadir <strong>hora de cierre</strong> y <strong>ubicación estructurada</strong>.</li>' +
        '</ul>' +
        '<div class="kpi-callout-foot">Análisis orientativo basado en ' + k.total + ' incidencias. Al ser un volumen bajo, conviene validar la tendencia con varios meses de datos y contrastar con el responsable de seguridad.</div>' +
      '</div>';
  }

  function ensurePanel() {
    var panel = document.getElementById('kpi-seguridad');
    if (panel) return panel;
    var view = document.getElementById('view-incidencies');
    if (!view) return null;
    var metrics = view.querySelector('.metrics');
    panel = document.createElement('div');
    panel.className = 'panel kpi-panel';
    panel.id = 'kpi-seguridad';
    panel.innerHTML =
      '<h3 class="kpi-header">' +
        '<span id="kpi-toggle" class="kpi-toggle">▸</span>' +
        'KPIs de seguridad ' +
        '<span class="kpi-subtitle" id="kpi-subtitle"></span>' +
      '</h3>' +
      '<div id="kpi-seguridad-body" class="kpi-body" style="overflow:hidden;display:block"></div>';
    if (metrics && metrics.nextSibling) {
      metrics.parentNode.insertBefore(panel, metrics.nextSibling);
    } else if (metrics) {
      metrics.parentNode.appendChild(panel);
    } else {
      view.insertBefore(panel, view.firstChild);
    }
    // Plegar / desplegar
    var h3 = panel.querySelector('h3');
    h3.addEventListener('click', function () {
      var b = document.getElementById('kpi-seguridad-body');
      var t = document.getElementById('kpi-toggle');
      if (!b) return;
      var open = b.style.display !== 'none';
      b.style.display = open ? 'none' : 'block';
      if (t) t.style.transform = open ? 'rotate(0deg)' : 'rotate(90deg)';
    });
    return panel;
  }

  function render() {
    var panel = ensurePanel();
    if (!panel) return;
    var k = computeKPIs();
    var body = document.getElementById('kpi-seguridad-body');
    if (body) body.innerHTML = bodyHTML(k);
    var sub = document.getElementById('kpi-subtitle');
    if (sub) sub.textContent = '(solo incidencias relevantes · ' + k.total + ' · excluye operativa, mantenimiento y leves)';
  }

  // Exponer y auto-activar
  window.renderKPIs = render;

  function boot() {
    render();
    // El propio app.js llama a window.renderKPIs() cuando cambian los datos
    // (nueva incidencia, carga desde Sheets...). Nada de repintar a ciegas
    // cada pocos segundos: eso recalculaba y volvía a pintar el panel sin
    // parar, y cada repintado disparaba además el escaneo de traducción de
    // toda la página.
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
