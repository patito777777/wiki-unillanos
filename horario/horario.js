// ---------- Clases con lógica (los datos viven en los catalogos de cada programa) ----------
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
  constructor(materia, grupo, subgrupo, lugares, materiaHorario = materia, equivalencia = null) {
    this.materia = materia;
    this.materiaHorario = materiaHorario;
    this.grupo = grupo;
    this.subgrupo = subgrupo;
    this.equivalencia = equivalencia;
    this.bloques = [
      ...(grupo.bloquesTeoria || []).map(b => new Bloque(b, lugares)),
      ...(subgrupo ? (subgrupo.bloques || []).map(b => new Bloque(b, lugares)) : [])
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
  datos.lugares ??= [];
  datos.materias ??= [];

  for (const lugar of datos.lugares) {
    lugar.edificio ??= '';
  }

  for (const materia of datos.materias) {
    materia.notas ??= '';
    materia.prerrequisitos ??= [];
    materia.grupos ??= [];

    for (const grupo of materia.grupos) {
      grupo.estado ??= 'abierto';
      grupo.notas ??= '';
      grupo.bloquesTeoria ??= [];
      grupo.subgrupos ??= [];

      for (const bloque of grupo.bloquesTeoria) {
        completarBloque(bloque, 'TEORIA');
      }

      for (const subgrupo of grupo.subgrupos) {
        subgrupo.existeEnPractica ??= true;
        subgrupo.notas ??= '';
        subgrupo.bloques ??= [];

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
  return materia && Number.isInteger(materia.creditos) && materia.creditos > 0
    ? materia.creditos
    : null;
}

// Cuenta los créditos de la asignatura que realmente se inscribe.
// Si se usa equivalencia, corresponde a materiaHorario, no a la materia base.
function creditosInscritos(inscripcion) {
  return creditosDe(inscripcion?.materiaHorario || inscripcion?.materia);
}

function totalCreditos(excluirCodigo = null) {
  let total = 0;
  for (const [codigo, seleccion] of ELEGIDAS) {
    if (codigo === excluirCodigo) continue;

    const materia = DATOS.materias.find(m => m.codigo === codigo);
    if (!materia) continue;

    const inscripcion = crearInscripcionDesdeSeleccion(materia, seleccion);
    total += creditosInscritos(inscripcion) ?? creditosDe(materia) ?? 0;
  }
  return total;
}

let ARCHIVO_MATERIAS = '';
let CLAVE_HORARIO = '';
let PROGRAMA_ACTUAL = null;
let FACULTAD_ACTUAL = null;
let MANIFIESTO = null;

let DATOS = null;
let LUGARES = {};
let CATALOGOS_EQUIVALENCIA = [];
let ELEGIDAS = new Map();
const EQUIVALENCIAS_ABIERTAS = new Set();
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
  return (grupo.subgrupos || []).filter(subgrupo => subgrupo.existeEnPractica !== false);
}

function crearInscripcion(materiaBase, grupo, subgrupo, materiaHorario = materiaBase, equivalencia = null) {
  return new Inscripcion(materiaBase, grupo, subgrupo, LUGARES, materiaHorario, equivalencia);
}

function equivalenciasDisponibles(materia) {
  const creditosBase = creditosDe(materia);
  if (creditosBase === null) return [];

  // Cada asignatura declara unilateralmente los códigos externos que acepta.
  // No se presupone reciprocidad: la materia del otro programa debe declarar
  // su propio código si también permite la equivalencia en sentido contrario.
  const codigosPermitidos = new Set(
    (materia.equivalencias || []).map(codigo => String(codigo))
  );
  if (!codigosPermitidos.size) return [];

  const resultado = [];
  for (const catalogo of CATALOGOS_EQUIVALENCIA) {
    if (!catalogo.datos) continue;

    for (const materiaEquivalente of catalogo.datos.materias || []) {
      if (!codigosPermitidos.has(String(materiaEquivalente.codigo))) continue;

      // Una materia externa puede tener los mismos créditos o más, nunca menos.
      const creditosEquivalente = creditosDe(materiaEquivalente);
      if (creditosEquivalente === null || creditosEquivalente < creditosBase) continue;

      resultado.push({
        catalogo,
        materia: materiaEquivalente,
        metadata: {
          catalogo: catalogo.id,
          codigo: materiaEquivalente.codigo,
          programa: catalogo.programa
        }
      });
    }
  }
  return resultado;
}

function resolverEquivalencia(materiaBase, referencia) {
  return equivalenciasDisponibles(materiaBase).find(eq =>
    eq.catalogo.id === referencia.catalogo &&
    eq.materia.codigo === referencia.codigo
  ) || null;
}

function crearInscripcionDesdeSeleccion(materia, seleccion) {
  if (!seleccion) return null;

  if (seleccion.modo === 'equivalencia' && seleccion.equivalencia) {
    const equivalencia = resolverEquivalencia(materia, seleccion.equivalencia);
    if (!equivalencia) return null;

    const grupo = equivalencia.materia.grupos.find(g =>
      g.numero === seleccion.equivalencia.grupo
    );
    if (!grupo || grupo.estado === 'no_se_activara') return null;

    const subgrupo = subgruposValidos(grupo).find(s =>
      s.numero === seleccion.equivalencia.sub
    ) || null;

    return crearInscripcion(
      materia,
      grupo,
      subgrupo,
      equivalencia.materia,
      equivalencia.metadata
    );
  }

  const grupo = materia.grupos.find(g => g.numero === seleccion.grupo);
  if (!grupo || grupo.estado === 'no_se_activara') return null;

  const subgrupo = subgruposValidos(grupo).find(s => s.numero === seleccion.sub) || null;
  return crearInscripcion(materia, grupo, subgrupo);
}

function buscarCruce(inscripcionCandidata, codigoExcluir) {
  for (const [codigo, seleccion] of ELEGIDAS) {
    if (codigo === codigoExcluir) continue;

    const materiaExistente = DATOS.materias.find(m => m.codigo === codigo);
    if (!materiaExistente) continue;

    const inscripcionExistente = crearInscripcionDesdeSeleccion(materiaExistente, seleccion);
    if (!inscripcionExistente) continue;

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

// Busca una combinación de grupo y laboratorio compatible con el horario actual.
// materiaBase conserva la asignatura del programa seleccionado; los créditos se toman de materiaHorario.
function buscarCombinacionCompatible(
  materiaHorario,
  numeroGrupo = null,
  materiaBase = materiaHorario,
  metadataEquivalencia = null
) {
  for (const grupo of materiaHorario.grupos || []) {
    if (numeroGrupo !== null && grupo.numero !== numeroGrupo) continue;
    if (grupo.estado === 'no_se_activara') continue;

    const subgrupos = subgruposValidos(grupo);
    const opciones = subgrupos.length ? subgrupos : [null];

    for (const subgrupo of opciones) {
      const candidata = crearInscripcion(
        materiaBase,
        grupo,
        subgrupo,
        materiaHorario,
        metadataEquivalencia
      );
      if (!buscarCruce(candidata, materiaBase.codigo)) {
        return { grupo, subgrupo };
      }
    }
  }
  return null;
}

function primeraEquivalenciaCompatible(materia) {
  for (const equivalencia of equivalenciasDisponibles(materia)) {
    const creditosEquivalencia = creditosDe(equivalencia.materia);
    if (creditosEquivalencia === null ||
        totalCreditos() + creditosEquivalencia > MAX_CREDITOS_ABSOLUTO) {
      continue;
    }

    const combinacion = buscarCombinacionCompatible(
      equivalencia.materia,
      null,
      materia,
      equivalencia.metadata
    );
    if (combinacion) return { equivalencia, combinacion };
  }
  return null;
}

function menorCreditoCompatible(materia) {
  let menor = null;

  if (buscarCombinacionCompatible(materia) !== null) {
    menor = creditosDe(materia);
  }

  for (const equivalencia of equivalenciasDisponibles(materia)) {
    const creditosEquivalencia = creditosDe(equivalencia.materia);
    if (creditosEquivalencia === null) continue;

    if (buscarCombinacionCompatible(
      equivalencia.materia,
      null,
      materia,
      equivalencia.metadata
    ) === null) {
      continue;
    }

    if (menor === null || creditosEquivalencia < menor) {
      menor = creditosEquivalencia;
    }
  }

  return menor;
}

function puedeSeleccionar(materia) {
  if (motivoBloqueo(materia.codigo)) return false;

  const combinacionNormal = buscarCombinacionCompatible(materia);
  if (combinacionNormal) {
    const creditos = creditosDe(materia);
    return creditos === null ||
      totalCreditos() + creditos <= MAX_CREDITOS_ABSOLUTO;
  }

  return primeraEquivalenciaCompatible(materia) !== null;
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
    if (combinacion) {
      ELEGIDAS.set(codigo, {
        modo: 'normal',
        grupo: combinacion.grupo.numero,
        sub: combinacion.subgrupo ? combinacion.subgrupo.numero : null
      });
    } else {
      const primeraEquivalencia = primeraEquivalenciaCompatible(materia);
      if (!primeraEquivalencia) {
        refrescar();
        return;
      }
      ELEGIDAS.set(codigo, {
        modo: 'equivalencia',
        grupo: null,
        sub: null,
        equivalencia: {
          catalogo: primeraEquivalencia.equivalencia.catalogo.id,
          codigo: primeraEquivalencia.equivalencia.materia.codigo,
          grupo: primeraEquivalencia.combinacion.grupo.numero,
          sub: primeraEquivalencia.combinacion.subgrupo
            ? primeraEquivalencia.combinacion.subgrupo.numero
            : null
        }
      });
    }
  }
  refrescar();
}

function refrescar() {
  horario.limpiar();
  for (const [codigo, seleccion] of ELEGIDAS) {
    const materia = DATOS.materias.find(m => m.codigo === codigo);
    if (!materia) continue;
    const inscripcion = crearInscripcionDesdeSeleccion(materia, seleccion);
    if (inscripcion) horario.agregar(inscripcion);
  }

  try {
    localStorage.setItem(CLAVE_HORARIO, JSON.stringify([...ELEGIDAS]));
  } catch (e) {}

  dibujarLista();
  dibujarGrilla();
  dibujarResumen();
}

// ---------- Lista de materias ----------
function cambiarGrupo(codigo, materiaBase, materiaHorario, numeroGrupo, modo, equivalencia) {
  const combinacion = buscarCombinacionCompatible(
    materiaHorario,
    numeroGrupo,
    materiaBase,
    equivalencia ? equivalencia.metadata : null
  );
  if (!combinacion) {
    refrescar();
    return;
  }

  const seleccion = ELEGIDAS.get(codigo);
  if (modo === 'equivalencia') {
    seleccion.modo = 'equivalencia';
    seleccion.equivalencia = {
      catalogo: equivalencia.catalogo.id,
      codigo: equivalencia.materia.codigo,
      grupo: combinacion.grupo.numero,
      sub: combinacion.subgrupo ? combinacion.subgrupo.numero : null
    };
  } else {
    seleccion.modo = 'normal';
    seleccion.grupo = combinacion.grupo.numero;
    seleccion.sub = combinacion.subgrupo ? combinacion.subgrupo.numero : null;
  }
  ELEGIDAS.set(codigo, seleccion);
  refrescar();
}

function cambiarSubgrupo(codigo, materiaBase, materiaHorario, grupo, subgrupo, modo, equivalencia) {
  const candidata = crearInscripcion(
    materiaBase,
    grupo,
    subgrupo,
    materiaHorario,
    equivalencia ? equivalencia.metadata : null
  );
  if (buscarCruce(candidata, codigo)) {
    refrescar();
    return;
  }

  const seleccion = ELEGIDAS.get(codigo);
  if (modo === 'equivalencia') {
    seleccion.equivalencia.sub = subgrupo.numero;
  } else {
    seleccion.sub = subgrupo.numero;
  }
  ELEGIDAS.set(codigo, seleccion);
  refrescar();
}

function agregarSelectoresGrupo(caja, materiaBase, materiaHorario, seleccion, modo, equivalencia = null) {
  const fila = el('div', 'selectores');
  const selectorGrupo = el('select');
  const grupoSeleccionado = modo === 'equivalencia'
    ? seleccion.equivalencia.grupo
    : seleccion.grupo;

  for (const grupo of materiaHorario.grupos || []) {
    const opcion = el('option', null, 'Grupo ' + grupo.numero);
    opcion.value = grupo.numero;
    opcion.disabled = grupo.estado === 'no_se_activara' ||
      buscarCombinacionCompatible(
        materiaHorario,
        grupo.numero,
        materiaBase,
        equivalencia ? equivalencia.metadata : null
      ) === null;
    selectorGrupo.appendChild(opcion);
  }

  selectorGrupo.value = grupoSeleccionado;
  selectorGrupo.addEventListener('change', () => {
    cambiarGrupo(
      materiaBase.codigo,
      materiaBase,
      materiaHorario,
      Number(selectorGrupo.value),
      modo,
      equivalencia
    );
  });
  fila.appendChild(selectorGrupo);

  const grupoActual = (materiaHorario.grupos || []).find(g => g.numero === grupoSeleccionado);
  if (!grupoActual) {
    caja.appendChild(fila);
    return;
  }

  const subgrupos = subgruposValidos(grupoActual);
  if (subgrupos.length) {
    const selectorSubgrupo = el('select');
    for (const subgrupo of subgrupos) {
      const opcion = el('option', null, 'Lab.' + subgrupo.numero);
      opcion.value = subgrupo.numero;
      const candidata = crearInscripcion(
        materiaBase,
        grupoActual,
        subgrupo,
        materiaHorario,
        equivalencia ? equivalencia.metadata : null
      );
      opcion.disabled = Boolean(buscarCruce(candidata, materiaBase.codigo));
      selectorSubgrupo.appendChild(opcion);
    }

    const subSeleccionado = modo === 'equivalencia'
      ? seleccion.equivalencia.sub
      : seleccion.sub;
    selectorSubgrupo.value = subSeleccionado;
    selectorSubgrupo.addEventListener('change', () => {
      const subgrupo = subgrupos.find(s => s.numero === Number(selectorSubgrupo.value));
      if (!subgrupo) {
        refrescar();
        return;
      }
      cambiarSubgrupo(
        materiaBase.codigo,
        materiaBase,
        materiaHorario,
        grupoActual,
        subgrupo,
        modo,
        equivalencia
      );
    });
    fila.appendChild(selectorSubgrupo);
  }

  caja.appendChild(fila);
  if (grupoActual.estado !== 'abierto' || grupoActual.notas) {
    caja.appendChild(el('div', 'aviso-grupo', '⚠ ' + (grupoActual.notas || 'Grupo reservado.')));
  }
}

function activarEquivalencia(codigo, materia, equivalencia) {
  const creditosEquivalencia = creditosDe(equivalencia.materia);
  if (creditosEquivalencia === null ||
      totalCreditos(codigo) + creditosEquivalencia > MAX_CREDITOS_ABSOLUTO) {
    refrescar();
    return;
  }

  const combinacion = buscarCombinacionCompatible(
    equivalencia.materia,
    null,
    materia,
    equivalencia.metadata
  );
  if (!combinacion) {
    refrescar();
    return;
  }

  const seleccion = ELEGIDAS.get(codigo);
  seleccion.modo = 'equivalencia';
  seleccion.equivalencia = {
    catalogo: equivalencia.catalogo.id,
    codigo: equivalencia.materia.codigo,
    grupo: combinacion.grupo.numero,
    sub: combinacion.subgrupo ? combinacion.subgrupo.numero : null
  };
  ELEGIDAS.set(codigo, seleccion);
  EQUIVALENCIAS_ABIERTAS.delete(codigo);
  refrescar();
}

function agregarSelectorCarrera(caja, materia, seleccion, equivalencias, placeholder = false) {
  const contenedor = el('div', 'panel-equivalencia');
  contenedor.appendChild(el('label', 'etiqueta-equivalencia', 'Carrera equivalente'));

  const selector = el('select');
  if (placeholder) {
    const opcionInicial = el('option', null, 'Selecciona una carrera...');
    opcionInicial.value = '';
    selector.appendChild(opcionInicial);
  }

  for (const equivalencia of equivalencias) {
    const opcion = el('option', null, equivalencia.catalogo.programa);
    opcion.value = equivalencia.catalogo.id + '|' + equivalencia.materia.codigo;

    const referenciaSeleccionada = seleccion.equivalencia;
    const esSeleccionActual = referenciaSeleccionada &&
      referenciaSeleccionada.catalogo === equivalencia.catalogo.id &&
      referenciaSeleccionada.codigo === equivalencia.materia.codigo;
    if (esSeleccionActual) opcion.selected = true;

    const existeCombinacion = buscarCombinacionCompatible(
      equivalencia.materia,
      null,
      materia,
      equivalencia.metadata
    ) !== null;
    const creditosEquivalencia = creditosDe(equivalencia.materia);
    const superaLimite = creditosEquivalencia === null ||
      totalCreditos(materia.codigo) + creditosEquivalencia > MAX_CREDITOS_ABSOLUTO;
    opcion.disabled = !esSeleccionActual && (!existeCombinacion || superaLimite);
    selector.appendChild(opcion);
  }

  if (!placeholder && seleccion.equivalencia) {
    selector.value = seleccion.equivalencia.catalogo + '|' + seleccion.equivalencia.codigo;
  }

  selector.addEventListener('change', () => {
    const equivalencia = equivalencias.find(eq =>
      eq.catalogo.id + '|' + eq.materia.codigo === selector.value
    );
    if (equivalencia) activarEquivalencia(materia.codigo, materia, equivalencia);
  });

  contenedor.appendChild(selector);
  caja.appendChild(contenedor);
}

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
      const creditosBase = creditosDe(materia);
      const seleccion = ELEGIDAS.get(materia.codigo);
      const inscripcionSeleccionada = seleccion
        ? crearInscripcionDesdeSeleccion(materia, seleccion)
        : null;
      const materiaInscrita = inscripcionSeleccionada?.materiaHorario || materia;
      const creditosMateria = checkbox.checked
        ? creditosDe(materiaInscrita)
        : creditosBase;
      const sinCreditos = creditosMateria === null;
      const creditosMinimosCompatibles = !checkbox.checked
        ? menorCreditoCompatible(materia)
        : null;
      const superaLimite = !checkbox.checked && creditosMinimosCompatibles !== null &&
        creditosActuales + creditosMinimosCompatibles > MAX_CREDITOS_ABSOLUTO;
      const sinGrupoCompatible = !checkbox.checked &&
        !bloqueo && !superaLimite &&
        buscarCombinacionCompatible(materia) === null &&
        primeraEquivalenciaCompatible(materia) === null;

      if (!checkbox.checked && (bloqueo || superaLimite || sinGrupoCompatible)) {
        checkbox.disabled = true;
        caja.classList.add('bloqueada');
      }
      if (sinCreditos) checkbox.title = 'Créditos por confirmar. Se puede agregar al horario, pero no se incluye en el total.';
      else if (superaLimite) checkbox.title = 'Superaría el máximo de 20 créditos.';
      else if (sinGrupoCompatible) checkbox.title = 'Todos los grupos disponibles tienen cruces de horario.';

      checkbox.addEventListener('change', () => elegir(materia.codigo, checkbox.checked));
      const textoCreditos = sinCreditos
        ? 'créditos por confirmar'
        : creditosMateria + (creditosMateria === 1 ? ' crédito' : ' créditos') +
          (checkbox.checked && seleccion?.modo === 'equivalencia' ? ' (por equivalencia)' : '');
      etiqueta.append(checkbox, document.createTextNode(' ' + materia.nombre + ' · ' + textoCreditos));
      caja.appendChild(etiqueta);

      if (bloqueo) caja.appendChild(el('div', 'nota', '🔒 ' + bloqueo));

      if (seleccion) {
        if (seleccion.modo === 'equivalencia' && seleccion.equivalencia) {
          const equivalencias = equivalenciasDisponibles(materia);
          const equivalenciaActual = resolverEquivalencia(materia, seleccion.equivalencia);

          if (equivalenciaActual) {
            agregarSelectorCarrera(caja, materia, seleccion, equivalencias, false);
            agregarSelectoresGrupo(
              caja,
              materia,
              equivalenciaActual.materia,
              seleccion,
              'equivalencia',
              equivalenciaActual
            );

            const volver = el('button', 'boton-equivalencia', 'Volver a grupo de ' + DATOS.programa);
            volver.type = 'button';
            volver.addEventListener('click', () => {
              const actual = ELEGIDAS.get(materia.codigo);
              actual.modo = 'normal';
              ELEGIDAS.set(materia.codigo, actual);
              refrescar();
            });
            caja.appendChild(volver);
          }
        } else {
          agregarSelectoresGrupo(caja, materia, materia, seleccion, 'normal');

          const equivalencias = equivalenciasDisponibles(materia);
          if (equivalencias.length) {
            const panelAbierto = EQUIVALENCIAS_ABIERTAS.has(materia.codigo);
            const boton = el(
              'button',
              'boton-equivalencia',
              panelAbierto ? 'Cerrar equivalencias' : 'Equivalencia'
            );
            boton.type = 'button';
            boton.addEventListener('click', () => {
              if (EQUIVALENCIAS_ABIERTAS.has(materia.codigo)) {
                EQUIVALENCIAS_ABIERTAS.delete(materia.codigo);
              } else {
                EQUIVALENCIAS_ABIERTAS.add(materia.codigo);
              }
              refrescar();
            });
            caja.appendChild(boton);

            if (panelAbierto) {
              agregarSelectorCarrera(caja, materia, seleccion, equivalencias, true);
            }
          }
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
        if (inscripcion.equivalencia) {
          elemento.appendChild(el('div', null, 'Equiv. · ' + inscripcion.equivalencia.programa));
        }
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
  const materiasSinCreditos = horario.inscripciones.filter(
    inscripcion => creditosInscritos(inscripcion) === null
  ).length;
  resumen.appendChild(el(
    'h3',
    'creditos-resumen',
    'Créditos confirmados: ' + creditos + ' / ' +
      (creditos > MAX_CREDITOS_GENERAL ? MAX_CREDITOS_ABSOLUTO : MAX_CREDITOS_GENERAL)
  ));

  if (materiasSinCreditos) {
    resumen.appendChild(el(
      'div',
      'aviso-creditos',
      materiasSinCreditos + ' materia(s) seleccionada(s) tienen créditos por confirmar. ' +
        'No se incluyen en el total, por lo que el límite de 18/20 créditos no puede verificarse todavía.'
    ));
  }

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
  ['Materia', 'Créditos inscritos', 'Grupo', 'Descripción', 'Equivalencia', 'Salones'].forEach(titulo => {
    encabezado.appendChild(el('th', null, titulo));
  });
  tabla.appendChild(encabezado);

  for (const inscripcion of horario.inscripciones) {
    const fila = el('tr');
    fila.appendChild(el('td', null, inscripcion.materia.nombre));
    fila.appendChild(el('td', null, creditosInscritos(inscripcion) ?? 'Por confirmar'));
    fila.appendChild(el(
      'td',
      null,
      'G.' + inscripcion.grupo.numero +
        (inscripcion.subgrupo ? ' Lab.' + inscripcion.subgrupo.numero : '')
    ));
    fila.appendChild(el('td', null, inscripcion.grupo.descripcion || '-'));
    fila.appendChild(el(
      'td',
      null,
      inscripcion.equivalencia
        ? inscripcion.equivalencia.programa + ' · ' + inscripcion.equivalencia.codigo
        : '-'
    ));
    const salones = [...new Set(inscripcion.bloques.map(b =>
      (b.tipo === 'LABORATORIO' ? 'Lab: ' : 'Teoría: ') + b.salonMostrado()
    ))];
    fila.appendChild(el('td', null, salones.join(' · ')));
    tabla.appendChild(fila);
  }
  resumen.appendChild(tabla);
}

// Cada programa conserva su horario. Migra las claves antiguas una sola vez.
function claveHorarioPrograma(programa) {
  const claveNueva = 'horario_unillanos_programa_' + programa.id;
  const clavesAntiguas = {
    ingenieria_sistemas: 'horario_unillanos',
    ingenieria_procesos: 'horario_unillanos_materias_procesos_json'
  };

  try {
    const claveAntigua = clavesAntiguas[programa.id];
    if (!localStorage.getItem(claveNueva) && claveAntigua) {
      const guardadoAntiguo = localStorage.getItem(claveAntigua);
      if (guardadoAntiguo) localStorage.setItem(claveNueva, guardadoAntiguo);
    }
  } catch (e) {}

  return claveNueva;
}

// ---------- Carga de materias y catálogos de equivalencias ----------
async function cargarAplicacion(programa, facultad) {
  PROGRAMA_ACTUAL = programa;
  FACULTAD_ACTUAL = facultad;
  ARCHIVO_MATERIAS = programa.archivo;
  CLAVE_HORARIO = claveHorarioPrograma(programa);

  // Cada programa mantiene su propia selección, incluso al cambiar de carrera.
  DATOS = null;
  CATALOGOS_EQUIVALENCIA = [];
  ELEGIDAS = new Map();
  EQUIVALENCIAS_ABIERTAS.clear();
  horario.limpiar();

  const respuesta = await fetch(ARCHIVO_MATERIAS);
  if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
  const datos = await respuesta.json();
  completarDatos(datos);
  DATOS = datos;

  const erroresCatalogos = [];
  const otrosProgramas = (MANIFIESTO.facultades || []).flatMap(facultad =>
    (facultad.programas || [])
      .filter(programaExterno => programaExterno.id !== programa.id)
      .map(programaExterno => ({
        id: programaExterno.id,
        programa: programaExterno.nombre,
        archivo: programaExterno.archivo
      }))
  );

  CATALOGOS_EQUIVALENCIA = await Promise.all(
    otrosProgramas.map(async catalogo => {
      try {
        const respuestaCatalogo = await fetch(catalogo.archivo);
        if (!respuestaCatalogo.ok) throw new Error('HTTP ' + respuestaCatalogo.status);
        const datosCatalogo = await respuestaCatalogo.json();
        completarDatos(datosCatalogo);
        return { ...catalogo, datos: datosCatalogo };
      } catch (error) {
        erroresCatalogos.push(catalogo.programa + ': ' + error.message);
        return { ...catalogo, datos: null };
      }
    })
  );

  const lugares = [...(datos.lugares || [])];
  for (const catalogo of CATALOGOS_EQUIVALENCIA) {
    if (catalogo.datos) lugares.push(...(catalogo.datos.lugares || []));
  }
  LUGARES = Object.fromEntries(lugares.map(lugar => [lugar.id, lugar.nombre]));

  document.getElementById('programaActivo').textContent = programa.nombre;
  document.getElementById('meta').textContent =
    facultad.nombre + ' · ' + datos.periodo + ' · actualizado ' + datos.ultimaActualizacion;
  document.getElementById('aviso').textContent = datos.aviso +
    (erroresCatalogos.length
      ? ' No se cargaron algunos catálogos de equivalencias: ' + erroresCatalogos.join('; ')
      : '');

  try {
    const guardadas = JSON.parse(localStorage.getItem(CLAVE_HORARIO) || '[]');

    for (const [codigo, seleccion] of guardadas) {
      const materia = datos.materias.find(m => m.codigo === codigo);
      if (!materia || motivoBloqueo(codigo)) continue;

      const candidata = crearInscripcionDesdeSeleccion(materia, seleccion);
      if (!candidata || buscarCruce(candidata, codigo)) continue;

      const creditosMateriaInscrita = creditosInscritos(candidata);
      if (creditosMateriaInscrita !== null &&
          totalCreditos() + creditosMateriaInscrita > MAX_CREDITOS_ABSOLUTO) {
        continue;
      }

      ELEGIDAS.set(codigo, seleccion);
    }
  } catch (e) {}

  refrescar();
}

// ---------- Selector inicial de facultad y programa ----------
const selectorFacultad = document.getElementById('facultad');
const selectorPrograma = document.getElementById('programa');
const botonContinuar = document.getElementById('continuar');
const estadoSelector = document.getElementById('estadoSelector');

function programasDeFacultad(idFacultad) {
  const facultad = (MANIFIESTO?.facultades || []).find(item => item.id === idFacultad);
  return facultad ? facultad.programas || [] : [];
}

function actualizarProgramas(idProgramaInicial = '') {
  const programas = programasDeFacultad(selectorFacultad.value);
  selectorPrograma.textContent = '';
  selectorPrograma.appendChild(el('option', null,
    programas.length ? 'Selecciona un programa...' : 'No hay programas disponibles'
  ));
  selectorPrograma.options[0].value = '';
  selectorPrograma.disabled = programas.length === 0;

  for (const programa of programas) {
    const opcion = el('option', null, programa.nombre);
    opcion.value = programa.id;
    selectorPrograma.appendChild(opcion);
  }

  if (idProgramaInicial && programas.some(programa => programa.id === idProgramaInicial)) {
    selectorPrograma.value = idProgramaInicial;
  }
  botonContinuar.disabled = !selectorFacultad.value || !selectorPrograma.value;
}

async function cargarManifiesto() {
  const respuesta = await fetch('programas.json');
  if (!respuesta.ok) throw new Error('No se pudo cargar programas.json (HTTP ' + respuesta.status + ').');
  MANIFIESTO = await respuesta.json();

  selectorFacultad.textContent = '';
  selectorFacultad.appendChild(el('option', null, 'Selecciona una facultad...'));
  selectorFacultad.options[0].value = '';

  for (const facultad of MANIFIESTO.facultades || []) {
    const opcion = el('option', null, facultad.nombre);
    opcion.value = facultad.id;
    selectorFacultad.appendChild(opcion);
  }

  const parametros = new URLSearchParams(window.location.search);
  const programaInicial = parametros.get('programa') || '';
  if (programaInicial) {
    const facultadInicial = (MANIFIESTO.facultades || []).find(facultad =>
      (facultad.programas || []).some(programa => programa.id === programaInicial)
    );
    if (facultadInicial) {
      selectorFacultad.value = facultadInicial.id;
      actualizarProgramas(programaInicial);
    }
  }
  estadoSelector.textContent = '';
}

selectorFacultad.addEventListener('change', () => {
  actualizarProgramas();
  estadoSelector.textContent = '';
});

selectorPrograma.addEventListener('change', () => {
  botonContinuar.disabled = !selectorFacultad.value || !selectorPrograma.value;
  estadoSelector.textContent = '';
});

botonContinuar.addEventListener('click', async () => {
  const facultad = (MANIFIESTO.facultades || []).find(item => item.id === selectorFacultad.value);
  const programa = programasDeFacultad(selectorFacultad.value)
    .find(item => item.id === selectorPrograma.value);
  if (!facultad || !programa) {
    estadoSelector.textContent = 'Selecciona una facultad y un programa.';
    return;
  }

  botonContinuar.disabled = true;
  botonContinuar.textContent = 'Cargando...';
  estadoSelector.textContent = '';
  try {
    await cargarAplicacion(programa, facultad);
    document.getElementById('selectorProgramaPanel').hidden = true;
    document.getElementById('aplicacion').hidden = false;
  } catch (error) {
    estadoSelector.textContent = 'No se pudo cargar el programa: ' + error.message;
  } finally {
    botonContinuar.textContent = 'Continuar';
    botonContinuar.disabled = !selectorFacultad.value || !selectorPrograma.value;
  }
});

document.getElementById('cambiarPrograma').addEventListener('click', () => {
  document.getElementById('aplicacion').hidden = true;
  document.getElementById('selectorProgramaPanel').hidden = false;
  estadoSelector.textContent = '';
});

document.getElementById('limpiar').addEventListener('click', () => {
  if (!DATOS) return;
  ELEGIDAS.clear();
  refrescar();
});

cargarManifiesto().catch(error => {
  selectorFacultad.textContent = '';
  selectorFacultad.appendChild(el('option', null, 'No se pudo cargar la lista'));
  selectorFacultad.disabled = true;
  selectorPrograma.disabled = true;
  estadoSelector.textContent = error.message;
});
