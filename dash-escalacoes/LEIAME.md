# Dashboard de Escalações – Movidesk

Site com senha que busca sozinho, na API do Movidesk, os tickets com o campo **Status da escalação** preenchido e mostra:

- **Acompanhamento** (tempo real): escalações em aberto, vencidas, que vencem hoje, desatualizadas, concluídas e % no SLA do mês, gráficos por prioridade, situação e cliente, lista ordenada por risco e um quadro de **qualidade dos dados** (campos de escalação vazios ou inconsistentes).
- **Fechamento do mês**: escaladas, concluídas, dentro/fora do SLA, tempo médio em dias úteis, em aberto no fim do mês, quebras por prioridade, cliente, responsável e equipe, lista do mês, **exportação CSV** (abre no Excel) e **Imprimir/PDF**.

## Como funciona

- O **token da API fica só no servidor** (variável de ambiente). Ele nunca vai para o navegador de quem acessa.
- O servidor consulta o Movidesk a cada 2 minutos (`/tickets`, ajustável em `REFRESH_MINUTES`) e a cada hora (`/tickets/past`), e guarda o resultado. As telas leem esse resultado a cada 30 segundos e ao voltar para a aba. O botão **⟳ Atualizar dados** força uma busca na hora (no máximo 1 por minuto).
- As chamadas à API ficam espaçadas em pelo menos 6,5 s (`MOVIDESK_MIN_GAP_MS`) para respeitar o limite de ~10 requisições/minuto; se mesmo assim vier 429, o servidor espera o `Retry-After` e tenta de novo.
- Se uma busca falhar, as telas continuam com os últimos dados e mostram o motivo no topo (ex.: token inválido). `/saude` responde 200/503 para monitoramento.
- Acesso com **usuário e senha** (veja *Login e usuários* abaixo).
- Sem dependências externas: só Node.js 20 ou superior.

## Login e usuários

- Na **primeira vez** que o dashboard sobe, ele cria o administrador com `ADMIN_USER` (padrão `admin`) e `ADMIN_PASSWORD` do `.env`. Depois disso, essa senha do `.env` é ignorada: troque pelo link **Trocar senha**.
- O administrador cadastra as pessoas na aba **Usuários**, com usuário, nome, perfil e uma **senha provisória**. A pessoa é obrigada a trocá-la no primeiro acesso.
- **Perfis:** *Usuário* só consulta o dashboard. *Administrador* também gerencia usuários (redefinir senha, promover/rebaixar, desativar, excluir).
- **Proteções:**
  - Não é possível desativar, rebaixar ou excluir o último administrador ativo, nem a si mesmo.
  - Senhas têm no mínimo 8 caracteres, com letras e números, e são guardadas criptografadas (scrypt) em `dados/usuarios.json`, nunca em texto puro.
  - Sessão de 12 horas, em cookie `HttpOnly`/`SameSite=Strict` assinado. Ao desativar um usuário ou trocar/redefinir a senha, as sessões abertas dele caem na hora.
  - Bloqueio de 15 minutos após 5 senhas erradas no mesmo usuário ou 10 no mesmo IP.
  - Logins, falhas e alterações de usuários ficam registrados no log do servidor.
- **Esqueceu a senha do admin?** No servidor, rode `npm run redefinir-admin` (ou `npm run redefinir-admin -- nome.do.usuario`). O comando mostra uma senha provisória. Depois reinicie o dashboard.
- **Backup:** guarde a pasta `dados/` (usuários e chave das sessões). No Docker ela é um volume: use `-v escalacoes-dados:/app/dados`.

## Regras de cálculo

**Regra do SLA, confirmada pela área (não alterar sem validar com ela):**

| Item | Regra |
|---|---|
| Unidade | Dias úteis, não horas. Usa só a data (AAAA-MM-DD) da Data da escalação (campo 253342) e da Data de conclusão (253343). "Hoje" é calculado no fuso America/Sao_Paulo. |
| Dia útil | Segunda a sexta, exceto as datas de `feriados.json`. |
| Prazo | Data da escalação + N dias úteis. O dia da escalação **não** conta e o prazo vale até o fim do dia. N vem do texto "(N d.u.)" da Prioridade (campo 253341): Urgente 1, Média 3, Baixa 5. |
| Concluída | Dias úteis no intervalo (escalação, conclusão]. **Dentro do SLA** se ≤ N, **fora** se > N. Concluída no mesmo dia = 0 dia útil = dentro. |
| Em aberto | Hoje < prazo = **No prazo**; hoje = prazo = **Vence hoje**; hoje > prazo = **Vencida**. |
| Sem SLA | Faltando prioridade ou data da escalação, data da escalação no futuro, ou conclusão anterior à escalação: aparece em "Qualidade dos dados". |
| Status | Normalizado pelo final do texto: "Resolvida"/"Concluída" = concluída; "Em andamento"; "Aguardando fábrica"; "Aguardando cliente". Funciona com hífen ou travessão. |
| Desatualizada | Em aberto sem trâmite interno dentro da cadência: Urgente 1 d.u., Média 2 d.u., Baixa 5 d.u. Se a API não devolver os trâmites, usa a última atualização do ticket. |

