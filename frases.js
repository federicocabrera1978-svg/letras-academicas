// ═══════════════════════════════════════════════════════════════
// 14. FRASES PARA ARRANCAR
// ═══════════════════════════════════════════════════════════════
// Chips arriba de los campos de escritura (textos, foros, debates) que insertan el comienzo de una frase
// donde está el cursor. Hay frases por defecto; el docente de cada curso (o el admin) puede cambiarlas por
// las suyas desde 🎓 Cursos (tabla frases_curso con RLS). Todo se crea con DOM y textContent.

const FRASES_DEFECTO = {
  textos:  ['En este texto me propongo', 'Una idea que me interesa es', 'Por ejemplo,', 'Esto se relaciona con',
            'Sin embargo,', 'Desde mi experiencia,', 'En conclusión,'],
  foros:   ['Me hizo pensar que', 'Estoy de acuerdo porque', 'No estoy tan seguro/a de que', 'Me pregunto si',
            'Quiero agregar que', 'Un ejemplo de esto es'],
  debates: ['Sostengo que', 'Un ejemplo que lo muestra es', 'Entiendo la otra postura, pero', 'Un dato a favor es',
            'Lo que me hizo cambiar de idea fue', 'Una pregunta para la otra postura:']
};
const CONTEXTOS = { textos: 'Textos', foros: 'Foros', debates: 'Debates' };
const frasesCache = new Map();   // curso_id → { textos: [{id,texto}], foros: [...], debates: [...] } (solo las propias)

async function frasesDelCurso(cursoId, recargar) {
  if (!cursoId) return null;
  if (!recargar && frasesCache.has(cursoId)) return frasesCache.get(cursoId);
  const r = { textos: [], foros: [], debates: [] };
  const { data, error } = await db.from('frases_curso').select('id, contexto, texto, orden')
    .eq('curso_id', cursoId).order('orden').order('created_at').limit(100);
  if (error) console.warn('No se pudieron leer las frases del curso (se usan las de siempre)', error);
  (data || []).forEach(f => { if (r[f.contexto]) r[f.contexto].push(f); });
  frasesCache.set(cursoId, r);
  return r;
}
async function frasesPara(cursoId, ctx) {
  const propias = (await frasesDelCurso(cursoId))?.[ctx] || [];
  return propias.length ? propias.map(f => f.texto) : FRASES_DEFECTO[ctx];
}

function insertarFrase(destino, frase) {
  const texto = frase.replace(/…$/, '').trim() + ' ';
  if (destino === 'quill') {
    if (!quillEditor) return;
    const sel = quillEditor.getSelection(true);
    const pos = sel ? sel.index : Math.max(0, quillEditor.getLength() - 1);
    const antes = pos > 0 ? quillEditor.getText(pos - 1, 1) : '';
    const t = (antes && !/\s/.test(antes) ? ' ' : '') + texto;
    quillEditor.insertText(pos, t, 'user');
    quillEditor.setSelection(pos + t.length, 0, 'user');
    return;
  }
  const ta = document.getElementById(destino);
  if (!ta) return;
  ta.focus();
  const ini = ta.selectionStart ?? ta.value.length, fin = ta.selectionEnd ?? ta.value.length;
  const antes = ta.value.slice(0, ini);
  let t = (antes && !/\s$/.test(antes) ? (/[.!?]$/.test(antes) ? ' ' : ' ') : '') + texto;
  const max = +ta.getAttribute('maxlength') || Infinity;
  const lugar = max - (ta.value.length - (fin - ini));
  if (lugar <= 0) return;
  ta.setRangeText(t.slice(0, lugar), ini, fin, 'end');
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

function barraFrases(destino, frases) {
  const barra = document.createElement('div');
  barra.className = 'fr-barra';
  barra.setAttribute('role', 'group');
  barra.setAttribute('aria-label', 'Frases para arrancar');
  const lbl = document.createElement('span');
  lbl.className = 'fr-label';
  lbl.textContent = '💡 Para arrancar:';
  barra.append(lbl);
  frases.forEach(f => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fr-chip';
    b.dataset.action = 'frase';
    b.dataset.destino = destino;
    b.dataset.frase = f;
    b.textContent = f.endsWith('…') || f.endsWith(':') || f.endsWith(',') ? f : f + '…';
    barra.append(b);
  });
  return barra;
}

