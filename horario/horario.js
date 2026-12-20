// ---------- Clases con lógica (los datos viven en materias.json) ----------
const DIAS = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
const DIA_NOMBRE = {
  LUNES: 'Lunes',
  MARTES: 'Martes',
  MIERCOLES: 'Miércoles',
  JUEVES: 'Jueves',
  VIERNES: 'Viernes',
  SABADO: 'Sábado'
};

class Bloque {
  constructor(datos, lugares) {
    Object.assign(this, datos);
    this._lugares = lugares;
  }

  choca(otro) {
    return this.dia === otro.dia &&
      this.horaInicio < otro.horaFin &&
      otro.horaInicio < this.horaFin;
  }

  salonMostrado() {
    if (this.idLugarReal && this._lugares[this.idLugarReal]) {
      return this._lugares[this.idLugarReal];
    }
    return this.salonSiau && this.salonSiau !== '-'
      ? this.salonSiau + ' (SIAU)'
      : 'Salón por confirmar';
  }
}

class Inscripcion {
  constructor(materia, grupo, subgrupo, lugares) {
    this.materia = materia;
    this.grupo = grupo;
    this.subgrupo = subgrupo;
    this.bloques = [
      ...grupo.bloquesTeoria.map(b => new Bloque(b, lugares)),
      ...(subgrupo ? subgrupo.bloques.map(b => new Bloque(b, lugares)) : [])
    ];
  }
}

class HorarioArmado {
  constructor() {
    this.inscripciones = [];
  }

  limpiar() {
    this.inscripciones = [];
  }

  agregar(inscripcion) {
    this.inscripciones.push(inscripcion);
  }

  conflictos() {
    const resultado = [];
    const inscripciones = this.inscripciones;

    for (let i = 0; i < inscripciones.length; i++) {
      for (let j = i + 1; j < inscripciones.length; j++) {
        for (const a of inscripciones[i].bloques) {
          for (const b of inscripciones[j].bloques) {
            if (a.choca(b)) {
              resultado.push({ a: inscripciones[i], b: inscripciones[j], x: a, y: b });
            }
          }
        }
      }
    }
    return resultado;
  }

  todosLosBloques() {
    return this.inscripciones.flatMap(i => i.bloques);
  }

  diasEnCampus() {
    return new Set(this.todosLosBloques().map(b => b.dia)).size;
  }

  horaMasTemprana() {
    const bloques = this.todosLosBloques();
    return bloques.length ? Math.min(...bloques.map(b => b.horaInicio)) : null;
  }

  horaMasTardia() {
    const bloques = this.todosLosBloques();
    return bloques.length ? Math.max(...bloques.map(b => b.horaFin)) : null;
  }
}

// ---------- Utilidades ----------
const hhmm = minutos =>
  String(Math.floor(minutos / 60)).padStart(2, '0') + ':' +
  String(minutos % 60).padStart(2, '0');

function hora12(minutos) {
  const hora24 = Math.floor(minutos / 60) % 24;
  const minutosHora = minutos % 60;
  const periodo = hora24 < 12 ? 'a. m.' : 'p. m.';
  const hora = hora24 % 12 || 12;
  const minutosTexto = minutosHora === 0
    ? ''
    : ':' + String(minutosHora).padStart(2, '0');

  return hora + minutosTexto + ' ' + periodo;
}

// Restaura en memoria los valores predeterminados omitidos del JSON compacto.
function completarBloque(bloque, tipo) {
  bloque.inicio ??= hhmm(bloque.horaInicio);
  bloque.fin ??= hhmm(bloque.horaFin);
  bloque.tipo ??= tipo;
  bloque.salonSiau ??= tipo === 'LABORATORIO' ? '-' : '';
  bloque.idLugarReal ??= '';
  bloque.salonVariable ??= false;
  bloque.confirmado ??= false;
  bloque.fechaConfirmacion ??= '';
}

