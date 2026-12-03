#!/bin/bash
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js não encontrado. Instale a versão LTS em https://nodejs.org"; read -r; exit 1; }
if [ ! -f .env ]; then cp .env.local.exemplo .env; echo "Primeiro uso: cole o token no arquivo que vai abrir, salve e rode de novo."; open -e .env; exit 0; fi
ABRIR_NAVEGADOR=1 node --env-file=.env server.js
