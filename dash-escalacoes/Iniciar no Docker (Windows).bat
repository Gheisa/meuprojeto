@echo off
setlocal
cd /d "%~dp0"
title Dashboard de Escalacoes - Docker
color 0B

echo "%~dp0" | findstr /i /l /c:"\AppData\Local\Temp" /c:".zip" >nul
if not errorlevel 1 (
  echo.
  echo  Voce abriu o atalho de DENTRO do .zip. Clique com o botao direito no .zip,
  echo  escolha "Extrair tudo..." e abra este atalho na pasta extraida.
  pause
  exit /b
)

rem ---- 1) Docker instalado e ligado? ----
where docker >nul 2>nul
if errorlevel 1 (
  echo.
  echo  O Docker Desktop nao esta instalado. Vou abrir a pagina de download:
  echo  instale, abra o Docker Desktop, espere aparecer "Engine running" e rode
  echo  este atalho de novo.
  start "" "https://www.docker.com/products/docker-desktop/"
  pause
  exit /b
)
docker info >nul 2>nul
if errorlevel 1 (
  echo.
  echo  O Docker esta instalado, mas nao esta ligado.
  echo  Abra o "Docker Desktop" pelo menu Iniciar, espere aparecer "Engine running"
  echo  e rode este atalho de novo.
  pause
  exit /b
)

rem ---- 2) Primeiro uso: cria o .env ----
if exist ".env" goto :subir
cls
echo.
echo  ===============================================================
echo   PRIMEIRO USO - configurar o dashboard
echo  ===============================================================
echo.
echo  1. Cole o token da API do Movidesk (botao DIREITO do mouse cola) e aperte Enter.
:token
set "TOKEN="
set /p "TOKEN=  Token do Movidesk: "
if not defined TOKEN goto :token
echo.
echo  2. Primeira parte do endereco do Movidesk (ex.: minhaempresa). Enter para pular.
set "EMPRESA="
set /p "EMPRESA=  Endereco: "
echo.
echo  3. Crie a senha do usuario "admin" do dashboard
echo     (minimo 8 caracteres, com letras e numeros). Ela nao aparece enquanto digita.
copy /y ".env.exemplo" ".env" >nul
powershell -NoProfile -Command "$q=[char]39; $t=$env:TOKEN.Trim(); $e=($env:EMPRESA+'').Trim() -replace '^https?://','' -replace '\.movidesk\.com.*$',''; while($true){ $s=Read-Host '  Senha do admin' -AsSecureString; $p=[Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)); if($p.Length -ge 8 -and $p -match '[a-zA-Z]' -and $p -match '\d' -and -not $p.Contains($q)){break}; Write-Host '  Senha fraca: use 8+ caracteres com letras e numeros, sem aspas simples.' }; $c=Get-Content -Raw -Encoding UTF8 '.env'; $c=$c.Replace('cole_aqui_o_token_da_api',$t).Replace('defina_uma_senha_forte',$q+$p+$q); if($e){$c=$c.Replace('SUAEMPRESA',$e)}else{$c=$c -replace '(?m)^MOVIDESK_TICKET_URL=.*$','MOVIDESK_TICKET_URL='}; [IO.File]::WriteAllText((Resolve-Path '.env'),$c)"
if errorlevel 1 (
  del ".env" >nul 2>nul
  echo  Nao consegui gravar a configuracao. Tire um print desta tela.
  pause
  exit /b
)

:subir
echo.
echo  Montando e iniciando o container (a primeira vez demora alguns minutos)...
docker compose up -d --build
if errorlevel 1 (
  echo.
  echo  O Docker deu erro, veja a mensagem acima. Tire um print desta tela.
  pause
  exit /b
)
echo.
echo  Aguardando o dashboard responder...
powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){ try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://localhost:3000/saude | Out-Null; exit 0 } catch { if($_.Exception.Response){exit 0}; Start-Sleep 1 } }; exit 1"
start "" "http://localhost:3000"
echo.
echo  ===============================================================
echo   Pronto! O dashboard esta rodando no Docker:  http://localhost:3000
echo   Usuario: admin   (senha: a que voce criou no primeiro uso)
echo.
echo   Pode FECHAR esta janela: o container continua rodando e volta
echo   sozinho quando o computador reiniciar (com o Docker Desktop aberto).
echo.
echo   Ver o que esta acontecendo:  docker compose logs -f
echo   Parar:                       docker compose down
echo  ===============================================================
echo.
echo  Ultimas mensagens do dashboard:
docker compose logs --tail 5 --no-log-prefix
echo.
pause
