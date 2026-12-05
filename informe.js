// Informe de participación por curso (docente del curso / admin).
// Datos: RPC informe_participacion (una fila por mes y alumno). Todo se pinta con textContent (sin innerHTML con datos).
// Exporta CSV (separador ;, apto Excel en español) e imprime / guarda como PDF con el diálogo del navegador.

let informeFilas = [];
let informeCurso = null;

function nodo(tag, props = {}, hijos = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'texto') e.textContent = v;
    else if (k === 'clase') e.className = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v);
  }
  for (const h of [].concat(hijos)) if (h != null) e.append(h);
  return e;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreMes = iso => { const [a, m] = String(iso).split('-'); return `${MESES[+m - 1]} ${a}`; };

function actualizarNavInforme() {
  const item = document.getElementById('nav-informe');
  if (item) item.classList.toggle('hidden', !(typeof cursosDocente === 'function' && cursosDocente().length));
}

function renderInforme() {
  return `
    <div class="page-header"><h1>Participación</h1><p class="u-s9 inf-sub">Resumen mensual por curso: quién escribió, devoluciones, intervenciones y entregas tarde.</p></div>
    <div class="u-s18 cv-nuevo inf-controles">
      <div class="cu-fila">
        <label for="inf-curso">Curso</label> <select class="u-s21" id="inf-curso"></select>
        <label for="inf-meses">Período</label>
        <select class="u-s21" id="inf-meses"><option value="3">Últimos 3 meses</option><option value="6" selected>Últimos 6 meses</option><option value="12">Últimos 12 meses</option></select>
        <button class="btn-primary" type="button" data-action="inf-ver">Ver</button>
        <button class="btn-outline" type="button" data-action="inf-csv">⬇️ CSV</button>
        <button class="btn-outline" type="button" data-action="inf-imprimir">🖨️ Imprimir / PDF</button>
      </div>
    </div>
    <div id="inf-cuerpo" aria-live="polite"><p class="u-s9">Cargando…</p></div>`;
}

async function entrarInforme() {
  const sel = document.getElementById('inf-curso');
  const cursos = cursosDocente();
  if (!sel) return;
  if (!cursos.length) { document.getElementById('inf-cuerpo').replaceChildren(nodo('p', { clase: 'u-s9', texto: 'Solo docentes del curso o admin.' })); return; }
  sel.replaceChildren(...cursos.map(c => nodo('option', { value: c.id, texto: c.nombre })));
  if (informeCurso && cursos.some(c => c.id === informeCurso)) sel.value = informeCurso;
  sel.addEventListener('change', cargarInforme);
  document.getElementById('inf-meses').addEventListener('change', cargarInforme);
  await cargarInforme();
}

function resumenPorMes(filas) {
  const meses = new Map();
  for (const f of filas) {
    if (!meses.has(f.mes)) meses.set(f.mes, { mes: f.mes, alumnos: 0, escribieron: 0, participaron: 0, textos: 0, comentarios: 0, intervenciones: 0, tarde: 0 });
    const m = meses.get(f.mes);
    m.alumnos++; m.textos += f.textos; m.comentarios += f.comentarios; m.intervenciones += f.intervenciones; m.tarde += f.tarde;
    if (f.textos > 0) m.escribieron++;
    if (f.textos + f.comentarios + f.intervenciones > 0) m.participaron++;
  }
  return [...meses.values()];
}

async function cargarInforme() {
  const cuerpo = document.getElementById('inf-cuerpo');
  const curso = document.getElementById('inf-curso')?.value;
  const meses = +document.getElementById('inf-meses')?.value || 6;
  if (!cuerpo || !curso) return;
  informeCurso = curso;
  cuerpo.replaceChildren(nodo('p', { clase: 'u-s9', texto: 'Cargando…' }));
  const { data, error } = await db.rpc('informe_participacion', { p_curso: curso, p_meses: meses });
  if (document.getElementById('inf-curso')?.value !== curso) return;   // cambió mientras cargaba
  if (error) { cuerpo.replaceChildren(nodo('p', { clase: 'u-s9', texto: 'No se pudo cargar el informe.' })); console.warn(error); return; }
  informeFilas = data || [];
  pintarInforme(cuerpo);
}

