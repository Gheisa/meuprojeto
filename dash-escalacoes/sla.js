// Regras de datas, dias úteis e SLA das escalações (sem dependências; usado pelo server.js e pelos testes).
// REGRA CONFIRMADA PELA ÁREA – não alterar sem validar com a área:
//  - Dias úteis (seg–sex, exceto feriados.json); só a data, sem horário; "hoje" no fuso America/Sao_Paulo.
//  - O dia da escalação não conta: prazo = data da escalação + N dias úteis (Urgente 1, Média 3, Baixa 5).
//  - Concluída: dias úteis em (escalação, conclusão]; dentro do SLA se <= N.
//  - Em aberto: hoje < prazo = no prazo; hoje = prazo = vence hoje; hoje > prazo = vencida.
'use strict';
const fs = require('fs');
const path = require('path');
const HOLIDAYS = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, 'feriados.json'), 'utf8')).datas);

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

const plain = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function normPrioridade(t) {
  if (!t) return { label: 'Sem prioridade', sla: null };
  const m = String(t).match(/(\d+)\s*d\.?\s*u/i);
  const s = plain(t);
  let sla = m ? Number(m[1]) : s.startsWith('urg') ? 1 : (s.startsWith('med') || s.startsWith('alt')) ? 3 : (s.startsWith('baix') || s.startsWith('norm')) ? 5 : null;
  let label = String(t).replace(/\s*\(.*?\)\s*/g, '').trim();
  if (/^m[eé]di/i.test(label)) label = 'Média';
  return { label, sla };
}
// Situação do SLA de uma escalação (regra confirmada pela área; ver testes em test/sla.test.js).
function calcularSla({ ini, fim, sla, concluida, hoje }) {
  const prazo = ini && sla != null ? addBD(ini, sla) : null;
  let situacao = 'sem_dados', duDecorridos = null;
  const datasOk = ini && ini <= hoje && !(fim && fim < ini); // data no futuro ou conclusão antes da escalação: não dá para medir o SLA
  if (ini && sla != null && datasOk) {
    if (concluida && fim) { duDecorridos = bdBetween(ini, fim); situacao = duDecorridos <= sla ? 'dentro' : 'fora'; }
    else if (!concluida) { duDecorridos = bdBetween(ini, hoje); situacao = hoje > prazo ? 'vencida' : hoje === prazo ? 'vence_hoje' : 'no_prazo'; }
  }
  return { prazo, situacao, duDecorridos };
}

module.exports = { HOLIDAYS, spDate, today, nextDay, isBD, addBD, bdBetween, fieldDate, sysDate, plain, normPrioridade, calcularSla };