// Qué curso y contexto corresponden al campo
function contextoDe(el) {
  const ca = document.getElementById('content-area');
  if (el.id === 'editor-container') return { ctx: 'textos', curso: document.getElementById('f-curso')?.value || misCursos[0]?.id || null };
  if (!ca.dataset.ctx) return null;
  if (el.id === 'foro-body' || el.id === 'debate-body' || /^resp-/.test(el.id)) return { ctx: ca.dataset.ctx, curso: ca.dataset.curso || null };
  return null;
}

async function engancharFrases(raiz) {
  const campos = [...raiz.querySelectorAll('#editor-container:not([data-frases]), textarea[id]:not([data-frases])')];
  for (const el of campos) {
    const c = contextoDe(el);
    el.dataset.frases = '1';
    if (!c) continue;
    if (el.id === 'editor-container' && !el.querySelector('.ql-editor')) { delete el.dataset.frases; continue; }
    const frases = await frasesPara(c.curso, c.ctx);
    if (!el.isConnected) continue;
    const destino = el.id === 'editor-container' ? 'quill' : el.id;
    const barra = barraFrases(destino, frases);
    barra.dataset.para = el.id;
    // en el editor, la barra va arriba del contenedor de Quill (la toolbar es hermana anterior)
    const ancla = el.id === 'editor-container' ? (el.previousElementSibling?.classList.contains('ql-toolbar') ? el.previousElementSibling : el) : el;
    ancla.insertAdjacentElement('beforebegin', barra);
  }
}

// Al cambiar el curso elegido en Publicar, se actualizan los chips del editor
document.addEventListener('change', async e => {
  if (e.target.id !== 'f-curso') return;
  const vieja = document.querySelector('.fr-barra[data-para="editor-container"]');
  if (!vieja) return;
  const nueva = barraFrases('quill', await frasesPara(e.target.value, 'textos'));
  nueva.dataset.para = 'editor-container';
  vieja.replaceWith(nueva);
});

// ── Gestión en 🎓 Cursos (docente del curso o admin) ─────────────
async function pintarGestionFrases(cursoId) {
  const caja = document.getElementById('fr-gestion-' + cursoId);
  if (!caja) return;
  const propias = await frasesDelCurso(cursoId, true);
  caja.replaceChildren();
  for (const [ctx, nombre] of Object.entries(CONTEXTOS)) {
    const sec = document.createElement('div');
    sec.className = 'fr-seccion';
    const h = document.createElement('h4'); h.textContent = nombre;
    const lista = document.createElement('div'); lista.className = 'fr-lista';
    const mias = propias[ctx];
    if (mias.length) {
      mias.forEach(f => {
        const item = document.createElement('span'); item.className = 'fr-item';
        const t = document.createElement('span'); t.textContent = f.texto;
        const x = document.createElement('button');
        x.type = 'button'; x.className = 'fr-quitar'; x.dataset.action = 'frase-quitar'; x.dataset.id = f.id; x.dataset.curso = cursoId;
        x.setAttribute('aria-label', 'Quitar la frase ' + f.texto); x.textContent = '✕';
        item.append(t, x); lista.append(item);
      });
    } else {
      FRASES_DEFECTO[ctx].forEach(f => { const s = document.createElement('span'); s.className = 'fr-item fr-defecto'; s.textContent = f; lista.append(s); });
    }
    const nota = document.createElement('p'); nota.className = 'u-s9 fr-nota';
    nota.textContent = mias.length ? 'Frases propias de este curso.' : 'Se usan las frases de siempre. Si agregás una, se copian para que las puedas editar.';
    const fila = document.createElement('div'); fila.className = 'cu-fila';
    const inp = document.createElement('input');
    inp.className = 'u-s20 fr-input'; inp.type = 'text'; inp.maxLength = 120; inp.id = `fr-nueva-${cursoId}-${ctx}`;
    inp.placeholder = 'Nueva frase (hasta 120 caracteres)';
    const lab = document.createElement('label'); lab.className = 'sr-only'; lab.htmlFor = inp.id; lab.textContent = 'Nueva frase para ' + nombre;
    const add = document.createElement('button');
    add.type = 'button'; add.className = 'btn-outline'; add.dataset.action = 'frase-agregar'; add.dataset.curso = cursoId; add.dataset.ctx = ctx;
    add.textContent = '＋ Agregar';
    fila.append(lab, inp, add);
    if (mias.length) {
      const rest = document.createElement('button');
      rest.type = 'button'; rest.className = 'btn-outline u-s27'; rest.dataset.action = 'frase-restaurar'; rest.dataset.curso = cursoId; rest.dataset.ctx = ctx;
      rest.textContent = 'Volver a las de siempre';
      fila.append(rest);
    }
    sec.append(h, lista, nota, fila);
    caja.append(sec);
  }
}

