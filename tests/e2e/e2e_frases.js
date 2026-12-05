// E2E de frases para arrancar. Base nueva con todas las migraciones + un debate en "Otro curso"
// (lo crea este script con psql como Carla). BASE=http://localhost:8080 node e2e_frases.js
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const { BASE, U, ok, abrir, csp, errReales, nav, entrar, fin } = require('./comun');
const DB = process.env.E2E_DB || 'e2e';
execSync(`psql -X -q -d ${DB} -v ON_ERROR_STOP=1`, { input: `
  select set_config('request.jwt.claim.sub', '${U.carla.id}', false); set role authenticated;
  select crear_debate('20000000-0000-0000-0000-000000000002', '¿Leer en papel o en pantalla?', '', array['Papel', 'Pantalla']);
  reset role;` });

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  console.log(`== Base: ${BASE} (frases para arrancar)`);

  console.log('-- Ana: frases de siempre en el editor y en un foro de General');
  { const { ctx: c0, page: p0 } = await abrir(browser, U.admin);   // el admin abre un foro en General
    await entrar(p0); await nav(p0, 'foros'); await p0.click('summary:has-text("Abrir un foro nuevo")');
    await p0.fill('#fo-titulo', 'Foro de frases'); await p0.click('[data-action="foro-crear"]'); await p0.waitForTimeout(800);
    await p0.fill('#foro-body', 'Primer mensaje'); await p0.click('[data-action="foro-publicar"]').catch(() => {}); await p0.waitForTimeout(800);
    await c0.close(); }
  { const { ctx, page, errores } = await abrir(browser, U.ana);
    await entrar(page);
    await nav(page, 'nuevo'); await page.waitForTimeout(500);
    const chips = page.locator('.fr-barra[data-para="editor-container"] .fr-chip');
    ok(await chips.count() === 7, 'editor: 7 frases de siempre (' + await chips.count() + ')');
    await page.click('.fr-chip[data-frase="Por ejemplo,"]');
    ok((await page.evaluate(() => quillEditor.getText())).startsWith('Por ejemplo, '), 'el chip inserta el comienzo en el editor');
    await nav(page, 'foros'); await page.waitForTimeout(600);
    await page.click('.card:has-text("Foro de frases")'); await page.waitForTimeout(800);
    ok(await page.isVisible('.fr-barra[data-para="foro-body"]'), 'foro: chips arriba del mensaje');
    await page.fill('#foro-body', 'Leí el texto.');
    await page.click('.fr-barra[data-para="foro-body"] .fr-chip[data-frase="Me pregunto si"]');
    ok(await page.inputValue('#foro-body') === 'Leí el texto. Me pregunto si ', 'inserta donde está el cursor, con espacio: ' + JSON.stringify(await page.inputValue('#foro-body')));
    if (await page.isVisible('[data-action="foro-responder"]')) {
      await page.click('[data-action="foro-responder"]'); await page.waitForTimeout(300);
      ok(await page.locator('.fr-barra[data-para^="resp-"]').count() === 1, 'respuesta: también tiene chips');
    }
    ok((await csp(page)).length === 0, 'sin violaciones de CSP: ' + JSON.stringify(await csp(page)));
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await nav(page, 'cursos'); await page.waitForTimeout(600);
    ok(await page.locator('.fr-detalle').count() === 0, 'alumna no ve la gestión de frases');
    await ctx.close(); }

  console.log('-- Carla (docente de Otro curso) personaliza las frases de Debates');
  { const { ctx, page, errores } = await abrir(browser, U.carla);
    await entrar(page); await nav(page, 'cursos'); await page.waitForTimeout(800);
    await page.click('.cu-curso:has-text("Otro curso") .fr-detalle summary'); await page.waitForTimeout(600);
    const sec = '.cu-curso:has-text("Otro curso") .fr-seccion:has(h4:text("Debates"))';
    ok(await page.locator(sec + ' .fr-defecto').count() === 6, 'muestra las 6 de siempre');
    await page.fill(sec + ' .fr-input', 'Mi frase <b>x</b>');
    await page.click(sec + ' [data-action="frase-agregar"]'); await page.waitForTimeout(800);
    ok(await page.locator(sec + ' .fr-item:not(.fr-defecto)').count() === 7, 'al agregar la primera, se copian las de siempre + la nueva (7)');
    ok(await page.isVisible(sec + ' .fr-item:has-text("Mi frase <b>x</b>")'), 'la frase con HTML se muestra como texto');
    await page.click(sec + ' .fr-item:has-text("Sostengo que") .fr-quitar'); await page.waitForTimeout(700);
    ok(await page.locator(sec + ' .fr-item').count() === 6, 'quita una frase');
    ok(await page.locator('.cu-curso:has-text("Otro curso") .fr-seccion:has(h4:text("Foros")) .fr-defecto').count() === 6, 'Foros sigue con las de siempre');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- Dani (alumno de Otro curso) ve las frases propias en el debate');
  { const { ctx, page, errores } = await abrir(browser, U.dani);
    await entrar(page); await nav(page, 'debates'); await page.waitForTimeout(700);
    await page.click('.card:has-text("papel o en pantalla")'); await page.waitForTimeout(800);
    await page.click('[data-action="debate-elegir"]:has-text("Papel")'); await page.waitForTimeout(900);
    const chips = page.locator('.fr-barra[data-para="debate-body"] .fr-chip');
    ok(await chips.count() === 6, 'debate: 6 frases propias del curso (' + await chips.count() + ')');
    ok(await page.locator('.fr-barra[data-para="debate-body"] .fr-chip:has-text("Sostengo que")').count() === 0, 'la frase quitada no aparece');
    await page.click('.fr-barra[data-para="debate-body"] .fr-chip[data-frase="Mi frase <b>x</b>"]');
    ok(await page.inputValue('#debate-body') === 'Mi frase <b>x</b> ' && await page.evaluate(() => window.__xss) === 0, 'inserta como texto plano');
    ok((await csp(page)).length === 0, 'sin violaciones de CSP');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- Celular 390 px');
  { const { ctx, page } = await abrir(browser, U.ana, { viewport: { width: 390, height: 800 } });
    await entrar(page); await page.evaluate(() => navigate('nuevo')); await page.waitForTimeout(600);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= 392), 'chips sin scroll horizontal en 390 px');
    await ctx.close(); }

  await browser.close(); fin();
})().catch(e => { console.error(e); process.exit(2); });
