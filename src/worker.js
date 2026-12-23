const ADMIN_EMAIL = 'miabloom314@gmail.com';
const SESSION_SECONDS = 60 * 60 * 24 * 7;
const enc = new TextEncoder();

function json(data, status=200, headers={}) {
  return new Response(JSON.stringify(data), {status, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store', ...headers}});
}
function page(assetPath, env) {
  return env.ASSETS.fetch(new Request(new URL(assetPath, 'https://assets.local')));
}
function randomId(bytes=32) {
  const a = new Uint8Array(bytes); crypto.getRandomValues(a);
  return Array.from(a, x => x.toString(16).padStart(2,'0')).join('');
}
async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(value));
  return Array.from(new Uint8Array(digest), x => x.toString(16).padStart(2,'0')).join('');
}
async function passwordHash(password, salt=randomId(16)) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name:'PBKDF2', salt:enc.encode(salt), iterations:100000, hash:'SHA-256'}, key, 256);
  const hash = Array.from(new Uint8Array(bits), x => x.toString(16).padStart(2,'0')).join('');
  return `${salt}.${hash}`;
}
async function verifyPassword(password, stored) {
  const [salt, expected] = (stored || '').split('.');
  if (!salt || !expected) return false;
  const actual = await passwordHash(password, salt);
  return actual.split('.')[1] === expected;
}
function cookie(value, maxAge=SESSION_SECONDS) {
  return `mb_session=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function getCookie(request) {
  const raw = request.headers.get('Cookie') || '';
  const item = raw.split(';').map(x=>x.trim()).find(x=>x.startsWith('mb_session='));
  return item ? item.slice('mb_session='.length) : '';
}
async function currentUser(request, env) {
  const token = getCookie(request); if (!token) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare(`SELECT u.id,u.name,u.email,u.status,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id_hash=? AND s.expires_at>?`).bind(hash, Math.floor(Date.now()/1000)).first();
  if (!row || row.status !== 'approved') return null;
  return row;
}
async function body(request) { try { return await request.json(); } catch { return {}; } }
async function api(request, env, url) {
  const path = url.pathname;
  if (path === '/api/register' && request.method === 'POST') {
    const b = await body(request); const name=String(b.name||'').trim(); const email=String(b.email||'').trim().toLowerCase(); const password=String(b.password||'');
    if (name.length<2 || name.length>80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length<10 || password.length>200) return json({error:'Isi nama dan email dengan benar. Password minimal 10 karakter.'},400);
    if (email === ADMIN_EMAIL) return json({error:'Email admin tidak dapat didaftarkan sebagai member.'},400);
    const id=randomId(16), hash=await passwordHash(password);
    try { await env.DB.prepare('INSERT INTO users(id,name,email,password_hash,status,role) VALUES(?,?,?,? ,\'pending\',\'member\')').bind(id,name,email,hash).run(); }
    catch { return json({error:'Email sudah terdaftar. Silakan login atau hubungi admin.'},409); }
    return json({message:'Pendaftaran diterima. Akun menunggu persetujuan admin.'},201);
  }
  if (path === '/api/login' && request.method === 'POST') {
    const b=await body(request); const email=String(b.email||'').trim().toLowerCase(); const password=String(b.password||'');
    const user=await env.DB.prepare('SELECT id,password_hash,status,role FROM users WHERE email=?').bind(email).first();
    if (!user || !(await verifyPassword(password,user.password_hash))) return json({error:'Email atau password tidak cocok.'},401);
    if (user.status !== 'approved') return json({error:user.status==='pending'?'Akun masih menunggu persetujuan admin.':user.status==='rejected'?'Pendaftaran belum disetujui.':'Akun sedang dinonaktifkan.'},403);
    const token=randomId(32), hash=await sha256(token), expires=Math.floor(Date.now()/1000)+SESSION_SECONDS;
    await env.DB.prepare('INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)').bind(hash,user.id,expires).run();
    return json({message:'Login berhasil.', role:user.role},200,{'set-cookie':cookie(token)});
  }
  if (path === '/api/logout' && request.method === 'POST') {
    const token=getCookie(request); if(token) await env.DB.prepare('DELETE FROM sessions WHERE id_hash=?').bind(await sha256(token)).run();
    return json({message:'Keluar berhasil.'},200,{'set-cookie':cookie('',0)});
  }
  if (path === '/api/me' && request.method === 'GET') {
    const user=await currentUser(request,env); return user?json({user}):json({user:null},401);
  }
  if (path === '/api/admin/bootstrap' && request.method === 'POST') {
    const b=await body(request);
    if (!env.ADMIN_BOOTSTRAP_TOKEN || b.token !== env.ADMIN_BOOTSTRAP_TOKEN) return json({error:'Token setup tidak valid.'},403);
    const email=String(b.email||'').trim().toLowerCase(); const password=String(b.password||'');
    if(email!==ADMIN_EMAIL || password.length<12) return json({error:'Email admin harus sesuai dan password minimal 12 karakter.'},400);
    const existing=await env.DB.prepare('SELECT id FROM users WHERE email=?').bind(ADMIN_EMAIL).first();
    const id=existing?.id || randomId(16), hash=await passwordHash(password);
    await env.DB.prepare(`INSERT INTO users(id,name,email,password_hash,status,role) VALUES(?,?,?,?, 'approved','admin') ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash,status='approved',role='admin',updated_at=CURRENT_TIMESTAMP`).bind(id,'MIABLOOM Admin',ADMIN_EMAIL,hash).run();
    return json({message:'Admin berhasil disiapkan. Hapus ADMIN_BOOTSTRAP_TOKEN setelah setup.'});
  }
  const user=await currentUser(request,env);
  if (!user || user.role!=='admin') return json({error:'Akses admin ditolak.'},403);
  if (path === '/api/admin/users' && request.method === 'GET') {
    const rows=await env.DB.prepare('SELECT id,name,email,status,role,created_at FROM users WHERE role=\'member\' ORDER BY created_at DESC').all(); return json({users:rows.results||[]});
  }
  const action=path.match(/^\/api\/admin\/users\/([a-f0-9]+)\/(approve|reject|disable|enable)$/);
  if (action && request.method==='POST') {
    const [,id,verb]=action; const status={approve:'approved',reject:'rejected',disable:'disabled',enable:'approved'}[verb];
    const result=await env.DB.prepare('UPDATE users SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND role=\'member\'').bind(status,id).run();
    if (!result.meta?.changes) return json({error:'Member tidak ditemukan.'},404);
    if (status!=='approved') await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(id).run();
    return json({message:'Status member diperbarui.'});
  }
  return json({error:'Endpoint tidak ditemukan.'},404);
}

export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if (url.pathname.startsWith('/api/')) return api(request,env,url);
    if (url.pathname==='/login' || url.pathname==='/register' || url.pathname==='/admin') {
      const user=await currentUser(request,env);
      if (url.pathname==='/admin' && (!user || user.role!=='admin')) return Response.redirect(new URL('/login',url),302);
      if ((url.pathname==='/login'||url.pathname==='/register') && user) return Response.redirect(new URL(user.role==='admin'?'/admin':'/',url),302);
      return page(url.pathname==='/admin'?'/admin.html':url.pathname==='/register'?'/register.html':'/login.html',env);
    }
    const user=await currentUser(request,env);
    if (!user) return Response.redirect(new URL('/login',url),302);
    if (url.pathname==='/') return page('/home.html',env);
    if (url.pathname==='/app.html') return page('/app.html',env);
    if (url.pathname==='/admin.html') return user.role==='admin'?page('/admin.html',env):Response.redirect(new URL('/',url),302);
    return page(url.pathname,env);
  }
};
