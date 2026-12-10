'use strict';
let DATA = null;
const $ = id => document.getElementById(id);
const fmt = d => d ? d.split('-').reverse().join('/') : '—';
const SIT = { vencida: 'Vencida', vence_hoje: 'Vence hoje', no_prazo: 'No prazo', dentro: 'Dentro do SLA', fora: 'Fora do SLA', sem_dados: 'Sem dados' };
const RISCO = { vencida: 0, vence_hoje: 1, sem_dados: 2, no_prazo: 3 };
const prioClass = p => /^urg/i.test(p) ? 'Urgente' : /^m[eé]d|^alt/i.test(p) ? 'Média' : /^baix|^norm/i.test(p) ? 'Baixa' : 'sem_dados';
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

function el(tag, txt, cls) { const e = document.createElement(tag); if (txt != null) e.textContent = txt; if (cls) e.className = cls; return e; }
function tag(txt, cls) { return el('span', txt, 'tag ' + cls); }
function linkTicket(t) {
  if (t.link && /^https?:\/\//.test(t.link)) { const a = el('a', '#' + t.id); a.href = t.link; a.target = '_blank'; a.rel = 'noopener'; return a; }
  return el('span', '#' + t.id);
}
function setKpi(id, v) { $(id).querySelector('.v').textContent = v; }
function row(tbody, cells) {
  const tr = document.createElement('tr');
  for (const c of cells) { const td = document.createElement('td'); if (c instanceof Node) td.appendChild(c); else { td.textContent = c == null ? '—' : c; if (typeof c === 'number') td.className = 'num'; } tr.appendChild(td); }
  tbody.appendChild(tr);
}
function bars(box, entries, clsFn) {
  box.replaceChildren();
  if (!entries.length) { box.appendChild(el('div', 'Nenhuma escalação.', 'vazio')); return; }
  const max = Math.max(...entries.map(e => e[1]));
  for (const [k, n] of entries) {
    const b = el('div', null, 'bar'); b.title = `${k}: ${n}`;
    b.appendChild(el('span', k, 'n'));
    const t = el('div', null, 't'); const f = el('div', null, 'f ' + (clsFn ? clsFn(k) : '')); f.style.width = (n / max * 100) + '%'; t.appendChild(f); b.appendChild(t);
    b.appendChild(el('span', String(n), 'c')); box.appendChild(b);
  }
}
const countBy = (arr, fn) => { const m = new Map(); for (const x of arr) { const k = fn(x); m.set(k, (m.get(k) || 0) + 1); } return [...m.entries()].sort((a, b) => b[1] - a[1]); };
const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
const media = arr => arr.length ? (arr.reduce((s, x) => s + x, 0) / arr.length).toFixed(1).replace('.', ',') : '—';

// ---------- Filtros ----------
function fillSelect(sel, values) {
  const cur = sel.value; const first = sel.options[0];
  sel.replaceChildren(first);
  for (const v of [...new Set(values)].filter(Boolean).sort()) { const o = el('option', v); o.value = v; sel.appendChild(o); }
  sel.value = [...sel.options].some(o => o.value === cur) ? cur : '';
}
function filtrados() {
  const f = { prioridade: $('fPrio').value, equipe: $('fEquipe').value, responsavel: $('fResp').value, cliente: $('fCli').value };
  return DATA.tickets.filter(t => Object.entries(f).every(([k, v]) => !v || t[k] === v));
}

// ---------- Acompanhamento ----------
function renderAcomp() {
  const all = filtrados(); const hoje = DATA.hoje; const mes = hoje.slice(0, 7);
  const abertas = all.filter(t => !t.concluida);
  const concMes = all.filter(t => t.concluida && t.dataConc && t.dataConc.startsWith(mes));
  const escMes = all.filter(t => t.dataEsc && t.dataEsc.startsWith(mes));
  setKpi('kEscMes', escMes.length);
  setKpi('kAbertas', abertas.length);
  setKpi('kVencidas', abertas.filter(t => t.situacao === 'vencida').length);
  setKpi('kHoje', abertas.filter(t => t.situacao === 'vence_hoje').length);
  setKpi('kDesat', abertas.filter(t => t.desatualizada).length);
  setKpi('kConcMes', concMes.length);
  setKpi('kSlaMes', pct(concMes.filter(t => t.situacao === 'dentro').length, concMes.filter(t => t.situacao === 'dentro' || t.situacao === 'fora').length));

  renderArea(all, mes);
  const ordemPrio = ['Urgente', 'Média', 'Baixa', 'sem_dados'];
  bars($('chPrio'), countBy(abertas, t => t.prioridade).sort((a, b) => ordemPrio.indexOf(prioClass(a[0])) - ordemPrio.indexOf(prioClass(b[0]))),
    k => ({ Urgente: 'crit', 'Média': 'warn', Baixa: 'good' })[prioClass(k)] || '');
  bars($('chSit'), countBy(abertas, t => SIT[t.situacao]).sort((a, b) => RISCO[key(a[0])] - RISCO[key(b[0])]),
    k => ({ Vencida: 'crit', 'Vence hoje': 'warn', 'No prazo': 'good' })[k] || '');
  bars($('chCli'), countBy(abertas, t => t.cliente).slice(0, 10));

  const tb = $('tAbertas').tBodies[0]; tb.replaceChildren();
  abertas.sort((a, b) => (RISCO[a.situacao] ?? 9) - (RISCO[b.situacao] ?? 9) || (a.sla ?? 9) - (b.sla ?? 9) || (a.prazo || '').localeCompare(b.prazo || ''));
  if (!abertas.length) row(tb, ['Nenhuma escalação em aberto.']);
  for (const t of abertas) {
    const ult = el('span', fmt(DATA.fonteAtualizacao === 'tramite_interno' ? t.ultimaInterna : t.ultimaAtualizacao));
    const sitBox = el('span'); sitBox.appendChild(tag(SIT[t.situacao], t.situacao));
    if (t.desatualizada) { sitBox.appendChild(document.createTextNode(' ')); sitBox.appendChild(tag('Desatualizada', 'desat')); }
    row(tb, [linkTicket(t), t.assunto, t.cliente, t.responsavel, tag(t.prioridade, prioClass(t.prioridade)), t.statusEsc, fmt(t.dataEsc), fmt(t.prazo), t.duDecorridos, sitBox, ult]);
  }
  const q = all.filter(t => t.problemas.length); const tq = $('tQual').tBodies[0]; tq.replaceChildren();
  $('cardQual').classList.toggle('hide', !q.length);
  for (const t of q) row(tq, [linkTicket(t), t.assunto, t.responsavel, t.problemas.join(' · ')]);
}
function renderArea(all, mes) {
  const [y, mo] = mes.split('-'); $('areaTitulo').textContent = `Escalações de ${MESES[Number(mo) - 1]}/${y} por área`;
  const m = new Map(); const g = k => m.get(k) || m.set(k, { esc: 0, conc: 0, dentro: 0, fora: 0, aberto: 0, venc: 0 }).get(k);
  for (const t of all) {
    if (t.dataEsc && t.dataEsc.startsWith(mes)) g(t.equipe).esc++;
    if (t.concluida && t.dataConc && t.dataConc.startsWith(mes)) { const x = g(t.equipe); x.conc++; if (t.situacao === 'dentro') x.dentro++; if (t.situacao === 'fora') x.fora++; }
    if (!t.concluida) { const x = g(t.equipe); x.aberto++; if (t.situacao === 'vencida') x.venc++; }
  }
  const tot = { esc: 0, conc: 0, dentro: 0, fora: 0, aberto: 0, venc: 0 };
  const tb = $('tArea').tBodies[0]; tb.replaceChildren();
  for (const [k, x] of [...m.entries()].sort((a, b) => b[1].esc - a[1].esc || a[0].localeCompare(b[0]))) {
    for (const c in tot) tot[c] += x[c];
    row(tb, [k, x.esc, x.conc, x.dentro, x.fora, pct(x.dentro, x.dentro + x.fora), x.aberto, x.venc]);
  }
  const tf = $('tArea').tFoot; tf.replaceChildren();
  row(tf, ['Total', tot.esc, tot.conc, tot.dentro, tot.fora, pct(tot.dentro, tot.dentro + tot.fora), tot.aberto, tot.venc]);
}
const key = label => Object.keys(SIT).find(k => SIT[k] === label);

// ---------- Fechamento do mês ----------
function mesesDisponiveis() {
  const s = new Set([DATA.hoje.slice(0, 7)]);
  for (const t of DATA.tickets) { if (t.dataEsc) s.add(t.dataEsc.slice(0, 7)); if (t.dataConc) s.add(t.dataConc.slice(0, 7)); }
  return [...s].sort().reverse();
}
const nextDay = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
function bdBetween(a, b) { if (!a || !b || b <= a) return 0; const fer = new Set(DATA.feriados); let n = 0, d = a; while (d < b) { d = nextDay(d); const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w && w !== 6 && !fer.has(d)) n++; } return n; }
function fimDoMes(m) { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); }
function dadosMes(m) {
  const fim = fimDoMes(m); const ts = DATA.tickets;
  const escaladas = ts.filter(t => t.dataEsc && t.dataEsc.startsWith(m));
  const concluidas = ts.filter(t => t.concluida && t.dataConc && t.dataConc.startsWith(m));
  const abertasFim = ts.filter(t => t.dataEsc && t.dataEsc <= fim && !(t.concluida && t.dataConc && t.dataConc <= fim));
  return { escaladas, concluidas, abertasFim };
}
function agrupar(d, campo) {
  const m = new Map(); const get = k => m.get(k) || m.set(k, { esc: 0, conc: 0, fora: 0, aberto: 0 }).get(k);
  d.escaladas.forEach(t => get(t[campo]).esc++);
  d.concluidas.forEach(t => { const g = get(t[campo]); g.conc++; if (t.situacao === 'fora') g.fora++; });
  d.abertasFim.forEach(t => get(t[campo]).aberto++);
  return [...m.entries()].sort((a, b) => (b[1].esc + b[1].aberto) - (a[1].esc + a[1].aberto));
}
function renderFech() {
  const m = $('fMes').value; if (!m) return;
  const [y, mo] = m.split('-'); $('fechTitulo').textContent = `Fechamento de ${MESES[Number(mo) - 1]} de ${y}` + (m === DATA.hoje.slice(0, 7) ? ' (mês em andamento)' : '');
  const d = dadosMes(m);
  const avaliadas = d.concluidas.filter(t => t.situacao === 'dentro' || t.situacao === 'fora');
  const dentro = avaliadas.filter(t => t.situacao === 'dentro').length;
  setKpi('mEscaladas', d.escaladas.length); setKpi('mConcluidas', d.concluidas.length);
  setKpi('mSla', `${dentro} (${pct(dentro, avaliadas.length)})`); setKpi('mFora', avaliadas.length - dentro);
  setKpi('mTempo', media(avaliadas.map(t => t.duDecorridos))); setKpi('mBacklog', d.abertasFim.length);

  const tp = $('tMPrio').tBodies[0]; tp.replaceChildren();
  const prios = [...new Set([...d.escaladas, ...d.concluidas].map(t => t.prioridade))].sort((a, b) => ['Urgente', 'Média', 'Baixa', 'sem_dados'].indexOf(prioClass(a)) - ['Urgente', 'Média', 'Baixa', 'sem_dados'].indexOf(prioClass(b)));
  for (const p of prios) {
    const c = d.concluidas.filter(t => t.prioridade === p); const av = c.filter(t => t.situacao === 'dentro' || t.situacao === 'fora'); const de = av.filter(t => t.situacao === 'dentro').length;
    row(tp, [tag(p, prioClass(p)), d.escaladas.filter(t => t.prioridade === p).length, c.length, de, pct(de, av.length), media(av.map(t => t.duDecorridos))]);
  }
  for (const [tbl, campo] of [['tMCli', 'cliente'], ['tMResp', 'responsavel'], ['tMEq', 'equipe']]) {
    const tb = $(tbl).tBodies[0]; tb.replaceChildren();
    for (const [k, g] of agrupar(d, campo)) row(tb, [k, g.esc, g.conc, g.fora, g.aberto]);
  }
  const lista = listaMes(d); const tl = $('tMLista').tBodies[0]; tl.replaceChildren();
  for (const t of lista) row(tl, [linkTicket(t), t.assunto, t.cliente, t.responsavel, tag(t.prioridade, prioClass(t.prioridade)), t.sla != null ? t.sla + ' d.u.' : '—', fmt(t.dataEsc), fmt(t.prazo), fmt(t.dataConc), t.duDecorridos, tag(t.resultado, t.resCls)]);
}
function listaMes(d) {
  const fim = fimDoMes($('fMes').value); const vistos = new Map();
  for (const t of [...d.concluidas, ...d.escaladas, ...d.abertasFim]) if (!vistos.has(t.id)) {
    const concNoMes = d.concluidas.includes(t);
    vistos.set(t.id, { ...t, resultado: concNoMes ? SIT[t.situacao] : 'Em aberto no fim do mês', resCls: concNoMes ? t.situacao : 'aberta', dataConc: t.dataConc && t.dataConc <= fim ? t.dataConc : null,
      duDecorridos: concNoMes ? t.duDecorridos : bdBetween(t.dataEsc, fim < DATA.hoje ? fim : DATA.hoje) });
  }
  return [...vistos.values()].sort((a, b) => (a.dataEsc || '').localeCompare(b.dataEsc || ''));
}
function exportCsv() {
  const m = $('fMes').value; const lista = listaMes(dadosMes(m));
  const cols = [['Ticket', 'id'], ['Assunto', 'assunto'], ['Cliente', 'cliente'], ['Responsável', 'responsavel'], ['Equipe', 'equipe'], ['Prioridade', 'prioridade'], ['SLA (d.u.)', 'sla'], ['Status da escalação', 'statusEsc'], ['Data da escalação', 'dataEsc'], ['Prazo SLA', 'prazo'], ['Data de conclusão', 'dataConc'], ['Dias úteis gastos', 'duDecorridos'], ['Resultado', 'resultado']];
  const esc = v => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const linhas = [cols.map(c => c[0]).join(';'), ...lista.map(t => cols.map(c => esc(/^data|^prazo/.test(c[1]) ? fmt(t[c[1]]).replace('—', '') : t[c[1]])).join(';'))];
  const blob = new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = el('a'); a.href = URL.createObjectURL(blob); a.download = `escalacoes_${m}.csv`; document.body.appendChild(a); a.click(); a.remove();
}

