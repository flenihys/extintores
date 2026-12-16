/**
 * RELEVAMIENTO DE EQUIPOS CONTRA INCENDIO (extintores y otros) — Servidor (Google Apps Script)
 * Prever / HyS — Nicolás Brizuela
 *
 * Vive dentro de la planilla maestra de Google Sheets. Recibe los relevamientos de la app,
 * guarda fotos en Drive, detecta duplicados, genera no conformidades, lleva el circuito de
 * recarga, manda el resumen semanal por mail y hace copia de seguridad.
 *
 * Hojas (las crea "Configurar (primera vez)"):
 *   Padron, Relevamientos, Duplicados, NoConformidades, Recargas, Movimientos, Usuarios, Config
 */

// ───────────────────────── Campos del padrón ─────────────────────────
// "alias": nombres de columna que se reconocen solos (sin importar mayúsculas, acentos, "°", puntos o "/").
// El orden importa: cada columna se asigna una sola vez, al primer campo que la reconoce.
var CAMPOS_PADRON = [
  { k: 'id',          titulo: 'Int',              alias: ['int','puesto','n puesto','nro puesto','interno','n interno','nro interno','n extintor','nro extintor','numero extintor','n de extintor','n equipo','id','codigo'] },
  { k: 'equipo',      titulo: 'Equipo',           alias: ['equipo','tipo de equipo'] },
  { k: 'edificio',    titulo: 'Edificio',         alias: ['edificio','edif'] },
  { k: 'area',        titulo: 'Área',             alias: ['area'] },
  { k: 'piso',        titulo: 'Piso',             alias: ['piso','nivel'] },
  { k: 'sector',      titulo: 'Sector',           alias: ['sector','servicio'] },
  { k: 'serie',       titulo: 'Número',           alias: ['numero','n cilindro','nro cilindro','n de cilindro','cilindro','n serie','nro serie','numero de serie','serie'] },
  { k: 'agente',      titulo: 'Tipo',             alias: ['tipo','tipo de agente','agente','agente extintor','tipo de extintor'] },
  { k: 'clase',       titulo: 'Clase',            alias: ['clase','clase de fuego'] },
  { k: 'capacidad',   titulo: 'Cap.',             alias: ['cap','capacidad','capacidad kg','kg'] },
  { k: 'ubicacion',   titulo: 'Ubicación',        alias: ['ubicacion','lugar','ubicacion exacta','descripcion','referencia'] },
  { k: 'vencCarga',   titulo: 'Vto. Carga',       alias: ['vto carga','vencimiento de carga','vencimiento carga','venc carga','vto de carga'] },
  { k: 'vencPH',      titulo: 'Vto. PH',          alias: ['vto ph','vencimiento ph','venc ph','vencimiento de prueba hidraulica','vencimiento prueba hidraulica','prueba hidraulica','ph'] },
  { k: 'fabricacion', titulo: 'Fab.',             alias: ['fab','fabricacion','ano fabricacion','ano de fabricacion','año de fabricacion'] },
  { k: 'vidaUtil',    titulo: 'Vida útil',        alias: ['vida util','fin vida util','vencimiento vida util'] },
  { k: 'tarjeta',     titulo: 'N° de tarjeta',    alias: ['n de tarjeta','n tarjeta','nro tarjeta','tarjeta'] },
  { k: 'proveedor',   titulo: 'Proveedor',        alias: ['proveedor','empresa','recargadora'] },
  { k: 'obsProveedor', titulo: 'Observaciones proveedor', alias: ['observaciones proveedor 10 2026','observaciones proveedor','observaciones','obs'] },
  // Columnas del sistema (se agregan al final si no existen)
  { k: 'estado',          titulo: 'Estado',               alias: ['estado'] },
  { k: 'provisorio',      titulo: 'Provisorio colocado',  alias: ['provisorio colocado','provisorio'] },
  { k: 'fechaRetiro',     titulo: 'Fecha retiro recarga', alias: ['fecha retiro recarga'] },
  { k: 'ultimoControl',   titulo: 'Último control',       alias: ['ultimo control'] },
  { k: 'resultadoUltimo', titulo: 'Resultado último control', alias: ['resultado ultimo control'] },
  { k: 'relevadoPor',     titulo: 'Relevado por',         alias: ['relevado por'] },
  { k: 'fechaAlta',       titulo: 'Fecha alta',           alias: ['fecha alta'] },
  { k: 'altaPor',         titulo: 'Alta por',             alias: ['alta por'] },
  { k: 'fechaBaja',       titulo: 'Fecha baja',           alias: ['fecha baja'] },
  { k: 'plano',           titulo: 'Plano',                alias: ['plano'] },
  { k: 'posX',            titulo: 'Pos X',                alias: ['pos x'] },
  { k: 'posY',            titulo: 'Pos Y',                alias: ['pos y'] },
  { k: 'motivoBaja',      titulo: 'Motivo baja',          alias: ['motivo baja'] }
];
var CAMPOS_FECHA = ['vencCarga', 'vencPH', 'ultimoControl', 'fechaAlta', 'fechaBaja', 'fechaRetiro'];

var HOJAS = {
  Relevamientos: ['UID', 'Campaña', 'N° Equipo', 'Equipo', 'Sector', 'Fecha/hora control', 'Recibido', 'Relevador', 'Dispositivo',
    'Resultado', 'No cumple', 'Detalle del control', 'Cilindro observado', 'Altura medida (m)', 'Venc. carga observado', 'Venc. PH observado',
    'Tarjeta observada', 'Observaciones', 'Foto', 'Estado registro', 'Mediciones'],
  Auditoria: ['ID', 'N° Equipo', 'Sector', 'UID original', 'Relevó', 'Fecha original', 'Resultado original', 'No cumple original', 'Generada',
    'Estado', 'Auditor', 'Fecha auditoría', 'Resultado auditoría', 'No cumple auditoría', 'Coincide', 'UID auditoría'],
  Duplicados: ['N° Equipo', 'Campaña', 'UIDs', 'Detectado', 'Estado', 'UID elegido', 'Resuelto por', 'Fecha resolución'],
  NoConformidades: ['N° NC', 'UID relevamiento', 'N° Equipo', 'Sector', 'Ítem', 'Observación', 'Detectada', 'Detectada por',
    'Acción correctiva', 'Responsable', 'Estado', 'Fecha cierre', 'Cerrada por'],
  Recargas: ['UID', 'N° Equipo', 'Cilindro retirado', 'Fecha retiro', 'Motivo', 'Remito', 'Provisorio colocado', 'Retiró',
    'Fecha devolución', 'Cilindro devuelto', 'Nuevo venc. carga', 'Nuevo venc. PH', 'Recibió', 'Estado', 'Foto remito retiro', 'Foto remito devolución'],
  Rondas: ['Sector', 'Responsable (nombre de usuario)', 'Frecuencia (días)', 'Notas'],
  Provisorios: ['N° de extintor', 'Agente', 'Capacidad', 'Estado', 'Puesto donde está', 'Guardado en', 'Venc. carga', 'Venc. PH', 'Notas', 'Actualizado', 'Actualizado por'],
  Cierres: ['UID', 'Campaña', 'Sector', 'Fecha/hora', 'Relevador', 'Relevados', 'Total', 'No aptos', 'Pendientes', 'Método', 'Firma', 'Responsable del sector', 'Firma responsable', 'Dispositivo', 'Credencial', 'Observaciones', 'Recibido'],
  Movimientos: ['UID', 'Tipo', 'N° Equipo', 'Detalle', 'Usuario', 'Fecha/hora', 'Recibido'],
  Usuarios: ['Nombre', 'Rol (Relevador/Supervisor/Proveedor/Administrador)', 'PIN', 'Activo (SI/NO)'],
  Config: ['Parámetro', 'Valor', 'Descripción']
};

var CONFIG_INICIAL = [
  ['CAMPANA_ACTUAL', '', 'Campaña de relevamiento en curso (ej. 2026-12)'],
  ['DIAS_AVISO', 60, 'Días de anticipación para avisar vencimientos de carga y PH'],
  ['DIAS_RECARGA', 15, 'Días máximos esperables de un equipo en recarga antes de alertar'],
  ['MAIL_DESTINATARIOS', '', 'Mails que reciben el resumen semanal, separados por coma'],
  ['MAIL_PROVEEDOR', '', 'Mail del proveedor (recibe solo el listado de vencimientos). Vacío = no se envía'],
  ['FOTOS_PUBLICAS', 'SI', 'SI = fotos visibles con el link (salen en el informe). NO = solo esta cuenta'],
  ['RESPALDOS_A_GUARDAR', 12, 'Cantidad de copias de seguridad semanales que se conservan'],
  ['URL_APP', '', 'Dirección de la app (GitHub Pages), ej. https://usuario.github.io/extintores/'],
  ['URL_SCRIPT', '', 'URL de la implementación web de este script (termina en /exec)'],
  ['CARPETA_FOTOS_ID', '', 'Se completa solo'],
  ['CARPETA_RESPALDOS_ID', '', 'Se completa solo'],
  ['MAIL_INFORME', '', 'Mails adicionales que reciben el informe mensual en PDF (ej. seguridadhig@fleni.org.ar), separados por coma'],
  ['MUESTRA_CONTROL_CRUZADO', 10, 'Porcentaje de puestos relevados por el proveedor que se vuelven a controlar'],
  ['CARPETA_INFORMES_ID', '', 'Se completa solo'],
  ['VERSION_MINIMA', '', 'Versión mínima de la app que se acepta. Vacío = la última (las versiones viejas reciben el aviso de actualizar). 0 = no exigir'],
  ['CARPETA_PLANOS_ID', '', 'Se completa solo. Subí ahí los planos (cr-pb.webp, cr-pa.webp, cim-pb.webp, general-pa.webp, subsuelos.webp). Carpeta privada: la app los baja solo con usuario y PIN']
];

// ───────────────────────── Menú y configuración ─────────────────────────

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Extintores')
    .addItem('1. Configurar (primera vez)', 'configurar')
    .addItem('2. Generar link de instalación', 'generarLink')
    .addSeparator()
    .addItem('Nueva campaña de relevamiento', 'nuevaCampana')
    .addItem('Revisar columnas del Padrón', 'revisarColumnas')
    .addSeparator()
    .addItem('Enviar resumen por mail ahora', 'enviarResumenManual')
    .addItem('Hacer copia de seguridad ahora', 'copiaManual')
    .addItem('Generar informe mensual ahora', 'informeMensualManual')
    .addItem('Generar informe anual…', 'informeAnualManual')
    .addItem('Texto de servidor.txt (para el QR público)', 'mostrarServidorTxt')
    .addItem('Activar tareas automáticas (lunes 7 h)', 'activarTareas')
    .addItem('Desactivar tareas automáticas', 'desactivarTareas')
    .addToUi();
}

function configurar() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(HOJAS).forEach(function (nombre) {
    var sh = ss.getSheetByName(nombre);
    if (!sh) {
      sh = ss.insertSheet(nombre);
      sh.getRange(1, 1, 1, HOJAS[nombre].length).setValues([HOJAS[nombre]]);
      sh.setFrozenRows(1);
    }
  });
  var cfg = ss.getSheetByName('Config');
  if (cfg.getLastRow() < 2) cfg.getRange(2, 1, CONFIG_INICIAL.length, 3).setValues(CONFIG_INICIAL);
  else CONFIG_INICIAL.forEach(function (c) { if (!existeConfig_(c[0])) cfg.appendRow(c); });
  var us = ss.getSheetByName('Usuarios');
  if (us.getLastRow() < 2) us.getRange(2, 1, 2, 4).setValues([['Administrador HyS', 'Administrador', '1234', 'SI'], ['Proveedor', 'Proveedor', '5678', 'NO']]);
  if (!getConfig_('CAMPANA_ACTUAL')) setConfig_('CAMPANA_ACTUAL', Utilities.formatDate(new Date(), tz_(), 'yyyy-MM'));
  if (!getConfig_('CARPETA_FOTOS_ID')) setConfig_('CARPETA_FOTOS_ID', DriveApp.createFolder('Fotos relevamiento extintores').getId());
  if (!getConfig_('CARPETA_INFORMES_ID')) setConfig_('CARPETA_INFORMES_ID', DriveApp.createFolder('Informes mensuales extintores').getId());
  if (!getConfig_('CARPETA_PLANOS_ID')) setConfig_('CARPETA_PLANOS_ID', DriveApp.createFolder('Planos extintores (privado)').getId());
  if (!getConfig_('CARPETA_RESPALDOS_ID')) setConfig_('CARPETA_RESPALDOS_ID', DriveApp.createFolder('Respaldos relevamiento extintores').getId());
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CLAVE_APP')) props.setProperty('CLAVE_APP', Utilities.getUuid().replace(/-/g, '').slice(0, 16));
  if (!props.getProperty('SECRETO')) props.setProperty('SECRETO', Utilities.getUuid() + Utilities.getUuid());
  if (!ss.getSheetByName('Padron')) {
    var pad = ss.insertSheet('Padron', 0);
    pad.getRange(1, 1, 1, CAMPOS_PADRON.length).setValues([CAMPOS_PADRON.map(function (c) { return c.titulo; })]);
    pad.setFrozenRows(1);
  }
  var res = mapaPadron_(true);
  var hr = ss.getSheetByName('Rondas');
  if (hr.getLastRow() < 2) {
    var secs = {};
    res.filas.forEach(function (f) { var e = filaAExtintor_(f, res.idx); if (e.id && e.estado !== 'Baja') secs[e.sector] = 1; });
    var lista = Object.keys(secs).sort().map(function (x) { return [x, '', 30, '']; });
    if (lista.length) hr.getRange(2, 1, lista.length, 4).setValues(lista);
  }
  var msg = 'Listo.\n\nColumnas reconocidas en "Padron":\n' + res.reporte +
    '\n\nPróximos pasos: cambiá el PIN de "Administrador HyS", cargá a los relevadores en Usuarios, subí los planos a la carpeta de Drive "Planos extintores (privado)", completá MAIL_DESTINATARIOS en Config ' +
    'y publicá: Implementar > Nueva implementación > Aplicación web. Pegá la URL en Config > URL_SCRIPT.';
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
}

function revisarColumnas() { SpreadsheetApp.getUi().alert('Columnas del Padrón:\n' + mapaPadron_(true).reporte); }

