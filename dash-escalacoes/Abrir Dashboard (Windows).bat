@echo off
setlocal
cd /d "%~dp0"
title Dashboard de Escalacoes - deixe esta janela aberta
color 0B

rem ---- 1) Verifica se a pasta foi extraida do .zip ----
echo "%~dp0" | findstr /i /l /c:"\AppData\Local\Temp" /c:".zip" >nul
if not errorlevel 1 goto :zip

rem ---- 2) Node.js: procura; se nao tiver, instala sozinho ----
call :achanode
if defined NODE goto :temnode
echo.
echo  O Node.js ainda nao esta instalado neste computador.
echo  Vou instalar agora (so na primeira vez). Se o Windows perguntar, clique em "Sim".
echo.
where winget >nul 2>nul
if errorlevel 1 goto :semwinget
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
call :achanode
if defined NODE goto :temnode
:semwinget
echo.
echo  Nao consegui instalar o Node.js sozinho.
echo  Vou abrir a pagina de download: clique no botao verde "LTS", instale com
echo  Avancar / Avancar / Concluir, e depois de dois cliques neste atalho de novo.
start "" "https://nodejs.org/pt"
pause
exit /b

:temnode
"%NODE%" -e "process.exit(typeof process.loadEnvFile==='function'?0:1)"
if errorlevel 1 (
  echo  Seu Node.js e antigo. Instale a versao LTS em https://nodejs.org/pt e rode de novo.
  start "" "https://nodejs.org/pt"
  pause
  exit /b
)

rem ---- 3) Primeiro uso: pergunta o token e grava o .env ----
if exist ".env" goto :rodar
:token
cls
echo.
echo  ===============================================================
echo   PRIMEIRO USO - configurar o acesso ao Movidesk
echo  ===============================================================
echo.
echo  1. Copie o token da API do Movidesk (Ctrl+C). Ele fica no Movidesk em
echo     Configuracoes ^> Conta ^> Parametros ^> Ambiente. Se nao tiver acesso,
echo     peca ao administrador do Movidesk um token so para o dashboard.
echo  2. Clique nesta janela, aperte o botao DIREITO do mouse para colar
echo     e depois aperte Enter.
echo.
set "TOKEN="
set /p "TOKEN=  Token do Movidesk: "
if not defined TOKEN goto :token
echo.
echo  3. Qual o endereco do seu Movidesk? Digite so a primeira parte.
echo     Exemplo: se voce acessa  minhaempresa.movidesk.com  digite  minhaempresa
echo     (se nao souber, so aperte Enter)
echo.
set "EMPRESA="
set /p "EMPRESA=  Endereco: "
copy /y ".env.local.exemplo" ".env" >nul
powershell -NoProfile -Command "$t=$env:TOKEN.Trim(); $e=($env:EMPRESA+'').Trim() -replace '^https?://','' -replace '\.movidesk\.com.*$',''; $c=Get-Content -Raw -Encoding UTF8 '.env'; $c=$c.Replace('cole_aqui_o_token',$t); if($e){$c=$c.Replace('SUAEMPRESA',$e)}else{$c=$c -replace '(?m)^MOVIDESK_TICKET_URL=.*$','MOVIDESK_TICKET_URL='}; [IO.File]::WriteAllText((Resolve-Path '.env'),$c)"
echo.
echo  Conferindo o token no Movidesk...
"%NODE%" --env-file=.env testar-conexao.js --rapido
if errorlevel 1 (
  del ".env" >nul 2>nul
  echo.
  echo  Nao funcionou (o motivo aparece acima). Se for "HTTP 401", o token esta errado:
echo  copie o token inteiro e tente de novo. Se for outro erro, tire um print desta tela.
  pause
  goto :token
)

:rodar
cls
echo.
echo  Dashboard de Escalacoes
echo  -----------------------
echo  O navegador vai abrir em http://localhost:3000
echo  DEIXE ESTA JANELA ABERTA enquanto usa o dashboard. Para encerrar, feche-a.
echo  (Para trocar o token: apague o arquivo .env desta pasta e abra o atalho de novo.)
echo.
set ABRIR_NAVEGADOR=1
"%NODE%" --env-file=.env server.js
echo.
echo  O dashboard parou. Se apareceu algum erro acima, tire um print e envie para o suporte.
pause
exit /b

:zip
echo.
echo  ATENCAO: voce abriu o atalho de DENTRO do arquivo .zip.
echo.
echo  Faca assim:
echo   1. Feche esta janela.
echo   2. Clique com o botao DIREITO no arquivo .zip e escolha "Extrair tudo...".
echo   3. Escolha a pasta Documentos e clique em "Extrair".
echo   4. Na pasta extraida, entre em "dash-escalacoes" e de dois cliques em
echo      "Abrir Dashboard (Windows)".
echo.
pause
exit /b

:achanode
set "NODE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE set "NODE=%%i"
if not defined NODE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE if exist "%LocalAppData%\Programs\nodejs\node.exe" set "NODE=%LocalAppData%\Programs\nodejs\node.exe"
exit /b
