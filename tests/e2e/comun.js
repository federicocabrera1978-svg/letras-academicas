// Utilidades compartidas por los E2E nuevos (diciembre 2026). Ver README.
const jwt = require('jsonwebtoken');
const BASE = process.env.BASE || 'http://localhost:8080';
const SECRET = 'e2e-secret-e2e-secret-e2e-secret-0123456789';
const U = {
  admin: { id:'00000000-0000-0000-0000-00000000000a', email:'federico.admin@gmail.com', name:'Federico' },
  ana:   { id:'00000000-0000-0000-0000-000000000001', email:'ana.alumna@gmail.com', name:'Ana' },
  beto:  { id:'00000000-0000-0000-0000-000000000002', email:'beto.alumno@gmail.com', name:'Beto' },
  carla: { id:'00000000-0000-0000-0000-000000000003', email:'carla.profe@gmail.com', name:'Carla' },
  dani:  { id:'00000000-0000-0000-0000-000000000004', email:'dani.otro@gmail.com', name:'Dani' },
  nuevo: { id:'00000000-0000-0000-0000-000000000005', email:'ana-alumna@hotmail.com', name:'Ana Nueva' },
  eva:   { id:'00000000-0000-0000-0000-000000000006', email:'eva@gmail.com', name:'Eva' },
};
const res = { oks: 0, fallas: 0 };
const ok = (c, m) => { if (c) { res.oks++; console.log('  ok:', m); } else { res.fallas++; console.log('  FAIL:', m); } };
function sesion(u) {
  const now = Math.floor(Date.now()/1000);
  const user_metadata = { full_name: u.name, avatar_url: 'https://lh3.googleusercontent.com/a/test-' + u.id.slice(-2) };
  const access_token = jwt.sign({ sub:u.id, role:'authenticated', aud:'authenticated', email:u.email, user_metadata, exp: now + 3600 }, SECRET);
  return { access_token, token_type:'bearer', expires_in:3600, expires_at: now + 3600, refresh_token:'fake',
    user: { id:u.id, aud:'authenticated', role:'authenticated', email:u.email, user_metadata, app_metadata:{ provider:'google' } } };
}
// opts.init: script extra que corre antes que la app (p. ej. un SpeechRecognition falso)
async function abrir(browser, u, opts = {}) {
  const { init, ...ctxOpts } = opts;
  const ctx = await browser.newContext(ctxOpts);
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
  if (init) await page.addInitScript(init);
  const resp = await page.goto(BASE + '/');
  return { ctx, page, errores, resp };
}
const csp = page => page.evaluate(() => window.__csp);
// (en local no hay servidor de Realtime: los errores del WebSocket no cuentan)
const errReales = e => e.filter(x => !/googleusercontent|ui-avatars|ERR_|Failed to load resource|WebSocket|realtime/i.test(x));
const nav = async (page, p) => { await page.click(`.nav-item[data-page="${p}"]`); await page.waitForTimeout(500); };
const entrar = page => page.waitForSelector('#sidebar:not(.hidden)', { timeout: 8000 });
const fin = () => { console.log(`== ${res.oks} ok, ${res.fallas} fallas`); process.exit(res.fallas ? 1 : 0); };
module.exports = { BASE, U, ok, sesion, abrir, csp, errReales, nav, entrar, fin, res };