**Exemplos:**
- Urgente escalada sex 04/12/2026: prazo seg 07/12. Concluída 04/12 = 0 d.u. (dentro); 07/12 = 1 d.u. (dentro); 08/12 = 2 d.u. (fora).
- Média escalada qua 18/11/2026: prazo ter 24/11 (20/11 é feriado).
- Baixa escalada seg 21/12/2026: prazo ter 29/12 (25/12 é feriado).

A regra fica em `sla.js` e é verificada por testes automatizados (`npm test`, arquivo `test/sla.test.js`), que também rodam no GitHub a cada mudança.

## Rodar no seu computador (Windows)

1. Baixe o arquivo `.zip`, clique nele com o botão **direito** → **Extrair tudo…** → **Extrair**. Não abra o atalho de dentro do zip.
2. Na pasta extraída, entre em `dash-escalacoes` e dê dois cliques em **Abrir Dashboard (Windows)**.
   - Se aparecer "O Windows protegeu o computador", clique em **Mais informações** → **Executar assim mesmo**.
3. **Só na primeira vez:**
   - Se o Node.js não estiver instalado, o atalho instala sozinho. Clique em **Sim** se o Windows perguntar.
   - O atalho pede o token do Movidesk: cole com o botão direito do mouse e aperte Enter.
   - Depois pede a primeira parte do endereço do Movidesk (ex.: `minhaempresa`).
   - O atalho confere o token na hora.
4. O navegador abre em http://localhost:3000. **Deixe a janela preta aberta** enquanto usa; para encerrar, feche-a. Nos outros dias é só o passo 2.

Para trocar o token, apague o arquivo `.env` da pasta e abra o atalho de novo. No Mac, use **Abrir Dashboard (Mac).command** (precisa do Node.js LTS instalado).

No modo local não há login: o dashboard só aceita conexões do próprio computador. Para exigir login mesmo assim, preencha `ADMIN_PASSWORD` no `.env`.

## Rodar no Docker (container)

O login é obrigatório no Docker. Os usuários ficam no volume `dashboard-escalacoes-dados` e continuam lá quando o container é atualizado ou recriado.

**No Windows, com dois cliques:**
1. Instale o **Docker Desktop** (https://www.docker.com/products/docker-desktop/), abra-o e espere aparecer *Engine running*.
2. Extraia o `.zip`, entre em `dash-escalacoes` e dê dois cliques em **Iniciar no Docker (Windows)**.
3. **Só na primeira vez:** cole o token do Movidesk, digite o endereço do Movidesk e crie a senha do `admin`.
4. O navegador abre em http://localhost:3000. Pode fechar a janela preta: o container continua rodando e volta sozinho quando o computador reinicia (com o Docker Desktop aberto).

**Em qualquer sistema (linha de comando):**
```bash
cp .env.exemplo .env      # preencha MOVIDESK_TOKEN, ADMIN_PASSWORD e MOVIDESK_TICKET_URL
docker compose up -d --build
```

| Para… | Comando |
|---|---|
| Ver o log | `docker compose logs -f` |
| Parar | `docker compose down` (os usuários continuam salvos) |
| Atualizar para uma versão nova | substitua os arquivos e rode `docker compose up -d --build` |
| Testar a conexão com o Movidesk | `docker compose exec dashboard node testar-conexao.js` |
| Recuperar o admin | `docker compose exec dashboard node redefinir-admin.js` e depois `docker compose restart` |
| Usar outra porta (ex.: 8080) | coloque `PORTA_EXTERNA=8080` no `.env` |
| Backup dos usuários | `docker run --rm -v dashboard-escalacoes-dados:/d -v "$PWD":/b alpine tar czf /b/backup-dados.tgz -C /d .` |

Atenção: `docker compose down -v` (com `-v`) **apaga** os usuários.

## Instalação em servidor (para a TI)

1. Gere um **token próprio** para o dashboard no Movidesk (Configurações da conta → Token da API), de preferência ligado a um usuário só de leitura.
2. Copie `.env.exemplo` para `.env` e preencha `MOVIDESK_TOKEN`, `ADMIN_PASSWORD` e `MOVIDESK_TICKET_URL`.
3. Teste a conexão: `npm run testar`.
4. Rode com Node.js 20+: `npm start` — ou com Docker: `docker compose up -d --build` (veja a seção acima).
5. Publique atrás de **HTTPS** (proxy reverso, Azure App Service, Render, servidor interno etc.), use `TRUST_PROXY=1` e deixe `COOKIE_SECURE` vazio: o cookie de login passa a ser `Secure` sozinho quando o acesso é por HTTPS.
6. Entre com o usuário `admin` e cadastre a equipe na aba **Usuários**.

Para ver as telas sem o Movidesk: `npm run exemplo` (funciona também no Windows) e acesse http://localhost:3000 com o usuário `admin` e a senha `teste123`.

## Manutenção

- **Feriados**: edite `feriados.json` (inclua feriados estaduais, municipais e pontos facultativos em que a empresa não trabalha).
- **IDs dos campos**: se os campos forem recriados no Movidesk, ajuste `FIELD_*` no `.env`.
- **Trâmites internos**: o servidor pede as ações do ticket (`actions`). Se a API recusar em `/tickets` ou `/tickets/past`, ele segue sem elas só naquela rota.
