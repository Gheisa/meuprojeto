// Testes da regra de SLA das escalações (confirmada pela área). Rodar: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { HOLIDAYS, addBD, bdBetween, calcularSla, fieldDate, spDate, normPrioridade, isBD } = require('../sla');

const URG = 1, MED = 3, BAI = 5;
const sla = (o) => calcularSla({ concluida: false, fim: null, ...o });

test('feriados de 2026 usados nos casos estão cadastrados', () => {
  for (const d of ['2026-11-20', '2026-12-25']) assert.ok(HOLIDAYS.has(d), `${d} deveria estar em feriados.json`);
});

test('dia útil = segunda a sexta, exceto feriados', () => {
  assert.equal(isBD('2026-12-04'), true);   // sexta
  assert.equal(isBD('2026-12-05'), false);  // sábado
  assert.equal(isBD('2026-12-06'), false);  // domingo
  assert.equal(isBD('2026-11-20'), false);  // feriado (sexta)
  assert.equal(isBD('2026-12-25'), false);  // Natal (sexta)
});

test('prazo = data da escalação + N dias úteis (o dia da escalação não conta)', () => {
  assert.equal(addBD('2026-12-04', URG), '2026-12-07'); // Urgente sex 04/12 -> seg 07/12
  assert.equal(addBD('2026-11-18', MED), '2026-11-24'); // Média qua 18/11 -> ter 24/11 (20/11 feriado)
  assert.equal(addBD('2026-12-21', BAI), '2026-12-29'); // Baixa seg 21/12 -> ter 29/12 (25/12 feriado)
});

test('dias úteis no intervalo (escalação, conclusão]', () => {
  assert.equal(bdBetween('2026-12-04', '2026-12-04'), 0);
  assert.equal(bdBetween('2026-12-04', '2026-12-07'), 1);
  assert.equal(bdBetween('2026-12-04', '2026-12-08'), 2);
  assert.equal(bdBetween('2026-11-18', '2026-11-24'), 3); // pula o feriado de 20/11 e o fim de semana
});

test('escalação concluída: dentro do SLA se dias úteis <= N', () => {
  const conc = (ini, fim, n) => calcularSla({ ini, fim, sla: n, concluida: true, hoje: '2026-12-10' });
  assert.deepEqual(conc('2026-12-04', '2026-12-04', URG), { prazo: '2026-12-07', situacao: 'dentro', duDecorridos: 0 });
  assert.deepEqual(conc('2026-12-04', '2026-12-07', URG), { prazo: '2026-12-07', situacao: 'dentro', duDecorridos: 1 });
  assert.deepEqual(conc('2026-12-04', '2026-12-08', URG), { prazo: '2026-12-07', situacao: 'fora', duDecorridos: 2 });
  assert.equal(conc('2026-11-18', '2026-11-24', MED).situacao, 'dentro'); // concluída no dia do prazo
  assert.equal(conc('2026-11-18', '2026-11-25', MED).situacao, 'fora');
});

test('escalação em aberto: no prazo, vence hoje ou vencida (comparando com hoje)', () => {
  assert.equal(sla({ ini: '2026-12-04', sla: URG, hoje: '2026-12-04' }).situacao, 'no_prazo');
  assert.equal(sla({ ini: '2026-12-04', sla: URG, hoje: '2026-12-06' }).situacao, 'no_prazo');   // domingo, antes do prazo
  assert.equal(sla({ ini: '2026-12-04', sla: URG, hoje: '2026-12-07' }).situacao, 'vence_hoje'); // prazo vale até o fim do dia
  assert.equal(sla({ ini: '2026-12-04', sla: URG, hoje: '2026-12-08' }).situacao, 'vencida');
  assert.equal(sla({ ini: '2026-12-21', sla: BAI, hoje: '2026-12-29' }).situacao, 'vence_hoje');
  assert.equal(sla({ ini: '2026-12-21', sla: BAI, hoje: '2026-12-30' }).situacao, 'vencida');
});

test('sem SLA quando faltam dados ou as datas são impossíveis', () => {
  assert.equal(sla({ ini: null, sla: URG, hoje: '2026-12-10' }).situacao, 'sem_dados');
  assert.equal(sla({ ini: '2026-12-04', sla: null, hoje: '2026-12-10' }).situacao, 'sem_dados');
  assert.equal(sla({ ini: '2026-12-30', sla: BAI, hoje: '2026-12-10' }).situacao, 'sem_dados'); // escalação no futuro
  assert.equal(calcularSla({ ini: '2026-12-08', fim: '2026-12-04', sla: URG, concluida: true, hoje: '2026-12-10' }).situacao, 'sem_dados'); // conclusão antes
});

test('usa só a data dos campos do Movidesk, ignorando o horário', () => {
  assert.equal(fieldDate('2026-12-04T00:00:00'), '2026-12-04');
  assert.equal(fieldDate('2026-12-04T23:59:59'), '2026-12-04');
  assert.equal(fieldDate(''), null);
  assert.equal(fieldDate(null), null);
});

test('"hoje" é calculado no fuso America/Sao_Paulo', () => {
  assert.equal(spDate(new Date('2026-12-08T02:30:00Z')), '2026-12-07'); // 23:30 de 07/12 em Brasília
  assert.equal(spDate(new Date('2026-12-08T03:00:00Z')), '2026-12-08'); // 00:00 de 08/12 em Brasília
});

test('N vem do texto "(N d.u.)" da prioridade', () => {
  assert.deepEqual(normPrioridade('Urgente (1 d.u.)'), { label: 'Urgente', sla: 1 });
  assert.deepEqual(normPrioridade('Médio (3 d.u.)'), { label: 'Média', sla: 3 });
  assert.deepEqual(normPrioridade('Baixa (5 d.u.)'), { label: 'Baixa', sla: 5 });
  assert.equal(normPrioridade('').sla, null);
});