function generarLink() {
  var urlApp = String(getConfig_('URL_APP') || '').trim(), urlScript = String(getConfig_('URL_SCRIPT') || '').trim();
  if (!urlApp || !urlScript) { SpreadsheetApp.getUi().alert('Completá URL_APP y URL_SCRIPT en la hoja Config.'); return; }
  var codigo = Utilities.base64EncodeWebSafe(JSON.stringify({ u: urlScript, k: PropertiesService.getScriptProperties().getProperty('CLAVE_APP') }));
  var link = urlApp.replace(/#.*$/, '') + '#cfg=' + codigo;
  var html = HtmlService.createHtmlOutput(
    '<p style="font-family:sans-serif">Link de instalación (mandalo por WhatsApp o mail a los relevadores):</p>' +
    '<textarea style="width:100%;height:80px">' + link + '</textarea>' +
    '<p style="font-family:sans-serif">Código de configuración (para pegar a mano en la app, útil en iPhone):</p>' +
    '<textarea style="width:100%;height:60px">' + codigo + '</textarea>').setWidth(520).setHeight(300);
  SpreadsheetApp.getUi().showModalDialog(html, 'Instalación de la app');
}

function nuevaCampana() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Nueva campaña', 'Nombre de la campaña (ej. ' + Utilities.formatDate(new Date(), tz_(), 'yyyy-MM') + '):', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK || !r.getResponseText().trim()) return;
  setConfig_('CAMPANA_ACTUAL', r.getResponseText().trim());
  ui.alert('Campaña activa: ' + r.getResponseText().trim() + '\nLos celulares la toman en la próxima sincronización.');
}

// ───────────────────────── Tareas automáticas ─────────────────────────

function activarTareas() {
  desactivarTareas(true);
  ScriptApp.newTrigger('tareaSemanal').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).create();
  ScriptApp.newTrigger('informeMensual').timeBased().onMonthDay(1).atHour(8).create();
  SpreadsheetApp.getUi().alert('Listo: todos los lunes cerca de las 7 h se envía el resumen y se hace una copia de seguridad, y el día 1 de cada mes se genera y envía el informe mensual en PDF.');
}

function desactivarTareas(silencioso) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['tareaSemanal', 'informeMensual'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  if (silencioso !== true) SpreadsheetApp.getUi().alert('Tareas automáticas desactivadas.');
}

function tareaSemanal() {
  try { enviarResumen_(); } catch (e) { Logger.log('Mail: ' + e); }
  try { copiaDeSeguridad_(); } catch (e) { Logger.log('Respaldo: ' + e); }
}

// ───────────────────────── Informe mensual (PDF) ─────────────────────────

function informeMensualManual() {
  var r = informeMensual();
  SpreadsheetApp.getUi().alert('Informe generado: ' + r.nombre + (r.enviadoA ? '\nEnviado a: ' + r.enviadoA : '\n(No se envió: completá MAIL_DESTINATARIOS)') + '\n' + r.url);
}

/** Informe del mes anterior (o del mes que contiene la fecha indicada): PDF en Drive + mail. */
function informeMensual(fechaRef) {
  var hoy = new Date(), ref = fechaRef ? new Date(fechaRef) : new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
  var ini = new Date(ref.getFullYear(), ref.getMonth(), 1), fin = new Date(ref.getFullYear(), ref.getMonth() + 1, 1);
  var periodo = Utilities.formatDate(ini, tz_(), 'MM/yyyy');
  var enMes = function (v) { var d = v instanceof Date ? v : new Date(v); return !isNaN(d) && d >= ini && d < fin; };
  var mp = mapaPadron_(false), pad = {};
  mp.filas.forEach(function (f) { var e = filaAExtintor_(f, mp.idx); if (e.id) pad[e.id] = e; });
  var A = calcularAlertas_();
  var rels = leerHoja_('Relevamientos').filter(function (r) { return r['Estado registro'] !== 'Descartado' && r['Estado registro'] !== 'Anulado' && enMes(r['Fecha/hora control']); });
  var cnt = { Apto: 0, 'Apto con observaciones': 0, 'No apto': 0 }, porEq = {}, distintos = {};
  rels.forEach(function (r) { cnt[r['Resultado']] = (cnt[r['Resultado']] || 0) + 1; porEq[r['Equipo'] || 'Extintor'] = (porEq[r['Equipo'] || 'Extintor'] || 0) + 1; distintos[r['N° Equipo']] = 1; });
  var desvios = rels.filter(function (r) { return r['Resultado'] !== 'Apto'; });
  var ncs = leerHoja_('NoConformidades').filter(function (n) { return n['Estado'] !== 'Anulada'; });
  var ncNuevas = ncs.filter(function (n) { return enMes(n['Detectada']); }), ncCerradas = ncs.filter(function (n) { return n['Fecha cierre'] && enMes(n['Fecha cierre']); });
  var rec = leerHoja_('Recargas'), retiros = rec.filter(function (r) { return enMes(r['Fecha retiro']); }), devol = rec.filter(function (r) { return r['Fecha devolución'] && enMes(r['Fecha devolución']); });
  var aud = leerHoja_('Auditoria').filter(function (a) { return a['Estado'] === 'Realizada' && enMes(a['Fecha auditoría']); });
  var coinc = aud.filter(function (a) { return a['Coincide'] === 'SI'; }).length;
  var td = 'border:1px solid #bbb;padding:3px 5px;font-size:9pt;vertical-align:top';
  var tabla = function (cols, filas, vacio) {
    if (!filas.length) return '<p style="font-size:10pt">' + (vacio || 'Sin registros.') + '</p>';
    return '<table style="border-collapse:collapse;width:100%"><tr>' + cols.map(function (c) { return '<th style="' + td + ';background:#eee;text-align:left">' + c + '</th>'; }).join('') + '</tr>' +
      filas.map(function (f) { return '<tr>' + f.map(function (v) { return '<td style="' + td + '">' + esc_(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
  };
  var kpi = function (v, t) { return '<td style="border:1px solid #bbb;padding:6px;text-align:center;width:25%"><div style="font-size:16pt;font-weight:bold">' + v + '</div><div style="font-size:8pt">' + t + '</div></td>'; };
  var h2 = function (t) { return '<h2 style="font-size:12pt;border-bottom:2px solid #b3261e;margin:14px 0 6px">' + t + '</h2>'; };
  var html = '<html><body style="font-family:Arial,sans-serif;font-size:10pt;color:#000">' +
    '<h1 style="font-size:16pt;margin:0">Informe mensual — equipos contra incendio</h1><div>Período: ' + periodo + ' · Emitido: ' + fmt_(hoy) + '</div>' +
    '<table style="border-collapse:collapse;width:100%;margin-top:10px"><tr>' + kpi(rels.length, 'Controles realizados') + kpi(Object.keys(distintos).length, 'Equipos controlados') +
    kpi(cnt['No apto'] || 0, 'No aptos') + kpi(cnt['Apto con observaciones'] || 0, 'Aptos con observaciones') + '</tr><tr>' +
    kpi(ncNuevas.length + ' / ' + ncCerradas.length, 'NC nuevas / cerradas en el mes') + kpi(A.ncAbiertas.length, 'NC abiertas al día de hoy') +
    kpi(A.vencimientos.filter(function (v) { return v.d < 0; }).length, 'Vencimientos vencidos hoy') + kpi(A.sinCobertura.length, 'Puestos sin cobertura hoy') + '</tr></table>' +
    h2('Controles por tipo de equipo') + tabla(['Equipo', 'Controles'], Object.keys(porEq).map(function (k) { return [k, porEq[k]]; })) +
    h2('Desvíos detectados en el mes') + tabla(['Fecha', 'N°', 'Equipo', 'Sector', 'Ubicación', 'Resultado', 'No cumple', 'Relevó'], desvios.map(function (r) {
      var e = pad[String(r['N° Equipo'])] || {}; return [fmt_(r['Fecha/hora control']), r['N° Equipo'], r['Equipo'], r['Sector'], e.ubicacion || '', r['Resultado'], r['No cumple'], r['Relevador']]; }), 'No hubo desvíos.') +
    h2('No conformidades abiertas') + tabla(['N° NC', 'N° equipo', 'Sector', 'Ítem', 'Detectada', 'Acción correctiva', 'Responsable'], A.ncAbiertas.map(function (n) { return [n['N° NC'], n['N° Equipo'], n['Sector'], n['Ítem'], fmt_(n['Detectada']), n['Acción correctiva'], n['Responsable']]; }), 'No hay no conformidades abiertas.') +
    h2('Recargas del mes') + '<p>Retiros: ' + retiros.length + ' · Devoluciones: ' + devol.length + ' · En recarga hoy: ' + rec.filter(function (r) { return r['Estado'] === 'En recarga'; }).length + ' · Sin provisorio hoy: ' + A.sinCobertura.length + '</p>' +
    h2('Vencimientos (vencidos y próximos ' + A.diasAviso + ' días)') + tabla(['N°', 'Sector', 'Ubicación', 'Vencimiento', 'Fecha', 'Situación'], A.vencimientos.map(function (v) { return [v.e.id, v.e.sector, v.e.ubicacion, v.tipo, fmt_(v.fecha), v.d < 0 ? 'VENCIDO' : 'en ' + v.d + ' días']; }), 'Sin vencimientos.') +
    h2('Rondas') + tabla(['Sector', 'Responsable', 'Frecuencia', 'Al día', 'Estado'], A.rondas.map(function (r) { return [r.sector, r.responsable || '—', r.frecuencia + ' días', r.alDia + '/' + r.total, r.estado]; }), 'Sin rondas configuradas.') +
    h2('Control cruzado proveedor / HyS') + '<p>Controles cruzados en el mes: ' + aud.length + (aud.length ? ' · Coincidencia: ' + Math.round(coinc * 100 / aud.length) + '%' : '') + '</p>' +
    tabla(['N°', 'Relevó', 'Resultado original', 'Auditor', 'Resultado auditoría'], aud.filter(function (a) { return a['Coincide'] !== 'SI'; }).map(function (a) { return [a['N° Equipo'], a['Relevó'], a['Resultado original'] + (a['No cumple original'] ? ' (' + a['No cumple original'] + ')' : ''), a['Auditor'], a['Resultado auditoría'] + (a['No cumple auditoría'] ? ' (' + a['No cumple auditoría'] + ')' : '')]; }), 'Sin discrepancias.') +
    '<p style="margin-top:14px;font-size:8pt">Criterios de control de extintores: Ley 19.587, Dec. 351/79 e IRAM 3517-2. Generado automáticamente desde la planilla de relevamiento.</p>' +
    '<table style="width:100%;margin-top:40px"><tr><td style="border-top:1px solid #000;width:45%;text-align:center">Firma y aclaración</td><td></td><td style="border-top:1px solid #000;width:45%;text-align:center">Fecha</td></tr></table></body></html>';
  var nombre = 'Informe extintores ' + Utilities.formatDate(ini, tz_(), 'yyyy-MM') + '.pdf';
  var pdf = HtmlService.createHtmlOutput(html).getBlob().getAs('application/pdf').setName(nombre);
  var file = DriveApp.getFolderById(getConfig_('CARPETA_INFORMES_ID')).createFile(pdf);
  var para = String(getConfig_('MAIL_DESTINATARIOS') || '').trim(), cc = String(getConfig_('MAIL_INFORME') || '').trim();
  if (para) MailApp.sendEmail({ to: para, cc: cc, subject: 'Informe mensual de equipos contra incendio — ' + periodo, name: 'Relevamiento de extintores', attachments: [pdf],
    htmlBody: '<p style="font-family:Arial">Adjunto el informe mensual del período ' + periodo + '. Controles: ' + rels.length + ' · Desvíos: ' + desvios.length + ' · NC abiertas: ' + A.ncAbiertas.length + ' · Vencidos: ' + A.vencimientos.filter(function (v) { return v.d < 0; }).length + '.</p><p style="font-family:Arial">Copia en Drive: ' + file.getUrl() + '</p>' });
  if (!fechaRef && hoy.getMonth() === 0) try { informeAnual(hoy.getFullYear() - 1); } catch (e) { Logger.log('Informe anual: ' + e); }
  return { nombre: nombre, url: file.getUrl(), enviadoA: para ? para + (cc ? ', ' + cc : '') : '', html: html };
}

// ───────────────────────── Control cruzado ─────────────────────────

/** Elige al azar un porcentaje de los puestos relevados por el proveedor en la campaña para volver a controlarlos. */
function apiGenerarMuestra_(req) {
  var u = validarToken_(req);
  if (!esSupervisor_(u)) throw new Error('Solo supervisores.');
  var campana = String(getConfig_('CAMPANA_ACTUAL') || ''), pct = Number(req.porcentaje || getConfig_('MUESTRA_CONTROL_CRUZADO') || 10);
  var roles = {}; listarUsuarios_().forEach(function (x) { roles[x.nombre] = x.rol; });
  var ya = {}; leerHoja_('Auditoria').forEach(function (a) { ya[a['UID original']] = 1; });
  var cand = leerHoja_('Relevamientos').filter(function (r) {
    return String(r['Campaña']) === campana && r['Estado registro'] === 'Válido' && !ya[r['UID']] && (req.todos ? (roles[r['Relevador']] !== 'Supervisor' && roles[r['Relevador']] !== 'Administrador') : roles[r['Relevador']] === 'Proveedor');
  });
  for (var i = cand.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
  var n = cand.length ? Math.max(1, Math.ceil(cand.length * pct / 100)) : 0, ha = hoja_('Auditoria'), base = ha.getLastRow();
  cand.slice(0, n).forEach(function (r, k) {
    ha.appendRow(['CC-' + ('0000' + (base + k)).slice(-4), String(r['N° Equipo']), r['Sector'], r['UID'], r['Relevador'], r['Fecha/hora control'], r['Resultado'], r['No cumple'], new Date(), 'Pendiente', '', '', '', '', '', '']);
  });
  return { generadas: n, candidatos: cand.length };
}

function auditoriasCortas_() {
  return leerHoja_('Auditoria').map(function (a) {
    return { id: a['ID'], equipo: String(a['N° Equipo']), sector: a['Sector'], relevo: a['Relevó'], fechaOrig: iso_(a['Fecha original']), resOrig: a['Resultado original'], ncOrig: a['No cumple original'],
      estado: a['Estado'], auditor: a['Auditor'], fecha: iso_(a['Fecha auditoría']), res: a['Resultado auditoría'], nc: a['No cumple auditoría'], coincide: a['Coincide'] };
  });
}

function registrarAuditoria_(r, noCumple) {
  var ha = hoja_('Auditoria'), v = ha.getDataRange().getValues(), H = v[0];
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][H.indexOf('ID')]) === String(r.auditoria)) {
      var orig = String(v[i][H.indexOf('No cumple original')] || '').split(' | ').filter(String).sort().join(' | ');
      var nuevo = noCumple.map(function (x) { return x.t; }).sort().join(' | ');
      var coincide = v[i][H.indexOf('Resultado original')] === r.resultado && orig === nuevo ? 'SI' : 'NO';
      ha.getRange(i + 1, H.indexOf('Estado') + 1, 1, 7).setValues([['Realizada', r.usuario, fechaDesdeISO_(r.fecha), r.resultado, nuevo, coincide, r.uid]]);
      return;
    }
  }
}

function enviarResumenManual() {
  var r = enviarResumen_();
  SpreadsheetApp.getUi().alert(r.enviado ? 'Resumen enviado a: ' + r.a : 'No se envió: ' + r.motivo);
}

function copiaManual() {
  var n = copiaDeSeguridad_();
  SpreadsheetApp.getUi().alert('Copia de seguridad creada: ' + n);
}

/** Copia la planilla completa a la carpeta de respaldos y conserva las últimas N. */
function copiaDeSeguridad_() {
  var ss = SpreadsheetApp.getActive();
  var carpeta = DriveApp.getFolderById(getConfig_('CARPETA_RESPALDOS_ID'));
  var nombre = 'Respaldo ' + ss.getName() + ' ' + Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH-mm');
  DriveApp.getFileById(ss.getId()).makeCopy(nombre, carpeta);
  var guardar = Number(getConfig_('RESPALDOS_A_GUARDAR') || 12), lista = [], it = carpeta.getFiles();
  while (it.hasNext()) lista.push(it.next());
  lista.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); });
  lista.slice(guardar).forEach(function (f) { f.setTrashed(true); });
  return nombre;
}

