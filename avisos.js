// ═══════════════════════════════════════════════════════════════
// 15. AVISOS DE NOVEDADES + ACTUALIZACIÓN AUTOMÁTICA (Supabase Realtime)
// ═══════════════════════════════════════════════════════════════
// * Contadores en el menú (Mis textos / Foros / Debates) con la RPC mis_novedades() (SECURITY INVOKER:
//   cuenta solo lo que RLS deja ver). Al entrar a la sección se marca como vista (marcar_visto).
// * Realtime (postgres_changes, que respeta RLS por suscriptor): si llega algo nuevo se actualizan los contadores
//   y el foro/debate abierto. Si el usuario está escribiendo, en vez de recargar se muestra un aviso.
// * Si Realtime no conecta, se revisa cada 30 s (foro/debate abierto) y cada 60 s (contadores).
// Todo se pinta con DOM/textContent.

const AVISOS = {
  canal: null, realtimeOk: false, timerContadores: null, timerVista: null, debounce: null, firma: null,
  intervaloVista: 30000, intervaloContadores: 60000
};
const SECCION_AVISO = { 'mis-textos': 'mis_textos', foros: 'foros', debates: 'debates' };

function pintarBadge(page, n) {
  const btn = document.querySelector(`.nav-item[data-page="${page}"]`);
  if (!btn) return;
  let b = btn.querySelector('.av-badge');
  if (!n) { if (b) b.remove(); btn.removeAttribute('aria-description'); return; }
  if (!b) { b = document.createElement('span'); b.className = 'av-badge'; btn.append(b); }
  b.textContent = n > 99 ? '99+' : String(n);
  btn.setAttribute('aria-description', `${n} ${n === 1 ? 'novedad' : 'novedades'}`);
}

async function actualizarAvisos() {
  if (!currentUser || (typeof enEspera !== 'undefined' && enEspera)) return;
  const { data, error } = await db.rpc('mis_novedades');
  if (error) { Object.keys(SECCION_AVISO).forEach(p => pintarBadge(p, 0)); return; }   // base sin la migración: sin contadores
  const actual = document.querySelector('.nav-item.active')?.dataset.page;
  for (const [page, k] of Object.entries(SECCION_AVISO)) pintarBadge(page, page === actual ? 0 : (data?.[k] || 0));
}

async function alNavegarAvisos(page) {
  cortarVigilanciaVista();
  if (!currentUser || !SECCION_AVISO[page]) return;
  pintarBadge(page, 0);
  const { error } = await db.rpc('marcar_visto', { p_seccion: page });
  if (error && !/PGRST202|Could not find/.test((error.code || '') + error.message)) console.warn('No se pudo marcar como visto', error);
}

