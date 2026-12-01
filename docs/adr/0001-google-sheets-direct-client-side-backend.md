# Google Sheets como backend direto no cliente com adaptador intercambiável

O app roda como front-end estático no GitHub Pages e acessa diretamente as APIs do Google Sheets e do Google Drive via Google Identity Services (OAuth com escopo `drive.file`), sem servidor próprio nem Apps Script, mantendo uma planilha privada por usuário (`Financas App - Backend`). Toda persistência passa pela interface única em `js/data/data.js`, que aceita dois adaptadores reais: `LocalStorageAdapter` (desenvolvimento e validação local sem OAuth) e `GoogleSheetsAdapter` (obrigatório na versão 1.0), combinados com cache local para abertura instantânea e leitura offline na PWA.

## Considered Options

- **Backend próprio / Firebase / Supabase**: rejeitado para manter custo zero, soberania total dos dados na planilha pessoal de cada usuário e replicação trivial para terceiros.
- **Google Apps Script como proxy**: rejeitado no escopo por adicionar camada de deploy/manutenção separada fora do GitHub Pages.

## Consequences

- O `access_token` do fluxo client-side expira em cerca de 1 hora; a camada de autenticação precisa tentar renovação silenciosa e oferecer reconexão sem descartar formulários preenchidos.
- Nenhum segredo pode existir no repositório; o controle de acesso depende da lista de usuários de teste no Google Cloud e do escopo `drive.file`.