/** Arma y envía el resumen semanal. Devuelve {enviado, a, motivo}. */
function enviarResumen_() {
  var para = String(getConfig_('MAIL_DESTINATARIOS') || '').trim();
  if (!para) return { enviado: false, motivo: 'completá MAIL_DESTINATARIOS en Config.' };
  var R = calcularAlertas_();
  var css = 'font-family:Arial,sans-serif;font-size:13px;border-collapse:collapse';
  var td = 'border:1px solid #ccc;padding:4px 6px';
  var tabla = function (titulo, filas, cols) {
    if (!filas.length) return '<h3 style="font-family:Arial">' + titulo + ': ninguno</h3>';
    return '<h3 style="font-family:Arial">' + titulo + ' (' + filas.length + ')</h3><table style="' + css + '"><tr>' +
      cols.map(function (c) { return '<th style="' + td + ';background:#f0eceb;text-align:left">' + c + '</th>'; }).join('') + '</tr>' +
      filas.map(function (f) { return '<tr>' + f.map(function (v) { return '<td style="' + td + '">' + esc_(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
  };
  var colsV = ['N°', 'Equipo', 'Sector', 'Ubicación', 'Tipo / cap.', 'Cilindro', 'Vencimiento', 'Fecha', 'Situación'];
  var filaV = function (v) { return [v.e.id, v.e.equipo, v.e.sector, v.e.ubicacion, v.e.agente + ' ' + v.e.capacidad, v.e.serie, v.tipo, fmt_(v.fecha), v.d < 0 ? 'VENCIDO' : 'vence en ' + v.d + ' días']; };
  var html = '<div style="font-family:Arial,sans-serif;font-size:13px">' +
    '<h2 style="color:#b3261e;font-family:Arial">Resumen semanal — equipos contra incendio</h2>' +
    '<p>Campaña ' + esc_(R.campana) + ': ' + R.relevados + ' de ' + R.activos + ' relevados (' + (R.activos ? Math.round(R.relevados * 100 / R.activos) : 0) + '%). ' +
    'No conformidades abiertas: <b>' + R.ncAbiertas.length + '</b>. Duplicados sin resolver: <b>' + R.duplicados + '</b>.</p>' +
    tabla('Puestos sin cobertura (en recarga sin provisorio)', R.sinCobertura.map(function (e) { return [e.id, e.sector, e.ubicacion, fmt_(e.fechaRetiro)]; }), ['N°', 'Sector', 'Ubicación', 'Retirado']) +
    tabla('Recargas demoradas (más de ' + R.diasRecarga + ' días)', R.demoradas.map(function (x) { return [x.e.id, x.e.sector, x.e.ubicacion, fmt_(x.e.fechaRetiro), x.dias + ' días', x.e.provisorio || '—']; }), ['N°', 'Sector', 'Ubicación', 'Retirado', 'Tiempo', 'Provisorio']) +
    tabla('Vencimientos (vencidos y próximos ' + R.diasAviso + ' días)', R.vencimientos.map(filaV), colsV) +
    tabla('Rondas vencidas o por vencer', R.rondas.filter(function (x) { return x.estado === 'Vencida' || x.estado === 'Por vencer'; }).map(function (x) { return [x.sector, x.responsable || 'sin asignar', 'cada ' + x.frecuencia + ' días', x.alDia + ' de ' + x.total + ' al día', x.estado + (x.proximo ? ' (' + fmt_(x.proximo) + ')' : '')]; }), ['Sector', 'Responsable', 'Frecuencia', 'Puestos', 'Estado']) +
    tabla('No conformidades abiertas', R.ncAbiertas.slice(0, 40).map(function (n) { return [n['N° NC'], n['N° Equipo'], n['Sector'], n['Ítem'], n['Observación'], fmt_(n['Detectada'])]; }), ['N° NC', 'Equipo', 'Sector', 'Ítem', 'Observación', 'Detectada']) +
    '<p style="color:#777">Enviado automáticamente desde la planilla de relevamiento.</p></div>';
  MailApp.sendEmail({ to: para, subject: 'Equipos contra incendio — resumen ' + fmt_(new Date()) + (R.vencimientos.filter(function (v) { return v.d < 0; }).length ? ' — HAY VENCIDOS' : ''), htmlBody: html, name: 'Relevamiento de extintores' });
  var prov = String(getConfig_('MAIL_PROVEEDOR') || '').trim();
  var vencProv = R.vencimientos.filter(function (v) { return v.tipo !== 'Vida útil'; });
  if (prov && vencProv.length) {
    MailApp.sendEmail({ to: prov, cc: para, subject: 'Extintores con vencimiento de carga / PH — ' + fmt_(new Date()), name: 'Higiene y Seguridad',
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:13px"><p>Buenos días. Les enviamos el listado de equipos con vencimientos de carga o prueba hidráulica para coordinar el servicio.</p>' + tabla('Equipos', vencProv.map(filaV), colsV) + '<p>Saludos.</p></div>' });
  }
  return { enviado: true, a: para + (prov && vencProv.length ? ' y proveedor (' + prov + ')' : '') };
}

/** Alertas compartidas por el mail y el panel. */
function calcularAlertas_() {
  var mp = mapaPadron_(false), hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  var diasAviso = Number(getConfig_('DIAS_AVISO') || 60), diasRecarga = Number(getConfig_('DIAS_RECARGA') || 15);
  var campana = String(getConfig_('CAMPANA_ACTUAL') || '');
  var eq = mp.filas.map(function (f) { return filaAExtintor_(f, mp.idx); }).filter(function (e) { return e.id && e.estado !== 'Baja'; });
  var venc = [], sinCob = [], dem = [];
  eq.forEach(function (e) {
    [['vencCarga', 'Carga'], ['vencPH', 'Prueba hidráulica']].forEach(function (t) {
      var d = diasHasta_(e[t[0]], hoy); if (d !== null && d <= diasAviso) venc.push({ e: e, tipo: t[1], fecha: e[t[0]], d: d });
    });
    if (/^\d{4}$/.test(e.vidaUtil)) { var fin = e.vidaUtil + '-12-31', d = diasHasta_(fin, hoy); if (d !== null && d <= 365) venc.push({ e: e, tipo: 'Vida útil', fecha: fin, d: d }); }
    if (e.estado === 'En recarga') {
      if (!e.provisorio) sinCob.push(e);
      var dr = -diasHasta_(e.fechaRetiro, hoy); if (dr > diasRecarga) dem.push({ e: e, dias: dr });
    }
  });
  venc.sort(function (a, b) { return a.d - b.d; });
  var rondas = estadoRondas_(eq, hoy);
  var rel = {};
  leerHoja_('Relevamientos').forEach(function (r) { if (String(r['Campaña']) === campana && r['Estado registro'] !== 'Descartado' && r['Estado registro'] !== 'Anulado') rel[String(r['N° Equipo'])] = 1; });
  return {
    campana: campana, activos: eq.length, relevados: eq.filter(function (e) { return rel[e.id]; }).length, diasAviso: diasAviso, diasRecarga: diasRecarga,
    vencimientos: venc, sinCobertura: sinCob, demoradas: dem, rondas: rondas,
    ncAbiertas: leerHoja_('NoConformidades').filter(function (n) { return n['Estado'] === 'Abierta'; }),
    duplicados: leerHoja_('Duplicados').filter(function (d) { return d['Estado'] === 'Pendiente'; }).length
  };
}

// ───────────────────────── Rondas e indicadores ─────────────────────────

function leerRondas_() {
  var sh = SpreadsheetApp.getActive().getSheetByName('Rondas');
  if (!sh) return [];
  return leerHoja_('Rondas').map(function (r) {
    return { sector: String(r['Sector'] || '').trim(), responsable: String(r['Responsable (nombre de usuario)'] || '').trim(), frecuencia: Number(r['Frecuencia (días)']) || 30, notas: String(r['Notas'] || '') };
  }).filter(function (r) { return r.sector; });
}

/** Por sector: cuántos puestos tienen un control dentro de la frecuencia y cuándo vence la ronda. */
function estadoRondas_(eq, hoy) {
  return leerRondas_().map(function (r) {
    var ps = eq.filter(function (e) { return e.sector === r.sector; }), alDia = 0, prox = null;
    var ds = ps.map(function (e) { return diasHasta_(e.ultimoControl, hoy); }).filter(function (d) { return d !== null; });
    var inicio = ds.length ? Math.min.apply(null, ds) : null;
    ps.forEach(function (e) {
      var d = diasHasta_(e.ultimoControl, hoy), base = d !== null ? d : inicio;
      if (d !== null && -d <= r.frecuencia) alDia++;
      if (base !== null) { var vence = base + r.frecuencia; if (prox === null || vence < prox) prox = vence; }
    });
    var estado = !ps.length ? 'Sin puestos' : inicio === null ? 'Sin iniciar' : prox < 0 ? 'Vencida' : prox <= 7 ? 'Por vencer' : 'Al día';
    var dp = prox;
    prox = prox === null ? null : new Date(hoy.getTime() + prox * 86400000);
    return { sector: r.sector, responsable: r.responsable, frecuencia: r.frecuencia, total: ps.length, alDia: alDia, proximo: prox ? Utilities.formatDate(prox, tz_(), 'yyyy-MM-dd') : '', estado: estado };
  });
}

/** Indicadores de gestión para la gerencia (solo supervisores). */
function apiIndicadores_(req) {
  var u = validarToken_(req);
  if (!esSupervisor_(u)) throw new Error('Solo supervisores.');
  var hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  var A = calcularAlertas_();
  var rels = leerHoja_('Relevamientos').filter(function (r) { return r['Estado registro'] !== 'Descartado' && r['Estado registro'] !== 'Anulado'; });
  var porCamp = {}, items = {}, sectNC = {};
  rels.forEach(function (r) {
    var c = String(r['Campaña']); porCamp[c] = porCamp[c] || {};
    var prev = porCamp[c][r['N° Equipo']];
    if (!prev || new Date(r['Fecha/hora control']) > new Date(prev['Fecha/hora control'])) porCamp[c][r['N° Equipo']] = r;
    String(r['No cumple'] || '').split(' | ').filter(String).forEach(function (t) { items[t] = (items[t] || 0) + 1; });
  });
  var campanas = Object.keys(porCamp).sort().map(function (c) {
    var l = Object.keys(porCamp[c]).map(function (k) { return porCamp[c][k]; }), n = { c: c, relevados: l.length, apto: 0, obs: 0, no: 0 };
    l.forEach(function (r) { if (r['Resultado'] === 'Apto') n.apto++; else if (r['Resultado'] === 'No apto') n.no++; else n.obs++; });
    return n;
  });
  var ncs = leerHoja_('NoConformidades').filter(function (n) { return n['Estado'] !== 'Anulada'; });
  var cierre = [], abiertasDias = [];
  ncs.forEach(function (n) {
    sectNC[n['Sector']] = (sectNC[n['Sector']] || 0) + 1;
    var det = n['Detectada'] instanceof Date ? n['Detectada'] : new Date(n['Detectada']);
    if (n['Estado'] === 'Cerrada' && n['Fecha cierre']) cierre.push((new Date(n['Fecha cierre']) - det) / 86400000);
    else if (n['Estado'] === 'Abierta') abiertasDias.push((hoy - det) / 86400000);
  });
  var rec = leerHoja_('Recargas'), durRec = [], sinProv = 0;
  rec.forEach(function (r) {
    if (!r['Provisorio colocado']) sinProv++;
    if (r['Estado'] === 'Devuelto' && r['Fecha devolución']) durRec.push((new Date(r['Fecha devolución']) - new Date(r['Fecha retiro'])) / 86400000);
  });
  var prom = function (a) { return a.length ? Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length * 10) / 10 : null; };
  var top = function (o, n) { return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n); };
  return {
    hoy: new Date().toISOString(), campanaActual: A.campana, activos: A.activos, relevadosCampana: A.relevados,
    vencidos: A.vencimientos.filter(function (v) { return v.d < 0; }).length, proximos: A.vencimientos.filter(function (v) { return v.d >= 0; }).length,
    sinCobertura: A.sinCobertura.length, recargasDemoradas: A.demoradas.length,
    rondas: { total: A.rondas.length, alDia: A.rondas.filter(function (r) { return r.estado === 'Al día'; }).length, vencidas: A.rondas.filter(function (r) { return r.estado === 'Vencida'; }).length, sinAsignar: A.rondas.filter(function (r) { return !r.responsable; }).length },
    campanas: campanas,
    nc: { total: ncs.length, abiertas: abiertasDias.length, cerradas: cierre.length, diasCierre: prom(cierre), antiguedadAbiertas: prom(abiertasDias) },
    recargas: { total: rec.length, enCurso: rec.filter(function (r) { return r['Estado'] === 'En recarga'; }).length, diasPromedio: prom(durRec), sinProvisorio: sinProv },
    topItems: top(items, 6), topSectores: top(sectNC, 6),
    cruzado: (function () { var a = SpreadsheetApp.getActive().getSheetByName('Auditoria') ? leerHoja_('Auditoria').filter(function (x) { return x['Estado'] === 'Realizada'; }) : []; return { realizadas: a.length, coinciden: a.filter(function (x) { return x['Coincide'] === 'SI'; }).length }; })()
  };
}

// ───────────────────────── API web ─────────────────────────

function doGet() { return ContentService.createTextOutput('Servidor de relevamiento activo.'); }

// Versión mínima de la app que el servidor acepta. Las anteriores reciben un aviso para actualizar
// (sus registros sin enviar quedan guardados en el teléfono). En Config, VERSION_MINIMA = 0 lo desactiva.
var VERSION_APP = '2026.12.17';
var MSJ_ACTUALIZAR = 'Hay una versión nueva de la app y hay que actualizarla para seguir. Andá a Más → "Buscar actualización de la app" (o cerrá la app y volvé a abrirla con señal). Lo que tengas sin enviar no se pierde.';

function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents);
    if (req.accion === 'reporte') { out = apiReportePublico_(req); out.ok = true; return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON); }
    if (req.clave !== PropertiesService.getScriptProperties().getProperty('CLAVE_APP')) throw new Error('Clave de la app incorrecta. Volvé a instalar con el link actualizado.');
    var vmin = String(getConfig_('VERSION_MINIMA') || VERSION_APP).trim();
    if (vmin !== '0' && String(req.v || '0') < vmin) { var ea = new Error(MSJ_ACTUALIZAR); ea.actualizar = true; throw ea; }
    var acciones = {
      usuarios: function () { return { usuarios: listarUsuarios_().map(function (x) { return x.nombre; }) }; },
      login: apiLogin_, padron: apiPadron_, subir: apiSubir_, panel: apiPanel_, historial: apiHistorial_, indicadores: apiIndicadores_, generarMuestra: apiGenerarMuestra_,
      resolverDuplicado: apiResolverDuplicado_, cerrarNC: apiCerrarNC_, planos: apiPlanos_, admin: apiAdmin_, cilindros: apiCilindros_, cilindro: apiCilindro_, cierres: apiCierres_
    };
    if (!acciones[req.accion]) throw new Error('Acción desconocida: ' + req.accion);
    out = acciones[req.accion](req);
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err), actualizar: !!(err && err.actualizar), version: VERSION_APP };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function apiLogin_(req) {
  var u = buscarUsuario_(req.nombre);
  if (!u || String(u.pin) !== String(req.pin)) throw new Error('Usuario o PIN incorrecto.');
  return { nombre: u.nombre, rol: u.rol, token: token_(u.nombre, u.rol) };
}

function apiPadron_(req) {
  var u = validarToken_(req), mp = mapaPadron_(false);
  return {
    extintores: mp.filas.map(function (f) { return filaAExtintor_(f, mp.idx); }).filter(function (x) { return x.id; }),
    campana: String(getConfig_('CAMPANA_ACTUAL') || ''),
    diasAviso: Number(getConfig_('DIAS_AVISO') || 60),
    diasRecarga: Number(getConfig_('DIAS_RECARGA') || 15),
    rondas: leerRondas_(), rol: u.rol, hora: new Date().toISOString(), provisorios: leerProvisorios_(), cierres: cierresCampana_()
  };
}

function apiSubir_(req) {
  var u = validarToken_(req), lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var resultados = (req.registros || []).map(function (r) {
      try {
        if (r.usuario !== u.nombre) throw new Error('El registro no corresponde al usuario.');
        if (r.tipo === 'relevamiento') return guardarRelevamiento_(r);
        if (r.tipo === 'alta' || r.tipo === 'baja') {
          if (!esSupervisor_(u)) throw new Error('Solo un supervisor puede dar altas o bajas.');
          return guardarMovimiento_(r);
        }
        if (r.tipo === 'retiro' || r.tipo === 'devolucion') return guardarRecarga_(r);
        if (r.tipo === 'provisorio') {
          if (!esSupervisor_(u)) throw new Error('Solo un supervisor puede cargar extintores provisorios.');
          return guardarProvisorio_(r);
        }
        if (r.tipo === 'cierre') return guardarCierre_(r);
        if (r.tipo === 'ubicacion') {
          if (!esSupervisor_(u)) throw new Error('Solo un supervisor puede ubicar equipos en el plano.');
          return guardarUbicacion_(r);
        }
        throw new Error('Tipo de registro desconocido.');
      } catch (err) { return { uid: r.uid, ok: false, error: String(err.message || err) }; }
    });
    SpreadsheetApp.flush();
    return { resultados: resultados };
  } finally { lock.releaseLock(); }
}