function completarDatos(datos) {
  for (const lugar of datos.lugares) {
    lugar.edificio ??= '';
  }

  for (const materia of datos.materias) {
    materia.notas ??= '';
    materia.prerrequisitos ??= [];

    for (const grupo of materia.grupos) {
      grupo.estado ??= 'abierto';
      grupo.notas ??= '';

      for (const bloque of grupo.bloquesTeoria) {
        completarBloque(bloque, 'TEORIA');
      }

      for (const subgrupo of grupo.subgrupos) {
        subgrupo.existeEnPractica ??= true;
        subgrupo.notas ??= '';

        for (const bloque of subgrupo.bloques) {
          completarBloque(bloque, 'LABORATORIO');
        }
      }
    }
  }
}

const el = (tag, cls, texto) => {
  const elemento = document.createElement(tag);
  if (cls) elemento.className = cls;
  if (texto != null) elemento.textContent = texto;
  return elemento;
};

const INI = 6 * 60;
const FIN = 22 * 60;
const PX_H = 44;
const MAX_CREDITOS_GENERAL = 18;
const MAX_CREDITOS_ABSOLUTO = 20;

function creditosDe(materia) {
  return Number.isInteger(materia.creditos) && materia.creditos > 0
    ? materia.creditos
    : null;
}

function totalCreditos() {
  let total = 0;
  for (const codigo of ELEGIDAS.keys()) {
    const materia = DATOS.materias.find(m => m.codigo === codigo);
    if (materia) total += creditosDe(materia) || 0;
  }
  return total;
}

let DATOS = null;
let LUGARES = {};
let ELEGIDAS = new Map();
const horario = new HorarioArmado();

// ¿'codigo' depende (directa o indirectamente) de 'objetivo'?
function dependeDe(codigo, objetivo, visto = new Set()) {
  if (visto.has(codigo)) return false;
  visto.add(codigo);
  const materia = DATOS.materias.find(m => m.codigo === codigo);
  if (!materia) return false;
  return (materia.prerrequisitos || []).some(prerrequisito =>
    prerrequisito === objetivo || dependeDe(prerrequisito, objetivo, visto)
  );
}

function motivoBloqueo(codigo) {
  for (const otra of ELEGIDAS.keys()) {
    if (otra === codigo) continue;
    const materiaOtra = DATOS.materias.find(m => m.codigo === otra);
    if (!materiaOtra) continue;
    if (dependeDe(codigo, otra)) {
      return 'Requiere ' + materiaOtra.nombre + ' (no se pueden a la vez)';
    }
    if (dependeDe(otra, codigo)) {
      return 'Es prerrequisito de ' + materiaOtra.nombre + ' (no se pueden a la vez)';
    }
  }
  return '';
}

function subgruposValidos(grupo) {
  return grupo.subgrupos.filter(subgrupo => subgrupo.existeEnPractica);
}

function crearInscripcion(materia, grupo, subgrupo) {
  return new Inscripcion(materia, grupo, subgrupo, LUGARES);
}

// Devuelve el primer cruce de una inscripción candidata con las ya elegidas.
// Se excluye la propia materia cuando el usuario cambia su grupo o laboratorio.
function buscarCruce(inscripcionCandidata, codigoExcluir) {
  for (const [codigo, seleccion] of ELEGIDAS) {
    if (codigo === codigoExcluir) continue;

    const materiaExistente = DATOS.materias.find(m => m.codigo === codigo);
    if (!materiaExistente) continue;
    const grupoExistente = materiaExistente.grupos.find(g => g.numero === seleccion.grupo);
    if (!grupoExistente) continue;
    const subgrupoExistente = grupoExistente.subgrupos.find(s => s.numero === seleccion.sub) || null;
    const inscripcionExistente = crearInscripcion(materiaExistente, grupoExistente, subgrupoExistente);

    for (const bloqueNuevo of inscripcionCandidata.bloques) {
      for (const bloqueExistente of inscripcionExistente.bloques) {
        if (bloqueNuevo.choca(bloqueExistente)) {
          return {
            materia: materiaExistente,
            dia: bloqueNuevo.dia,
            inicio: Math.max(bloqueNuevo.horaInicio, bloqueExistente.horaInicio),
            fin: Math.min(bloqueNuevo.horaFin, bloqueExistente.horaFin)
          };
        }
      }
    }
  }
  return null;
}