function tendencia(actual, previo) {
  if (previo == null) return nodo('span', { clase: 'inf-tend', texto: '' });
  const d = actual - previo;
  const txt = d > 0 ? `▲ +${d}` : d < 0 ? `▼ ${d}` : '＝';
  return nodo('span', { clase: 'inf-tend ' + (d > 0 ? 'inf-sube' : d < 0 ? 'inf-baja' : ''), texto: txt, title: 'Respecto del mes anterior' });
}

function pintarInforme(cuerpo) {
  const nombreCurso = cursosDocente().find(c => c.id === informeCurso)?.nombre || '';
  const res = resumenPorMes(informeFilas);
  const titulo = nodo('h2', { clase: 'inf-titulo-print', texto: `Participación · ${nombreCurso} · ${res.length ? nombreMes(res[0].mes) + ' a ' + nombreMes(res[res.length - 1].mes) : ''}` });
  if (!res.length) { cuerpo.replaceChildren(titulo, nodo('p', { clase: 'u-s9', texto: 'El curso no tiene alumnos todavía.' })); return; }

  // Tendencia: barras de "alumnos que escribieron" por mes
  const maxA = Math.max(...res.map(m => m.alumnos), 1);
  const barras = nodo('div', { clase: 'inf-barras', role: 'img', 'aria-label': 'Alumnos que escribieron por mes: ' + res.map(m => `${nombreMes(m.mes)} ${m.escribieron} de ${m.alumnos}`).join(', ') });
  for (const m of res) {
    const barra = nodo('div', { clase: 'inf-barra' });
    barra.style.height = Math.round(100 * m.escribieron / maxA) + '%';
    barras.append(nodo('div', { clase: 'inf-col' }, [nodo('span', { clase: 'inf-val', texto: String(m.escribieron) }), nodo('div', { clase: 'inf-pista' }, barra), nodo('span', { clase: 'inf-mes', texto: MESES[+m.mes.split('-')[1] - 1].slice(0, 3) })]));
  }

  const cab = ['Mes', 'Escribieron', 'Participaron', 'Textos', 'Devoluciones', 'Foros y debates', 'Entregas tarde'];
  const tabla = nodo('table', { clase: 'inf-tabla', id: 'inf-resumen' }, [
    nodo('caption', { texto: 'Resumen mensual (alumnos que escribieron = publicaron al menos un texto en el curso)' }),
    nodo('thead', {}, nodo('tr', {}, cab.map(c => nodo('th', { scope: 'col', texto: c }))))
  ]);
  const tb = nodo('tbody');
  res.forEach((m, i) => {
    const prev = i ? res[i - 1] : null;
    tb.append(nodo('tr', { dataset: { mes: m.mes } }, [
      nodo('th', { scope: 'row', texto: nombreMes(m.mes) }),
      nodo('td', {}, [`${m.escribieron} de ${m.alumnos} `, tendencia(m.escribieron, prev?.escribieron)]),
      nodo('td', { texto: `${m.participaron} de ${m.alumnos}` }),
      nodo('td', {}, [String(m.textos) + ' ', tendencia(m.textos, prev?.textos)]),
      nodo('td', { texto: String(m.comentarios) }),
      nodo('td', { texto: String(m.intervenciones) }),
      nodo('td', { texto: String(m.tarde) })
    ]));
  });
  tabla.append(tb);

  // Detalle por alumno del último mes (elegible)
  const selMes = nodo('select', { clase: 'u-s21', id: 'inf-mes-detalle' }, res.map(m => nodo('option', { value: m.mes, texto: nombreMes(m.mes) })));
  selMes.value = res[res.length - 1].mes;
  const detalle = nodo('div', { id: 'inf-detalle' });
  selMes.addEventListener('change', () => pintarDetalle(detalle, selMes.value));
  pintarDetalle(detalle, selMes.value);

  cuerpo.replaceChildren(titulo,
    nodo('div', { clase: 'u-s18 cv-nuevo' }, [nodo('h3', { clase: 'u-s7', texto: '📈 Alumnos que escribieron, mes a mes' }), barras]),
    nodo('div', { clase: 'inf-scroll' }, tabla),
    nodo('div', { clase: 'u-s18 cv-nuevo inf-det' }, [nodo('h3', { clase: 'u-s7' }, [nodo('label', { for: 'inf-mes-detalle', texto: '👥 Detalle por alumno · ' }), selMes]), detalle]));
}

