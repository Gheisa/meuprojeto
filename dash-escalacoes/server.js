// Dashboard de Escalações – Movidesk
// Servidor sem dependências (Node.js 18+). O token da API fica só aqui, em variável de ambiente.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------- Configuração (variáveis de ambiente) ----------
const env = process.env;
const CFG = {
  port: Number(env.PORT || 3000),
  token: env.MOVIDESK_TOKEN || '',
  password: env.DASH_PASSWORD || (process.argv.includes('--exemplo') ? 'teste' : ''),
  secret: env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  refreshMin: Number(env.REFRESH_MINUTES ?? 2) === 0 ? 0 : Math.max(1, Number(env.REFRESH_MINUTES || 2)),
  minGapMs: Number(env.MOVIDESK_MIN_GAP_MS || 6500), // intervalo mínimo entre chamadas à API (limite de ~10 req/min)
  pastRefreshMin: 60,
  mock: env.MOCK === '1' || process.argv.includes('--exemplo'),
  ticketUrl: env.MOVIDESK_TICKET_URL || '', // ex.: https://suaempresa.movidesk.com/Ticket/Edit/{id}
  includeActions: env.INCLUDE_ACTIONS !== '0',
  secureCookie: env.COOKIE_SECURE === '1',
  fields: {
    status: Number(env.FIELD_STATUS || 253340),
    prioridade: Number(env.FIELD_PRIORIDADE || 253341),
    dataEsc: Number(env.FIELD_DATA_ESCALACAO || 253342),
    dataConc: Number(env.FIELD_DATA_CONCLUSAO || 253343),
  },
};
const API = env.MOVIDESK_API_URL || 'https://api.movidesk.com/public/v1';
const PUB = path.join(__dirname, 'public');
const HOLIDAYS = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, 'feriados.json'), 'utf8')).datas);

CFG.local = !CFG.password; // sem senha = modo local (só este computador, sem login)
CFG.host = CFG.local ? '127.0.0.1' : (env.HOST || '0.0.0.0');
if (!CFG.mock && !CFG.token) { console.error('Defina MOVIDESK_TOKEN (ou MOCK=1 para dados de exemplo).'); process.exit(1); }

// ---------- Datas e dias úteis (fuso America/Sao_Paulo) ----------
const spDate = d => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); // AAAA-MM-DD
const today = () => spDate(new Date());
const nextDay = s => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const isBD = s => { const w = new Date(s + 'T12:00:00Z').getUTCDay(); return w !== 0 && w !== 6 && !HOLIDAYS.has(s); };
function addBD(s, n) { let d = s; while (n > 0) { d = nextDay(d); if (isBD(d)) n--; } return d; }
function bdBetween(a, b) { if (!a || !b || b <= a) return 0; let n = 0, d = a; while (d < b) { d = nextDay(d); if (isBD(d)) n++; } return n; }
// Datas do Movidesk: campos de data vêm como "AAAA-MM-DDT00:00:00"; datas de sistema em UTC.
const fieldDate = v => (v && /^\d{4}-\d{2}-\d{2}/.test(v)) ? v.slice(0, 10) : null;
const sysDate = v => { if (!v) return null; const d = new Date(/Z|[+-]\d{2}:?\d{2}$/.test(v) ? v : v + 'Z'); return isNaN(d) ? null : spDate(d); };

// ---------- Normalização ----------
const plain = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function normStatus(t) {
  const s = plain(t);
  if (!s.trim()) return 'Sem status';
  if (s.includes('resolv') || s.includes('conclu')) return 'Concluída';
  if (s.includes('fabrica')) return 'Aguardando fábrica';
  if (s.includes('cliente')) return 'Aguardando cliente';
  if (s.includes('andamento')) return 'Em andamento';
  return String(t).replace(/^escala[cç][aã]o\s*[-–—]\s*/i, '').trim() || 'Sem status';
}
function normPrioridade(t) {
  if (!t) return { label: 'Sem prioridade', sla: null };
  const m = String(t).match(/(\d+)\s*d\.?\s*u/i);
  const s = plain(t);
  let sla = m ? Number(m[1]) : s.startsWith('urg') ? 1 : (s.startsWith('med') || s.startsWith('alt')) ? 3 : (s.startsWith('baix') || s.startsWith('norm')) ? 5 : null;
  let label = String(t).replace(/\s*\(.*?\)\s*/g, '').trim();
  if (/^m[eé]di/i.test(label)) label = 'Média';
  return { label, sla };
}
const cadencia = sla => sla == null ? null : sla <= 1 ? 1 : sla <= 3 ? 2 : 5; // dias úteis entre atualizações