// Busca una combinación de grupo y laboratorio que no cruce con lo ya elegido.
function buscarCombinacionCompatible(materia, numeroGrupo = null) {
  for (const grupo of materia.grupos) {
    if (numeroGrupo !== null && grupo.numero !== numeroGrupo) continue;
    if (grupo.estado === 'no_se_activara') continue;

    const subgrupos = subgruposValidos(grupo);
    const opciones = subgrupos.length ? subgrupos : [null];

    for (const subgrupo of opciones) {
      const candidata = crearInscripcion(materia, grupo, subgrupo);
      if (!buscarCruce(candidata, materia.codigo)) {
        return { grupo, subgrupo };
      }
    }
  }
  return null;
}

function puedeSeleccionar(materia) {
  return creditosDe(materia) !== null &&
    totalCreditos() + creditosDe(materia) <= MAX_CREDITOS_ABSOLUTO &&
    !motivoBloqueo(materia.codigo) &&
    buscarCombinacionCompatible(materia) !== null;
}

function elegir(codigo, on) {
  if (!on) {
    ELEGIDAS.delete(codigo);
  } else {
    const materia = DATOS.materias.find(m => m.codigo === codigo);
    if (!materia || !puedeSeleccionar(materia)) {
      refrescar();
      return;
    }

    const combinacion = buscarCombinacionCompatible(materia);
    if (!combinacion) {
      refrescar();
      return;
    }

    ELEGIDAS.set(codigo, {
      grupo: combinacion.grupo.numero,
      sub: combinacion.subgrupo ? combinacion.subgrupo.numero : null
    });
  }
  refrescar();
}

function refrescar() {
  horario.limpiar();
  for (const [codigo, seleccion] of ELEGIDAS) {
    const materia = DATOS.materias.find(m => m.codigo === codigo);
    const grupo = materia.grupos.find(g => g.numero === seleccion.grupo);
    if (!grupo) continue;
    const subgrupo = grupo.subgrupos.find(s => s.numero === seleccion.sub) || null;
    horario.agregar(crearInscripcion(materia, grupo, subgrupo));
  }

  try {
    localStorage.setItem('horario_unillanos', JSON.stringify([...ELEGIDAS]));
  } catch (e) {}

  dibujarLista();
  dibujarGrilla();
  dibujarResumen();
}

