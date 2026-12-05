// E2E de avisos de novedades y actualización automática del foro/debate abierto.
// En local no hay servidor de Realtime: se prueba el modo de respaldo (revisión periódica, acelerada a 1 s)
// y el manejador de eventos de Realtime llamándolo con un evento simulado. BASE=http://localhost:8080 node e2e_avisos.js
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const { BASE, U, ok, abrir, csp, errReales, nav, entrar, fin } = require('./comun');
const DB = process.env.E2E_DB || 'e2e';
const sql = (uid, q) => execSync(`psql -X -q -At -d ${DB} -v ON_ERROR_STOP=1`, { input:
  `select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;\n${q}\nreset role;` }).toString().trim();
const badge = (page, p) => page.locator(`.nav-item[data-page="${p}"] .av-badge`).textContent().catch(() => '');
const esperar = async (cond, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await cond()) return true; await new Promise(r => setTimeout(r, 250)); } return false; };

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  console.log(`== Base: ${BASE} (avisos de novedades)`);
  const { ctx, page, errores } = await abrir(browser, U.ana);
  await entrar(page); await page.waitForTimeout(800);

  console.log('-- Contadores');
  ok(await badge(page, 'mis-textos') === '1', 'Mis textos: 1 devolución nueva de Beto');
  ok(await page.locator('.nav-item[data-page="foros"] .av-badge').count() === 0, 'Foros: sin novedades al principio');
  sql(U.admin.id, `insert into foros (curso_id, titulo) values ('20000000-0000-0000-0000-000000000001', 'Foro en vivo');
    select crear_debate('20000000-0000-0000-0000-000000000001', '¿Debate nuevo?', '', array['Sí','No']);`);
  sql(U.carla.id, `insert into foros (curso_id, titulo) values ('20000000-0000-0000-0000-000000000002', 'Foro de Otro curso');`);
  await page.evaluate(() => actualizarAvisos()); await page.waitForTimeout(500);
  ok(await badge(page, 'foros') === '1', 'Foros: 1 (el foro de otro curso no cuenta)');
  ok(await badge(page, 'debates') === '1', 'Debates: 1');
  ok(/1 novedad/.test(await page.getAttribute('.nav-item[data-page="foros"]', 'aria-description') || ''), 'el contador tiene descripción accesible');
  await nav(page, 'mis-textos'); await page.waitForTimeout(500);
  ok(await page.locator('.nav-item[data-page="mis-textos"] .av-badge').count() === 0, 'al entrar a Mis textos se limpia');
  await page.reload(); await entrar(page); await page.waitForTimeout(900);
  ok(await page.locator('.nav-item[data-page="mis-textos"] .av-badge').count() === 0, 'tras recargar sigue limpio (marca guardada en la base)');
  ok(await badge(page, 'foros') === '1', 'Foros sigue en 1 hasta entrar');

  console.log('-- Foro abierto: actualización automática (modo respaldo)');
  await page.evaluate(() => { AVISOS.intervaloVista = 1000; });
  await nav(page, 'foros'); await page.waitForTimeout(500);
  ok(await page.locator('.nav-item[data-page="foros"] .av-badge').count() === 0, 'al entrar a Foros se limpia');
  await page.click('.card:has-text("Foro en vivo")'); await page.waitForTimeout(1200);
  const fid = await page.evaluate(() => foroActual);
  sql(U.beto.id, `insert into foro_mensajes (foro_id, body) values ('${fid}', 'Mensaje en vivo de Beto <b>hola</b>');`);
  ok(await esperar(() => page.isVisible('text=Mensaje en vivo de Beto <b>hola</b>')), 'el mensaje nuevo aparece solo (como texto)');
  await page.fill('#foro-body', 'Estoy escribiendo algo');
  sql(U.beto.id, `insert into foro_mensajes (foro_id, body) values ('${fid}', 'Segundo mensaje');`);
  ok(await esperar(() => page.isVisible('.av-nuevo')), 'si estoy escribiendo, aparece el aviso en vez de recargar');
  ok(!(await page.isVisible('text=Segundo mensaje')) && await page.inputValue('#foro-body') === 'Estoy escribiendo algo', 'no se pierde lo escrito');
  await page.click('[data-action="av-mostrar"]'); await page.waitForTimeout(800);
  ok(await page.isVisible('text=Segundo mensaje'), '"Mostrar" trae lo nuevo');
  ok(await page.inputValue('#foro-body') === 'Estoy escribiendo algo', 'y conserva el borrador');
  await page.fill('#foro-body', ''); await page.evaluate(() => document.activeElement.blur());

  console.log('-- Evento de Realtime simulado');
  sql(U.beto.id, `insert into foro_mensajes (foro_id, body) values ('${fid}', 'Llegó por Realtime');`);
  await page.evaluate(([f, b]) => { AVISOS.realtimeOk = true; alCambio({ table: 'foro_mensajes', eventType: 'INSERT', new: { foro_id: f, author_id: b } }); }, [fid, U.beto.id]);
  ok(await esperar(() => page.isVisible('text=Llegó por Realtime'), 3000), 'un evento de Realtime del foro abierto lo actualiza');
  await page.evaluate(() => { AVISOS.realtimeOk = true; alCambio({ table: 'foro_mensajes', eventType: 'INSERT', new: { foro_id: 'otro-foro', author_id: 'x' } }); });
  await page.waitForTimeout(500);
  ok(!(await page.isVisible('.av-nuevo')), 'un evento de otro foro no toca la vista');

  console.log('-- Debate abierto');
  await page.evaluate(() => { AVISOS.realtimeOk = false; });
  await nav(page, 'debates'); await page.waitForTimeout(600);
  await page.click('.card:has-text("Debate nuevo")'); await page.waitForTimeout(800);
  await page.click('[data-action="debate-elegir"]:has-text("Sí")'); await page.waitForTimeout(1200);
  const did = await page.evaluate(() => debateActual);
  sql(U.beto.id, `insert into debate_elecciones (debate_id, user_id, postura_id) select '${did}', auth.uid(), id from debate_posturas where debate_id = '${did}' and nombre = 'No';
    insert into debate_argumentos (debate_id, body) values ('${did}', 'Argumento en vivo');`);
  ok(await esperar(() => page.isVisible('text=Argumento en vivo')), 'el argumento nuevo aparece solo en el debate');
  ok((await csp(page)).length === 0, 'sin violaciones de CSP: ' + JSON.stringify(await csp(page)));
  ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));

  console.log('-- Salir');
  await page.click('#btn-logout'); await page.waitForTimeout(800);
  ok(await page.evaluate(() => AVISOS.canal === null && AVISOS.timerContadores === null && AVISOS.timerVista === null), 'al salir se cierran el canal y los temporizadores');
  await ctx.close();

  console.log('-- Cuenta sin curso: sin contadores ni errores');
  { const { ctx, page, errores } = await abrir(browser, U.nuevo);
    await page.waitForSelector('#cu-codigo', { timeout: 8000 }); await page.waitForTimeout(500);
    ok(await page.locator('.av-badge').count() === 0, 'espera: sin contadores');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  await browser.close(); fin();
})().catch(e => { console.error(e); process.exit(2); });
