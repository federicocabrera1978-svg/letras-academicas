// ═══════════════════════════════════════════════════════════════
// 12. CURSOS: ALTA CERRADA, CÓDIGOS Y SOLICITUDES (diciembre 2026)
// ═══════════════════════════════════════════════════════════════
// Ya no hay unión automática al curso General. Se entra a un curso con el código que da el
// docente (RPC unirse_a_curso) o pidiendo acceso al admin (solicitar_ingreso / resolver_solicitud).
// Quien no tiene curso ve la pantalla de espera. Los permisos los decide la base; la UI solo
// muestra lo que corresponde. Todo el contenido se muestra como texto (esc / textContent).

let enEspera = false;

function errorCurso(error) {
  const m = error?.message || '';
  if (/42501|permission denied|row-level security/.test(m + (error?.code || ''))) return 'No tenés permiso para hacer eso.';
  if (/Could not find the function|PGRST202/.test(m + (error?.code || ''))) return 'Esta función todavía no está disponible. Probá más tarde.';
  return m || 'intentá de nuevo.';
}

// ── Pantalla de espera (cuenta sin curso) ─────────────────────────
async function mostrarEspera() {
  enEspera = true;
  document.getElementById('topbar-uname').textContent = currentUser.name;
  if (currentUser.avatar_url) { document.getElementById('topbar-avatar').src = currentUser.avatar_url; showEl('topbar-avatar'); }
  hideEl('landing-screen'); showEl('topbar'); showEl('main-layout'); hideEl('sidebar');
  const ca = document.getElementById('content-area');
  ca.innerHTML = `
    <div class="page-header"><h1>¡Hola, ${esc((currentUser.name || '').split(' ')[0])}! 👋</h1></div>
    <div class="u-s18 cu-espera">
      <p>Tu cuenta ya está creada, pero todavía no estás en ningún curso.</p>
      <h3 class="u-s7">🔑 Tengo un código</h3>
      <p class="u-s9">Tu docente te lo pasa (son 8 letras y números).</p>
      <div class="cu-fila">
        <label class="sr-only" for="cu-codigo">Código del curso</label>
        <input class="u-s20 cu-codigo" id="cu-codigo" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Ej: 7F3A9C21">
        <button class="btn-primary" type="button" data-action="cu-unirme">Entrar al curso</button>
      </div>
      <p class="cu-msg" id="cu-msg-codigo" role="status"></p>
      <hr class="u-s8">
      <h3 class="u-s7">✋ No tengo código</h3>
      <div id="cu-solicitud"><p class="u-s9">Cargando…</p></div>
    </div>`;
  await pintarSolicitud();
}

async function pintarSolicitud() {
  const caja = document.getElementById('cu-solicitud');
  if (!caja) return;
  const { data, error } = await db.from('solicitudes_ingreso').select('id, estado, creado_en, resuelta_en')
    .eq('user_id', currentUser.id).order('creado_en', { ascending: false }).limit(1);
  if (error) console.warn('No se pudo leer tu solicitud', error);
  const s = (data || [])[0];
  if (s && s.estado === 'pendiente') {
    caja.innerHTML = `
      <p>📨 Pediste acceso el ${formatDate(s.creado_en)}. El admin todavía no respondió.</p>
      <button class="btn-outline" type="button" data-action="cu-revisar">↻ Ya me aprobaron, revisar</button>`;
    return;
  }
  caja.innerHTML = `
    ${s && s.estado === 'rechazada' ? '<p class="cu-msg cu-msg-error">Tu pedido anterior no fue aprobado. Podés usar un código o volver a pedir acceso.</p>' : ''}
    <p class="u-s9">Podés pedirle acceso al admin de la plataforma. Contale quién sos (por ejemplo, carrera y año).</p>
    <label class="sr-only" for="cu-mensaje">Mensaje para el admin</label>
    <textarea class="u-s36" id="cu-mensaje" rows="2" maxlength="300" placeholder="Ej: Soy Ana Pérez, 1° año del Profesorado de Lengua"></textarea>
    <div class="cv-acciones"><button class="btn-outline" type="button" data-action="cu-pedir">Pedir acceso al admin</button></div>`;
}

