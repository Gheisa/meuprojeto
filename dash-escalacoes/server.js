// Dashboard de Escalações – Movidesk
// Servidor sem dependências (Node.js 18+). O token da API fica só aqui, em variável de ambiente.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------- Configuração (variáveis de ambiente) ----------
require('./carregar-env');
const env = process.env;
const BOLT = !!process.versions.webcontainer; // rodando no Bolt.new / StackBlitz (Node dentro do navegador)
const EXEMPLO = process.argv.includes('--exemplo');
const CFG = {
  port: Number(env.PORT || 3000),
  token: env.MOVIDESK_TOKEN || '',
  adminUser: env.ADMIN_USER || 'admin',
  adminPassword: env.ADMIN_PASSWORD || env.DASH_PASSWORD || (EXEMPLO ? 'teste123' : ''),
  dataDir: env.DATA_DIR || path.join(__dirname, EXEMPLO ? 'dados-exemplo' : 'dados'),
  refreshMin: Number(env.REFRESH_MINUTES ?? 2) === 0 ? 0 : Math.max(1, Number(env.REFRESH_MINUTES || 2)),
  minGapMs: Number(env.MOVIDESK_MIN_GAP_MS || 6500), // intervalo mínimo entre chamadas à API (limite de ~10 req/min)
  pastRefreshMin: 60,
  mock: env.MOCK === '1' || EXEMPLO,
  ticketUrl: env.MOVIDESK_TICKET_URL || '', // ex.: https://suaempresa.movidesk.com/Ticket/Edit/{id}
  includeActions: env.INCLUDE_ACTIONS !== '0',
  cookieSecure: env.COOKIE_SECURE || 'auto', // 1 = sempre Secure; 0 = nunca; vazio = automático (Secure quando o acesso é HTTPS)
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

// Segredo das sessões: do .env ou gerado uma vez e guardado em dados/ (assim o login sobrevive a reinícios).
function segredo() {
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 32 && !/frase_longa/.test(env.SESSION_SECRET)) return env.SESSION_SECRET;
  const f = path.join(CFG.dataDir, 'segredo-sessao');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch { }
  const s = crypto.randomBytes(32).toString('hex'); fs.mkdirSync(CFG.dataDir, { recursive: true }); fs.writeFileSync(f, s, { mode: 0o600 }); return s;
}
// Modo local (sem login, só este computador): nenhum usuário cadastrado e nenhuma ADMIN_PASSWORD definida.
CFG.local = !CFG.adminPassword && !fs.existsSync(path.join(CFG.dataDir, 'usuarios.json'));
const AUTH = CFG.local ? null : require('./auth').criar({ dir: CFG.dataDir, secret: segredo() });
if (AUTH && AUTH.total() === 0) {
  const p = AUTH.validaSenha(CFG.adminPassword);
  if (p) { console.error(`Defina ADMIN_PASSWORD no .env (senha do primeiro administrador). ${p}`); process.exit(1); }
  AUTH.adicionar({ usuario: CFG.adminUser, nome: 'Administrador', papel: 'admin', senha: CFG.adminPassword, trocarSenha: false });
  console.log(`Usuário administrador "${CFG.adminUser}" criado. Cadastre os demais usuários na aba Usuários.`);
}
if (CFG.local && env.IN_CONTAINER === '1') {
  console.error('No Docker o login é obrigatório: defina ADMIN_PASSWORD no .env (senha do primeiro administrador, mínimo 8 caracteres com letras e números).');
  process.exit(1);
}
CFG.host = CFG.local && !BOLT ? '127.0.0.1' : (env.HOST || '0.0.0.0');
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
  const datasOk = ini && ini <= hoje && !(fim && fim < ini); // data no futuro ou conclusão antes da escalação: não dá para medir o SLA
  if (ini && pr.sla != null && datasOk) {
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
  if (ini && ini > hoje) problemas.push('Data da escalação no futuro');
  if (fim && fim > hoje) problemas.push('Data de conclusão no futuro');
  const stTicket = plain(t.status);
  if (!concluida && /cancel/.test(stTicket)) problemas.push(`Ticket cancelado, mas a escalação continua em aberto`);
  else if (!concluida && /resolv|fechad/.test(stTicket)) problemas.push(`Ticket ${String(t.status).toLowerCase()}, mas a escalação continua em aberto`);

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
    await null; // garante que cache.atualizando já foi atribuído antes do finally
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
  for (const t of [...cache.recent, ...cache.past]) {
    if (seen.has(t.id)) continue; seen.add(t.id);
    const n = normalize(t, hoje);
    // Ticket que saiu da escalação: o Movidesk mantém o campo, mas com todos os valores vazios. Não entra no dashboard.
    if (!n.statusEscOriginal.trim() && n.sla == null && n.prioridade === 'Sem prioridade' && !n.dataEsc && !n.dataConc) continue;
    tickets.push(n);
  }
  return {
    hoje, atualizadoEm: cache.recentAt, atualizando: !!cache.atualizando, local: CFG.local, autoRefresh: CFG.refreshMin > 0, erro: cache.erro, intervaloMin: CFG.refreshMin, mock: CFG.mock,
    fonteAtualizacao: CFG.includeActions && actionsOk['/tickets'] ? 'tramite_interno' : 'ultima_atualizacao',
    feriados: [...HOLIDAYS], tickets,
  };
}