function apiPanel_(req) {
  validarToken_(req);
  var campana = String(getConfig_('CAMPANA_ACTUAL') || '');
  var rel = leerHoja_('Relevamientos').filter(function (r) { return String(r['Campaña']) === campana; }).map(relevamientoCorto_);
  var dups = leerHoja_('Duplicados').filter(function (d) { return d['Estado'] === 'Pendiente'; }).map(function (d) {
    return { id: String(d['N° Equipo']), campana: d['Campaña'], uids: String(d['UIDs']).split(',') };
  });
  var ncs = leerHoja_('NoConformidades').filter(function (n) { return n['Estado'] !== 'Anulada'; }).map(ncCorta_);
  var rolU = validarToken_(req).rol, aud = (rolU === 'Supervisor' || rolU === 'Administrador') && SpreadsheetApp.getActive().getSheetByName('Auditoria') ? auditoriasCortas_() : [];
  if (rolU === 'Proveedor') { dups = []; ncs = []; }
  return { campana: campana, relevamientos: rel, duplicados: dups, nc: ncs, auditorias: aud, fotosPublicas: getConfig_('FOTOS_PUBLICAS') === 'SI' };
}

function apiHistorial_(req) {
  validarToken_(req);
  var id = String(req.id);
  return {
    relevamientos: leerHoja_('Relevamientos').filter(function (r) { return String(r['N° Equipo']) === id; }).map(relevamientoCorto_).reverse(),
    nc: leerHoja_('NoConformidades').filter(function (n) { return String(n['N° Equipo']) === id && n['Estado'] !== 'Anulada'; }).map(ncCorta_).reverse(),
    recargas: leerHoja_('Recargas').filter(function (r) { return String(r['N° Equipo']) === id; }).map(function (r) {
      return { retiro: iso_(r['Fecha retiro']), motivo: r['Motivo'], remito: r['Remito'], cilindro: r['Cilindro retirado'], provisorio: r['Provisorio colocado'],
        devolucion: iso_(r['Fecha devolución']), devuelto: r['Cilindro devuelto'], estado: r['Estado'] };
    }).reverse(),
    movimientos: leerHoja_('Movimientos').filter(function (m) { return String(m['N° Equipo']) === id; }).map(function (m) {
      return { tipo: m['Tipo'], detalle: m['Detalle'], usuario: m['Usuario'], fecha: iso_(m['Fecha/hora']) };
    }).reverse()
  };
}

function relevamientoCorto_(r) {
  return { uid: r['UID'], campana: r['Campaña'], id: String(r['N° Equipo']), equipo: r['Equipo'], sector: r['Sector'], fecha: iso_(r['Fecha/hora control']),
    relevador: r['Relevador'], resultado: r['Resultado'], obs: r['Observaciones'], foto: r['Foto'], estado: r['Estado registro'],
    noCumple: String(r['No cumple'] || '').split(' | ').filter(String) };
}

function ncCorta_(n) {
  return { nc: n['N° NC'], uid: n['UID relevamiento'], id: String(n['N° Equipo']), sector: n['Sector'], item: n['Ítem'], obs: n['Observación'],
    fecha: iso_(n['Detectada']), por: n['Detectada por'], accion: n['Acción correctiva'], responsable: n['Responsable'], estado: n['Estado'], cierre: iso_(n['Fecha cierre']) };
}

function apiResolverDuplicado_(req) {
  var u = validarToken_(req);
  if (!esSupervisor_(u)) throw new Error('Solo un supervisor puede resolver duplicados.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var campana = String(getConfig_('CAMPANA_ACTUAL') || '');
    var hd = hoja_('Duplicados'), dv = hd.getDataRange().getValues(), H = dv[0];
    var cId = H.indexOf('N° Equipo'), cCamp = H.indexOf('Campaña'), cUids = H.indexOf('UIDs'), cEst = H.indexOf('Estado');
    var fila = -1, uids = [];
    for (var i = 1; i < dv.length; i++) {
      if (String(dv[i][cId]) === String(req.id) && String(dv[i][cCamp]) === campana && dv[i][cEst] === 'Pendiente') { fila = i; uids = String(dv[i][cUids]).split(','); }
    }
    if (fila < 0) throw new Error('No hay duplicado pendiente para ese equipo.');
    if (uids.indexOf(req.uidElegido) < 0) throw new Error('El registro elegido no pertenece a ese duplicado.');
    hd.getRange(fila + 1, cEst + 1, 1, 4).setValues([['Resuelto', req.uidElegido, u.nombre, new Date()]]);
    var hr = hoja_('Relevamientos'), rv = hr.getDataRange().getValues(), RH = rv[0];
    var cU = RH.indexOf('UID'), cE = RH.indexOf('Estado registro'), elegido = null;
    for (var j = 1; j < rv.length; j++) {
      var uid = String(rv[j][cU]);
      if (uids.indexOf(uid) >= 0) {
        var nuevo = uid === req.uidElegido ? 'Válido' : 'Descartado';
        hr.getRange(j + 1, cE + 1).setValue(nuevo);
        if (nuevo === 'Válido') elegido = filaAObjeto_(RH, rv[j]);
      }
    }
    var hn = hoja_('NoConformidades'), nv = hn.getDataRange().getValues(), NH = nv[0];
    var cNU = NH.indexOf('UID relevamiento'), cNE = NH.indexOf('Estado');
    for (var k = 1; k < nv.length; k++) {
      var nu = String(nv[k][cNU]);
      if (uids.indexOf(nu) >= 0 && nu !== req.uidElegido && nv[k][cNE] === 'Abierta') hn.getRange(k + 1, cNE + 1).setValue('Anulada');
    }
    if (elegido) actualizarPadronDesdeRelevamiento_(elegido);
    return {};
  } finally { lock.releaseLock(); }
}

function apiCerrarNC_(req) {
  var u = validarToken_(req);
  if (!esSupervisor_(u)) throw new Error('Solo un supervisor puede cerrar no conformidades.');
  if (!String(req.accionCorrectiva || '').trim()) throw new Error('Indicá la acción correctiva.');
  var hn = hoja_('NoConformidades'), nv = hn.getDataRange().getValues(), NH = nv[0], c = NH.indexOf('N° NC');
  for (var k = 1; k < nv.length; k++) {
    if (String(nv[k][c]) === String(req.nc)) {
      hn.getRange(k + 1, NH.indexOf('Acción correctiva') + 1, 1, 5).setValues([[req.accionCorrectiva, req.responsable || '', req.cerrar ? 'Cerrada' : 'Abierta',
        req.cerrar ? new Date() : '', req.cerrar ? u.nombre : '']]);
      return {};
    }
  }
  throw new Error('No se encontró la NC ' + req.nc);
}

// ───────────────────────── Guardado ─────────────────────────