// ── Vista abierta (foro o debate) ─────────────────────────────────
function vistaAbierta() {
  const ca = document.getElementById('content-area');
  if (ca.dataset.ctx === 'foros' && foroActual) return { tipo: 'foro', id: foroActual };
  if (ca.dataset.ctx === 'debates' && debateActual) return { tipo: 'debate', id: debateActual };
  return null;
}
function estaEscribiendo() {
  const ca = document.getElementById('content-area');
  const a = document.activeElement;
  if (a && ca.contains(a) && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT')) return true;
  return [...ca.querySelectorAll('textarea, input[type="text"]')].some(x => x.value.trim());
}
function mostrarAvisoNuevo(v) {
  const ca = document.getElementById('content-area');
  if (ca.querySelector('.av-nuevo')) return;
  const caja = document.createElement('div');
  caja.className = 'av-nuevo'; caja.setAttribute('role', 'status');
  const t = document.createElement('span');
  t.textContent = v.tipo === 'foro' ? '🔔 Hay novedades en este foro.' : '🔔 Hay novedades en este debate.';
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'btn-outline'; b.dataset.action = 'av-mostrar'; b.textContent = 'Mostrar';
  caja.append(t, b);
  ca.prepend(caja);
}
async function refrescarVista(forzar) {
  const v = vistaAbierta();
  if (!v) return;
  if (!forzar && estaEscribiendo()) { mostrarAvisoNuevo(v); return; }
  const ca = document.getElementById('content-area');
  const y = ca.scrollTop;
  // conservar lo que se estaba escribiendo (mensaje principal, respuestas abiertas que sigan existiendo)
  const borradores = [...ca.querySelectorAll('textarea[id]')].filter(t => t.value).map(t => [t.id, t.value]);
  if (v.tipo === 'foro') await abrirForo(v.id); else await abrirDebate(v.id);
  for (const [id, val] of borradores) { const t = document.getElementById(id); if (t && !t.value) t.value = val; }
  ca.scrollTop = y;
  AVISOS.firma = await firmaVista();
}

// Firma liviana del foro/debate abierto (ids + updated_at) para el modo sin Realtime
async function firmaVista() {
  const v = vistaAbierta();
  if (!v) return null;
  const [cab, items] = v.tipo === 'foro'
    ? await Promise.all([db.from('foros').select('updated_at').eq('id', v.id).maybeSingle(),
                         db.from('foro_mensajes').select('id, updated_at').eq('foro_id', v.id).order('id').limit(500)])
    : await Promise.all([db.from('debates').select('updated_at').eq('id', v.id).maybeSingle(),
                         db.from('debate_argumentos').select('id, updated_at').eq('debate_id', v.id).order('id').limit(500)]);
  if (cab.error || items.error) return null;
  return (cab.data?.updated_at || '') + '|' + (items.data || []).map(x => x.id + ':' + x.updated_at).join(',');
}
function cortarVigilanciaVista() { if (AVISOS.timerVista) { clearInterval(AVISOS.timerVista); AVISOS.timerVista = null; } AVISOS.firma = null; }
async function vigilarVista() {
  cortarVigilanciaVista();
  if (!vistaAbierta()) return;
  AVISOS.firma = await firmaVista();
  AVISOS.timerVista = setInterval(async () => {
    if (AVISOS.realtimeOk || document.hidden || !vistaAbierta()) return;
    const f = await firmaVista();
    if (f && AVISOS.firma && f !== AVISOS.firma) await refrescarVista(false);
  }, AVISOS.intervaloVista);
}

// ── Realtime ──────────────────────────────────────────────────────
function alCambio(payload) {
  const tabla = payload.table, fila = payload.new || {}, vieja = payload.old || {};
  clearTimeout(AVISOS.debounce);
  AVISOS.debounce = setTimeout(actualizarAvisos, 1500);
  const v = vistaAbierta();
  if (!v) return;
  const deLaVista =
    (v.tipo === 'foro' && ((tabla === 'foro_mensajes' && (fila.foro_id === v.id || payload.eventType === 'DELETE')) || (tabla === 'foros' && (fila.id || vieja.id) === v.id))) ||
    (v.tipo === 'debate' && ((tabla === 'debate_argumentos' && (fila.debate_id === v.id || payload.eventType === 'DELETE')) || (tabla === 'debates' && (fila.id || vieja.id) === v.id)));
  if (deLaVista && !(fila.author_id && fila.author_id === currentUser?.id && payload.eventType === 'INSERT')) refrescarVista(false);
}

function iniciarAvisos() {
  detenerAvisos();
  if (!currentUser) return;
  actualizarAvisos();
  AVISOS.timerContadores = setInterval(() => { if (!document.hidden) actualizarAvisos(); }, AVISOS.intervaloContadores);
  try {
    const ch = db.channel('novedades-' + currentUser.id);
    for (const [tabla, evento] of [['comentarios', 'INSERT'], ['foros', '*'], ['foro_mensajes', '*'], ['debates', '*'], ['debate_argumentos', '*']]) {
      ch.on('postgres_changes', { event: evento, schema: 'public', table: tabla }, alCambio);
    }
    ch.subscribe(status => { AVISOS.realtimeOk = status === 'SUBSCRIBED'; });
    AVISOS.canal = ch;
  } catch (e) { console.warn('Realtime no disponible: se revisa cada tanto', e); AVISOS.realtimeOk = false; }
}

function detenerAvisos() {
  clearInterval(AVISOS.timerContadores); AVISOS.timerContadores = null;
  cortarVigilanciaVista();
  clearTimeout(AVISOS.debounce);
  if (AVISOS.canal) { try { db.removeChannel(AVISOS.canal); } catch { /* nada */ } AVISOS.canal = null; }
  AVISOS.realtimeOk = false;
  Object.keys(SECCION_AVISO).forEach(p => pintarBadge(p, 0));
}

(function () {
  // Engancha la vigilancia cuando se abre un foro/debate (abrirForo/abrirDebate marcan data-ctx)
  const ca = document.getElementById('content-area');
  new MutationObserver(() => {
    const v = vistaAbierta();
    const clave = v ? v.tipo + v.id : '';
    if (clave !== ca.dataset.avVigilado) { ca.dataset.avVigilado = clave; if (v) vigilarVista(); else cortarVigilanciaVista(); }
  }).observe(ca, { attributes: true, attributeFilter: ['data-ctx', 'data-curso'] });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) actualizarAvisos(); });
  ACCIONES['av-mostrar'] = () => refrescarVista(true);
})();
