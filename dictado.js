// ═══════════════════════════════════════════════════════════════
// 13. DICTADO POR VOZ (Web Speech API)
// ═══════════════════════════════════════════════════════════════
// Agrega un botón 🎤 debajo de cada campo de escritura (editor de textos, devoluciones, foros y debates).
// Si el navegador no soporta reconocimiento de voz, no aparece ningún botón.
// El texto dictado se inserta como TEXTO PLANO donde está el cursor (nunca como HTML).
// Privacidad: el audio lo procesa el navegador (en Chrome/Edge, con los servidores de Google/Microsoft);
// la app no graba ni guarda audio. El permiso de micrófono lo pide el navegador (Permissions-Policy: microphone=(self)).

const Reconocimiento = window.SpeechRecognition || window.webkitSpeechRecognition || null;
const DICTADO_OK = !!Reconocimiento;
let dictadoActivo = null;   // { rec, boton, estado, destino }

function detenerDictado() {
  if (!dictadoActivo) return;
  const d = dictadoActivo;
  dictadoActivo = null;
  try { d.rec.onend = null; d.rec.stop(); } catch { /* ya estaba detenido */ }
  marcarBoton(d.boton, d.estado, false);
}

function marcarBoton(boton, estado, activo, msg) {
  if (!boton || !boton.isConnected) return;
  boton.setAttribute('aria-pressed', String(activo));
  boton.classList.toggle('dict-activo', activo);
  boton.textContent = activo ? '⏹️ Detener dictado' : '🎤 Dictar';
  if (estado) estado.textContent = msg || (activo ? 'Escuchando… hablá con naturalidad. Decí "punto" o "coma" si querés.' : '');
}

// Inserta texto plano en el destino (textarea o Quill) en la posición del cursor
function insertarEnDestino(destino, texto) {
  if (!texto) return;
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
  const ini = ta.selectionStart ?? ta.value.length, fin = ta.selectionEnd ?? ta.value.length;
  const antes = ta.value.slice(0, ini);
  let t = (antes && !/\s$/.test(antes) ? ' ' : '') + texto;
  const max = +ta.getAttribute('maxlength') || Infinity;
  const lugar = max - (ta.value.length - (fin - ini));
  if (lugar <= 0) return;
  if (t.length > lugar) t = t.slice(0, lugar);
  ta.setRangeText(t, ini, fin, 'end');
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}

// Mayúscula al empezar oración (el reconocimiento suele devolver todo en minúscula)
function ajustarMayuscula(destino, texto) {
  let previo = '';
  if (destino === 'quill' && quillEditor) {
    const sel = quillEditor.getSelection(); const pos = sel ? sel.index : quillEditor.getLength() - 1;
    previo = quillEditor.getText(0, pos);
  } else {
    const ta = document.getElementById(destino); previo = ta ? ta.value.slice(0, ta.selectionStart ?? ta.value.length) : '';
  }
  return (!previo.trim() || /[.!?¿¡]\s*$/.test(previo)) ? texto.charAt(0).toUpperCase() + texto.slice(1) : texto;
}

function iniciarDictado(boton) {
  const destino = boton.dataset.destino;
  const estado = boton.parentElement.querySelector('.dict-estado');
  if (dictadoActivo && dictadoActivo.boton === boton) { detenerDictado(); return; }
  detenerDictado();
  const rec = new Reconocimiento();
  rec.lang = 'es-AR';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  dictadoActivo = { rec, boton, estado, destino };
  rec.onresult = ev => {
    let parcial = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) insertarEnDestino(destino, ajustarMayuscula(destino, r[0].transcript.trim()));
      else parcial += r[0].transcript;
    }
    if (estado) estado.textContent = parcial ? '… ' + parcial : 'Escuchando…';
  };
  rec.onerror = ev => {
    const msgs = {
      'not-allowed': 'No hay permiso para usar el micrófono. Habilitalo en el candado de la barra de direcciones.',
      'service-not-allowed': 'El navegador no permite el dictado en este sitio.',
      'audio-capture': 'No se encontró un micrófono.',
      'network': 'El dictado necesita conexión a internet.'
    };
    if (ev.error === 'no-speech' || ev.error === 'aborted') return;
    const d = dictadoActivo; dictadoActivo = null;
    marcarBoton(boton, estado, false, msgs[ev.error] || 'No se pudo usar el dictado (' + ev.error + ').');
    if (d) try { d.rec.onend = null; d.rec.abort(); } catch { /* nada */ }
  };
  // Chrome corta solo después de un silencio largo: se reinicia mientras el botón siga activo
  rec.onend = () => {
    if (dictadoActivo && dictadoActivo.rec === rec && boton.isConnected) { try { rec.start(); } catch { detenerDictado(); } }
    else marcarBoton(boton, estado, false);
  };
  try { rec.start(); marcarBoton(boton, estado, true); }
  catch (e) { dictadoActivo = null; marcarBoton(boton, estado, false, 'No se pudo iniciar el dictado.'); }
}

// Crea la barra de dictado (con DOM, sin innerHTML)
function barraDictado(destino) {
  const barra = document.createElement('div');
  barra.className = 'dict-barra';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn-outline dict-boton';
  b.dataset.action = 'dictar';
  b.dataset.destino = destino;
  b.setAttribute('aria-pressed', 'false');
  b.title = 'Dictar con la voz (el audio lo procesa tu navegador; la plataforma no lo guarda)';
  b.textContent = '🎤 Dictar';
  const s = document.createElement('span');
  s.className = 'dict-estado';
  s.setAttribute('role', 'status');
  s.setAttribute('aria-live', 'polite');
  barra.append(b, s);
  return barra;
}

// Engancha botones a los campos que van apareciendo en la vista
function engancharDictado(raiz) {
  if (!DICTADO_OK || !raiz) return;
  raiz.querySelectorAll('textarea[id]:not([data-dictado]):not([data-no-dictado])').forEach(ta => {
    ta.dataset.dictado = '1';
    ta.insertAdjacentElement('afterend', barraDictado(ta.id));
  });
  const ed = raiz.querySelector('#editor-container:not([data-dictado])');
  if (ed && ed.querySelector('.ql-editor')) {
    ed.dataset.dictado = '1';
    ed.insertAdjacentElement('afterend', barraDictado('quill'));
  }
}

(function () {
  if (!DICTADO_OK) return;   // sin soporte: no se muestra nada
  const ca = document.getElementById('content-area');
  new MutationObserver(() => {
    if (dictadoActivo && !dictadoActivo.boton.isConnected) detenerDictado();   // cambió la vista
    engancharDictado(ca);
  }).observe(ca, { childList: true, subtree: true });
  ACCIONES.dictar = el => iniciarDictado(el);
})();
