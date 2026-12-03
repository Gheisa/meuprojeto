// Usuários e sessões do Dashboard de Escalações (sem dependências).
// Senhas guardadas com scrypt (sal aleatório) em dados/usuarios.json; nunca em texto puro.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SESSAO_HORAS = 12;
const MIN_SENHA = 8;
const USUARIO_RE = /^[a-z0-9._-]{3,40}$/;

function criar({ dir, secret }) {
  const arq = path.join(dir, 'usuarios.json');
  let usuarios = {};
  if (fs.existsSync(arq)) usuarios = JSON.parse(fs.readFileSync(arq, 'utf8')).usuarios || {};

  function salvar() {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = arq + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ usuarios }, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, arq);
  }

  // ---------- Senhas ----------
  function hash(senha) {
    const sal = crypto.randomBytes(16);
    const h = crypto.scryptSync(String(senha), sal, 64, { N: 16384, r: 8, p: 1 });
    return `scrypt$16384$${sal.toString('base64')}$${h.toString('base64')}`;
  }
  const HASH_FALSO = hash(crypto.randomBytes(16).toString('hex')); // iguala o tempo quando o usuário não existe
  function confere(senha, armazenado) {
    const [alg, n, sal, h] = String(armazenado || HASH_FALSO).split('$');
    if (alg !== 'scrypt') return false;
    const esperado = Buffer.from(h, 'base64');
    const calc = crypto.scryptSync(String(senha), Buffer.from(sal, 'base64'), esperado.length, { N: Number(n), r: 8, p: 1 });
    return crypto.timingSafeEqual(calc, esperado);
  }
  function validaSenha(s) {
    s = String(s || '');
    if (s.length < MIN_SENHA) return `A senha precisa ter pelo menos ${MIN_SENHA} caracteres.`;
    if (s.length > 200) return 'Senha longa demais.';
    if (!/[a-zA-Z]/.test(s) || !/\d/.test(s)) return 'A senha precisa ter letras e números.';
    return null;
  }

  // ---------- Usuários ----------
  const norm = u => String(u || '').trim().toLowerCase();
  const publico = (u, x) => ({ usuario: u, nome: x.nome, papel: x.papel, ativo: x.ativo, trocarSenha: !!x.trocarSenha, criadoEm: x.criadoEm, ultimoAcesso: x.ultimoAcesso || null });
  const admins = () => Object.values(usuarios).filter(x => x.papel === 'admin' && x.ativo).length;

  function adicionar({ usuario, nome, papel, senha, trocarSenha }) {
    const u = norm(usuario);
    if (!USUARIO_RE.test(u)) throw erro('Usuário inválido: use de 3 a 40 letras minúsculas, números, ponto, hífen ou sublinhado.');
    if (usuarios[u]) throw erro('Já existe um usuário com esse nome.');
    if (!['admin', 'usuario'].includes(papel)) throw erro('Perfil inválido.');
    const p = validaSenha(senha); if (p) throw erro(p);
    usuarios[u] = { nome: String(nome || u).trim().slice(0, 80) || u, papel, ativo: true, hash: hash(senha), ver: 1, trocarSenha: !!trocarSenha, criadoEm: new Date().toISOString() };
    salvar(); return publico(u, usuarios[u]);
  }
  function alterar(usuario, mud, quem) {
    const u = norm(usuario), x = usuarios[u]; if (!x) throw erro('Usuário não encontrado.', 404);
    const perdeAdmin = x.papel === 'admin' && x.ativo && (mud.ativo === false || (mud.papel && mud.papel !== 'admin'));
    if (perdeAdmin && admins() <= 1) throw erro('Não é possível: este é o único administrador ativo.');
    if (u === quem && (mud.ativo === false || mud.papel === 'usuario')) throw erro('Você não pode desativar nem rebaixar a si mesmo.');
    if (mud.nome != null) x.nome = String(mud.nome).trim().slice(0, 80) || x.nome;
    if (mud.papel != null) { if (!['admin', 'usuario'].includes(mud.papel)) throw erro('Perfil inválido.'); x.papel = mud.papel; x.ver++; }
    if (mud.ativo != null) { x.ativo = !!mud.ativo; x.ver++; }
    if (mud.senha != null) { const p = validaSenha(mud.senha); if (p) throw erro(p); x.hash = hash(mud.senha); x.trocarSenha = !!mud.trocarSenha; x.ver++; }
    salvar(); return publico(u, x);
  }
  function remover(usuario, quem) {
    const u = norm(usuario), x = usuarios[u]; if (!x) throw erro('Usuário não encontrado.', 404);
    if (u === quem) throw erro('Você não pode excluir a si mesmo.');
    if (x.papel === 'admin' && x.ativo && admins() <= 1) throw erro('Não é possível: este é o único administrador ativo.');
    delete usuarios[u]; salvar();
  }
  function trocarPropria(usuario, atual, nova) {
    const u = norm(usuario), x = usuarios[u];
    if (!x || !confere(atual, x.hash)) throw erro('Senha atual incorreta.');
    if (atual === nova) throw erro('A nova senha precisa ser diferente da atual.');
    return alterar(u, { senha: nova, trocarSenha: false }, null);
  }
  function autenticar(usuario, senha) {
    const u = norm(usuario), x = usuarios[u];
    const ok = confere(senha, x && x.hash); // sempre calcula, mesmo sem usuário
    if (!ok || !x || !x.ativo) return null;
    x.ultimoAcesso = new Date().toISOString(); salvar();
    return u;
  }

  // ---------- Sessões (cookie assinado com HMAC; invalida ao trocar senha/perfil/desativar) ----------
  const sign = v => crypto.createHmac('sha256', secret).update(v).digest('base64url');
  function criarSessao(u) {
    const v = `${Buffer.from(u).toString('base64url')}.${Date.now() + SESSAO_HORAS * 3600e3}.${usuarios[u].ver}`;
    return v + '.' + sign(v);
  }
  function lerSessao(cookieHeader) {
    const m = (cookieHeader || '').match(/(?:^|;\s*)sid=([^;]+)/); if (!m) return null;
    const partes = m[1].split('.'); if (partes.length !== 4) return null;
    const v = partes.slice(0, 3).join('.'), a = Buffer.from(sign(v)), b = Buffer.from(partes[3]);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const u = Buffer.from(partes[0], 'base64url').toString(), x = usuarios[u];
    if (!x || !x.ativo || Number(partes[1]) < Date.now() || Number(partes[2]) !== x.ver) return null;
    return { usuario: u, nome: x.nome, papel: x.papel, trocarSenha: !!x.trocarSenha };
  }

  // ---------- Bloqueio por tentativas (por IP e por usuário) ----------
  const tent = new Map();
  const chave = (t, k) => t + ':' + k;
  function bloqueado(ip, u) {
    const agora = Date.now();
    return [[chave('ip', ip), 10], [chave('u', norm(u)), 5]].some(([k, lim]) => { const t = tent.get(k); return t && t.n >= lim && t.ate > agora; });
  }
  function falhou(ip, u) {
    for (const k of [chave('ip', ip), chave('u', norm(u))]) { const t = tent.get(k) || { n: 0, ate: 0 }; t.n = t.ate > Date.now() ? t.n + 1 : 1; t.ate = Date.now() + 15 * 60e3; tent.set(k, t); }
  }
  function sucesso(ip, u) { tent.delete(chave('ip', ip)); tent.delete(chave('u', norm(u))); }

  return {
    arquivo: arq, total: () => Object.keys(usuarios).length, existe: u => !!usuarios[norm(u)],
    listar: () => Object.entries(usuarios).map(([u, x]) => publico(u, x)).sort((a, b) => a.usuario.localeCompare(b.usuario)),
    adicionar, alterar, remover, trocarPropria, autenticar, criarSessao, lerSessao, bloqueado, falhou, sucesso, validaSenha,
    SESSAO_HORAS,
  };
}
function erro(msg, status = 400) { const e = new Error(msg); e.status = status; return e; }

module.exports = { criar };