function guardarRelevamiento_(r) {
  var hr = hoja_('Relevamientos');
  if (existeUID_(hr, r.uid)) return { uid: r.uid, ok: true, repetido: true };
  var campana = r.campana || String(getConfig_('CAMPANA_ACTUAL') || '');
  var foto = (r.foto && /^data:image\//.test(r.foto)) ? guardarFoto_(r) : '';
  var rv = hr.getDataRange().getValues(), RH = rv[0];
  var cU = RH.indexOf('UID'), cC = RH.indexOf('Campaña'), cI = RH.indexOf('N° Equipo'), cE = RH.indexOf('Estado registro');
  var previos = [];
  for (var i = 1; i < rv.length; i++) {
    if (!r.auditoria && String(rv[i][cI]) === String(r.extintorId) && String(rv[i][cC]) === campana && rv[i][cE] !== 'Descartado' && rv[i][cE] !== 'Anulado' && rv[i][cE] !== 'Auditoría') previos.push(i);
  }
  var estado = r.auditoria ? 'Auditoría' : previos.length ? 'Duplicado - pendiente' : 'Válido';
  var det = r.itemsDet || [];
  var noCumple = det.filter(function (x) { return x.v === 'No cumple'; });
  var fila = [r.uid, campana, String(r.extintorId), r.equipo || 'Extintor', r.sector || '', fechaDesdeISO_(r.fecha), new Date(), r.usuario, r.dispositivo || '',
    r.resultado || '', noCumple.map(function (x) { return x.t; }).join(' | '),
    det.map(function (x) { return x.t + ': ' + x.v + (x.obs ? ' (' + x.obs + ')' : ''); }).join(' | '),
    r.serieObs || '', r.alturaMedida || '', fechaSimple_(r.vencCargaObs), fechaSimple_(r.vencPHObs), r.tarjetaObs || '', r.observaciones || '', foto, estado,
    (r.medidas || []).filter(function (m) { return m.v !== '' && m.v !== undefined; }).map(function (m) { return m.t + ': ' + m.v + (m.u ? ' ' + m.u : ''); }).join(' | ')];
  hr.appendRow(fila);
  if (previos.length) {
    previos.forEach(function (p) { hr.getRange(p + 1, cE + 1).setValue('Duplicado - pendiente'); });
    registrarDuplicado_(String(r.extintorId), campana, previos.map(function (p) { return String(rv[p][cU]); }).concat([r.uid]));
  } else {
    actualizarPadronDesdeRelevamiento_(filaAObjeto_(RH, fila));
  }
  var hn = hoja_('NoConformidades'), n = hn.getLastRow();
  noCumple.forEach(function (x) {
    n++;
    hn.appendRow(['NC-' + ('0000' + (n - 1)).slice(-4), r.uid, String(r.extintorId), r.sector || '', x.t, (r.auditoria ? '[Control cruzado] ' : '') + (x.obs || r.observaciones || ''),
      fechaDesdeISO_(r.fecha), r.usuario, '', '', 'Abierta', '', '']);
  });
  if (r.auditoria) registrarAuditoria_(r, noCumple);
  return { uid: r.uid, ok: true, estado: estado };
}

function registrarDuplicado_(id, campana, uids) {
  var hd = hoja_('Duplicados'), dv = hd.getDataRange().getValues(), H = dv[0];
  var cId = H.indexOf('N° Equipo'), cCamp = H.indexOf('Campaña'), cEst = H.indexOf('Estado'), cU = H.indexOf('UIDs');
  for (var i = 1; i < dv.length; i++) {
    if (String(dv[i][cId]) === id && String(dv[i][cCamp]) === campana && dv[i][cEst] === 'Pendiente') { hd.getRange(i + 1, cU + 1).setValue(uids.join(',')); return; }
  }
  hd.appendRow([id, campana, uids.join(','), new Date(), 'Pendiente', '', '', '']);
}

function buscarFilaPadron_(mp, id) {
  for (var i = 0; i < mp.filas.length; i++) if (String(mp.filas[i][mp.idx.id]).trim() === String(id).trim()) return i;
  return -1;
}

function setPadron_(mp, i, campo, valor) { hoja_('Padron').getRange(i + 2, mp.idx[campo] + 1).setValue(valor); }

function guardarMovimiento_(r) {
  var hm = hoja_('Movimientos');
  if (existeUID_(hm, r.uid)) return { uid: r.uid, ok: true, repetido: true };
  var mp = mapaPadron_(false), sh = hoja_('Padron');
  var id = String(r.extintorId || (r.datos && r.datos.id) || '').trim();
  if (!id) throw new Error('Falta el N° de puesto / equipo.');
  var fi = buscarFilaPadron_(mp, id);
  if (r.tipo === 'alta') {
    var d = r.datos || {};
    if (fi >= 0 && String(mp.filas[fi][mp.idx.estado] || 'Activo') !== 'Baja') throw new Error('Ya existe un equipo activo con el N° ' + id + '.');
    var nueva = fi >= 0 ? mp.filas[fi].slice() : new Array(mp.ancho).fill('');
    CAMPOS_PADRON.forEach(function (c) {
      if (d[c.k] !== undefined && d[c.k] !== '') nueva[mp.idx[c.k]] = CAMPOS_FECHA.indexOf(c.k) >= 0 ? fechaSimple_(d[c.k]) : d[c.k];
    });
    nueva[mp.idx.id] = id; nueva[mp.idx.estado] = 'Activo';
    nueva[mp.idx.fechaAlta] = fechaDesdeISO_(r.fecha); nueva[mp.idx.altaPor] = r.usuario;
    nueva[mp.idx.fechaBaja] = ''; nueva[mp.idx.motivoBaja] = '';
    if (fi >= 0) sh.getRange(fi + 2, 1, 1, mp.ancho).setValues([nueva]); else sh.appendRow(nueva);
    hm.appendRow([r.uid, fi >= 0 ? 'Alta (reactivación)' : 'Alta', id, JSON.stringify(d), r.usuario, fechaDesdeISO_(r.fecha), new Date()]);
  } else {
    if (fi < 0) throw new Error('No existe el N° ' + id + ' en el padrón.');
    setPadron_(mp, fi, 'estado', 'Baja'); setPadron_(mp, fi, 'fechaBaja', fechaDesdeISO_(r.fecha)); setPadron_(mp, fi, 'motivoBaja', r.motivo || '');
    hm.appendRow([r.uid, 'Baja', id, r.motivo || '', r.usuario, fechaDesdeISO_(r.fecha), new Date()]);
  }
  return { uid: r.uid, ok: true };
}

/** Circuito de recarga: retiro (sale el equipo, puede quedar un provisorio) y devolución. */
function guardarRecarga_(r) {
  var hm = hoja_('Movimientos');
  if (existeUID_(hm, r.uid)) return { uid: r.uid, ok: true, repetido: true };
  var mp = mapaPadron_(false), id = String(r.extintorId).trim(), fi = buscarFilaPadron_(mp, id);
  if (fi < 0) throw new Error('No existe el N° ' + id + ' en el padrón.');
  var est = String(mp.filas[fi][mp.idx.estado] || 'Activo'), hrc = hoja_('Recargas');
  if (r.tipo === 'retiro') {
    if (est === 'Baja') throw new Error('El N° ' + id + ' está dado de baja.');
    if (est === 'En recarga') throw new Error('El N° ' + id + ' ya figura en recarga.');
    var serie = mp.filas[fi][mp.idx.serie];
    var fotoR = (r.foto && /^data:image\//.test(r.foto)) ? guardarFoto_(r) : '';
    hrc.appendRow([r.uid, id, serie, fechaDesdeISO_(r.fecha), r.motivo || '', r.remito || '', r.provisorio || '', r.usuario, '', '', '', '', '', 'En recarga', fotoR, '']);
    setPadron_(mp, fi, 'estado', 'En recarga'); setPadron_(mp, fi, 'provisorio', r.provisorio || ''); setPadron_(mp, fi, 'fechaRetiro', fechaDesdeISO_(r.fecha));
    if (r.provisorio) moverProvisorio_(r.provisorio, 'En uso', id, r.usuario);
    hm.appendRow([r.uid, 'Retiro a recarga', id, [r.motivo, r.remito ? 'remito ' + r.remito : '', r.provisorio ? 'provisorio ' + r.provisorio : 'SIN provisorio'].filter(String).join(' · '), r.usuario, fechaDesdeISO_(r.fecha), new Date()]);
  } else {
    if (est !== 'En recarga') throw new Error('El N° ' + id + ' no figura en recarga.');
    var rv = hrc.getDataRange().getValues(), H = rv[0], fila = -1;
    for (var i = 1; i < rv.length; i++) if (String(rv[i][H.indexOf('N° Equipo')]) === id && rv[i][H.indexOf('Estado')] === 'En recarga') fila = i;
    var devuelto = r.serieDevuelta || mp.filas[fi][mp.idx.serie];
    if (fila >= 0) {
      hrc.getRange(fila + 1, H.indexOf('Fecha devolución') + 1, 1, 6).setValues([[fechaDesdeISO_(r.fecha), devuelto, fechaSimple_(r.vencCarga), fechaSimple_(r.vencPH), r.usuario, 'Devuelto']]);
      if (r.foto && /^data:image\//.test(r.foto) && H.indexOf('Foto remito devolución') >= 0) hrc.getRange(fila + 1, H.indexOf('Foto remito devolución') + 1).setValue(guardarFoto_(r));
    }
    var provAnt = String(mp.filas[fi][mp.idx.provisorio] || '');
    if (provAnt && String(provAnt) !== String(devuelto)) moverProvisorio_(provAnt, 'Disponible', '', r.usuario);
    setPadron_(mp, fi, 'estado', 'Activo'); setPadron_(mp, fi, 'provisorio', ''); setPadron_(mp, fi, 'fechaRetiro', '');
    if (String(devuelto) !== String(mp.filas[fi][mp.idx.serie])) setPadron_(mp, fi, 'serie', devuelto);
    if (r.vencCarga) setPadron_(mp, fi, 'vencCarga', fechaSimple_(r.vencCarga));
    if (r.vencPH) setPadron_(mp, fi, 'vencPH', fechaSimple_(r.vencPH));
    hm.appendRow([r.uid, 'Devolución de recarga', id, 'cilindro ' + devuelto + (r.vencCarga ? ' · venc. carga ' + r.vencCarga : '') + (r.vencPH ? ' · venc. PH ' + r.vencPH : ''), r.usuario, fechaDesdeISO_(r.fecha), new Date()]);
  }
  return { uid: r.uid, ok: true };
}

/** Posición del equipo en el plano (x, y entre 0 y 1 sobre la imagen del plano). */
function guardarUbicacion_(r) {
  var mp = mapaPadron_(false), fi = buscarFilaPadron_(mp, r.extintorId);
  if (fi < 0) throw new Error('No existe el N° ' + r.extintorId + ' en el padrón.');
  var x = Number(r.x), y = Number(r.y);
  if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1) || !r.plano) throw new Error('Ubicación inválida.');
  setPadron_(mp, fi, 'plano', r.plano); setPadron_(mp, fi, 'posX', Math.round(x * 10000) / 10000); setPadron_(mp, fi, 'posY', Math.round(y * 10000) / 10000);
  return { uid: r.uid, ok: true };
}

function actualizarPadronDesdeRelevamiento_(o) {
  var mp = mapaPadron_(false), fi = buscarFilaPadron_(mp, o['N° Equipo']);
  if (fi < 0) return;
  setPadron_(mp, fi, 'ultimoControl', o['Fecha/hora control']);
  setPadron_(mp, fi, 'resultadoUltimo', o['Resultado']);
  setPadron_(mp, fi, 'relevadoPor', o['Relevador']);
  if (o['Cilindro observado']) setPadron_(mp, fi, 'serie', o['Cilindro observado']); // el extintor que está colocado hoy en el puesto
  if (o['Venc. carga observado']) setPadron_(mp, fi, 'vencCarga', o['Venc. carga observado']);
  if (o['Venc. PH observado']) setPadron_(mp, fi, 'vencPH', o['Venc. PH observado']);
  if (o['Tarjeta observada']) setPadron_(mp, fi, 'tarjeta', o['Tarjeta observada']);
}

function guardarFoto_(r) {
  var m = r.foto.match(/^data:(image\/\w+);base64,(.*)$/);
  var blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], r.extintorId + '_' + (r.fecha || '').slice(0, 10) + '_' + r.uid.slice(0, 6) + '.jpg');
  var file = DriveApp.getFolderById(getConfig_('CARPETA_FOTOS_ID')).createFile(blob);
  if (getConfig_('FOTOS_PUBLICAS') === 'SI') file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/file/d/' + file.getId() + '/view';
}

// ───────────────────────── Padrón: mapeo de columnas ─────────────────────────

function normalizar_(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[°º.()\/\-_:#]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** {idx:{campo:col0}, filas, ancho, reporte}. agregar=true crea al final las columnas que falten. */
function mapaPadron_(agregar) {
  var sh = hoja_('Padron'), ancho = Math.max(sh.getLastColumn(), 1);
  var header = sh.getRange(1, 1, 1, ancho).getValues()[0], norm = header.map(normalizar_);
  var idx = {}, usadas = {}, reporte = [];
  CAMPOS_PADRON.forEach(function (c) {
    var cands = [normalizar_(c.titulo)].concat(c.alias.map(normalizar_));
    for (var a = 0; a < cands.length && idx[c.k] === undefined; a++) {
      for (var j = 0; j < norm.length; j++) if (!usadas[j] && norm[j] && norm[j] === cands[a]) { idx[c.k] = j; usadas[j] = true; break; }
    }
  });
  var faltan = CAMPOS_PADRON.filter(function (c) { return idx[c.k] === undefined; });
  if (faltan.length && agregar) {
    sh.getRange(1, ancho + 1, 1, faltan.length).setValues([faltan.map(function (c) { return c.titulo; })]);
    faltan.forEach(function (c, i) { idx[c.k] = ancho + i; });
    ancho += faltan.length;
    var n = sh.getLastRow() - 1;
    if (n > 0) {
      var rellenar = function (campo, val) {
        var col = idx[campo] + 1, v = sh.getRange(2, col, n, 1).getValues();
        sh.getRange(2, col, n, 1).setValues(v.map(function (x) { return [x[0] === '' ? val : x[0]]; }));
      };
      rellenar('estado', 'Activo'); rellenar('equipo', 'Extintor');
    }
  } else if (faltan.length) {
    throw new Error('Faltan columnas en Padron: ' + faltan.map(function (c) { return c.titulo; }).join(', ') + '. Ejecutá Extintores > Configurar.');
  }
  CAMPOS_PADRON.forEach(function (c) { reporte.push('• ' + c.titulo + ' → "' + (header[idx[c.k]] || c.titulo + ' (nueva)') + '"'); });
  var filas = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, ancho).getValues() : [];
  return { idx: idx, filas: filas, ancho: ancho, reporte: reporte.join('\n') };
}

function filaAExtintor_(f, idx) {
  var o = {};
  CAMPOS_PADRON.forEach(function (c) {
    var v = f[idx[c.k]];
    o[c.k] = CAMPOS_FECHA.indexOf(c.k) >= 0 ? isoFecha_(v) : String(v === null || v === undefined ? '' : v).trim();
  });
  if (!o.estado) o.estado = 'Activo';
  if (!o.equipo) o.equipo = 'Extintor';
  if (!o.sector) o.sector = [o.edificio, o.area && o.area !== o.edificio ? 'Área ' + o.area : '', o.piso].filter(String).join(' · ') || 'Sin sector';
  return o;
}

// ───────────────────────── Usuarios y seguridad ─────────────────────────

function rolDe_(t) { return /admin/i.test(t) ? 'Administrador' : /super/i.test(t) ? 'Supervisor' : /prov/i.test(t) ? 'Proveedor' : 'Relevador'; }

function listarUsuarios_() {
  return leerHoja_('Usuarios').map(function (u) {
    return { nombre: String(u['Nombre']).trim(), rol: rolDe_(rolCelda_(u)), pin: u['PIN'],
      activo: String(u['Activo (SI/NO)'] || 'SI').toUpperCase() !== 'NO' };
  }).filter(function (u) { return u.nombre && u.activo; });
}

function buscarUsuario_(nombre) {
  var n = String(nombre || '').trim().toLowerCase();
  return listarUsuarios_().filter(function (u) { return u.nombre.toLowerCase() === n; })[0] || null;
}

function token_(nombre, rol) {
  var sig = Utilities.computeHmacSha256Signature(nombre + '|' + rol, PropertiesService.getScriptProperties().getProperty('SECRETO'));
  return Utilities.base64EncodeWebSafe(sig).slice(0, 32);
}

// Planos: viven en una carpeta privada de Drive y solo se entregan a usuarios con sesión válida.
// La app manda la versión que ya tiene; si no cambió nada, no se vuelven a descargar.
function apiPlanos_(req) {
  validarToken_(req);
  var id = getConfig_('CARPETA_PLANOS_ID');
  if (!id) return { v: '', img: {} };
  var it = DriveApp.getFolderById(id).getFiles(), arch = [];
  while (it.hasNext()) {
    var f = it.next(), mime = f.getMimeType();
    if (!/^image\//.test(mime)) continue;
    arch.push({ f: f, k: f.getName().replace(/\.[^.]+$/, '').trim().toLowerCase(), mime: mime });
  }
  arch.sort(function (a, b) { return a.k < b.k ? -1 : 1; });
  var v = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    arch.map(function (a) { return a.k + ':' + a.f.getId() + ':' + a.f.getLastUpdated().getTime(); }).join('|'))).slice(0, 16);
  if (req.version && req.version === v) return { v: v, igual: true };
  var img = {};
  arch.forEach(function (a) { img[a.k] = 'data:' + a.mime + ';base64,' + Utilities.base64Encode(a.f.getBlob().getBytes()); });
  return { v: v, img: img };
}

