// E2E del dictado por voz: con un SpeechRecognition falso (Chrome headless no tiene micrófono).
// BASE=http://localhost:8080 node e2e_dictado.js
const { chromium } = require('playwright-core');
const { BASE, U, ok, abrir, csp, errReales, nav, entrar, fin } = require('./comun');

// Reconocimiento falso: al empezar "dice" una frase (o la que se ponga en window.__frase)
const FALSO = () => {
  window.__inicios = 0;
  window.webkitSpeechRecognition = window.SpeechRecognition = class {
    start() { window.__inicios++; this._on = true;
      setTimeout(() => { if (!this._on) return;
        const r = [{ transcript: window.__frase || 'hola mundo', confidence: 0.9 }]; r.isFinal = true;
        this.onresult && this.onresult({ resultIndex: 0, results: [r] }); }, 50); }
    stop() { this._on = false; setTimeout(() => this.onend && this.onend(), 10); }
    abort() { this.stop(); }
  };
};
const SIN_SOPORTE = () => { delete window.webkitSpeechRecognition; delete window.SpeechRecognition;
  Object.defineProperty(window, 'webkitSpeechRecognition', { value: undefined }); Object.defineProperty(window, 'SpeechRecognition', { value: undefined }); };

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  console.log(`== Base: ${BASE} (dictado por voz)`);

  console.log('-- Encabezado Permissions-Policy');
  { const { ctx, resp } = await abrir(browser, null);
    const pp = resp.headers()['permissions-policy'] || '';
    ok(/microphone=\(self\)/.test(pp) && /camera=\(\)/.test(pp) && /geolocation=\(\)/.test(pp), 'microphone=(self), el resto sigue bloqueado: ' + pp);
    await ctx.close(); }

  console.log('-- Ana con soporte de dictado');
  { const { ctx, page, errores } = await abrir(browser, U.ana, { init: FALSO });
    await entrar(page);
    await nav(page, 'nuevo'); await page.waitForTimeout(400);
    ok(await page.isVisible('.dict-boton[data-destino="quill"]'), 'editor de textos: aparece 🎤 Dictar');
    await page.click('#editor-container .ql-editor'); await page.keyboard.type('Empiezo así.');
    await page.click('.dict-boton[data-destino="quill"]'); await page.waitForTimeout(300);
    ok(await page.getAttribute('.dict-boton[data-destino="quill"]', 'aria-pressed') === 'true', 'botón queda activo (aria-pressed)');
    const txt = await page.evaluate(() => quillEditor.getText());
    ok(/Empiezo así\. Hola mundo/.test(txt), 'el dictado se inserta en el editor, con espacio y mayúscula: ' + JSON.stringify(txt.trim()));
    await page.click('.dict-boton[data-destino="quill"]'); await page.waitForTimeout(200);
    ok(await page.getAttribute('.dict-boton[data-destino="quill"]', 'aria-pressed') === 'false', 'segundo clic detiene el dictado');
    // HTML dictado = texto
    await page.evaluate(() => { window.__frase = '<img src=x onerror="window.__xss=1">'; });
    await page.click('.dict-boton[data-destino="quill"]'); await page.waitForTimeout(300);
    await page.click('.dict-boton[data-destino="quill"]');
    ok(await page.evaluate(() => window.__xss) === 0 && await page.locator('.ql-editor img').count() === 0, 'HTML dictado queda como texto en el editor');
    await page.evaluate(() => { window.__frase = 'hola mundo'; });
    // devolución de un texto
    await nav(page, 'textos');
    await page.click('#textos-list .card:has-text("Texto Beto destacado")'); await page.waitForTimeout(500);
    ok(await page.isVisible('.dict-boton[data-destino="com-body"]'), 'devoluciones: aparece 🎤 Dictar');
    await page.click('.dict-boton[data-destino="com-body"]'); await page.waitForTimeout(300);
    ok(await page.inputValue('#com-body') === 'Hola mundo', 'dictado en la devolución');
    await nav(page, 'dashboard');
    ok(await page.evaluate(() => dictadoActivo === null), 'cambiar de vista detiene el dictado');
    // foros (si existen en la base)
    await nav(page, 'foros'); await page.waitForTimeout(600);
    ok((await csp(page)).length === 0, 'sin violaciones de CSP: ' + JSON.stringify(await csp(page)));
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- Admin: foro y debate');
  { const { ctx, page, errores } = await abrir(browser, U.admin, { init: FALSO });
    await entrar(page);
    await nav(page, 'foros'); await page.waitForTimeout(600);
    await page.click('summary:has-text("Abrir un foro nuevo")');
    ok(await page.isVisible('.dict-boton[data-destino="fo-consigna"]'), 'consigna del foro: 🎤');
    await page.fill('#fo-titulo', 'Foro dictado');
    await page.click('.dict-boton[data-destino="fo-consigna"]'); await page.waitForTimeout(300);
    await page.click('.dict-boton[data-destino="fo-consigna"]');
    ok(await page.inputValue('#fo-consigna') === 'Hola mundo', 'dictado en la consigna');
    await page.click('[data-action="foro-crear"]'); await page.waitForTimeout(900);
    ok(await page.isVisible('.dict-boton[data-destino="foro-body"]'), 'mensaje del foro: 🎤');
    await page.fill('#foro-body', 'x'.repeat(4995));
    await page.click('.dict-boton[data-destino="foro-body"]'); await page.waitForTimeout(300);
    await page.click('.dict-boton[data-destino="foro-body"]');
    ok((await page.inputValue('#foro-body')).length === 5000, 'respeta el máximo de caracteres del campo');
    await nav(page, 'debates'); await page.waitForTimeout(600);
    await page.click('summary:has-text("debate")').catch(() => {});
    ok(await page.locator('#de-posturas + .dict-barra').count() === 0, 'la lista de posturas no lleva dictado');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- Navegador sin soporte');
  { const { ctx, page, errores } = await abrir(browser, U.ana, { init: SIN_SOPORTE });
    await entrar(page);
    await nav(page, 'nuevo'); await page.waitForTimeout(400);
    ok(await page.locator('.dict-boton').count() === 0, 'sin soporte: no aparece ningún botón de dictado');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  await browser.close(); fin();
})().catch(e => { console.error(e); process.exit(2); });
