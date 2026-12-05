// E2E del informe de participación. Siembra datos con fechas pasadas (psql, superusuario, sin triggers).
// BASE=http://localhost:8080 node e2e_informe.js
const { chromium } = require('playwright-core');
const { execSync } = require('child_process');
const fs = require('fs');
const { BASE, U, ok, abrir, csp, errReales, nav, entrar, fin } = require('./comun');
const DB = process.env.E2E_DB || 'e2e';
execSync(`psql -X -q -d ${DB} -v ON_ERROR_STOP=1`, { input: `
  set session_replication_role = replica;
  update textos set created_at = now() where curso_id is not null;
  insert into textos (title, author_username, author_name, type, body, curso_id, author_id, created_at, entregada_tarde)
    values ('Ana mes pasado', 'anaalumna', 'Ana', 'ensayo', 'x', '20000000-0000-0000-0000-000000000001', '${U.ana.id}', date_trunc('month', now() at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires' - interval '10 days', true);
  update perfiles set name = '=1+1 Beto' where id = '${U.beto.id}';
  update perfiles set name = '<img src=x onerror=window.__xss++>Dani' where id = '${U.dani.id}';
  set session_replication_role = origin;` });

(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  console.log(`== Base: ${BASE} (informe de participación)`);

  console.log('-- Alumna: no ve el informe');
  { const { ctx, page, errores } = await abrir(browser, U.ana);
    await entrar(page); await page.waitForTimeout(500);
    ok(await page.isHidden('#nav-informe'), 'alumna: sin "Participación" en el menú');
    await page.evaluate(() => navigate('informe')); await page.waitForTimeout(800);
    ok(await page.isVisible('text=Solo docentes del curso o admin.'), 'entrando a mano: aviso y sin datos');
    const r = await page.evaluate(async () => { const { data, error } = await db.rpc('informe_participacion', { p_curso: '20000000-0000-0000-0000-000000000001' }); return { data, code: error?.code }; });
    ok(!r.data && r.code === '42501', 'la API le niega el informe (42501)');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- Admin: informe de General');
  { const { ctx, page, errores } = await abrir(browser, U.admin, { acceptDownloads: true });
    await entrar(page); await page.waitForTimeout(500);
    ok(await page.isVisible('#nav-informe'), 'admin: "Participación" en el menú');
    await nav(page, 'informe'); await page.waitForSelector('#inf-resumen', { timeout: 6000 });
    await page.selectOption('#inf-curso', { label: 'General' }); await page.waitForTimeout(800);
    const filas = page.locator('#inf-resumen tbody tr');
    ok(await filas.count() === 6, '6 meses por defecto (' + await filas.count() + ')');
    const ult = await filas.nth(5).innerText(), ant = await filas.nth(4).innerText();
    ok(/2 de 2/.test(ult) && /▲ \+1/.test(ult), 'este mes: escribieron 2 de 2, ▲ +1 (' + ult.replace(/\s+/g, ' ') + ')');
    ok(/1 de 2/.test(ant) && /\t1$/.test(ant.trim()) || /1 de 2[\s\S]*1\s*$/.test(ant), 'mes pasado: 1 de 2 y 1 entrega tarde (' + ant.replace(/\s+/g, ' ') + ')');
    ok(await page.locator('.inf-col').count() === 6, 'gráfico de tendencia con 6 barras');
    ok(/escribieron por mes/.test(await page.getAttribute('.inf-barras', 'aria-label')), 'el gráfico tiene descripción accesible');
    const meses = await page.locator('#inf-mes-detalle option').evaluateAll(o => o.map(x => x.value));
    await page.selectOption('#inf-mes-detalle', meses[4]); await page.waitForTimeout(300);
    ok(await page.locator('#inf-detalle tr.inf-nada:has-text("=1+1 Beto")').count() === 1, 'detalle mes pasado: Beto sin actividad');
    ok(await page.isVisible('#inf-detalle >> text=1 de 2 sin actividad'), 'resumen de quién no participó');
    await page.selectOption('#inf-meses', '12'); await page.waitForTimeout(800);
    ok(await filas.count() === 12, 'período de 12 meses');

    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="inf-csv"]')]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    ok(/^participacion-general-\d{4}-\d{2}-\d{2}\.csv$/.test(dl.suggestedFilename()), 'CSV: nombre de archivo (' + dl.suggestedFilename() + ')');
    ok(csv.startsWith('\ufeffmes;alumno;textos;devoluciones;foros_y_debates;entregas_tarde'), 'CSV: BOM y encabezado');
    ok(csv.trim().split('\r\n').length === 1 + 24, 'CSV: 12 meses × 2 alumnos');
    ok(csv.includes(";'=1+1 Beto;") && !csv.includes(';=1+1'), 'CSV: neutraliza fórmulas');

    await page.emulateMedia({ media: 'print' });
    ok(await page.isHidden('#sidebar') && await page.isHidden('.inf-controles') && await page.isVisible('.inf-titulo-print'), 'impresión: sin menú ni controles, con título');
    ok(/General/.test(await page.textContent('.inf-titulo-print')), 'impresión: título con el curso');
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => { window.__print = 0; window.print = () => window.__print++; });
    await page.click('[data-action="inf-imprimir"]');
    ok(await page.evaluate(() => window.__print) === 1, 'botón Imprimir / PDF abre el diálogo de impresión');
    ok((await csp(page)).length === 0, 'sin violaciones de CSP: ' + JSON.stringify(await csp(page)));
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  console.log('-- Docente de Otro curso');
  { const { ctx, page, errores } = await abrir(browser, U.carla);
    await entrar(page); await page.waitForTimeout(500);
    await nav(page, 'informe'); await page.waitForSelector('#inf-resumen', { timeout: 6000 });
    const opts = await page.locator('#inf-curso option').allTextContents();
    ok(opts.length === 1 && opts[0] === 'Otro curso', 'solo sus cursos (' + opts.join(', ') + ')');
    ok(await page.locator('#inf-detalle th:has-text("<img src=x onerror=window.__xss++>Dani")').count() === 1, 'nombres como texto');
    ok(await page.evaluate(() => window.__xss) === 0 && await page.locator('#inf-detalle img').count() === 0, 'sin XSS');
    ok(errReales(errores).length === 0, 'sin errores JS: ' + JSON.stringify(errReales(errores)));
    await ctx.close(); }

  await browser.close(); fin();
})().catch(e => { console.error(e); process.exit(2); });
