#Requires -Version 5.1
<#
.SYNOPSIS
  Wizard interativo para configurar o Google Cloud (OAuth + Sheets/Drive APIs) e gravar o Client ID público em js/config.js.
#>

$ErrorActionPreference = 'Stop'
$totalStages = 5
$configPath = Join-Path (Split-Path $PSScriptRoot -Parent) 'js\config.js'

function Show-Stage([int]$num, [string]$title) {
  Clear-Host
  Write-Host "============================================================" -ForegroundColor Cyan
  Write-Host "  Finanças Pessoais - Setup Google Cloud ($num/$totalStages)" -ForegroundColor Cyan
  Write-Host "  $title" -ForegroundColor White
  Write-Host "============================================================`n" -ForegroundColor Cyan
}

function Open-StepUrl([string]$url) {
  Write-Host "Abrindo no navegador: $url" -ForegroundColor DarkGray
  Start-Process $url
}

function Pause-Step([string]$msg = 'Pressione ENTER quando concluir este passo') {
  Write-Host ""
  Read-Host $msg | Out-Null
}

# Stage 1: Criar projeto no Google Cloud
Show-Stage 1 'Criar projeto no Google Cloud Console'
Write-Host "1. Faça login com a sua conta Google."
Write-Host "2. Crie um projeto novo (ex.: financas-pessoais)."
Write-Host "3. Selecione o projeto recém-criado no topo da página."
Open-StepUrl 'https://console.cloud.google.com/projectcreate'
Pause-Step

# Stage 2: Ativar APIs do Google Sheets e Google Drive
Show-Stage 2 'Ativar Google Sheets API e Google Drive API'
Write-Host "1. Na primeira aba, clique em ATIVAR (Enable) para a Google Sheets API."
Write-Host "2. Na segunda aba, clique em ATIVAR (Enable) para a Google Drive API."
Open-StepUrl 'https://console.cloud.google.com/apis/library/sheets.googleapis.com'
Open-StepUrl 'https://console.cloud.google.com/apis/library/drive.googleapis.com'
Pause-Step

# Stage 3: Tela de consentimento OAuth (Modo de Teste + 2 contas)
Show-Stage 3 'Configurar Tela de Consentimento OAuth (Modo de Teste)'
Write-Host "1. Escolha tipo: Externo (External) e mantenha o status em MODO DE TESTE (Testing)."
Write-Host "2. Preencha nome do app: Finanças Pessoais e seu e-mail de suporte."
Write-Host "3. Em Escopos (Scopes), adicione apenas: .../auth/drive.file"
Write-Host "4. Em Usuários de teste (Test users), adicione SOMENTE as duas contas Google autorizadas."
Open-StepUrl 'https://console.cloud.google.com/apis/credentials/consent'
Pause-Step

# Stage 4: Criar OAuth Client ID (Aplicação Web)
Show-Stage 4 'Criar credencial OAuth 2.0 (Aplicação Web)'
$ghOrigin = Read-Host 'Qual a URL do seu GitHub Pages? (ex.: https://gabezrodz.github.io)'
if ([string]::IsNullOrWhiteSpace($ghOrigin)) { $ghOrigin = 'https://gabezrodz.github.io' }
try {
  $uri = [Uri]$ghOrigin.Trim()
  $ghOrigin = $uri.GetLeftPart([System.UriPartial]::Authority)
} catch {
  $ghOrigin = $ghOrigin.Trim().TrimEnd('/')
}

Write-Host "`nNo Google Cloud Console:" -ForegroundColor Yellow
Write-Host "1. Clique em '+ CRIAR CREDENCIAIS' -> 'ID do cliente OAuth'."
Write-Host "2. Tipo de aplicativo: Aplicativo da Web (Web application)."
Write-Host "3. Em 'Origens JavaScript autorizadas' (Authorized JavaScript origins), adicione:"
Write-Host "   - $ghOrigin" -ForegroundColor Green
Write-Host "   - http://127.0.0.1:4173   (para testes locais)" -ForegroundColor Green
Write-Host "   - http://localhost:4173   (para testes locais)" -ForegroundColor Green
Write-Host "4. Clique em CRIAR e copie APENAS o 'ID do cliente' (termina com .apps.googleusercontent.com)."
Write-Host "   IMPORTANTE: nunca copie nem salve o client_secret no front-end." -ForegroundColor Yellow
Open-StepUrl 'https://console.cloud.google.com/apis/credentials'

do {
  $clientId = (Read-Host "`nCole o Google OAuth Client ID").Trim()
} while ([string]::IsNullOrWhiteSpace($clientId) -or ($clientId -notlike '*.apps.googleusercontent.com'))

# Stage 5: Gravar em js/config.js
Show-Stage 5 'Gravar googleClientId em js/config.js'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$content = [System.IO.File]::ReadAllText($configPath, $utf8NoBom)
$updated = [regex]::Replace($content, "googleClientId:\s*'[^']*'", "googleClientId: '$clientId'")
[System.IO.File]::WriteAllText($configPath, $updated, $utf8NoBom)

Write-Host "Client ID gravado com sucesso em: $configPath" -ForegroundColor Green
Write-Host "`nPróximos passos:" -ForegroundColor Cyan
Write-Host "1. Faça commit e push de js/config.js para main no GitHub."
Write-Host "2. Abra o app no navegador e clique em 'Entrar com Google'."
Write-Host "3. No primeiro login, o app cria automaticamente a planilha privada 'Financas App - Backend' com as 9 abas."