async function unirmeConCodigo(inputId, msgId) {
  const input = document.getElementById(inputId);
  const msg = document.getElementById(msgId);
  const codigo = (input?.value || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{6,12}$/.test(codigo)) { msg.textContent = 'Revisá el código: son 6 a 12 letras o números.'; msg.className = 'cu-msg cu-msg-error'; return; }
  const btn = document.querySelector(`[data-action="${inputId === 'cu-codigo' ? 'cu-unirme' : 'cu-unirme-otro'}"]`);
  if (btn) btn.disabled = true;
  const { data, error } = await db.rpc('unirse_a_curso', { codigo });
  if (btn) btn.disabled = false;
  if (error) { msg.textContent = 'No se pudo: ' + errorCurso(error); msg.className = 'cu-msg cu-msg-error'; return; }
  if (!data) { msg.textContent = 'Ese código no existe o el curso no acepta inscripciones.'; msg.className = 'cu-msg cu-msg-error'; return; }
  msg.textContent = '¡Listo! Ya sos parte del curso.'; msg.className = 'cu-msg cu-msg-ok';
  await entrarConCursos();
}

async function pedirAcceso() {
  const mensaje = (document.getElementById('cu-mensaje')?.value || '').trim().slice(0, 300);
  const { error } = await db.rpc('solicitar_ingreso', { p_mensaje: mensaje });
  if (error) { alert('No se pudo enviar el pedido: ' + errorCurso(error)); return; }
  await pintarSolicitud();
}

// Vuelve a leer los cursos y, si ya hay alguno, abre la app normal.
async function entrarConCursos() {
  await cargarMisCursos();
  await cargarMisCursosConNombre();
  if (!esAdmin(currentUser) && !misCursos.length) { await pintarSolicitud(); return false; }
  enEspera = false;
  showEl('sidebar');
  await refreshData();
  appInitialized = true;
  navigate('dashboard');
  if (typeof iniciarAvisos === 'function') iniciarAvisos();
  if (typeof actualizarNavInforme === 'function') actualizarNavInforme();
  return true;
}

// ── Página "Cursos" ───────────────────────────────────────────────
function renderCursos() {
  return `
    <div class="page-header"><h1>Cursos</h1></div>
    <div id="cu-lista"><p class="u-s9">Cargando…</p></div>
    <div id="cu-solicitudes"></div>
    <div class="u-s18 cv-nuevo">
      <h3 class="u-s7">🔑 Unirme a otro curso</h3>
      <div class="cu-fila">
        <label class="sr-only" for="cu-codigo-otro">Código del curso</label>
        <input class="u-s20 cu-codigo" id="cu-codigo-otro" type="text" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Código que te dio tu docente">
        <button class="btn-primary" type="button" data-action="cu-unirme-otro">Unirme</button>
      </div>
      <p class="cu-msg" id="cu-msg-otro" role="status"></p>
    </div>`;
}

async function cargarCursos() {
  await cargarMisCursos();
  await cargarMisCursosConNombre();
  const lista = document.getElementById('cu-lista');
  if (!lista) return;
  if (!misCursos.length) { lista.innerHTML = '<p class="u-s9">No estás en ningún curso.</p>'; }
  else {
    lista.innerHTML = misCursos.map(c => `
      <div class="card cu-curso" data-curso="${esc(c.id)}">
        <h2>${esc(c.nombre)}</h2>
        ${modera(c.id) ? `
          <div class="cu-fila">
            <span>Código para invitar: <strong class="cu-cod" id="cu-cod-${esc(c.id)}">…</strong></span>
            <button class="btn-outline" type="button" data-action="cu-copiar" data-id="${esc(c.id)}">📋 Copiar</button>
            <button class="btn-outline" type="button" data-action="cu-regenerar" data-id="${esc(c.id)}">🔄 Código nuevo</button>
          </div>
          <p class="u-s9">Pasalo solo a tus alumnos. Si se filtra, generá uno nuevo: el anterior deja de servir y nadie pierde el acceso.</p>
        ` : ''}
      </div>`).join('');
    for (const c of misCursos.filter(c => modera(c.id))) {
      const { data, error } = await db.rpc('codigo_curso', { p_curso: c.id });
      const el = document.getElementById('cu-cod-' + c.id);
      if (el) el.textContent = error ? '(no disponible)' : (data || '');
    }
  }
  if (esAdmin(currentUser)) await cargarSolicitudes();
}