function validarToken_(req) {
  var u = buscarUsuario_(req.usuario);
  if (!u || req.token !== token_(u.nombre, u.rol)) throw new Error('Sesión no válida o usuario dado de baja. Volvé a ingresar con tu PIN.');
  return u;
}



// ───────────────────────── Trazabilidad por N° de extintor (cilindro) ─────────────────────────
// El PUESTO es el lugar (columna Int. del padrón); el N° DE EXTINTOR es el cilindro, que rota entre puestos y recargas.

function normSerie_(v) { return String(v == null ? '' : v).trim().toUpperCase().replace(/\s+/g, ''); }

/** Todos los eventos conocidos de cada cilindro, a partir de relevamientos, recargas, provisorios y el padrón actual. */
function eventosCilindros_() {
  var ev = {}, add = function (serie, o) { var k = normSerie_(serie); if (!k) return; (ev[k] = ev[k] || []).push(o); };
  leerHoja_('Relevamientos').forEach(function (r) {
    if (r['Estado registro'] === 'Anulado' || r['Estado registro'] === 'Descartado') return;
    add(r['Cilindro observado'], { fecha: iso_(r['Fecha/hora control']), tipo: 'Control', puesto: String(r['N° Equipo']), detalle: r['Resultado'] + ' · ' + r['Relevador'] });
  });
  leerHoja_('Recargas').forEach(function (r) {
    add(r['Cilindro retirado'], { fecha: iso_(r['Fecha retiro']), tipo: 'Retiro a recarga', puesto: String(r['N° Equipo']), detalle: [r['Motivo'], r['Remito'] ? 'remito ' + r['Remito'] : '', r['Retiró']].filter(String).join(' · ') });
    if (r['Provisorio colocado']) add(r['Provisorio colocado'], { fecha: iso_(r['Fecha retiro']), tipo: 'Colocado como provisorio', puesto: String(r['N° Equipo']), detalle: r['Retiró'] });
    if (r['Cilindro devuelto']) add(r['Cilindro devuelto'], { fecha: iso_(r['Fecha devolución']), tipo: 'Colocado tras recarga', puesto: String(r['N° Equipo']),
      detalle: [r['Nuevo venc. carga'] ? 'venc. carga ' + fmt_(r['Nuevo venc. carga']) : '', r['Nuevo venc. PH'] ? 'venc. PH ' + fmt_(r['Nuevo venc. PH']) : '', r['Recibió']].filter(String).join(' · ') });
    if (r['Provisorio colocado'] && r['Fecha devolución']) add(r['Provisorio colocado'], { fecha: iso_(r['Fecha devolución']), tipo: 'Provisorio retirado', puesto: String(r['N° Equipo']), detalle: 'vuelve al stock' });
  });
  return ev;
}

/** Dónde está hoy cada cilindro: en un puesto, en recarga o en el stock de provisorios. */
function ubicacionActualCilindros_() {
  var mp = mapaPadron_(false), hoy = {};
  mp.filas.forEach(function (f) { var e = filaAExtintor_(f, mp.idx); if (!e.id || e.estado === 'Baja') return;
    var k = normSerie_(e.serie); if (k) (hoy[k] = hoy[k] || []).push({ donde: e.estado === 'En recarga' ? 'recarga' : 'puesto', puesto: String(e.id), ubicacion: e.ubicacion, sector: e.sector });
    var p = normSerie_(e.provisorio); if (p && e.estado === 'En recarga') (hoy[p] = hoy[p] || []).push({ donde: 'provisorio', puesto: String(e.id), ubicacion: e.ubicacion, sector: e.sector }); });
  leerProvisorios_().forEach(function (p) { var k = normSerie_(p.serie); if (!k || p.estado === 'En uso') return; (hoy[k] = hoy[k] || []).push({ donde: 'stock', estado: p.estado, guardado: p.guardado }); });
  return hoy;
}

function apiCilindros_(req) {
  var u = validarToken_(req);
  if (!esSupervisor_(u)) throw new Error('Solo supervisores.');
  var hoy = ubicacionActualCilindros_(), ev = eventosCilindros_(), dup = [], sin = [];
  Object.keys(hoy).forEach(function (k) {
    var enPuesto = hoy[k].filter(function (x) { return x.donde === 'puesto' || x.donde === 'provisorio'; });
    if (enPuesto.length > 1) dup.push({ serie: k, puestos: enPuesto });
  });
  Object.keys(ev).forEach(function (k) {
    if (hoy[k]) return;
    var l = ev[k].slice().sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
    sin.push({ serie: k, ultimo: l[0] });
  });
  sin.sort(function (a, b) { return a.ultimo.fecha < b.ultimo.fecha ? 1 : -1; });
  return { duplicados: dup, sinUbicar: sin.slice(0, 200) };
}

function apiCilindro_(req) {
  validarToken_(req);
  var k = normSerie_(req.serie);
  if (!k) throw new Error('Indicá el N° de extintor.');
  var l = (eventosCilindros_()[k] || []).sort(function (a, b) { return a.fecha < b.fecha ? 1 : -1; });
  var prov = leerProvisorios_().filter(function (p) { return normSerie_(p.serie) === k; })[0] || null;
  return { serie: k, hoy: ubicacionActualCilindros_()[k] || [], eventos: l, provisorio: prov };
}

// ───────────────────────── Extintores provisorios (stock de reemplazo) ─────────────────────────

function leerProvisorios_() {
  return leerHoja_('Provisorios').map(function (p) {
    return { serie: String(p['N° de extintor'] || '').trim(), agente: p['Agente'] || '', capacidad: String(p['Capacidad'] || ''), estado: p['Estado'] || 'Disponible',
      puesto: String(p['Puesto donde está'] || ''), guardado: p['Guardado en'] || '', vencCarga: isoFecha_(p['Venc. carga']), vencPH: isoFecha_(p['Venc. PH']), notas: p['Notas'] || '' };
  }).filter(function (p) { return p.serie; });
}

function guardarProvisorio_(r) {
  var sh = hoja_('Provisorios'), v = sh.getDataRange().getValues(), k = normSerie_(r.serie), fila = -1;
  if (!k) throw new Error('Falta el N° de extintor.');
  if (['Disponible', 'En uso', 'En recarga', 'Baja'].indexOf(r.estado || 'Disponible') < 0) throw new Error('Estado inválido.');
  for (var i = 1; i < v.length; i++) if (normSerie_(v[i][0]) === k) fila = i + 1;
  var vals = [String(r.serie).trim(), r.agente || '', r.capacidad || '', r.estado || 'Disponible', r.puesto || '', r.guardado || '', fechaSimple_(r.vencCarga), fechaSimple_(r.vencPH), r.notas || '', new Date(), r.usuario];
  if (fila < 0) sh.appendRow(vals); else sh.getRange(fila, 1, 1, vals.length).setValues([vals]);
  hoja_('Movimientos').appendRow([r.uid, fila < 0 ? 'Alta provisorio' : 'Edición provisorio', '', 'Ext. N° ' + r.serie + ' · ' + (r.estado || 'Disponible') + (r.guardado ? ' · ' + r.guardado : ''), r.usuario, fechaDesdeISO_(r.fecha), new Date()]);
  return { uid: r.uid, ok: true };
}

/** Cambia el estado de un provisorio del stock (si está cargado en la hoja Provisorios). */
function moverProvisorio_(serie, estado, puesto, usuario) {
  var sh = hoja_('Provisorios'), v = sh.getDataRange().getValues(), k = normSerie_(serie);
  for (var i = 1; i < v.length; i++) if (normSerie_(v[i][0]) === k) {
    sh.getRange(i + 1, 4, 1, 2).setValues([[estado, puesto || '']]); sh.getRange(i + 1, 10, 1, 2).setValues([[new Date(), usuario]]); return true;
  }
  return false;
}

// ───────────────────────── Cierre de ronda con firma ─────────────────────────

function guardarImagen_(dataUrl, nombre) {
  var m = String(dataUrl || '').match(/^data:(image\/\w+);base64,(.*)$/);
  if (!m) return '';
  var file = DriveApp.getFolderById(getConfig_('CARPETA_FOTOS_ID')).createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], nombre));
  return 'https://drive.google.com/file/d/' + file.getId() + '/view';
}

function guardarCierre_(r) {
  var sh = hoja_('Cierres');
  if (existeUID_(sh, r.uid)) return { uid: r.uid, ok: true, repetido: true };
  if (!r.sector) throw new Error('Falta el sector.');
  if (r.metodo !== 'Huella' && !r.firma) throw new Error('Falta la firma.');
  var base = 'Cierre_' + String(r.sector).replace(/[^\w]+/g, '_').slice(0, 40) + '_' + String(r.fecha || '').slice(0, 10) + '_' + r.uid.slice(0, 6);
  var f1 = r.firma ? guardarImagen_(r.firma, base + '_relevador.png') : '', f2 = r.firmaResp ? guardarImagen_(r.firmaResp, base + '_responsable.png') : '';
  sh.appendRow([r.uid, r.campana || String(getConfig_('CAMPANA_ACTUAL') || ''), r.sector, fechaDesdeISO_(r.fecha), r.usuario, Number(r.relevados) || 0, Number(r.total) || 0, Number(r.noAptos) || 0, Number(r.pendientes) || 0,
    r.metodo === 'Huella' ? 'Huella / biometría del celular' : 'Firma en pantalla', f1, r.responsable || '', f2, r.dispositivo || '', r.credencial || '', r.obs || '', new Date()]);
  hoja_('Movimientos').appendRow([Utilities.getUuid(), 'Cierre de ronda', '', r.sector + ' · ' + r.relevados + '/' + r.total + ' relevados · ' + (r.metodo === 'Huella' ? 'huella' : 'firma') + (r.responsable ? ' · responsable: ' + r.responsable : ''), r.usuario, fechaDesdeISO_(r.fecha), new Date()]);
  return { uid: r.uid, ok: true };
}

function cierresCampana_() {
  var c = String(getConfig_('CAMPANA_ACTUAL') || ''), ult = {};
  leerHoja_('Cierres').forEach(function (x) { if (String(x['Campaña']) !== c) return; var s = x['Sector'];
    if (!ult[s] || new Date(x['Fecha/hora']) > new Date(ult[s].fecha)) ult[s] = { sector: s, fecha: iso_(x['Fecha/hora']), relevador: x['Relevador'], metodo: x['Método'], relevados: x['Relevados'], total: x['Total'], responsable: x['Responsable del sector'] }; });
  return Object.keys(ult).map(function (k) { return ult[k]; });
}

function apiCierres_(req) {
  validarToken_(req);
  return { cierres: leerHoja_('Cierres').slice(-300).reverse().map(function (x) {
    return { sector: x['Sector'], campana: x['Campaña'], fecha: iso_(x['Fecha/hora']), relevador: x['Relevador'], relevados: x['Relevados'], total: x['Total'], noAptos: x['No aptos'], metodo: x['Método'], firma: x['Firma'], responsable: x['Responsable del sector'], firmaResp: x['Firma responsable'] }; }) };
}

// ───────────────────────── Reporte público desde el QR ─────────────────────────
// Cualquier persona que escanea el QR puede avisar un problema. No requiere usuario: se limita la cantidad
// de reportes por equipo y por día para evitar abusos, y cada reporte genera una NC y un mail inmediato.

var TIPOS_REPORTE = ['Se usó', 'Falta el extintor', 'Está obstruido o tapado', 'Manómetro fuera de la zona verde', 'Dañado, sin precinto o sin traba', 'Otro'];

function apiReportePublico_(req) {
  var id = String(req.eq || '').trim().slice(0, 30), tipo = String(req.tipo || ''), det = String(req.detalle || '').trim().slice(0, 400), quien = String(req.nombre || '').trim().slice(0, 80);
  if (TIPOS_REPORTE.indexOf(tipo) < 0) throw new Error('Elegí qué pasa con el extintor.');
  var cache = CacheService.getScriptCache(), kEq = 'rep_' + id, kDia = 'rep_dia_' + Utilities.formatDate(new Date(), tz_(), 'yyyyMMdd');
  var nEq = Number(cache.get(kEq) || 0), nDia = Number(cache.get(kDia) || 0);
  if (nEq >= 3) throw new Error('Ya se recibieron varios avisos de este equipo en la última hora. Si es urgente, avisá al Puesto de Seguridad.');
  if (nDia >= 60) throw new Error('No se pueden recibir más avisos por hoy. Avisá al Puesto de Seguridad.');
  var mp = mapaPadron_(false), fi = buscarFilaPadron_(mp, id);
  if (fi < 0) throw new Error('No se encontró ese puesto.');
  var e = filaAExtintor_(mp.filas[fi], mp.idx);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var hn = hoja_('NoConformidades'), n = hn.getLastRow(), nro = 'NC-' + ('0000' + n).slice(-4);
    hn.appendRow([nro, '', String(e.id), e.sector || '', 'Reporte QR: ' + tipo, det, new Date(), 'Reporte público' + (quien ? ': ' + quien : ''), '', '', 'Abierta', '', '']);
    hoja_('Movimientos').appendRow([Utilities.getUuid(), 'Reporte desde QR', String(e.id), tipo + (det ? ' · ' + det : '') + (quien ? ' · ' + quien : ''), 'Reporte público', new Date(), new Date()]);
  } finally { lock.releaseLock(); }
  cache.put(kEq, String(nEq + 1), 3600); cache.put(kDia, String(nDia + 1), 86400);
  var para = String(getConfig_('MAIL_DESTINATARIOS') || '').trim();
  if (para) try {
    MailApp.sendEmail({ to: para, subject: 'Aviso desde QR: Puesto ' + e.id + ' — ' + tipo, name: 'Relevamiento de extintores',
      htmlBody: '<div style="font-family:Arial"><h2 style="color:#b3261e;margin:0 0 8px">' + esc_(tipo) + '</h2><p><b>Puesto ' + esc_(e.id) + '</b> · ' + esc_(e.ubicacion || '') + ' · ' + esc_(e.sector || '') + '<br>Extintor N° ' + esc_(e.serie || '—') + ' · ' + esc_([e.agente, e.capacidad].filter(String).join(' ')) + '</p>' +
        (det ? '<p>Detalle: ' + esc_(det) + '</p>' : '') + '<p>Informó: ' + esc_(quien || 'sin nombre') + ' · ' + fmt_(new Date()) + '</p><p>Se abrió la no conformidad ' + nro + '.</p></div>' });
  } catch (err) { Logger.log('Mail reporte: ' + err); }
  return { nc: nro };
}