// ---------- Ciclo ----------
async function carregar() {
  try {
    const r = await fetch('/api/dados', { cache: 'no-store' });
    if (r.status === 401) { location.href = '/login'; return; }
    if (r.status === 403) { location.href = '/senha'; return; }
    DATA = await r.json();
  } catch (e) { $('aviso').textContent = 'Sem conexão com o servidor do dashboard. Tentando de novo em 30 segundos.'; $('aviso').classList.remove('hide'); return; }
  const at = DATA.atualizadoEm ? new Date(DATA.atualizadoEm).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'ainda não atualizado';
  $('upd').textContent = `Dados do Movidesk de ${at} · ${DATA.intervaloMin ? (DATA.atualizando ? 'buscando no Movidesk agora… · ' : '') + 'atualiza sozinho a cada ' + DATA.intervaloMin + ' min' : 'atualização pelo botão'} · ${DATA.tickets.length} tickets com escalação` + (DATA.mock ? ' · DADOS DE EXEMPLO' : '');
  const avisos = [];
  if (DATA.erro) avisos.push('Última consulta ao Movidesk falhou: ' + DATA.erro + '. Exibindo os últimos dados obtidos.');
  if (DATA.fonteAtualizacao !== 'tramite_interno') avisos.push('Os trâmites internos não puderam ser lidos pela API; "Desatualizada" usa a última atualização do ticket.');
  $('aviso').textContent = avisos.join(' '); $('aviso').classList.toggle('hide', !avisos.length);
  fillSelect($('fPrio'), DATA.tickets.map(t => t.prioridade)); fillSelect($('fEquipe'), DATA.tickets.map(t => t.equipe));
  fillSelect($('fResp'), DATA.tickets.map(t => t.responsavel)); fillSelect($('fCli'), DATA.tickets.map(t => t.cliente));
  const mesSel = $('fMes'); const cur = mesSel.value; mesSel.replaceChildren();
  for (const m of mesesDisponiveis()) { const [y, mo] = m.split('-'); const o = el('option', `${MESES[Number(mo) - 1]}/${y}`); o.value = m; mesSel.appendChild(o); }
  if (cur && [...mesSel.options].some(o => o.value === cur)) mesSel.value = cur;
  renderAcomp(); renderFech();
}
document.querySelectorAll('.tab[data-tab]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.tab[data-tab]').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('hide', v.id !== b.dataset.tab));
}));
['fPrio', 'fEquipe', 'fResp', 'fCli'].forEach(id => $(id).addEventListener('change', renderAcomp));
$('fMes').addEventListener('change', renderFech);
$('btnCsv').addEventListener('click', exportCsv);
$('btnPrint').addEventListener('click', () => window.print());
$('btnAtualizar').addEventListener('click', async () => {
  const b = $('btnAtualizar'); b.disabled = true; b.textContent = '⟳ Buscando no Movidesk…';
  try {
    const r = await fetch('/api/atualizar', { method: 'POST' });
    if (r.status === 401) { location.href = '/login'; return; }
    const j = await r.json();
    if (r.status === 429) { $('aviso').textContent = `Aguarde ${j.segundos} s para atualizar de novo (limite da API do Movidesk).`; $('aviso').classList.remove('hide'); }
    await carregar();
  } finally { b.disabled = false; b.textContent = '⟳ Atualizar dados'; }
});
// ---------- Usuário logado e administração ----------
let EU = null;
const api = async (url, opt = {}) => {
  const r = await fetch(url, { cache: 'no-store', ...opt, headers: opt.body ? { 'Content-Type': 'application/json' } : {} });
  if (r.status === 401) { location.href = '/login'; throw new Error('sessão'); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || 'Falha na operação.'); return j;
};
function msgUsu(t, ok) { const m = $('msgUsu'); m.textContent = t; m.className = 'msgusu ' + (ok ? 'ok' : 'erro'); }
const dataHora = iso => iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : 'nunca';
function senhaAleatoria() {
  const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'; const n = '23456789'; const b = crypto.getRandomValues(new Uint32Array(10));
  let s = ''; for (let i = 0; i < 10; i++) s += (i % 3 === 2 ? n : c)[b[i] % (i % 3 === 2 ? n : c).length]; return s;
}
async function carregarUsuarios() {
  const lista = await api('/api/usuarios'); const tb = $('tUsuarios').tBodies[0]; tb.replaceChildren();
  for (const u of lista) {
    const acoes = el('span', null, 'acoes');
    const bt = (txt, fn, cls) => { const b = el('button', txt, cls || ''); b.type = 'button'; b.addEventListener('click', fn); acoes.appendChild(b); };
    const eu = u.usuario === EU.usuario;
    bt('Redefinir senha', async () => {
      const s = senhaAleatoria();
      if (!confirm(`Redefinir a senha de ${u.nome}?\nA nova senha provisória será: ${s}\n\nAnote e passe para a pessoa; ela troca no próximo acesso.`)) return;
      try { await api('/api/usuarios/' + encodeURIComponent(u.usuario), { method: 'PATCH', body: JSON.stringify({ senha: s }) }); msgUsu(`Senha de ${u.usuario} redefinida. Provisória: ${s}`, true); carregarUsuarios(); } catch (e) { msgUsu(e.message); }
    });
    if (!eu) {
      bt(u.papel === 'admin' ? 'Tornar usuário' : 'Tornar admin', async () => {
        try { await api('/api/usuarios/' + encodeURIComponent(u.usuario), { method: 'PATCH', body: JSON.stringify({ papel: u.papel === 'admin' ? 'usuario' : 'admin' }) }); msgUsu(`Perfil de ${u.usuario} alterado.`, true); carregarUsuarios(); } catch (e) { msgUsu(e.message); }
      });
      bt(u.ativo ? 'Desativar' : 'Reativar', async () => {
        try { await api('/api/usuarios/' + encodeURIComponent(u.usuario), { method: 'PATCH', body: JSON.stringify({ ativo: !u.ativo }) }); msgUsu(`${u.usuario} ${u.ativo ? 'desativado' : 'reativado'}.`, true); carregarUsuarios(); } catch (e) { msgUsu(e.message); }
      });
      bt('Excluir', async () => {
        if (!confirm(`Excluir o usuário ${u.usuario} (${u.nome})? Essa ação não pode ser desfeita.`)) return;
        try { await api('/api/usuarios/' + encodeURIComponent(u.usuario), { method: 'DELETE' }); msgUsu(`${u.usuario} excluído.`, true); carregarUsuarios(); } catch (e) { msgUsu(e.message); }
      }, 'perigo');
    }
    const sit = el('span'); sit.appendChild(tag(u.ativo ? 'Ativo' : 'Desativado', u.ativo ? 'ativo' : 'inativo'));
    if (u.trocarSenha) { sit.appendChild(document.createTextNode(' ')); sit.appendChild(tag('Senha provisória', 'desat')); }
    row(tb, [u.usuario + (eu ? ' (você)' : ''), u.nome, tag(u.papel === 'admin' ? 'Administrador' : 'Usuário', u.papel === 'admin' ? 'admin' : 'aberta'), sit, dataHora(u.ultimoAcesso), acoes]);
  }
}
$('btnGerar').addEventListener('click', () => { $('nSenha').value = senhaAleatoria(); });
$('formNovo').addEventListener('submit', async ev => {
  ev.preventDefault();
  const body = { usuario: $('nUsuario').value.trim().toLowerCase(), nome: $('nNome').value.trim(), papel: $('nPapel').value, senha: $('nSenha').value };
  try { await api('/api/usuarios', { method: 'POST', body: JSON.stringify(body) }); msgUsu(`Usuário ${body.usuario} cadastrado. Senha provisória: ${body.senha}`, true); $('formNovo').reset(); carregarUsuarios(); }
  catch (e) { msgUsu(e.message); }
});
$('tabUsuarios').addEventListener('click', () => carregarUsuarios().catch(e => msgUsu(e.message)));
api('/api/eu').then(eu => {
  EU = eu; if (eu.local) return;
  $('quemNome').textContent = eu.nome; $('quem').classList.remove('hide');
  $('tabUsuarios').classList.toggle('hide', eu.papel !== 'admin');
}).catch(() => {});

carregar(); setInterval(carregar, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) carregar(); });