// ---------- Lista de materias ----------
function dibujarLista() {
  const contenedor = document.getElementById('lista');
  const abiertos = new Set(
    [...contenedor.querySelectorAll('details[open]')].map(detalle => detalle.dataset.sem)
  );
  contenedor.textContent = '';

  const semestres = [...new Set(DATOS.materias.map(m => m.semestre))]
    .sort((a, b) => a - b);
  const creditosActuales = totalCreditos();

  for (const semestre of semestres) {
    const detalle = el('details');
    detalle.dataset.sem = semestre;
    if (abiertos.has(String(semestre)) || (abiertos.size === 0 && semestre === 1)) {
      detalle.open = true;
    }

    const seleccionadas = DATOS.materias.filter(m =>
      m.semestre === semestre && ELEGIDAS.has(m.codigo)
    ).length;
    detalle.appendChild(el(
      'summary',
      null,
      'Semestre ' + semestre + (seleccionadas ? ' · ' + seleccionadas + ' elegida(s)' : '')
    ));

    for (const materia of DATOS.materias.filter(m => m.semestre === semestre)) {
      const caja = el('div', 'materia');
      const etiqueta = el('label', 'titulo');
      const checkbox = el('input');
      checkbox.type = 'checkbox';
      checkbox.checked = ELEGIDAS.has(materia.codigo);

      const bloqueo = checkbox.checked ? '' : motivoBloqueo(materia.codigo);
      const creditosMateria = creditosDe(materia);
      const sinCreditos = creditosMateria === null;
      const superaLimite = !checkbox.checked && !sinCreditos &&
        creditosActuales + creditosMateria > MAX_CREDITOS_ABSOLUTO;
      const sinGrupoCompatible = !checkbox.checked && !sinCreditos &&
        !bloqueo && !superaLimite && buscarCombinacionCompatible(materia) === null;

      if (!checkbox.checked && (bloqueo || sinCreditos || superaLimite || sinGrupoCompatible)) {
        checkbox.disabled = true;
        caja.classList.add('bloqueada');
      }
      if (sinCreditos) checkbox.title = 'Créditos de esta materia sin definir.';
      else if (superaLimite) checkbox.title = 'Superaría el máximo de 20 créditos.';
      else if (sinGrupoCompatible) checkbox.title = 'Todos los grupos disponibles tienen cruces de horario.';

      checkbox.addEventListener('change', () => elegir(materia.codigo, checkbox.checked));
      const textoCreditos = sinCreditos
        ? 'créditos sin definir'
        : creditosMateria + (creditosMateria === 1 ? ' crédito' : ' créditos');
      etiqueta.append(checkbox, document.createTextNode(' ' + materia.nombre + ' · ' + textoCreditos));
      caja.appendChild(etiqueta);

      if (bloqueo) caja.appendChild(el('div', 'nota', '🔒 ' + bloqueo));

      const seleccion = ELEGIDAS.get(materia.codigo);
      if (seleccion) {
        const fila = el('div', 'selectores');
        const selectorGrupo = el('select');

        for (const grupo of materia.grupos) {
          const opcion = el('option', null, 'Grupo ' + grupo.numero);
          opcion.value = grupo.numero;
          opcion.disabled = grupo.estado === 'no_se_activara' ||
            buscarCombinacionCompatible(materia, grupo.numero) === null;
          selectorGrupo.appendChild(opcion);
        }

        selectorGrupo.value = seleccion.grupo;
        selectorGrupo.addEventListener('change', () => {
          const grupo = materia.grupos.find(g => g.numero === Number(selectorGrupo.value));
          if (!grupo || grupo.estado === 'no_se_activara') {
            refrescar();
            return;
          }
          const combinacion = buscarCombinacionCompatible(materia, grupo.numero);
          if (!combinacion) {
            refrescar();
            return;
          }
          ELEGIDAS.set(materia.codigo, {
            grupo: combinacion.grupo.numero,
            sub: combinacion.subgrupo ? combinacion.subgrupo.numero : null
          });
          refrescar();
        });
        fila.appendChild(selectorGrupo);

        const grupoActual = materia.grupos.find(g => g.numero === seleccion.grupo);
        const subgrupos = subgruposValidos(grupoActual);
        if (subgrupos.length) {
          const selectorSubgrupo = el('select');
          for (const subgrupo of subgrupos) {
            const opcion = el('option', null, 'Lab.' + subgrupo.numero);
            opcion.value = subgrupo.numero;
            const candidata = crearInscripcion(materia, grupoActual, subgrupo);
            opcion.disabled = Boolean(buscarCruce(candidata, materia.codigo));
            selectorSubgrupo.appendChild(opcion);
          }
          selectorSubgrupo.value = seleccion.sub;
          selectorSubgrupo.addEventListener('change', () => {
            const subgrupo = grupoActual.subgrupos.find(s => s.numero === Number(selectorSubgrupo.value));
            if (!subgrupo || buscarCruce(crearInscripcion(materia, grupoActual, subgrupo), materia.codigo)) {
              refrescar();
              return;
            }
            ELEGIDAS.set(materia.codigo, { grupo: grupoActual.numero, sub: subgrupo.numero });
            refrescar();
          });
          fila.appendChild(selectorSubgrupo);
        }

        caja.appendChild(fila);
        if (grupoActual.estado !== 'abierto' || grupoActual.notas) {
          caja.appendChild(el('div', 'aviso-grupo', '⚠ ' + (grupoActual.notas || 'Grupo reservado.')));
        }
        if (materia.notas) caja.appendChild(el('div', 'nota', materia.notas));
      }

      detalle.appendChild(caja);
    }
    contenedor.appendChild(detalle);
  }
}

// ---------- Grilla semanal ----------
function color(codigo) {
  const indice = DATOS.materias.findIndex(m => m.codigo === codigo);
  return 'hsl(' + ((indice * 47) % 360) + ',55%,82%)';
}

