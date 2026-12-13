// ---------- Clases con lógica (los datos viven en materias.json) ----------
const DIAS = ['LUNES', 'MARTES', 'MIERCOLES', 'JUEVES', 'VIERNES', 'SABADO'];
const DIA_CORTO = { LUNES: 'Lun', MARTES: 'Mar', MIERCOLES: 'Mié', JUEVES: 'Jue', VIERNES: 'Vie', SABADO: 'Sáb' };

class Bloque {
  constructor(datos, lugares) {
    Object.assign(this, datos);          // dia, horaInicio, horaFin, tipo, salonSiau, idLugarReal, ...
    this._lugares = lugares;
  }
  choca(otro) {                          // la ÚNICA regla de choque
    return this.dia === otro.dia && this.horaInicio < otro.horaFin && otro.horaInicio < this.horaFin;
  }
  salonMostrado() {
    if (this.idLugarReal && this._lugares[this.idLugarReal]) return this._lugares[this.idLugarReal];
    return this.salonSiau && this.salonSiau !== '-' ? this.salonSiau + ' (SIAU)' : 'Salón por confirmar';
  }
}

class Inscripcion {                      // materia + grupo + subgrupo elegidos
  constructor(materia, grupo, subgrupo, lugares) {
    this.materia = materia; this.grupo = grupo; this.subgrupo = subgrupo;
    this.bloques = [
      ...grupo.bloquesTeoria.map(b => new Bloque(b, lugares)),
      ...(subgrupo ? subgrupo.bloques.map(b => new Bloque(b, lugares)) : [])
    ];
  }
}

class HorarioArmado {
  constructor() { this.inscripciones = []; }
  limpiar() { this.inscripciones = []; }
  agregar(insc) { this.inscripciones.push(insc); }
  conflictos() {                         // lista de pares {a, b, bloqueA, bloqueB}
    const out = [];
    const ins = this.inscripciones;
    for (let i = 0; i < ins.length; i++) for (let j = i + 1; j < ins.length; j++)
      for (const x of ins[i].bloques) for (const y of ins[j].bloques)
        if (x.choca(y)) out.push({ a: ins[i], b: ins[j], x, y });
    return out;
  }
  todosLosBloques() { return this.inscripciones.flatMap(i => i.bloques); }
  diasEnCampus() { return new Set(this.todosLosBloques().map(b => b.dia)).size; }
  horaMasTemprana() { const t = this.todosLosBloques(); return t.length ? Math.min(...t.map(b => b.horaInicio)) : null; }
  horaMasTardia() { const t = this.todosLosBloques(); return t.length ? Math.max(...t.map(b => b.horaFin)) : null; }
}

// ---------- Utilidades ----------
const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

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
  for (const lugar of datos.lugares) lugar.edificio ??= '';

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
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const INI = 6 * 60, FIN = 20 * 60, PX_H = 44;
const MAX_CREDITOS_GENERAL = 18, MAX_CREDITOS_ABSOLUTO = 20;

function creditosDe(materia) {
  return Number.isInteger(materia.creditos) && materia.creditos > 0 ? materia.creditos : null;
}

function totalCreditos() {
  let total = 0;
  for (const codigo of ELEGIDAS.keys()) {
    const materia = DATOS.materias.find(m => m.codigo === codigo);
    if (materia) total += creditosDe(materia) || 0;
  }
  return total;
}

let DATOS = null, LUGARES = {}, ELEGIDAS = new Map();   // codigo -> {grupo, sub}
const horario = new HorarioArmado();

// ¿'codigo' depende (directa o indirectamente) de 'objetivo'?
function dependeDe(codigo, objetivo, visto = new Set()) {
  if (visto.has(codigo)) return false; visto.add(codigo);
  const m = DATOS.materias.find(x => x.codigo === codigo);
  if (!m) return false;
  return (m.prerrequisitos || []).some(p => p === objetivo || dependeDe(p, objetivo, visto));
}
// Si no se puede marcar 'codigo' junto a lo ya elegido, devuelve el motivo; si sí se puede, ''
function motivoBloqueo(codigo) {
  for (const otra of ELEGIDAS.keys()) {
    if (otra === codigo) continue;
    const nom = DATOS.materias.find(x => x.codigo === otra).nombre;
    if (dependeDe(codigo, otra)) return 'Requiere ' + nom + ' (no se pueden a la vez)';
    if (dependeDe(otra, codigo)) return 'Es prerrequisito de ' + nom + ' (no se pueden a la vez)';
  }
  return '';
}

