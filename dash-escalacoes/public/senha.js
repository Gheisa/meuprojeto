'use strict';
const $ = id => document.getElementById(id);
fetch('/api/eu', { cache: 'no-store' }).then(r => r.status === 401 ? (location.href = '/login') : r.json()).then(eu => {
  if (!eu) return; $('usuario').value = eu.usuario;
  if (eu.trocarSenha) { $('sub').textContent = `Olá, ${eu.nome}. No primeiro acesso é preciso trocar a senha provisória.`; $('voltar').hidden = true; }
});
$('form').addEventListener('submit', async ev => {
  ev.preventDefault(); const msg = $('msg'); msg.className = 'msg';
  if ($('nova').value !== $('conf').value) { msg.textContent = 'As duas senhas novas não são iguais.'; return; }
  const r = await fetch('/api/senha', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ atual: $('atual').value, nova: $('nova').value }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { msg.textContent = j.erro || 'Não foi possível trocar a senha.'; return; }
  msg.className = 'msg ok'; msg.textContent = 'Senha alterada. Abrindo o dashboard…'; setTimeout(() => location.href = '/', 900);
});