function mostrarServidorTxt() {
  var u = String(getConfig_('URL_SCRIPT') || ScriptApp.getService().getUrl() || '');
  SpreadsheetApp.getUi().alert('Creá en GitHub, junto a index.html, un archivo llamado servidor.txt con este único contenido:\n\n' + u + '\n\nAsí el botón "Reportar un problema" del QR funciona también en celulares que no tienen la app instalada.');
}

// ───────────────────────── Informe anual (PDF) ─────────────────────────

function informeAnualManual() {
  var ui = SpreadsheetApp.getUi(), def = new Date().getMonth() < 3 ? new Date().getFullYear() - 1 : new Date().getFullYear();
  var r0 = ui.prompt('Informe anual', '¿De qué año? (por defecto ' + def + ')', ui.ButtonSet.OK_CANCEL);
  if (r0.getSelectedButton() !== ui.Button.OK) return;
  var r = informeAnual(Number(r0.getResponseText()) || def);
  ui.alert('Informe generado: ' + r.nombre + (r.enviadoA ? '\nEnviado a: ' + r.enviadoA : '') + '\n' + r.url);
}

function informeAnual(anio) {
  anio = Number(anio) || new Date().getFullYear() - 1;
  var ini = new Date(anio, 0, 1), fin = new Date(anio + 1, 0, 1), hoy = new Date();
  var enAnio = function (v) { var d = v instanceof Date ? v : new Date(v); return !isNaN(d) && d >= ini && d < fin; };
  var mes = function (v) { var d = v instanceof Date ? v : new Date(v); return d.getMonth(); };
  var MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  var mp = mapaPadron_(false), act = mp.filas.map(function (f) { return filaAExtintor_(f, mp.idx); }).filter(function (e) { return e.id && e.estado !== 'Baja'; });
  var porTipo = {}; act.forEach(function (e) { var k = (e.equipo || 'Extintor') + ((e.equipo || 'Extintor') === 'Extintor' ? ' · ' + [e.agente, e.capacidad].filter(String).join(' ') : ''); porTipo[k] = (porTipo[k] || 0) + 1; });
  var rels = leerHoja_('Relevamientos').filter(function (r) { return ['Descartado', 'Anulado'].indexOf(r['Estado registro']) < 0 && enAnio(r['Fecha/hora control']); });
  var porMes = MESES.map(function () { return { c: 0, no: 0, obs: 0 }; }), puestosCtrl = {};
  rels.forEach(function (r) { var m = porMes[mes(r['Fecha/hora control'])]; m.c++; if (r['Resultado'] === 'No apto') m.no++; else if (r['Resultado'] !== 'Apto') m.obs++; puestosCtrl[r['N° Equipo']] = (puestosCtrl[r['N° Equipo']] || 0) + 1; });
  var nPuestosCtrl = Object.keys(puestosCtrl).length, sinCtrl = act.filter(function (e) { return !puestosCtrl[e.id]; });
  var ncs = leerHoja_('NoConformidades').filter(function (n) { return n['Estado'] !== 'Anulada' && enAnio(n['Detectada']); });
  var cerr = ncs.filter(function (n) { return n['Estado'] === 'Cerrada' && n['Fecha cierre']; }), dias = cerr.map(function (n) { return (new Date(n['Fecha cierre']) - new Date(n['Detectada'])) / 86400000; });
  var prom = dias.length ? Math.round(dias.reduce(function (a, b) { return a + b; }, 0) / dias.length) : null;
  var porItem = {}; ncs.forEach(function (n) { porItem[n['Ítem']] = (porItem[n['Ítem']] || 0) + 1; });
  var top = Object.keys(porItem).sort(function (a, b) { return porItem[b] - porItem[a]; }).slice(0, 10);
  var rec = leerHoja_('Recargas'), retiros = rec.filter(function (r) { return enAnio(r['Fecha retiro']); }), devol = rec.filter(function (r) { return r['Fecha devolución'] && enAnio(r['Fecha devolución']); });
  var phHechas = devol.filter(function (r) { return r['Nuevo venc. PH']; }).length, sinProvRet = retiros.filter(function (r) { return !r['Provisorio colocado']; }).length;
  var movs = leerHoja_('Movimientos').filter(function (m) { return enAnio(m['Fecha/hora']); });
  var cuenta = function (t) { return movs.filter(function (m) { return m['Tipo'] === t; }).length; };
  var cierres = leerHoja_('Cierres').filter(function (c) { return enAnio(c['Fecha/hora']); });
  var aud = leerHoja_('Auditoria').filter(function (a) { return a['Estado'] === 'Realizada' && enAnio(a['Fecha auditoría']); }), coinc = aud.filter(function (a) { return a['Coincide'] === 'SI'; }).length;
  var proxAnio = MESES.map(function () { return 0; }), finProx = new Date(anio + 2, 0, 1);
  act.forEach(function (e) { ['vencCarga', 'vencPH'].forEach(function (k) { var d = e[k] ? new Date(e[k]) : null; if (d && d >= fin && d < finProx) proxAnio[d.getMonth()]++; }); });
  var td = 'border:1px solid #bbb;padding:3px 5px;font-size:9pt;vertical-align:top';
  var tabla = function (cols, filas, vacio) {
    if (!filas.length) return '<p style="font-size:10pt">' + (vacio || 'Sin registros.') + '</p>';
    return '<table style="border-collapse:collapse;width:100%"><tr>' + cols.map(function (c) { return '<th style="' + td + ';background:#eee;text-align:left">' + c + '</th>'; }).join('') + '</tr>' +
      filas.map(function (f) { return '<tr>' + f.map(function (v) { return '<td style="' + td + '">' + esc_(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
  };
  var kpi = function (v, t) { return '<td style="border:1px solid #bbb;padding:6px;text-align:center;width:25%"><div style="font-size:16pt;font-weight:bold">' + v + '</div><div style="font-size:8pt">' + t + '</div></td>'; };
  var h2 = function (t) { return '<h2 style="font-size:12pt;border-bottom:2px solid #b3261e;margin:14px 0 6px">' + t + '</h2>'; };
  var html = '<html><body style="font-family:Arial,sans-serif;font-size:10pt;color:#000">' +
    '<h1 style="font-size:16pt;margin:0">Informe anual de cumplimiento — equipos contra incendio</h1><div>Año ' + anio + ' · Emitido: ' + fmt_(hoy) + '</div>' +
    '<table style="border-collapse:collapse;width:100%;margin-top:10px"><tr>' + kpi(act.length, 'Puestos activos') + kpi(rels.length, 'Controles realizados') +
    kpi(act.length ? Math.round(nPuestosCtrl * 100 / act.length) + '%' : '—', 'Puestos controlados al menos una vez') + kpi(cierres.length, 'Cierres de ronda firmados') + '</tr><tr>' +
    kpi(ncs.length + ' / ' + cerr.length, 'NC detectadas / cerradas') + kpi(prom == null ? '—' : prom + ' días', 'Tiempo medio de cierre de NC') +
    kpi(retiros.length + ' / ' + devol.length, 'Recargas: retiros / devoluciones') + kpi(phHechas, 'Pruebas hidráulicas renovadas') + '</tr></table>' +
    h2('Inventario al ' + fmt_(hoy)) + tabla(['Equipo', 'Cantidad'], Object.keys(porTipo).sort().map(function (k) { return [k, porTipo[k]]; })) +
    '<p>Altas en el año: ' + cuenta('Alta') + ' · Bajas en el año: ' + cuenta('Baja') + ' · Correcciones de datos: ' + cuenta('Corrección de datos') + '</p>' +
    h2('Controles por mes') + tabla(['Mes', 'Controles', 'Aptos con observaciones', 'No aptos'], porMes.map(function (m, i) { return [MESES[i], m.c, m.obs, m.no]; })) +
    (sinCtrl.length ? h2('Puestos sin ningún control en el año (' + sinCtrl.length + ')') + tabla(['Puesto', 'Sector', 'Ubicación'], sinCtrl.slice(0, 80).map(function (e) { return [e.id, e.sector, e.ubicacion]; })) : '') +
    h2('No conformidades más frecuentes') + tabla(['Ítem', 'Cantidad'], top.map(function (k) { return [k, porItem[k]]; }), 'No hubo no conformidades.') +
    '<p>Abiertas al día de hoy: ' + ncs.filter(function (n) { return n['Estado'] === 'Abierta'; }).length + ' · Avisos recibidos desde el QR público: ' + cuenta('Reporte desde QR') + '</p>' +
    h2('Recargas y pruebas hidráulicas') + '<p>Retiros: ' + retiros.length + ' (sin provisorio: ' + sinProvRet + ') · Devoluciones: ' + devol.length + ' · PH renovadas: ' + phHechas + '</p>' +
    h2('Cierres de ronda firmados') + tabla(['Sector', 'Cierres', 'Último'], (function () { var c = {}; cierres.forEach(function (x) { var s = x['Sector']; c[s] = c[s] || { n: 0, u: null }; c[s].n++; if (!c[s].u || new Date(x['Fecha/hora']) > c[s].u) c[s].u = new Date(x['Fecha/hora']); });
      return Object.keys(c).sort().map(function (s) { return [s, c[s].n, fmt_(c[s].u)]; }); })(), 'No hubo cierres de ronda firmados.') +
    h2('Control cruzado') + '<p>Controles cruzados: ' + aud.length + (aud.length ? ' · Coincidencia: ' + Math.round(coinc * 100 / aud.length) + '%' : '') + '</p>' +
    h2('Vencimientos previstos para ' + (anio + 1) + ' (carga y PH)') + tabla(MESES, [proxAnio]) +
    '<p style="margin-top:14px;font-size:8pt">Criterios de control: Ley 19.587, Dec. 351/79 e IRAM 3517-2. Generado automáticamente desde la planilla de relevamiento.</p>' +
    '<table style="width:100%;margin-top:40px"><tr><td style="border-top:1px solid #000;width:45%;text-align:center">Firma y aclaración del profesional</td><td></td><td style="border-top:1px solid #000;width:45%;text-align:center">Fecha</td></tr></table></body></html>';
  var nombre = 'Informe anual extintores ' + anio + '.pdf';
  var pdf = HtmlService.createHtmlOutput(html).getBlob().getAs('application/pdf').setName(nombre);
  var file = DriveApp.getFolderById(getConfig_('CARPETA_INFORMES_ID')).createFile(pdf);
  var para = String(getConfig_('MAIL_DESTINATARIOS') || '').trim(), cc = String(getConfig_('MAIL_INFORME') || '').trim();
  if (para) MailApp.sendEmail({ to: para, cc: cc, subject: 'Informe anual de equipos contra incendio — ' + anio, name: 'Relevamiento de extintores', attachments: [pdf],
    htmlBody: '<p style="font-family:Arial">Adjunto el informe anual ' + anio + '. Controles: ' + rels.length + ' · Puestos controlados: ' + nPuestosCtrl + ' de ' + act.length + ' · NC: ' + ncs.length + '.</p><p style="font-family:Arial">Copia en Drive: ' + file.getUrl() + '</p>' });
  return { nombre: nombre, url: file.getUrl(), enviadoA: para ? para + (cc ? ', ' + cc : '') : '', html: html };
}

// ───────────────────────── Administración (rol Administrador) ─────────────────────────
// Todo lo que antes se hacía solo en la planilla, ahora también desde la app.

function esSupervisor_(u) { return u.rol === 'Supervisor' || u.rol === 'Administrador'; }
function rolCelda_(u) { for (var k in u) if (/^rol/i.test(k)) return u[k]; return ''; }
var ROLES = ['Relevador', 'Supervisor', 'Proveedor', 'Administrador'];
var CONFIG_EDITABLE = ['MAIL_DESTINATARIOS', 'MAIL_PROVEEDOR', 'MAIL_INFORME', 'DIAS_AVISO', 'DIAS_RECARGA', 'FOTOS_PUBLICAS', 'MUESTRA_CONTROL_CRUZADO', 'RESPALDOS_A_GUARDAR'];
var CAMPOS_EDITABLES = ['equipo', 'edificio', 'area', 'piso', 'sector', 'ubicacion', 'serie', 'agente', 'clase', 'capacidad', 'vencCarga', 'vencPH', 'fabricacion', 'vidaUtil', 'tarjeta', 'proveedor', 'obsProveedor'];

function apiAdmin_(req) {
  var u = validarToken_(req);
  if (u.rol !== 'Administrador') throw new Error('Solo el administrador puede hacer esto.');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    switch (req.op) {
      case 'datos': return adminDatos_();
      case 'usuario': guardarUsuarioAdmin_(req, u); return adminDatos_();
      case 'ronda': guardarRondaAdmin_(req); return adminDatos_();
      case 'campana':
        var nom = String(req.nombre || '').trim();
        if (!nom) throw new Error('Escribí el nombre de la campaña.');
        setConfig_('CAMPANA_ACTUAL', nom); movimiento_('Nueva campaña', '', 'Campaña activa: ' + nom, u.nombre);
        return adminDatos_();
      case 'config': guardarConfigAdmin_(req); return adminDatos_();
      case 'tarea': return { mensaje: ejecutarTareaAdmin_(req.tarea, req.anio) };
      case 'editarEquipo': return editarEquipo_(req, u);
      case 'anular': return anularRelevamiento_(req, u);
    }
    throw new Error('Operación desconocida: ' + req.op);
  } finally { lock.releaseLock(); }
}

function adminDatos_() {
  var usuarios = leerHoja_('Usuarios').map(function (x) {
    return { nombre: String(x['Nombre'] || '').trim(), rol: rolDe_(rolCelda_(x)), pin: String(x['PIN'] || ''), activo: String(x['Activo (SI/NO)'] || 'SI').toUpperCase() !== 'NO' };
  }).filter(function (x) { return x.nombre; });
  var desc = {}; CONFIG_INICIAL.forEach(function (c) { desc[c[0]] = c[2]; });
  return {
    usuarios: usuarios, rondas: leerRondas_(), campana: String(getConfig_('CAMPANA_ACTUAL') || ''),
    config: CONFIG_EDITABLE.map(function (k) { return { clave: k, valor: String(getConfig_(k)), desc: desc[k] || '' }; })
  };
}

function colPorInicio_(H, prefijo) { for (var i = 0; i < H.length; i++) if (String(H[i]).toLowerCase().indexOf(prefijo.toLowerCase()) === 0) return i; return -1; }

function guardarUsuarioAdmin_(req, yo) {
  var nombre = String(req.nombre || '').trim(), original = String(req.original || '').trim(), rol = String(req.rol || ''), pin = String(req.pin || '').trim(), activo = req.activo !== false;
  if (!nombre) throw new Error('Falta el nombre.');
  if (ROLES.indexOf(rol) < 0) throw new Error('Rol inválido.');
  if (!/^\d{4,8}$/.test(pin)) throw new Error('El PIN tiene que tener entre 4 y 8 números.');
  var sh = hoja_('Usuarios'), v = sh.getDataRange().getValues(), H = v[0];
  var cN = colPorInicio_(H, 'Nombre'), cR = colPorInicio_(H, 'Rol'), cP = colPorInicio_(H, 'PIN'), cA = colPorInicio_(H, 'Activo');
  var fila = -1, otrosAdmins = 0;
  for (var i = 1; i < v.length; i++) {
    var n = String(v[i][cN] || '').trim();
    if (!n) continue;
    if (original && n.toLowerCase() === original.toLowerCase()) { fila = i; continue; }
    if (n.toLowerCase() === nombre.toLowerCase()) throw new Error('Ya existe un usuario con el nombre "' + nombre + '".');
    if (rolDe_(v[i][cR]) === 'Administrador' && String(v[i][cA] || 'SI').toUpperCase() !== 'NO') otrosAdmins++;
  }
  if (original && fila < 0) throw new Error('No se encontró el usuario "' + original + '".');
  if ((rol !== 'Administrador' || !activo) && otrosAdmins === 0 && (fila < 0 ? false : rolDe_(v[fila][cR]) === 'Administrador'))
    throw new Error('Tiene que quedar al menos un administrador activo.');
  if (original && original.toLowerCase() === yo.nombre.toLowerCase() && (!activo || rol !== 'Administrador'))
    throw new Error('No podés quitarte a vos mismo el rol de administrador ni darte de baja.');
  var r = fila < 0 ? sh.getLastRow() + 1 : fila + 1;
  sh.getRange(r, cP + 1).setNumberFormat('@');
  sh.getRange(r, cN + 1).setValue(nombre); sh.getRange(r, cR + 1).setValue(rol); sh.getRange(r, cP + 1).setValue(pin); sh.getRange(r, cA + 1).setValue(activo ? 'SI' : 'NO');
  if (original && original !== nombre) renombrarEnRondas_(original, nombre);
  movimiento_(fila < 0 ? 'Alta usuario' : 'Edición usuario', '', nombre + ' · ' + rol + ' · ' + (activo ? 'activo' : 'inactivo') + (original && original !== nombre ? ' (antes: ' + original + ')' : ''), yo.nombre);
}

function renombrarEnRondas_(antes, ahora) {
  var sh = hoja_('Rondas'), v = sh.getDataRange().getValues(), c = colPorInicio_(v[0], 'Responsable');
  for (var i = 1; i < v.length; i++) {
    var l = String(v[i][c] || '').split(',').map(function (x) { return x.trim(); }).filter(String);
    var j = l.map(function (x) { return x.toLowerCase(); }).indexOf(antes.toLowerCase());
    if (j >= 0) { l[j] = ahora; sh.getRange(i + 1, c + 1).setValue(l.join(', ')); }
  }
}

function guardarRondaAdmin_(req) {
  var sector = String(req.sector || '').trim(), frec = Math.round(Number(req.frecuencia));
  if (!sector) throw new Error('Falta el sector.');
  if (!(frec >= 1 && frec <= 730)) throw new Error('La frecuencia tiene que estar entre 1 y 730 días.');
  var nombres = {}; leerHoja_('Usuarios').forEach(function (x) { nombres[String(x['Nombre'] || '').trim().toLowerCase()] = String(x['Nombre']).trim(); });
  var resp = (req.responsables || []).map(function (x) { var n = nombres[String(x).trim().toLowerCase()]; if (!n) throw new Error('No existe el usuario "' + x + '".'); return n; });
  var sh = hoja_('Rondas'), v = sh.getDataRange().getValues(), fila = -1;
  for (var i = 1; i < v.length; i++) if (String(v[i][0]).trim() === sector) fila = i + 1;
  var valores = [[sector, resp.join(', '), frec, String(req.notas || '')]];
  if (fila < 0) sh.appendRow(valores[0]); else sh.getRange(fila, 1, 1, 4).setValues(valores);
}

function guardarConfigAdmin_(req) {
  var k = String(req.param || ''), val = String(req.valor == null ? '' : req.valor).trim();
  if (CONFIG_EDITABLE.indexOf(k) < 0) throw new Error('Ese parámetro no se puede cambiar desde la app.');
  if (/^(DIAS_|MUESTRA_|RESPALDOS_)/.test(k) && !(Number(val) > 0)) throw new Error('Tiene que ser un número mayor que cero.');
  if (k === 'MUESTRA_CONTROL_CRUZADO' && Number(val) > 100) throw new Error('El porcentaje va de 1 a 100.');
  if (k === 'FOTOS_PUBLICAS') { val = val.toUpperCase(); if (val !== 'SI' && val !== 'NO') throw new Error('Poné SI o NO.'); }
  if (/^MAIL_/.test(k) && val && !val.split(',').every(function (m) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.trim()); })) throw new Error('Revisá los mails: separalos con coma.');
  setConfig_(k, val);
}

function ejecutarTareaAdmin_(t) {
  if (t === 'resumen') { var r = enviarResumen_(); return r && r.enviado === false ? 'No se envió: ' + r.motivo : 'Resumen enviado.'; }
  if (t === 'informe') { var i = informeMensual(); return 'Informe generado: ' + i.nombre + (i.enviadoA ? ' · enviado a ' + i.enviadoA : ' · no se envió (faltan mails)'); }
  if (t === 'copia') return 'Copia guardada: ' + copiaDeSeguridad_();
  if (t === 'anual') { var a = informeAnual(Number(arguments[1]) || (new Date().getMonth() < 3 ? new Date().getFullYear() - 1 : new Date().getFullYear())); return 'Informe anual generado: ' + a.nombre + (a.enviadoA ? ' · enviado a ' + a.enviadoA : ''); }
  throw new Error('Tarea desconocida.');
}

function movimiento_(tipo, id, detalle, usuario) {
  hoja_('Movimientos').appendRow([Utilities.getUuid(), tipo, id, detalle, usuario, new Date(), new Date()]);
}

function editarEquipo_(req, u) {
  var id = String(req.id || '').trim(), motivo = String(req.motivo || '').trim(), cambios = req.cambios || {};
  if (!motivo) throw new Error('Indicá el motivo de la corrección.');
  var mp = mapaPadron_(false), fi = buscarFilaPadron_(mp, id);
  if (fi < 0) throw new Error('No existe el N° ' + id + ' en el padrón.');
  var det = [];
  CAMPOS_EDITABLES.forEach(function (k) {
    if (cambios[k] === undefined || mp.idx[k] === undefined) return;
    var fecha = CAMPOS_FECHA.indexOf(k) >= 0, antes = mp.filas[fi][mp.idx[k]];
    var a = fecha ? isoFecha_(antes) : String(antes === null ? '' : antes).trim(), n = String(cambios[k] || '').trim();
    if ((fecha ? isoFecha_(n) : n) === a) return;
    setPadron_(mp, fi, k, fecha && n ? fechaSimple_(n) : n);
    var t = CAMPOS_PADRON.filter(function (c) { return c.k === k; })[0].titulo;
    det.push(t + ': ' + (fecha ? fmt_(a) : a || '—') + ' → ' + (fecha ? fmt_(isoFecha_(n)) : n || '—'));
  });
  if (!det.length) throw new Error('No cambiaste ningún dato.');
  movimiento_('Corrección de datos', id, det.join('; ') + '. Motivo: ' + motivo, u.nombre);
  var mp2 = mapaPadron_(false);
  return { extintor: filaAExtintor_(mp2.filas[buscarFilaPadron_(mp2, id)], mp2.idx), detalle: det };
}

function anularRelevamiento_(req, u) {
  var uid = String(req.uid || ''), motivo = String(req.motivo || '').trim();
  if (!motivo) throw new Error('Indicá el motivo de la anulación.');
  var hr = hoja_('Relevamientos'), rv = hr.getDataRange().getValues(), RH = rv[0];
  var cU = RH.indexOf('UID'), cE = RH.indexOf('Estado registro'), cI = RH.indexOf('N° Equipo'), cF = RH.indexOf('Fecha/hora control');
  var fila = -1;
  for (var i = 1; i < rv.length; i++) if (String(rv[i][cU]) === uid) fila = i;
  if (fila < 0) throw new Error('No se encontró el relevamiento.');
  if (rv[fila][cE] === 'Anulado') throw new Error('Ese relevamiento ya estaba anulado.');
  var id = String(rv[fila][cI]);
  hr.getRange(fila + 1, cE + 1).setValue('Anulado'); rv[fila][cE] = 'Anulado';
  // Sus no conformidades dejan de contar
  var hn = hoja_('NoConformidades'), nv = hn.getDataRange().getValues(), cNU = nv[0].indexOf('UID relevamiento'), cNE = nv[0].indexOf('Estado');
  for (var k = 1; k < nv.length; k++) if (String(nv[k][cNU]) === uid && nv[k][cNE] !== 'Cerrada') hn.getRange(k + 1, cNE + 1).setValue('Anulada');
  // Si estaba en un duplicado pendiente, se saca; si queda uno solo, ese pasa a válido
  var hd = hoja_('Duplicados'), dv = hd.getDataRange().getValues(), DH = dv[0], cDU = DH.indexOf('UIDs'), cDE = DH.indexOf('Estado');
  for (var d = 1; d < dv.length; d++) {
    if (dv[d][cDE] !== 'Pendiente') continue;
    var l = String(dv[d][cDU]).split(','); if (l.indexOf(uid) < 0) continue;
    l = l.filter(function (x) { return x !== uid; });
    hd.getRange(d + 1, cDU + 1).setValue(l.join(','));
    if (l.length === 1) {
      hd.getRange(d + 1, cDE + 1, 1, 4).setValues([['Resuelto', l[0], u.nombre + ' (por anulación)', new Date()]]);
      for (var j = 1; j < rv.length; j++) if (String(rv[j][cU]) === l[0]) { hr.getRange(j + 1, cE + 1).setValue('Válido'); rv[j][cE] = 'Válido'; }
    }
  }
  // El "último control" del padrón vuelve al relevamiento válido anterior
  var ult = null;
  for (var x = 1; x < rv.length; x++) {
    if (String(rv[x][cI]) !== id || ['Anulado', 'Descartado', 'Auditoría'].indexOf(rv[x][cE]) >= 0) continue;
    if (!ult || new Date(rv[x][cF]) > new Date(ult[cF])) ult = rv[x];
  }
  var mp = mapaPadron_(false), fi = buscarFilaPadron_(mp, id);
  if (fi >= 0) {
    if (ult) actualizarPadronDesdeRelevamiento_(filaAObjeto_(RH, ult));
    else { setPadron_(mp, fi, 'ultimoControl', ''); setPadron_(mp, fi, 'resultadoUltimo', ''); setPadron_(mp, fi, 'relevadoPor', ''); }
  }
  movimiento_('Anulación de relevamiento', id, 'Control del ' + fmt_(rv[fila][cF]) + ' (' + uid.slice(0, 8) + '). Motivo: ' + motivo, u.nombre);
  return {};
}

// ───────────────────────── Utilidades ─────────────────────────

function hoja_(nombre) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(nombre);
  if (!sh && HOJAS[nombre]) { // hojas agregadas en versiones nuevas: se crean solas
    sh = ss.insertSheet(nombre); sh.getRange(1, 1, 1, HOJAS[nombre].length).setValues([HOJAS[nombre]]); sh.setFrozenRows(1);
  }
  if (!sh) throw new Error('Falta la hoja "' + nombre + '". Ejecutá Extintores > Configurar.');
  return sh;
}

function leerHoja_(nombre) { var v = hoja_(nombre).getDataRange().getValues(), H = v.shift(); return v.map(function (f) { return filaAObjeto_(H, f); }); }
function filaAObjeto_(H, f) { var o = {}; H.forEach(function (h, i) { o[h] = f[i]; }); return o; }

function existeUID_(sh, uid) {
  if (sh.getLastRow() < 2) return false;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]) === String(uid)) return true;
  return false;
}

