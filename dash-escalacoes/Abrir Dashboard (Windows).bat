@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js nao encontrado. Instale a versao LTS em https://nodejs.org e rode de novo. & pause & exit /b)
if not exist ".env" (
  copy ".env.local.exemplo" ".env" >nul
  echo Primeiro uso: cole o token do Movidesk no arquivo que vai abrir, salve, feche e rode este atalho de novo.
  notepad ".env"
  pause
  exit /b
)
set ABRIR_NAVEGADOR=1
title Dashboard de Escalacoes - deixe esta janela aberta
node --env-file=.env server.js
pause