async function cargarSolicitudes() {
  const caja = document.getElementById('cu-solicitudes');
  if (!caja) return;
  const { data, error } = await db.from('solicitudes_ingreso').select('id, user_id, mensaje, creado_en')
    .eq('estado', 'pendiente').order('creado_en').limit(100);
  if (error) { caja.innerHTML = ''; console.warn('No se pudieron leer las solicitudes', error); return; }
  if (!data.length) { caja.innerHTML = '<div class="u-s18 cv-nuevo"><h3 class="u-s7">✋ Pedidos de acceso</h3><p class="u-s9">No hay pedidos pendientes.</p></div>'; return; }
  const ids = data.map(s => s.user_id);
  const { data: perfiles } = await db.from('perfiles').select('id, name, username').in('id', ids);
  const quien = id => (perfiles || []).find(p => p.id === id);
  const opciones = misCursos.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('');
  caja.innerHTML = `
    <div class="u-s18 cv-nuevo">
      <h3 class="u-s7">✋ Pedidos de acceso (${data.length})</h3>
      ${data.map(s => `
        <div class="comment cu-solic">
          <div class="u-s30">
            <span class="u-s31">${esc(quien(s.user_id)?.name || 'Sin nombre')}</span>
            <span class="u-s32">@${esc(quien(s.user_id)?.username || '')} · ${formatDate(s.creado_en)}</span>
          </div>
          ${s.mensaje ? textoPlano(s.mensaje) : '<p class="u-s9">(sin mensaje)</p>'}
          <div class="cv-acciones">
            <label class="sr-only" for="cu-sel-${esc(s.id)}">Curso</label>
            <select class="u-s21" id="cu-sel-${esc(s.id)}">${opciones}</select>
            <button class="btn-primary" type="button" data-action="cu-aprobar" data-id="${esc(s.id)}">✅ Aprobar</button>
            <button class="btn-outline u-s27" type="button" data-action="cu-rechazar" data-id="${esc(s.id)}">Rechazar</button>
          </div>
        </div>`).join('')}
    </div>`;
}

async function resolverSolicitud(id, aprobar) {
  const curso = document.getElementById('cu-sel-' + id)?.value || null;
  if (aprobar && !curso) { alert('Elegí un curso.'); return; }
  if (!aprobar && !confirm('¿Rechazar este pedido de acceso?')) return;
  const { error } = await db.rpc('resolver_solicitud', { p_id: id, p_aprobar: aprobar, p_curso: aprobar ? curso : null });
  if (error) { alert('No se pudo: ' + errorCurso(error)); return; }
  await refreshData();
  await cargarSolicitudes();
}

async function regenerarCodigo(id) {
  if (!confirm('¿Generar un código nuevo? El actual deja de servir (nadie pierde el acceso).')) return;
  const { data, error } = await db.rpc('regenerar_codigo', { p_curso: id });
  if (error) { alert('No se pudo: ' + errorCurso(error)); return; }
  const el = document.getElementById('cu-cod-' + id);
  if (el) el.textContent = data || '';
}

async function copiarCodigo(id) {
  const txt = document.getElementById('cu-cod-' + id)?.textContent || '';
  try { await navigator.clipboard.writeText(txt); alert('Código copiado: ' + txt); }
  catch { prompt('Copiá el código:', txt); }
}

// Selector de curso para publicar (cursos donde soy miembro; el admin, todos)
function selectorCursoTexto() {
  if (misCursos.length <= 1) return '';
  return `
    <div class="u-s11">
      <label class="u-s19" for="f-curso">Curso</label>
      <select class="u-s21" id="f-curso">${misCursos.map(c => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('')}</select>
    </div>`;
}
function cursoParaPublicar() {
  return document.getElementById('f-curso')?.value || misCursos[0]?.id || null;
}

Object.assign(PAGINAS, { cursos: renderCursos });
Object.assign(AL_ENTRAR, { cursos: cargarCursos });
Object.assign(ACCIONES, {
  'cu-unirme':      () => unirmeConCodigo('cu-codigo', 'cu-msg-codigo'),
  'cu-unirme-otro': async () => { await unirmeConCodigo('cu-codigo-otro', 'cu-msg-otro'); },
  'cu-pedir':       () => pedirAcceso(),
  'cu-revisar':     () => entrarConCursos(),
  'cu-aprobar':     el => resolverSolicitud(el.dataset.id, true),
  'cu-rechazar':    el => resolverSolicitud(el.dataset.id, false),
  'cu-regenerar':   el => regenerarCodigo(el.dataset.id),
  'cu-copiar':      el => copiarCodigo(el.dataset.id)
});
// Enter en el campo de código
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'cu-codigo') unirmeConCodigo('cu-codigo', 'cu-msg-codigo');
  if (e.target.id === 'cu-codigo-otro') unirmeConCodigo('cu-codigo-otro', 'cu-msg-otro');
});
