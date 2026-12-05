// E2E de alta cerrada (d01): pantalla de espera, código del docente, pedido de acceso y aprobación del admin.
// BASE=http://localhost:8080 node e2e_alta.js   (base nueva con TODAS las migraciones; ver README)
const { chromium } = require('playwright-core');
const jwt = require('jsonwebtoken');
const BASE = process.env.BASE || 'http://localhost:8080';
const SECRET = 'e2e-secret-e2e-secret-e2e-secret-0123456789';
const U = {
  admin: { id:'00000000-0000-0000-0000-00000000000a', email:'federico.admin@gmail.com', name:'Federico' },
  ana:   { id:'00000000-0000-0000-0000-000000000001', email:'ana.alumna@gmail.com', name:'Ana' },
  carla: { id:'00000000-0000-0000-0000-000000000003', email:'carla.profe@gmail.com', name:'Carla' },
  nuevo: { id:'00000000-0000-0000-0000-000000000005', email:'ana-alumna@hotmail.com', name:'Ana Nueva' },
  eva:   { id:'00000000-0000-0000-0000-000000000006', email:'eva@gmail.com', name:'Eva' },
};
let fallas = 0, oks = 0;
const ok = (c, m) => { if (c) { oks++; console.log('  ok:', m); } else { fallas++; console.log('  FAIL:', m); } };
function sesion(u) {
  const now = Math.floor(Date.now()/1000);
  const user_metadata = { full_name: u.name, avatar_url: 'https://lh3.googleusercontent.com/a/test-' + u.id.slice(-2) };
  const access_token = jwt.sign({ sub:u.id, role:'authenticated', aud:'authenticated', email:u.email, user_metadata, exp: now + 3600 }, SECRET);
  return { access_token, token_type:'bearer', expires_in:3600, expires_at: now + 3600, refresh_token:'fake',
    user: { id:u.id, aud:'authenticated', role:'authenticated', email:u.email, user_metadata, app_metadata:{ provider:'google' } } };
}
async function abrir(browser, u, opts = {}) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  const errores = [];
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errores.push('console: ' + m.text()); });
  page.on('dialog', d => { page._dialogs = (page._dialogs||[]).concat(d.message()); d.accept(); });
  await page.addInitScript(([s]) => {
    window.__csp = []; window.__xss = 0;
    document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
    if (s && !sessionStorage.getItem('__set')) { localStorage.setItem('letras-academicas-auth', JSON.stringify(s)); sessionStorage.setItem('__set', '1'); }
  }, [u ? sesion(u) : null]);
  await page.goto(BASE + '/');
  return { ctx, page, errores };
}
const csp = page => page.evaluate(() => window.__csp);
// (en local no hay servidor de Realtime: los errores del WebSocket no cuentan)
const errReales = e => e.filter(x => !/googleusercontent|ui-avatars|ERR_|Failed to load resource|WebSocket|realtime/i.test(x));
const nav = async (page, p) => { await page.click(`.nav-item[data-page="${p}"]`); await page.waitForTimeout(500); };
const XSS = '<img src=x onerror="window.__xss=1">Soy nueva';

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  console.log(`== Base: ${BASE} (alta cerrada)`);

  console.log('-- Cuenta nueva sin curso: pantalla de espera y pedido de acceso');
  { const { ctx, page, errores } = await abrir(browser, U.nuevo);
    await page.waitForSelector('#cu-codigo', { timeout: 8000 });
    ok(!(await page.isVisible('#sidebar')), 'sin curso: no ve el menú');
    ok(await page.isVisible('text=todavía no estás en ningún curso'), 'mensaje de espera');
    ok(await page.locator('.card').count() === 0, 'sin curso: no ve textos');
    await page.fill('#cu-codigo', 'GENERAL'); await page.click('[data-action="cu-unirme"]'); await page.waitForTimeout(700);
    ok(/no existe/.test(await page.textContent('#cu-msg-codigo')), 'el código viejo GENERAL ya no sirve');
    await page.fill('#cu-codigo', 'x!'); await page.click('[data-action="cu-unirme"]'); await page.waitForTimeout(300);
    ok(/Revisá el código/.test(await page.textContent('#cu-msg-codigo')), 'código mal formado se avisa sin llamar a la base');
    await page.fill('#cu-mensaje', XSS); await page.click('[data-action="cu-pedir"]'); await page.waitForTimeout(800);
    ok(await page.isVisible('text=El admin todavía no respondió'), 'pedido enviado: queda pendiente');
    await page.reload(); await page.waitForSelector('#cu-solicitud', { timeout: 8000 }); await page.waitForTimeout(800);
    ok(await page.isVisible('text=El admin todavía no respondió'), 'al recargar sigue en espera con el pedido pendiente');
    await page.click('[data-action="cu-revisar"]'); await page.waitForTimeout(800);
    ok(!(await page.isVisible('#sidebar')), 'revisar sin aprobación: sigue en espera');
    ok((await csp(page)).length === 0, 'sin violaciones de CSP: ' + JSON.stringify(await csp(page)));
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  let codGeneral;
  console.log('-- Admin: ve el pedido (como texto), el código de General y aprueba');
  { const { ctx, page, errores } = await abrir(browser, U.admin);
    await page.waitForSelector('#sidebar:not(.hidden)', { timeout: 8000 });
    await nav(page, 'cursos'); await page.waitForTimeout(800);
    ok(await page.isVisible('text=Pedidos de acceso (1)'), 'admin ve 1 pedido pendiente');
    ok(await page.isVisible('text=' + XSS), 'el mensaje con HTML se muestra como texto');
    ok(await page.evaluate(() => window.__xss) === 0, 'el HTML del mensaje no se ejecuta');
    codGeneral = (await page.locator('.cu-curso:has-text("General") .cu-cod').textContent()).trim();
    ok(/^[0-9A-F]{8}$/.test(codGeneral), 'admin ve el código de General: ' + codGeneral.replace(/./g, '•'));
    await page.selectOption('.cu-solic select', { label: 'General' });
    await page.click('[data-action="cu-aprobar"]'); await page.waitForTimeout(900);
    ok(await page.isVisible('text=No hay pedidos pendientes'), 'aprobado: no quedan pedidos');
    ok((await csp(page)).length === 0, 'sin violaciones de CSP');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- Cuenta aprobada: entra a la app');
  { const { ctx, page, errores } = await abrir(browser, U.nuevo);
    await page.waitForSelector('#sidebar:not(.hidden)', { timeout: 8000 });
    ok(await page.isVisible('text=Bienvenido/a'), 'aprobada: entra directo al inicio');
    await page.waitForSelector('#textos-list, .card', { timeout: 3000 }).catch(() => {});
    await nav(page, 'textos');
    ok(await page.locator('#textos-list .card').count() >= 2, 'aprobada: ve los textos de General');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  let codOtro;
  console.log('-- Carla (docente de OTRO): ve y regenera su código; no ve el de General');
  { const { ctx, page, errores } = await abrir(browser, U.carla);
    await page.waitForSelector('#sidebar:not(.hidden)', { timeout: 8000 });
    await nav(page, 'cursos'); await page.waitForTimeout(800);
    ok((await page.locator('.cu-curso:has-text("Otro curso") .cu-cod').textContent()).trim() === 'OTRO01', 'docente ve el código de su curso');
    ok(!(await page.isVisible('text=Pedidos de acceso')), 'docente no ve pedidos de acceso (los resuelve el admin)');
    await page.click('.cu-curso:has-text("Otro curso") [data-action="cu-regenerar"]'); await page.waitForTimeout(800);
    codOtro = (await page.locator('.cu-curso:has-text("Otro curso") .cu-cod').textContent()).trim();
    ok(/^[0-9A-F]{8}$/.test(codOtro), 'docente genera un código nuevo');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- Ana (alumna de General): sigue entrando, no ve códigos, se une a otro curso');
  { const { ctx, page, errores } = await abrir(browser, U.ana);
    await page.waitForSelector('#sidebar:not(.hidden)', { timeout: 8000 });
    ok(true, 'miembro existente entra sin pasar por la espera');
    await nav(page, 'cursos'); await page.waitForTimeout(800);
    ok(await page.locator('.cu-cod').count() === 0, 'alumna no ve el código de su curso');
    await page.fill('#cu-codigo-otro', 'OTRO01'); await page.click('[data-action="cu-unirme-otro"]'); await page.waitForTimeout(800);
    ok(/no existe/.test(await page.textContent('#cu-msg-otro')), 'el código viejo de OTRO deja de servir al regenerarlo');
    await page.fill('#cu-codigo-otro', codOtro.toLowerCase()); await page.click('[data-action="cu-unirme-otro"]'); await page.waitForTimeout(1200);
    await nav(page, 'cursos'); await page.waitForTimeout(600);
    ok(await page.locator('.cu-curso').count() === 2, 'alumna se une a Otro curso con el código nuevo (en minúsculas)');
    await nav(page, 'nuevo');
    ok(await page.isVisible('#f-curso'), 'con dos cursos, al publicar elige el curso');
    await page.selectOption('#f-curso', { label: 'Otro curso' });
    await page.fill('#f-title', 'Texto de Ana en Otro');
    await page.click('#editor-container .ql-editor'); await page.keyboard.type('Hola Otro curso');
    await page.click('#btn-pub'); await page.waitForTimeout(1000);
    ok(await page.isVisible('text=Texto de Ana en Otro'), 'publica en el curso elegido');
    ok((await csp(page)).length === 0, 'sin violaciones de CSP');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- Carla ve el texto de Ana en su curso');
  { const { ctx, page } = await abrir(browser, U.carla);
    await page.waitForSelector('#sidebar:not(.hidden)', { timeout: 8000 });
    await nav(page, 'textos');
    ok(await page.isVisible('#textos-list .card:has-text("Texto de Ana en Otro")'), 'el texto quedó en Otro curso');
    await ctx.close(); }

  console.log('-- Eva (nueva) entra con el código de General, en celular');
  { const { ctx, page, errores } = await abrir(browser, U.eva, { viewport: { width: 390, height: 800 } });
    await page.waitForSelector('#cu-codigo', { timeout: 8000 });
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= 392), 'espera sin scroll horizontal en 390 px');
    await page.fill('#cu-codigo', codGeneral); await page.press('#cu-codigo', 'Enter');
    await page.waitForSelector('#sidebar:not(.hidden)', { timeout: 8000 }).catch(() => {});
    ok(await page.isVisible('text=Bienvenido/a'), 'con el código correcto entra a la app');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- anon: la portada sigue igual');
  { const { ctx, page, errores } = await abrir(browser, null);
    await page.waitForSelector('#landing-textos .lp-card', { timeout: 5000 }).catch(() => {});
    ok(await page.locator('#landing-textos .lp-card').count() >= 1, 'destacados visibles sin login');
    ok((await csp(page)).length === 0 && errReales(errores).length === 0, 'sin CSP ni errores');
    await ctx.close(); }

  await browser.close();
  console.log(`== ${oks} ok, ${fallas} fallas`);
  process.exit(fallas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