function abrirNavegador(u) { const cmd = process.platform === 'win32' ? `start "" "${u}"` : process.platform === 'darwin' ? `open ${u}` : `xdg-open ${u}`; require('child_process').exec(cmd); }

// ---------- HTTP ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
// No Bolt o dashboard aparece dentro do painel de preview (um iframe): libera só esses endereços.
const FRAME = BOLT ? "'self' https://bolt.new https://*.bolt.new https://stackblitz.com https://*.stackblitz.com https://*.webcontainer-api.io" : "'none'";
const SEC = { 'X-Content-Type-Options': 'nosniff', ...(BOLT ? {} : { 'X-Frame-Options': 'DENY' }), 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': `default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; form-action 'self'; frame-ancestors ${FRAME}` };
function send(res, code, body, type, extra) { res.writeHead(code, { 'Content-Type': type || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...SEC, ...(extra || {}) }); res.end(body); }
const json = (res, code, obj) => send(res, code, JSON.stringify(obj), 'application/json; charset=utf-8');
const redir = (res, to, extra) => send(res, 302, '', null, { Location: to, ...(extra || {}) });
function file(res, name) {
  const p = path.join(PUB, path.normalize(name).replace(/^(\.\.[/\\])+/, ''));
  if (!p.startsWith(PUB)) return send(res, 404, 'Não encontrado');
  fs.readFile(p, (e, buf) => e ? send(res, 404, 'Não encontrado') : send(res, 200, buf, TYPES[path.extname(p)] || 'application/octet-stream'));
}
function readBody(req) { return new Promise(r => { let b = ''; req.on('data', c => { b += c; if (b.length > 1e4) req.destroy(); }); req.on('end', () => r(b)); }); }
async function readJson(req) { try { return JSON.parse(await readBody(req) || '{}'); } catch { return {}; } }
const viaHttps = req => !!req.socket.encrypted || (env.TRUST_PROXY === '1' && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https');
const cookie = (req, v, age) => {
  const secure = CFG.cookieSecure === '1' || (CFG.cookieSecure !== '0' && viaHttps(req));
  if (BOLT) return `sid=${v}; HttpOnly; SameSite=None; Secure; Partitioned; Path=/; Max-Age=${age}`; // preview do Bolt é um iframe em HTTPS
  return `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`;
};
const mesmaOrigem = req => { const o = req.headers.origin; try { return !o || new URL(o).host === req.headers.host; } catch { return false; } };
const PUBLICOS = new Set(['/login.css', '/login.js', '/logo.png', '/senha.js']);
const LOCAL_USER = { usuario: 'local', nome: 'Este computador', papel: 'admin', trocarSenha: false };

const srv = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'); const rota = url.pathname;
    const ip = (env.TRUST_PROXY === '1' && req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (req.method !== 'GET' && req.method !== 'HEAD' && !mesmaOrigem(req)) return json(res, 403, { erro: 'origem' });

    // --- públicos ---
    if (rota === '/saude') return json(res, cache.erro ? 503 : 200, { ok: !cache.erro, atualizadoEm: cache.recentAt });
    if (PUBLICOS.has(rota)) return file(res, rota.slice(1));
    if (rota === '/login' && req.method === 'POST' && AUTH) {
      const f = new URLSearchParams(await readBody(req)); const usuario = f.get('usuario') || '', senha = f.get('senha') || '';
      if (AUTH.bloqueado(ip, usuario)) return redir(res, '/login?e=bloqueado');
      const u = AUTH.autenticar(usuario, senha);
      if (!u) { AUTH.falhou(ip, usuario); console.warn(`Login recusado: "${usuario.slice(0, 40)}" de ${ip}`); return redir(res, '/login?e=senha'); }
      AUTH.sucesso(ip, usuario); console.log(`Login: ${u} de ${ip}`);
      return redir(res, '/', { 'Set-Cookie': cookie(req, AUTH.criarSessao(u), AUTH.SESSAO_HORAS * 3600) });
    }
    if (rota === '/login') return CFG.local ? redir(res, '/') : file(res, 'login.html');
    if (rota === '/logout') return redir(res, '/login', { 'Set-Cookie': cookie(req, 'x', 0) });

    // --- daqui para baixo, só logado ---
    const eu = CFG.local ? LOCAL_USER : AUTH.lerSessao(req.headers.cookie);
    if (!eu) return rota.startsWith('/api/') ? json(res, 401, { erro: 'sessao' }) : redir(res, '/login');
    if (rota === '/api/eu') return json(res, 200, { ...eu, local: CFG.local });
    if (rota === '/senha') return CFG.local ? redir(res, '/') : file(res, 'senha.html');
    if (rota === '/api/senha' && req.method === 'POST' && AUTH) {
      const b = await readJson(req);
      try { AUTH.trocarPropria(eu.usuario, b.atual, b.nova); } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
      console.log(`Senha trocada: ${eu.usuario}`);
      return send(res, 200, '{"ok":true}', 'application/json', { 'Set-Cookie': cookie(req, AUTH.criarSessao(eu.usuario), AUTH.SESSAO_HORAS * 3600) });
    }
    if (eu.trocarSenha) return rota.startsWith('/api/') ? json(res, 403, { erro: 'trocar_senha' }) : redir(res, '/senha');

    // --- administração de usuários (só admin) ---
    if (rota === '/api/usuarios' || rota.startsWith('/api/usuarios/')) {
      if (!AUTH || eu.papel !== 'admin') return json(res, 403, { erro: 'Apenas administradores.' });
      const alvo = decodeURIComponent(rota.slice('/api/usuarios/'.length));
      try {
        if (rota === '/api/usuarios' && req.method === 'GET') return json(res, 200, AUTH.listar());
        if (rota === '/api/usuarios' && req.method === 'POST') {
          const b = await readJson(req); const novo = AUTH.adicionar({ ...b, trocarSenha: true });
          console.log(`Usuário criado por ${eu.usuario}: ${novo.usuario} (${novo.papel})`); return json(res, 201, novo);
        }
        if (alvo && req.method === 'PATCH') {
          const b = await readJson(req); const mud = {};
          for (const k of ['nome', 'papel', 'ativo']) if (b[k] !== undefined) mud[k] = b[k];
          if (b.senha) { mud.senha = b.senha; mud.trocarSenha = true; }
          const r = AUTH.alterar(alvo, mud, eu.usuario); console.log(`Usuário ${alvo} alterado por ${eu.usuario}: ${Object.keys(mud).join(', ')}`); return json(res, 200, r);
        }
        if (alvo && req.method === 'DELETE') { AUTH.remover(alvo, eu.usuario); console.log(`Usuário ${alvo} excluído por ${eu.usuario}`); return json(res, 200, { ok: true }); }
      } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
      return json(res, 405, { erro: 'Método não permitido' });
    }

    // --- dashboard ---
    if (rota === '/api/atualizar' && req.method === 'POST') {
      const espera = 60000 - (Date.now() - ultimaManual);
      if (espera > 0) return json(res, 429, { erro: 'aguarde', segundos: Math.ceil(espera / 1000) });
      ultimaManual = Date.now(); await refresh();
      return json(res, 200, { ok: !cache.erro, erro: cache.erro });
    }
    if (rota === '/api/dados') return json(res, 200, payload());
    if (rota === '/') return file(res, 'index.html');
    return file(res, rota.slice(1));
  } catch (e) { console.error('Erro na requisição:', e); if (!res.headersSent) send(res, 500, 'Erro interno'); }
});
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { console.log('Encerrando o dashboard.'); process.exit(0); });
srv.on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`O dashboard já está aberto em outra janela (porta ${CFG.port}). Abrindo o navegador…`);
  if (env.ABRIR_NAVEGADOR === '1') abrirNavegador(`http://localhost:${CFG.port}`);
  setTimeout(() => process.exit(0), 1500);
}).listen(CFG.port, CFG.host, () => {
  const u = `http://localhost:${CFG.port}`;
  console.log(`Dashboard de Escalações em ${u} ${CFG.mock ? '(dados de exemplo)' : ''}${CFG.local ? ' – modo local, sem login (só este computador)' : ' – login obrigatório'}`);
  if (env.IN_CONTAINER !== '1') console.log('Deixe esta janela aberta enquanto usa o dashboard. Para encerrar, feche-a.');
  refresh(); if (CFG.refreshMin) setInterval(refresh, CFG.refreshMin * 60000);
  if (env.ABRIR_NAVEGADOR === '1') abrirNavegador(u);
});
