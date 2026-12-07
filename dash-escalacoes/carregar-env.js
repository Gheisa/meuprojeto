// Carrega o arquivo .env desta pasta para process.env (sem depender de "node --env-file").
// Não sobrescreve variáveis que já existem (as do Docker/servidor têm prioridade).
'use strict';
const fs = require('fs');
const path = require('path');
let txt = '';
try { txt = fs.readFileSync(path.join(__dirname, '.env'), 'utf8').replace(/^﻿/, ''); } catch { }
for (const linha of txt.split(/\r?\n/)) {
  const m = linha.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/); if (!m) continue;
  let v = m[2].trim();
  if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1); else v = v.replace(/\s+#.*$/, '');
  if (process.env[m[1]] === undefined) process.env[m[1]] = v;
}