function pintarDetalle(caja, mes) {
  const filas = informeFilas.filter(f => f.mes === mes)
    .sort((a, b) => (b.textos + b.comentarios + b.intervenciones) - (a.textos + a.comentarios + a.intervenciones) || String(a.nombre).localeCompare(b.nombre));
  const t = nodo('table', { clase: 'inf-tabla' }, nodo('thead', {}, nodo('tr', {}, ['Alumno', 'Textos', 'Devoluciones', 'Foros y debates', 'Entregas tarde'].map(c => nodo('th', { scope: 'col', texto: c })))));
  const tb = nodo('tbody');
  for (const f of filas) {
    const nada = f.textos + f.comentarios + f.intervenciones === 0;
    tb.append(nodo('tr', { clase: nada ? 'inf-nada' : '' }, [
      nodo('th', { scope: 'row' }, [f.nombre || 'Sin nombre', nada ? nodo('span', { clase: 'inf-chip', texto: 'sin actividad' }) : null]),
      nodo('td', { texto: String(f.textos) }), nodo('td', { texto: String(f.comentarios) }),
      nodo('td', { texto: String(f.intervenciones) }), nodo('td', { texto: String(f.tarde) })
    ]));
  }
  t.append(tb);
  const sin = filas.filter(f => f.textos + f.comentarios + f.intervenciones === 0).length;
  caja.replaceChildren(nodo('p', { clase: 'u-s9', texto: sin ? `${sin} de ${filas.length} sin actividad en ${nombreMes(mes)}.` : `Todos participaron en ${nombreMes(mes)}.` }), nodo('div', { clase: 'inf-scroll' }, t));
}

// CSV: ; como separador, BOM para Excel, y neutraliza fórmulas (=, +, -, @) en textos.
function celdaCsv(v) {
  let s = String(v ?? '');
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvInforme() {
  const cab = ['mes', 'alumno', 'textos', 'devoluciones', 'foros_y_debates', 'entregas_tarde'];
  return '\ufeff' + [cab, ...informeFilas.map(f => [f.mes.slice(0, 7), f.nombre || 'Sin nombre', f.textos, f.comentarios, f.intervenciones, f.tarde])]
    .map(r => r.map(celdaCsv).join(';')).join('\r\n') + '\r\n';
}
function descargarCsv() {
  if (!informeFilas.length) { alert('No hay datos para exportar.'); return; }
  const nombre = (cursosDocente().find(c => c.id === informeCurso)?.nombre || 'curso').normalize('NFD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
  const url = URL.createObjectURL(new Blob([csvInforme()], { type: 'text/csv;charset=utf-8' }));
  const a = nodo('a', { href: url, download: `participacion-${nombre}-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

Object.assign(PAGINAS, { informe: renderInforme });
Object.assign(AL_ENTRAR, { informe: entrarInforme });
Object.assign(ACCIONES, {
  'inf-ver': () => cargarInforme(),
  'inf-csv': () => descargarCsv(),
  'inf-imprimir': () => window.print()
});
