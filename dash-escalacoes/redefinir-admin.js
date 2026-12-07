// Recupera o acesso de administrador (ex.: esqueceu a senha ou foi bloqueado).
// Uso:  npm run redefinir-admin            → redefine o usuário "admin"
//       npm run redefinir-admin -- maria   → redefine (ou cria) "maria" como administradora
// Gera uma senha provisória, mostra aqui e exige a troca no próximo acesso. Reinicie o dashboard depois.
'use strict';
const path = require('path');
const crypto = require('crypto');
require('./carregar-env');
const dir = process.env.DATA_DIR || path.join(__dirname, 'dados');
const auth = require('./auth').criar({ dir, secret: 'cli' });
const usuario = (process.argv[2] || process.env.ADMIN_USER || 'admin').toLowerCase();
const letras = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ', nums = '23456789';
let senha = ''; for (let i = 0; i < 12; i++) { const c = i % 3 === 2 ? nums : letras; senha += c[crypto.randomInt(c.length)]; }
if (auth.existe(usuario)) auth.alterar(usuario, { senha, trocarSenha: true, ativo: true, papel: 'admin' }, null);
else auth.adicionar({ usuario, nome: 'Administrador', papel: 'admin', senha, trocarSenha: true });
console.log(`Usuário "${usuario}" (administrador) com senha provisória: ${senha}`);
console.log('Reinicie o dashboard. No primeiro acesso a senha será trocada.');
