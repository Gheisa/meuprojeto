# Rodar o Dashboard de Escalações no Bolt.new

O Bolt roda o dashboard dentro do seu navegador. Serve para **testar e mostrar**. Para a equipe usar no dia a dia, prefira o Docker (veja `dash-escalacoes/LEIAME.md`).

## 1. Abrir o projeto no Bolt

1. Entre em https://bolt.new e faça login.
2. Conecte o GitHub ao Bolt: clique no seu avatar → **Settings** → **GitHub** → **Connect**. Autorize o repositório `Gheisa/meuprojeto`.
3. Na tela inicial, clique em **Import** (ou no ícone do GitHub) → **GitHub repository** e escolha `Gheisa/meuprojeto`.

## 2. Colocar o token

No painel de arquivos do Bolt, crie o arquivo **`dash-escalacoes/.env`** com este conteúdo, trocando os valores:

```
MOVIDESK_TOKEN=cole_aqui_o_token_do_movidesk
MOVIDESK_TICKET_URL=https://SUAEMPRESA.movidesk.com/Ticket/Edit/{id}
ADMIN_PASSWORD=crie_uma_senha_com_letras_e_numeros123
```

- `ADMIN_PASSWORD` é opcional. Com ela, o dashboard pede login (usuário `admin`). Sem ela, abre direto.
- **Não compartilhe o link do projeto do Bolt**, porque o token fica no arquivo `.env`.

## 3. Rodar

No chat do Bolt, cole esta mensagem:

> Este projeto é um servidor Node.js sem dependências que já está pronto. Não altere nem reescreva nenhum arquivo. Apenas rode `npm start` na raiz e abra o preview na porta 3000.

Ou abra o **Terminal** do Bolt e rode:

```
npm start
```

O preview mostra o dashboard. Se o preview ficar em branco, clique no botão de **abrir em nova aba** do preview.

Para ver as telas sem o Movidesk, use `npm run exemplo` (usuário `admin`, senha `teste123`).

## Limites do Bolt (importante)

- **Funciona só enquanto a aba do Bolt estiver aberta.** Fechou a aba, o dashboard para.
- **Só você vê:** o endereço do preview funciona apenas no seu navegador. Para a equipe, use o Docker num servidor.
- **O botão Publish/Deploy do Bolt não serve para este dashboard:** ele precisa de um servidor ligado o tempo todo, buscando o Movidesk a cada 2 minutos.
- **Não deixe a IA do Bolt reescrever o projeto:** se ela sugerir mudanças, recuse. O código já está testado.