function fieldOf(t, id) { return (t.customFieldValues || []).find(c => c.customFieldId === id); }
function itemText(cf) { if (!cf) return ''; const it = (cf.items || []).map(i => i.customFieldItem).filter(Boolean); return it.length ? it.join(', ') : (cf.value || ''); }

function normalize(t, hoje) {
  const F = CFG.fields;
  const statusRaw = itemText(fieldOf(t, F.status));
  const prioRaw = itemText(fieldOf(t, F.prioridade));
  const st = normStatus(statusRaw);
  const pr = normPrioridade(prioRaw);
  const ini = fieldDate(fieldOf(t, F.dataEsc)?.value);
  const fim = fieldDate(fieldOf(t, F.dataConc)?.value);
  const concluida = st === 'Concluída';
  const cli = (t.clients || [])[0] || {};
  const internas = (t.actions || []).filter(a => a.type === 1).map(a => a.createdDate).filter(Boolean).sort();
  const ultimaInterna = internas.length ? sysDate(internas[internas.length - 1]) : null;
  const ultimaAtualizacao = sysDate(t.lastUpdate);
  const prazo = ini && pr.sla != null ? addBD(ini, pr.sla) : null;

  let situacao = 'sem_dados', duDecorridos = null;
  if (ini && pr.sla != null) {
    if (concluida && fim) { duDecorridos = bdBetween(ini, fim); situacao = duDecorridos <= pr.sla ? 'dentro' : 'fora'; }
    else if (!concluida) { duDecorridos = bdBetween(ini, hoje); situacao = hoje > prazo ? 'vencida' : hoje === prazo ? 'vence_hoje' : 'no_prazo'; }
  }
  const refAtualizacao = t._comAcoes ? ultimaInterna : ultimaAtualizacao;
  const cad = cadencia(pr.sla);
  const desatualizada = !concluida && cad != null && (refAtualizacao ? bdBetween(refAtualizacao, hoje) > cad : true);

  const problemas = [];
  if (st === 'Sem status') problemas.push('Status da escalação vazio');
  if (pr.sla == null) problemas.push('Prioridade da escalação vazia');
  if (!ini) problemas.push('Data da escalação vazia');
  if (concluida && !fim) problemas.push('Concluída sem data de conclusão');
  if (!concluida && fim) problemas.push('Tem data de conclusão, mas o status não está como resolvida');
  if (ini && fim && fim < ini) problemas.push('Data de conclusão anterior à data da escalação');

  return {
    id: t.id, assunto: t.subject || '', cliente: cli.organization?.businessName || cli.businessName || '—',
    responsavel: t.owner?.businessName || '—', equipe: t.ownerTeam || '—', statusTicket: t.status || '—',
    statusEsc: st, statusEscOriginal: statusRaw, prioridade: pr.label, sla: pr.sla,
    dataEsc: ini, dataConc: fim, prazo, duDecorridos, situacao, concluida,
    ultimaInterna, ultimaAtualizacao, desatualizada, problemas,
    link: CFG.ticketUrl ? CFG.ticketUrl.replace('{id}', t.id) : null,
  };
}

// ---------- Busca na API do Movidesk (com cache) ----------
const actionsOk = { '/tickets': true, '/tickets/past': true }; // por rota: a API pode recusar o $expand de actions
const cache = { recent: [], past: [], recentAt: null, pastAt: 0, erro: null, atualizando: null };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const enc = s => encodeURIComponent(s);
let ultimaChamada = 0;
async function throttle() { const w = ultimaChamada + CFG.minGapMs - Date.now(); if (w > 0) await sleep(w); ultimaChamada = Date.now(); }