function getConfig_(k) { var v = hoja_('Config').getDataRange().getValues(); for (var i = 1; i < v.length; i++) if (v[i][0] === k) return v[i][1]; return ''; }
function existeConfig_(k) { var v = hoja_('Config').getDataRange().getValues(); for (var i = 1; i < v.length; i++) if (v[i][0] === k) return true; return false; }
function setConfig_(k, val) {
  var sh = hoja_('Config'), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (v[i][0] === k) { sh.getRange(i + 1, 2).setValue(val); return; }
  sh.appendRow([k, val, '']);
}

function tz_() { return Session.getScriptTimeZone() || 'America/Argentina/Buenos_Aires'; }
function esc_(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function fmt_(v) { var s = v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd') : String(v || ''); var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : s; }
function diasHasta_(iso, hoy) { var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); if (!m) return null; return Math.round((new Date(+m[1], +m[2] - 1, +m[3]) - hoy) / 86400000); }

/** "2026-12-02" o "2026-12" (mes, de un input type=month) → Date local. */
function fechaSimple_(s) {
  if (!s) return '';
  if (s instanceof Date) return s;
  var m = String(s).match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (!m) return String(s);
  return m[3] ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(+m[1], +m[2], 0);
}

function fechaDesdeISO_(s) { var d = s ? new Date(s) : new Date(); return isNaN(d) ? new Date() : d; }

/** Celda → "yyyy-MM-dd". Acepta Date, dd/mm/aaaa, mm/aaaa y mm-aa (formato de las tarjetas: último día del mes). */
function isoFecha_(v) {
  if (v === '' || v === null || v === undefined) return '';
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
  var s = String(v).trim(), m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/))) return (m[3].length === 2 ? '20' + m[3] : m[3]) + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{2}|\d{4})$/))) {
    var y = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
    return Utilities.formatDate(new Date(y, Number(m[1]), 0), tz_(), 'yyyy-MM-dd');
  }
  return s;
}

function iso_(v) { return v instanceof Date ? v.toISOString() : (v || ''); }