function dibujarGrilla() {
  const contenedor = document.getElementById('grilla');
  contenedor.textContent = '';
  const alto = (FIN - INI) / 60 * PX_H;

  const cabecera = el('div', 'fila-cab');
  cabecera.appendChild(el('div', 'esq'));
  for (const dia of DIAS) {
    cabecera.appendChild(el('div', 'dia-cab', DIA_NOMBRE[dia]));
  }
  contenedor.appendChild(cabecera);

  const cuerpo = el('div', 'cuerpo');
  cuerpo.style.height = alto + 'px';
  const horas = el('div', 'col-horas');

  // Las etiquetas se alinean con las lineas horarias, incluida la de cierre.
  for (let hora = INI; hora <= FIN; hora += 60) {
    const clase = hora === FIN ? 'hora hora-final' : 'hora';
    const etiqueta = el('div', clase, hora12(hora));
    const posicion = ((hora - INI) / 60) * PX_H;

    etiqueta.style.position = 'absolute';
    etiqueta.style.left = '0';
    etiqueta.style.right = '6px';
    etiqueta.style.top = posicion + 'px';
    etiqueta.style.height = 'auto';

    if (hora === INI) {
      etiqueta.style.transform = 'none';
    } else if (hora === FIN) {
      etiqueta.style.transform = 'translateY(-100%)';
    } else {
      etiqueta.style.transform = 'translateY(-50%)';
    }

    horas.appendChild(etiqueta);
  }
  cuerpo.appendChild(horas);

  for (const dia of DIAS) {
    const columna = el('div', 'col-dia');

    for (let hora = INI; hora <= FIN; hora += 60) {
      const linea = el('div', 'linea');
      linea.style.top = ((hora - INI) / 60 * PX_H) + 'px';
      columna.appendChild(linea);
    }

    for (const inscripcion of horario.inscripciones) {
      for (const bloque of inscripcion.bloques.filter(b => b.dia === dia)) {
        const elemento = el('div', 'bloque');
        elemento.style.top = ((bloque.horaInicio - INI) / 60 * PX_H) + 'px';
        elemento.style.height = ((bloque.horaFin - bloque.horaInicio) / 60 * PX_H - 2) + 'px';
        elemento.style.background = color(inscripcion.materia.codigo);
        elemento.appendChild(el('strong', null, inscripcion.materia.nombre));
        elemento.appendChild(el(
          'div',
          null,
          (bloque.tipo === 'LABORATORIO' ? 'Lab.' + inscripcion.subgrupo.numero : 'Teoría') +
            ' · G.' + inscripcion.grupo.numero
        ));
        elemento.appendChild(el('div', null, hora12(bloque.horaInicio) + '–' + hora12(bloque.horaFin)));
        elemento.appendChild(el('div', null, bloque.salonMostrado()));
        columna.appendChild(elemento);
      }
    }
    cuerpo.appendChild(columna);
  }

  contenedor.appendChild(cuerpo);
}