function subgruposValidos(g) { return g.subgrupos.filter(s => s.existeEnPractica); }

function elegir(codigo, on) {
  if (!on) { ELEGIDAS.delete(codigo); }
  else {
    const m = DATOS.materias.find(x => x.codigo === codigo);
    if (!m || creditosDe(m) === null || totalCreditos() + creditosDe(m) > MAX_CREDITOS_ABSOLUTO) {
      refrescar();
      return;
    }
    const g = m.grupos[0], subs = subgruposValidos(g);
    ELEGIDAS.set(codigo, { grupo: g.numero, sub: subs.length ? subs[0].numero : null });
  }
  refrescar();
}

function refrescar() {
  horario.limpiar();
  for (const [codigo, sel] of ELEGIDAS) {
    const m = DATOS.materias.find(x => x.codigo === codigo);
    const g = m.grupos.find(x => x.numero === sel.grupo);
    const s = g.subgrupos.find(x => x.numero === sel.sub) || null;
    horario.agregar(new Inscripcion(m, g, s, LUGARES));
  }
  try { localStorage.setItem('horario_unillanos', JSON.stringify([...ELEGIDAS])); } catch (e) {}
  dibujarLista(); dibujarGrilla(); dibujarResumen();
}

// ---------- Lista de materias (se genera sola desde el JSON) ----------
function dibujarLista() {
  const cont = document.getElementById('lista'); 
  const abiertos = new Set([...cont.querySelectorAll('details[open]')].map(d => d.dataset.sem));
  cont.textContent = '';
  const semestres = [...new Set(DATOS.materias.map(m => m.semestre))].sort((a, b) => a - b);
  const creditosActuales = totalCreditos();
  for (const sem of semestres) {
    const det = el('details'); det.dataset.sem = sem;
    if (abiertos.has(String(sem)) || (abiertos.size === 0 && sem === 1)) det.open = true;
    const nSel = DATOS.materias.filter(m => m.semestre === sem && ELEGIDAS.has(m.codigo)).length;
    det.appendChild(el('summary', null, 'Semestre ' + sem + (nSel ? ' · ' + nSel + ' elegida(s)' : '')));
    for (const m of DATOS.materias.filter(x => x.semestre === sem)) {
      const caja = el('div', 'materia');
      const lab = el('label', 'titulo');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = ELEGIDAS.has(m.codigo);
      const bloqueo = cb.checked ? '' : motivoBloqueo(m.codigo);
      const creditosMateria = creditosDe(m);
      const sinCreditos = creditosMateria === null;
      const superaLimite = !cb.checked && !sinCreditos && creditosActuales + creditosMateria > MAX_CREDITOS_ABSOLUTO;
      if (bloqueo || superaLimite || sinCreditos) { cb.disabled = true; caja.classList.add('bloqueada'); }
      cb.addEventListener('change', () => elegir(m.codigo, cb.checked));
      const textoCreditos = sinCreditos ? 'créditos sin definir' : creditosMateria + (creditosMateria === 1 ? ' crédito' : ' créditos');
      lab.append(cb, document.createTextNode(' ' + m.nombre + ' · ' + textoCreditos));
      caja.appendChild(lab);
      if (bloqueo) caja.appendChild(el('div', 'nota', '🔒 ' + bloqueo));
      if (superaLimite) caja.appendChild(el('div', 'nota', '⛔ Añadir esta materia superaría el máximo de 20 créditos.'));
      if (sinCreditos) caja.appendChild(el('div', 'nota', '⛔ No se puede seleccionar hasta registrar sus créditos.'));
      const sel = ELEGIDAS.get(m.codigo);
      if (sel) {
        const fila = el('div', 'selectores');
        const sg = el('select');
        for (const g of m.grupos) { const o = el('option', null, 'Grupo ' + g.numero); o.value = g.numero; sg.appendChild(o); }
        sg.value = sel.grupo;
        sg.addEventListener('change', () => {
          const g = m.grupos.find(x => x.numero === +sg.value), subs = subgruposValidos(g);
          ELEGIDAS.set(m.codigo, { grupo: g.numero, sub: subs.length ? subs[0].numero : null }); refrescar();
        });
        fila.appendChild(sg);
        const g = m.grupos.find(x => x.numero === sel.grupo), subs = subgruposValidos(g);
        if (subs.length) {
          const ss = el('select');
          for (const s of subs) { const o = el('option', null, 'Lab.' + s.numero); o.value = s.numero; ss.appendChild(o); }
          ss.value = sel.sub;
          ss.addEventListener('change', () => { sel.sub = +ss.value; refrescar(); });
          fila.appendChild(ss);
        }
        caja.appendChild(fila);
        if (g.estado !== 'abierto' || g.notas) caja.appendChild(el('div', 'aviso-grupo', '⚠ ' + (g.notas || 'Grupo reservado.')));
        if (m.notas) caja.appendChild(el('div', 'nota', m.notas));
      }
      det.appendChild(caja);
    }
    cont.appendChild(det);
  }
}

