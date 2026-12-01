# Guia de Replicação — Finanças Pessoais (v1.0)

Este guia explica como conectar o aplicativo à sua planilha privada no Google Sheets, publicar no GitHub Pages, instalar como PWA (celular e computador) e replicar para uma segunda conta com dados totalmente separados.

## 1. Pré-requisitos

- Uma conta no GitHub (para hospedar o front-end estático via **GitHub Pages** com HTTPS).
- Conta(s) Google autorizadas (cada pessoa terá a **própria** planilha `"Financas App - Backend"`, nunca compartilhada nem pública).

## 2. Configurar Google Cloud e OAuth (5 minutos)

Você pode rodar o assistente interativo no PowerShell dentro da pasta do projeto:

```powershell
.\scripts\setup-google-cloud.ps1
```

Ou seguir manualmente:

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/projectcreate) e crie um projeto (ex.: `financas-pessoais`).
2. Ative duas APIs no projeto:
   - **Google Sheets API**
   - **Google Drive API**
3. Em **APIs e serviços → Tela de permissão OAuth**:
   - Tipo: **Externo**, mantendo o status em **Modo de teste (Testing)**.
   - Escopo: adicione apenas `https://www.googleapis.com/auth/drive.file` (dá acesso somente aos arquivos criados pelo próprio app).
   - **Usuários de teste:** cadastre apenas os e-mails Google autorizados (ex.: o seu e o da sua namorada).
4. Em **APIs e serviços → Credenciais → Criar credenciais → ID do cliente OAuth**:
   - Tipo: **Aplicativo da Web**.
   - **Origens JavaScript autorizadas:**
     - `https://<seu-usuario>.github.io`
     - `http://127.0.0.1:4173` (opcional, para testes locais)
   - Copie apenas o **ID do cliente** (`*.apps.googleusercontent.com`). **Nunca** use nem salve `client_secret` no código.
5. Cole o ID em `js/config.js` no campo `googleClientId`.

## 3. Publicar no GitHub Pages

1. Crie um repositório no GitHub e envie os arquivos da branch `main`.
2. No GitHub, abra **Settings → Pages**:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)`
3. Aguarde ~1 minuto e acesse `https://<seu-usuario>.github.io/<nome-do-repo>/`.

## 4. Primeiro login e criação automática da planilha

1. Abra o endereço publicado e clique em **Entrar com Google**.
2. Autorize o escopo `drive.file`.
3. O app procura no seu Google Drive a planilha **`Financas App - Backend`**.
   - Se não existir, cria automaticamente com as **9 abas** (`Lancamentos`, `Categorias`, `Cartoes`, `Recorrentes`, `Orcamento`, `Metas`, `Contas`, `Saldos`, `Config`), cabeçalhos, porcentagens iniciais e subcategorias de entrada padrão.
   - Cada pessoa que fizer login com a própria conta Google (listada em Usuários de teste) recebe automaticamente a **própria** planilha isolada no próprio Drive.

## 5. Instalar como PWA

- **Android (Chrome):** abra o link no Chrome → menu `⋮` → **Adicionar à tela inicial / Instalar aplicativo**.
- **iPhone (Safari):** abra o link no Safari → botão **Compartilhar** → **Adicionar à Tela de Início**.
- **Computador (Chrome/Edge):** clique no ícone de instalação na barra de endereços.

> Sem internet, a PWA abre normalmente e mostra o último snapshot salvo no aparelho (modo somente leitura). Gravar novos dados exige conexão.

## 6. Migração inicial de novembro

1. Após o primeiro login, abra **Configurações** no app e cadastre:
   - Seus **Cartões** (nome e cor).
   - Suas **Categorias de saída** em cada um dos 6 grupos.
   - Suas **Porcentagens-alvo** (se quiser alterar o padrão 30/25/15/15/10/5).
2. Abra **Patrimônio e metas** e cadastre suas contas com o saldo inicial e suas metas.
3. Para migrar os lançamentos de novembro:
   - Você pode lançar direto pelo botão **+** (selecionando a data de novembro), ou
   - Colar as linhas diretamente na aba `Lancamentos` da planilha `Financas App - Backend` seguindo exatamente a ordem das 14 colunas (use formato `AAAA-MM-DD` na coluna `data`, ex.: `2026-11-28`, e valor positivo em `valor`):
     `id | data | tipo | valor | descricao | forma_pagamento | cartao_id | grupo | categoria | status | recorrencia_id | parcela | conta_id | criado_em`
4. A partir de dezembro, todo o controle acontece direto pelo app.
