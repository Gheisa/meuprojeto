// Teste rápido da conexão com o Movidesk: node --env-file=.env testar-conexao.js
// Faz no máximo 3 chamadas e mostra o que a API devolveu (sem expor o token).
'use strict';
require('./carregar-env');
const env = process.env;
const API = 'https://api.movidesk.com/public/v1';
const F = { status: +(env.FIELD_STATUS || 253340), prioridade: +(env.FIELD_PRIORIDADE || 253341), dataEsc: +(env.FIELD_DATA_ESCALACAO || 253342), dataConc: +(env.FIELD_DATA_CONCLUSAO || 253343) };
if (!env.MOVIDESK_TOKEN || /cole_aqui/.test(env.MOVIDESK_TOKEN)) { console.error('✗ MOVIDESK_TOKEN não preenchido no .env'); process.exit(1); }
const enc = encodeURIComponent, sleep = ms => new Promise(r => setTimeout(r, ms));
async function chamar(nome, route, expand) {
  const qs = ['token=' + enc(env.MOVIDESK_TOKEN), '$select=' + enc('id,subject,status,lastUpdate'),
    '$filter=' + enc(`customFieldValues/any(c: c/customFieldId eq ${F.status})`), '$expand=' + enc(expand), '$top=5'].join('&');
  try {
    const r = await fetch(`${API}${route}?${qs}`, { signal: AbortSignal.timeout(60000) });
    const txt = await r.text();
    if (!r.ok) { console.log(`✗ ${nome}: HTTP ${r.status} ${txt.slice(0, 200)}`); return null; }
    const j = JSON.parse(txt); console.log(`✓ ${nome}: ${j.length} ticket(s) de amostra`); return j;
  } catch (e) { console.log(`✗ ${nome}: ${e.cause?.code || e.message}`); return null; }
}
(async () => {
  const base = 'owner,clients($expand=organization),customFieldValues($expand=items)';
  if (process.argv.includes('--rapido')) { // usado pelo atalho: só confere se o token funciona
    const t = await chamar('Acesso ao Movidesk', '/tickets', base);
    process.exit(t ? 0 : 1);
  }
  const t = await chamar('Tickets com o campo Status da escalação', '/tickets', base);
  if (t && t.length) {
    const ids = new Set(t.flatMap(x => (x.customFieldValues || []).map(c => c.customFieldId)));
    for (const [k, id] of Object.entries(F)) console.log(`  ${ids.has(id) ? '✓' : '·'} campo ${k} (${id}) ${ids.has(id) ? 'encontrado' : 'não apareceu na amostra'}`);
    const x = t[0], st = (x.customFieldValues || []).find(c => c.customFieldId === F.status);
    console.log(`  exemplo: #${x.id} "${x.subject}" → status da escalação: ${(st?.items || []).map(i => i.customFieldItem).join(', ') || st?.value || '(vazio)'}`);
  } else if (t) console.log('  Nenhum ticket com o campo de status preenchido. Confira FIELD_STATUS no .env.');
  await sleep(7000);
  await chamar('Trâmites (actions) no $expand', '/tickets', base + ',actions($select=id,type,createdDate)');
  await sleep(7000);
  await chamar('Tickets antigos (/tickets/past)', '/tickets/past', base);
})();