// ---------- Grilla semanal ----------
function color(codigo) {
  const i = DATOS.materias.findIndex(m => m.codigo === codigo);
  return 'hsl(' + ((i * 47) % 360) + ',55%,82%)';
}
function dibujarGrilla() {
  const cont = document.getElementById('grilla'); cont.textContent = '';
  const alto = (FIN - INI) / 60 * PX_H;
  const cab = el('div', 'fila-cab'); cab.appendChild(el('div', 'esq'));
  for (const d of DIAS) cab.appendChild(el('div', 'dia-cab', DIA_CORTO[d]));
  cont.appendChild(cab);
  const cuerpo = el('div', 'cuerpo'); cuerpo.style.height = alto + 'px';
  const horas = el('div', 'col-horas');
  for (let h = INI; h < FIN; h += 60) { const e = el('div', 'hora', hhmm(h)); e.style.height = PX_H + 'px'; horas.appendChild(e); }
  cuerpo.appendChild(horas);
  const choques = horario.conflictos(), enChoque = new Set();
  choques.forEach(c => { enChoque.add(c.x); enChoque.add(c.y); });
  for (const d of DIAS) {
    const col = el('div', 'col-dia');
    for (let h = INI; h < FIN; h += 60) { const l = el('div', 'linea'); l.style.top = ((h - INI) / 60 * PX_H) + 'px'; col.appendChild(l); }
    for (const insc of horario.inscripciones) for (const b of insc.bloques.filter(x => x.dia === d)) {
      const e = el('div', 'bloque' + (enChoque.has(b) ? ' choque' : ''));
      e.style.top = ((b.horaInicio - INI) / 60 * PX_H) + 'px';
      e.style.height = ((b.horaFin - b.horaInicio) / 60 * PX_H - 2) + 'px';
      e.style.background = color(insc.materia.codigo);
      e.appendChild(el('strong', null, insc.materia.nombre));
      e.appendChild(el('div', null, (b.tipo === 'LABORATORIO' ? 'Lab.' + insc.subgrupo.numero : 'Teoría') + ' · G.' + insc.grupo.numero));
      e.appendChild(el('div', null, hhmm(b.horaInicio) + '–' + hhmm(b.horaFin)));
      e.appendChild(el('div', null, b.salonMostrado()));
      col.appendChild(e);
    }
    cuerpo.appendChild(col);
  }
  cont.appendChild(cuerpo);
}