async function getPage(route, skip, withActions) {
  const F = CFG.fields;
  const expand = ['owner', 'clients($expand=organization)', 'customFieldValues($expand=items)']
    .concat(withActions ? ['actions($select=id,type,createdDate)'] : []).join(',');
  const qs = [
    'token=' + enc(CFG.token),
    '$select=' + enc('id,subject,status,ownerTeam,createdDate,lastUpdate'),
    '$filter=' + enc(`customFieldValues/any(c: c/customFieldId eq ${F.status})`),
    '$expand=' + enc(expand),
    '$orderby=' + enc('id'),
    '$top=100', '$skip=' + skip,
  ].join('&');
  for (let tent = 0; tent < 5; tent++) {
    await throttle();
    let r;
    try { r = await fetch(`${API}${route}?${qs}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(60000) }); }
    catch (e) { if (tent < 4) { await sleep(5000); continue; } throw new Error(`Sem conexão com o Movidesk (${e.cause?.code || e.message})`); }
    if (r.status === 429) { const ra = Number(r.headers.get('retry-after')) || 60; console.warn(`Movidesk 429 em ${route}; aguardando ${ra}s`); await sleep(ra * 1000); continue; }
    if (r.status >= 500 && tent < 4) { await sleep(10000); continue; }
    if (!r.ok) {
      const txt = (await r.text().catch(() => '')).slice(0, 300).replace(/token=[^&\s"]+/gi, 'token=***');
      const e = new Error(`Movidesk respondeu ${r.status} em ${route}${r.status === 401 || r.status === 403 ? ' (token inválido ou sem permissão)' : ''}${txt ? ': ' + txt : ''}`);
      e.status = r.status; throw e;
    }
    return r.json();
  }
  throw new Error('Movidesk: limite de requisições (429) repetido');
}
async function fetchRoute(route) {
  const all = [];
  for (let skip = 0; ; skip += 100) {
    const comAcoes = CFG.includeActions && actionsOk[route];
    let page;
    try { page = await getPage(route, skip, comAcoes); }
    catch (e) {
      if (e.status === 400 && comAcoes) { // API recusou o $expand de actions nesta rota: segue sem trâmites
        actionsOk[route] = false; console.warn(`Ações (trâmites) não aceitas no $expand de ${route}; usando a última atualização do ticket.`);
        return fetchRoute(route);
      }
      throw e;
    }
    if (!Array.isArray(page)) break;
    for (const t of page) t._comAcoes = comAcoes;
    all.push(...page);
    if (page.length < 100) break;
  }
  return all;
}
let ultimaManual = 0;
function refresh() {
  if (cache.atualizando) return cache.atualizando; // já em andamento: espera a mesma busca
  cache.atualizando = (async () => {
    const t0 = Date.now();
    try {
      if (CFG.mock) { cache.recent = require('./mock').gerar().map(t => ({ ...t, _comAcoes: true })); cache.past = []; }
      else {
        cache.recent = await fetchRoute('/tickets');
        if (Date.now() - cache.pastAt > CFG.pastRefreshMin * 60000) {
          try { cache.past = await fetchRoute('/tickets/past'); cache.pastAt = Date.now(); }
          catch (e) { console.warn('Falha em /tickets/past (mantendo dados anteriores):', e.message); cache.pastAt = Date.now() - (CFG.pastRefreshMin - 10) * 60000; }
        }
      }
      cache.recentAt = new Date().toISOString(); cache.erro = null;
      console.log(`[${new Date().toLocaleTimeString('pt-BR')}] Movidesk: ${cache.recent.length} recentes + ${cache.past.length} antigos (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    } catch (e) { cache.erro = e.message; console.error('Falha ao atualizar:', e.message); }
    finally { cache.atualizando = null; }
  })();
  return cache.atualizando;
}

function payload() {
  const hoje = today();
  const seen = new Set(); const tickets = [];
  for (const t of [...cache.recent, ...cache.past]) { if (seen.has(t.id)) continue; seen.add(t.id); tickets.push(normalize(t, hoje)); }
  return {
    hoje, atualizadoEm: cache.recentAt, atualizando: !!cache.atualizando, local: CFG.local, autoRefresh: CFG.refreshMin > 0, erro: cache.erro, intervaloMin: CFG.refreshMin, mock: CFG.mock,
    fonteAtualizacao: CFG.includeActions && actionsOk['/tickets'] ? 'tramite_interno' : 'ultima_atualizacao',
    feriados: [...HOLIDAYS], tickets,
  };
}

// ---------- Sessão e login ----------
const sign = v => crypto.createHmac('sha256', CFG.secret).update(v).digest('hex');
function makeSession() { const exp = Date.now() + 12 * 3600e3; const v = String(exp); return v + '.' + sign(v); }
function validSession(req) {
  if (CFG.local) return true;
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)sid=([^;]+)/); if (!m) return false;
  const [v, s] = m[1].split('.'); if (!v || !s || Number(v) < Date.now()) return false;
  const a = Buffer.from(sign(v)), b = Buffer.from(s); return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function samePassword(p) {
  if (CFG.local) return true; const a = crypto.createHash('sha256').update(String(p)).digest(), b = crypto.createHash('sha256').update(CFG.password).digest(); return crypto.timingSafeEqual(a, b); }
