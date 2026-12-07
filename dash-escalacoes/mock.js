// Dados de exemplo no mesmo formato da API do Movidesk (usado com MOCK=1).
'use strict';
exports.gerar = function () {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const clientes = ['RNI', 'Agro Vale', 'Hospital São Lucas', 'Usina Boa Vista', 'Transportes Rota', 'Supermercados Real', 'Construtora Alfa'];
  const donos = ['Daniel Martins', 'Ana Souza', 'Carlos Lima', 'Beatriz Rocha', 'Pedro Alves'];
  const equipes = ['Suporte Técnico Senior', 'Suporte HCM', 'Suporte ERP'];
  const prios = ['Urgente (1 d.u.)', 'Médio (3 d.u.)', 'Baixa (5 d.u.)'];
  const assuntos = ['Folha não calcula adicional noturno', 'NF-e rejeitada na emissão', 'Portal do colaborador sem férias', 'Integração bancária com erro', 'Relatório de ponto divergente', 'eSocial S-1200 não transmite', 'Lentidão no fechamento contábil', 'Solicitação de fluxo no BPM'];
  const iso = d => d.toISOString().slice(0, 10);
  const hoje = new Date(); const out = [];
  for (let i = 0; i < 46; i++) {
    const ini = new Date(hoje); ini.setDate(ini.getDate() - Math.floor(rnd() * 75));
    if (ini.getDay() === 0) ini.setDate(ini.getDate() + 1); if (ini.getDay() === 6) ini.setDate(ini.getDate() + 2);
    const p = rnd() < .25 ? prios[0] : rnd() < .55 ? prios[1] : prios[2];
    const resolvida = (hoje - ini) / 864e5 > 8 ? rnd() < .85 : rnd() < .35;
    let fim = null; if (resolvida) { fim = new Date(ini); fim.setDate(fim.getDate() + Math.floor(rnd() * 9)); if (fim > hoje) fim = new Date(hoje); }
    let st = resolvida ? 'Escalação - Resolvida' : 'Escalação – Em andamento';
    if (i === 3) st = '';
    const saiu = i === 5; // simula ticket que saiu da escalação (todos os campos vazios)
    const ult = new Date(hoje); ult.setDate(ult.getDate() - Math.floor(rnd() * 6));
    const cf = saiu ? [
      { customFieldId: 253340, value: null, items: [] }, { customFieldId: 253341, value: null, items: [] },
      { customFieldId: 253342, value: null, items: [] }, { customFieldId: 253343, value: null, items: [] },
    ] : [
      { customFieldId: 253340, value: null, items: st ? [{ customFieldItem: st }] : [] },
      { customFieldId: 253341, value: null, items: [{ customFieldItem: p }] },
      { customFieldId: 253342, value: iso(ini) + 'T00:00:00', items: [] },
    ];
    if (fim && !saiu) cf.push({ customFieldId: 253343, value: iso(fim) + 'T00:00:00', items: [] });
    out.push({
      id: 103300 + i, subject: '[E] ' + pick(assuntos), status: resolvida ? 'Resolvido' : pick(['Em atendimento', 'Aguardando', 'Novo']),
      ownerTeam: pick(equipes), lastUpdate: ult.toISOString().replace('Z', ''), owner: { businessName: pick(donos) },
      clients: [{ businessName: 'Contato', organization: { businessName: pick(clientes) } }],
      customFieldValues: cf,
      actions: [{ id: 1, type: 1, createdDate: ult.toISOString().replace('Z', '') }],
    });
  }
  return out;
};