function dibujarResumen() {
  const r = document.getElementById('resumen'); r.textContent = '';
  const creditos = totalCreditos();
  r.appendChild(el('h3', 'creditos-resumen', 'Créditos inscritos: ' + creditos + ' / ' + (creditos > MAX_CREDITOS_GENERAL ? MAX_CREDITOS_ABSOLUTO : MAX_CREDITOS_GENERAL)));
  if (creditos > MAX_CREDITOS_GENERAL) {
    r.appendChild(el('div', 'aviso-creditos', '⚠ Este horario suma ' + creditos + ' créditos. Solo podrás inscribir estas materias tal cual si tu promedio ponderado acumulado de carrera es igual o superior a 4,0. La página no consulta ni verifica tu promedio.'));
  } else {
    r.appendChild(el('p', 'nota', 'El límite general es de 18 créditos. Con promedio ponderado acumulado de carrera igual o superior a 4,0, puedes inscribir hasta 20.'));
  }
  if (!horario.inscripciones.length) { r.appendChild(el('p', null, 'Elige materias en la lista de la izquierda.')); return; }
  const ch = horario.conflictos();
  if (ch.length) {
    r.appendChild(el('h3', 'mal', '⛔ Choques (' + ch.length + ')'));
    const ul = el('ul');
    for (const c of ch) ul.appendChild(el('li', null, c.a.materia.nombre + ' ↔ ' + c.b.materia.nombre + ' · ' + DIA_CORTO[c.x.dia] + ' ' + hhmm(Math.max(c.x.horaInicio, c.y.horaInicio)) + '–' + hhmm(Math.min(c.x.horaFin, c.y.horaFin))));
    r.appendChild(ul);
  } else r.appendChild(el('h3', 'bien', '✔ Sin choques'));
  const t = horario.horaMasTemprana(), f = horario.horaMasTardia();
  r.appendChild(el('p', null, 'Días en el campus: ' + horario.diasEnCampus() + ' · Entras desde: ' + hhmm(t) + ' · Sales hasta: ' + hhmm(f) + (f > 18 * 60 ? ' (después de la última ruta de las 18:00)' : '')));
  const tabla = el('table');
  const th = el('tr'); ['Materia', 'Créditos', 'Grupo', 'Salones'].forEach(x => th.appendChild(el('th', null, x))); tabla.appendChild(th);
  for (const i of horario.inscripciones) {
    const tr = el('tr');
    tr.appendChild(el('td', null, i.materia.nombre));
    tr.appendChild(el('td', null, String(i.materia.creditos)));
    tr.appendChild(el('td', null, 'G.' + i.grupo.numero + (i.subgrupo ? ' Lab.' + i.subgrupo.numero : '')));
    const salones = [...new Set(i.bloques.map(b => (b.tipo === 'LABORATORIO' ? 'Lab: ' : 'Teoría: ') + b.salonMostrado()))];
    tr.appendChild(el('td', null, salones.join(' · ')));
    tabla.appendChild(tr);
  }
  r.appendChild(tabla);
}

// ---------- Carga automática desde materias.json ----------
fetch('materias.json').then(r => r.json()).then(d => {
  completarDatos(d);
  DATOS = d; LUGARES = Object.fromEntries(d.lugares.map(l => [l.id, l.nombre]));
  document.getElementById('meta').textContent = d.programa + ' · ' + d.periodo + ' · actualizado ' + d.ultimaActualizacion;
  document.getElementById('aviso').textContent = d.aviso;
  try {
    const g = JSON.parse(localStorage.getItem('horario_unillanos') || '[]');
    let creditosRestaurados = 0;
    for (const [c, s] of g) {
      const m = d.materias.find(x => x.codigo === c);
      if (!m || !m.grupos.some(x => x.numero === s.grupo)) continue;
      const creditosMateria = creditosDe(m);
      if (creditosMateria === null || creditosRestaurados + creditosMateria > MAX_CREDITOS_ABSOLUTO || motivoBloqueo(c)) continue;
      ELEGIDAS.set(c, s);
      creditosRestaurados += creditosMateria;
    }
  } catch (e) {}
  refrescar();
}).catch(e => { document.getElementById('aviso').textContent = 'No se pudo cargar materias.json: ' + e; });
document.getElementById('limpiar').addEventListener('click', () => { ELEGIDAS.clear(); refrescar(); });