function dibujarResumen() {
  const resumen = document.getElementById('resumen');
  resumen.textContent = '';
  const creditos = totalCreditos();
  resumen.appendChild(el(
    'h3',
    'creditos-resumen',
    'Créditos inscritos: ' + creditos + ' / ' +
      (creditos > MAX_CREDITOS_GENERAL ? MAX_CREDITOS_ABSOLUTO : MAX_CREDITOS_GENERAL)
  ));

  if (creditos > MAX_CREDITOS_GENERAL) {
    resumen.appendChild(el(
      'div',
      'aviso-creditos',
      'Este horario de ' + creditos + ' créditos solo se puede inscribir con promedio ponderado general igual o superior a 4,0.'
    ));
  }

  if (!horario.inscripciones.length) {
    resumen.appendChild(el('p', null, 'Elige materias en la lista de la izquierda.'));
    return;
  }

  const conflictos = horario.conflictos();
  if (conflictos.length) {
    resumen.appendChild(el('h3', 'mal', '⛔ Choques (' + conflictos.length + ')'));
    const lista = el('ul');
    for (const conflicto of conflictos) {
      lista.appendChild(el(
        'li',
        null,
        conflicto.a.materia.nombre + ' ↔ ' + conflicto.b.materia.nombre + ' · ' +
          DIA_NOMBRE[conflicto.x.dia] + ' ' +
          hora12(Math.max(conflicto.x.horaInicio, conflicto.y.horaInicio)) + '–' +
          hora12(Math.min(conflicto.x.horaFin, conflicto.y.horaFin))
      ));
    }
    resumen.appendChild(lista);
  } else {
    resumen.appendChild(el('h3', 'bien', '✔ Sin choques'));
  }

  const temprana = horario.horaMasTemprana();
  const tardia = horario.horaMasTardia();
  resumen.appendChild(el(
    'p',
    null,
    'Días en el campus: ' + horario.diasEnCampus() +
      ' · Entras desde: ' + hora12(temprana) +
      ' · Sales hasta: ' + hora12(tardia) +
      (tardia > 18 * 60 ? ' (después de la última ruta de las 6:00 p. m.)' : '')
  ));

  const tabla = el('table');
  const encabezado = el('tr');
  ['Materia', 'Créditos', 'Grupo', 'Descripción', 'Salones'].forEach(titulo => {
    encabezado.appendChild(el('th', null, titulo));
  });
  tabla.appendChild(encabezado);

  for (const inscripcion of horario.inscripciones) {
    const fila = el('tr');
    fila.appendChild(el('td', null, inscripcion.materia.nombre));
    fila.appendChild(el('td', null, String(inscripcion.materia.creditos)));
    fila.appendChild(el(
      'td',
      null,
      'G.' + inscripcion.grupo.numero +
        (inscripcion.subgrupo ? ' Lab.' + inscripcion.subgrupo.numero : '')
    ));
    fila.appendChild(el('td', null, inscripcion.grupo.descripcion || '-'));
    const salones = [...new Set(inscripcion.bloques.map(b =>
      (b.tipo === 'LABORATORIO' ? 'Lab: ' : 'Teoría: ') + b.salonMostrado()
    ))];
    fila.appendChild(el('td', null, salones.join(' · ')));
    tabla.appendChild(fila);
  }
  resumen.appendChild(tabla);
}

// ---------- Carga automática desde materias.json ----------
fetch('materias.json').then(respuesta => respuesta.json()).then(datos => {
  completarDatos(datos);
  DATOS = datos;
  LUGARES = Object.fromEntries(datos.lugares.map(lugar => [lugar.id, lugar.nombre]));

  document.getElementById('meta').textContent =
    datos.programa + ' · ' + datos.periodo + ' · actualizado ' + datos.ultimaActualizacion;
  document.getElementById('aviso').textContent = datos.aviso;

  try {
    const guardadas = JSON.parse(localStorage.getItem('horario_unillanos') || '[]');
    let creditosRestaurados = 0;

    for (const [codigo, seleccion] of guardadas) {
      const materia = datos.materias.find(m => m.codigo === codigo);
      if (!materia || motivoBloqueo(codigo)) continue;

      const grupo = materia.grupos.find(g => g.numero === seleccion.grupo);
      if (!grupo || grupo.estado === 'no_se_activara') continue;

      const subgrupos = subgruposValidos(grupo);
      const subgrupo = subgrupos.find(s => s.numero === seleccion.sub) ||
        (subgrupos.length ? subgrupos[0] : null);
      const creditosMateria = creditosDe(materia);
      if (creditosMateria === null || creditosRestaurados + creditosMateria > MAX_CREDITOS_ABSOLUTO) {
        continue;
      }

      const candidata = crearInscripcion(materia, grupo, subgrupo);
      if (buscarCruce(candidata, codigo)) continue;

      ELEGIDAS.set(codigo, {
        grupo: grupo.numero,
        sub: subgrupo ? subgrupo.numero : null
      });
      creditosRestaurados += creditosMateria;
    }
  } catch (e) {}

  refrescar();
}).catch(error => {
  document.getElementById('aviso').textContent = 'No se pudo cargar materias.json: ' + error;
});

document.getElementById('limpiar').addEventListener('click', () => {
  ELEGIDAS.clear();
  refrescar();
});