const tentativas = new Map(); // ip -> {n, ate}
function bloqueado(ip) { const t = tentativas.get(ip); return t && t.n >= 8 && t.ate > Date.now(); }
function falhou(ip) { const t = tentativas.get(ip) || { n: 0, ate: 0 }; t.n = t.ate > Date.now() ? t.n + 1 : 1; t.ate = Date.now() + 15 * 60e3; tentativas.set(ip, t); }

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
const SEC = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; form-action 'self'; frame-ancestors 'none'" };
function send(res, code, body, type, extra) { res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...SEC, ...(extra || {}) }); res.end(body); }
function file(res, name) {
  const p = path.join(PUB, path.normalize(name).replace(/^(\.\.[/\\])+/, ''));
  if (!p.startsWith(PUB)) return send(res, 404, 'Não encontrado');
  fs.readFile(p, (e, buf) => e ? send(res, 404, 'Não encontrado') : send(res, 200, buf, TYPES[path.extname(p)] || 'application/octet-stream'));
}
function readBody(req) { return new Promise(r => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e4) req.destroy(); }); req.on('end', () => r(b)); }); }
const cookie = (v, age) => `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${CFG.secureCookie ? '; Secure' : ''}`;

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (url.pathname === '/login' && req.method === 'POST') {
    if (bloqueado(ip)) return send(res, 302, '', null, { Location: '/login?e=bloqueado' });
    const senha = new URLSearchParams(await readBody(req)).get('senha') || '';
    if (!samePassword(senha)) { falhou(ip); return send(res, 302, '', null, { Location: '/login?e=senha' }); }
    tentativas.delete(ip);
    return send(res, 302, '', null, { Location: '/', 'Set-Cookie': cookie(makeSession(), 43200) });
  }
  if (url.pathname === '/logout') return send(res, 302, '', null, { Location: '/login', 'Set-Cookie': cookie('x', 0) });
  if (url.pathname === '/login' || url.pathname === '/login.css' || url.pathname === '/login.js' || url.pathname === '/logo.png') return file(res, url.pathname === '/login' ? 'login.html' : url.pathname.slice(1));
  if (url.pathname === '/saude') return send(res, cache.erro ? 503 : 200, JSON.stringify({ ok: !cache.erro, atualizadoEm: cache.recentAt }), 'application/json');
  if (!validSession(req)) return url.pathname.startsWith('/api/') ? send(res, 401, '{"erro":"sessao"}', 'application/json') : send(res, 302, '', null, { Location: '/login' });
  if (url.pathname === '/api/atualizar' && req.method === 'POST') {
    const origin = req.headers.origin; if (origin && new URL(origin).host !== req.headers.host) return send(res, 403, '{"erro":"origem"}', 'application/json');
    const espera = 60000 - (Date.now() - ultimaManual);
    if (espera > 0) return send(res, 429, JSON.stringify({ erro: 'aguarde', segundos: Math.ceil(espera / 1000) }), 'application/json');
    ultimaManual = Date.now(); await refresh();
    return send(res, 200, JSON.stringify({ ok: !cache.erro, erro: cache.erro }), 'application/json');
  }
  if (url.pathname === '/api/dados') return send(res, 200, JSON.stringify(payload()), 'application/json; charset=utf-8');
  if (url.pathname === '/') return file(res, 'index.html');
  return file(res, url.pathname.slice(1));
}).listen(CFG.port, CFG.host, () => {
  const u = `http://localhost:${CFG.port}`;
  console.log(`Dashboard de Escalações em ${u} ${CFG.mock ? '(dados de exemplo)' : ''}${CFG.local ? ' – modo local, sem senha' : ''}`);
  console.log('Deixe esta janela aberta enquanto usa o dashboard. Para encerrar, feche-a.');
  refresh(); if (CFG.refreshMin) setInterval(refresh, CFG.refreshMin * 60000);
  if (env.ABRIR_NAVEGADOR === '1') { const cmd = process.platform === 'win32' ? `start "" "${u}"` : process.platform === 'darwin' ? `open ${u}` : `xdg-open ${u}`; require('child_process').exec(cmd); }
});