async function agregarFrase(cursoId, ctx) {
  const inp = document.getElementById(`fr-nueva-${cursoId}-${ctx}`);
  const texto = (inp?.value || '').trim();
  if (!texto || texto.length > 120) { alert('La frase tiene que tener entre 1 y 120 caracteres.'); return; }
  const propias = (await frasesDelCurso(cursoId, true))[ctx];
  const filas = propias.length ? [] : FRASES_DEFECTO[ctx].map((t, i) => ({ curso_id: cursoId, contexto: ctx, texto: t, orden: i }));
  filas.push({ curso_id: cursoId, contexto: ctx, texto, orden: (propias.length ? propias[propias.length - 1].orden : filas.length) + 1 });
  const { error } = await db.from('frases_curso').insert(filas);
  if (error) { alert('No se pudo agregar: ' + errorCurso(error)); return; }
  await pintarGestionFrases(cursoId);
}
async function quitarFrase(id, cursoId) {
  const { error } = await db.from('frases_curso').delete().eq('id', id);
  if (error) { alert('No se pudo quitar: ' + errorCurso(error)); return; }
  await pintarGestionFrases(cursoId);
}
async function restaurarFrases(cursoId, ctx) {
  if (!confirm('¿Volver a las frases de siempre? Se borran las propias de esta sección.')) return;
  const { error } = await db.from('frases_curso').delete().eq('curso_id', cursoId).eq('contexto', ctx);
  if (error) { alert('No se pudo: ' + errorCurso(error)); return; }
  await pintarGestionFrases(cursoId);
}

// Agrega el bloque de frases a cada curso que modero en 🎓 Cursos
async function agregarGestionFrasesEnCursos() {
  for (const c of misCursos.filter(c => modera(c.id))) {
    const card = document.querySelector(`.cu-curso[data-curso="${CSS.escape(c.id)}"]`);
    if (!card || card.querySelector('.fr-detalle')) continue;
    const det = document.createElement('details'); det.className = 'fr-detalle';
    const sum = document.createElement('summary'); sum.textContent = '💡 Frases para arrancar';
    const caja = document.createElement('div'); caja.id = 'fr-gestion-' + c.id;
    det.append(sum, caja);
    det.addEventListener('toggle', () => { if (det.open && !caja.childElementCount) pintarGestionFrases(c.id); });
    card.append(det);
  }
}

(function () {
  const ca = document.getElementById('content-area');
  let pendiente = false;
  new MutationObserver(() => {
    if (pendiente) return;
    pendiente = true;
    queueMicrotask(() => { pendiente = false; engancharFrases(ca); });
  }).observe(ca, { childList: true, subtree: true });
  const cargar = AL_ENTRAR.cursos;
  AL_ENTRAR.cursos = async () => { await cargar(); await agregarGestionFrasesEnCursos(); };
  Object.assign(ACCIONES, {
    frase:             el => insertarFrase(el.dataset.destino, el.dataset.frase),
    'frase-agregar':   el => agregarFrase(el.dataset.curso, el.dataset.ctx),
    'frase-quitar':    el => quitarFrase(el.dataset.id, el.dataset.curso),
    'frase-restaurar': el => restaurarFrases(el.dataset.curso, el.dataset.ctx)
  });
})();
