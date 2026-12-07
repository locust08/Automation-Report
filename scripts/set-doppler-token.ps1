# Saves a Doppler service token for this project, then checks the OpenAI key it can read.
# The token is typed hidden and kept by the Doppler CLI under its own scope folder,
# so the existing `doppler login` for the repository stays unchanged.
$ErrorActionPreference = "Stop"
$scope = Join-Path $HOME ".doppler-automation-report"
New-Item -ItemType Directory -Force $scope | Out-Null
Remove-Item Env:DOPPLER_TOKEN -ErrorAction SilentlyContinue

$secure = Read-Host "Paste Doppler service token (hidden), then press Enter" -AsSecureString
$token = (New-Object System.Net.NetworkCredential("", $secure)).Password.Trim()
if (-not $token.StartsWith("dp.st.")) {
  Write-Host "Not saved: a Doppler service token starts with 'dp.st.'." -ForegroundColor Red
  exit 1
}

$token | doppler configure set token --scope $scope --silent
$token = $null
if ($LASTEXITCODE -ne 0) { Write-Host "Not saved: Doppler CLI returned an error." -ForegroundColor Red; exit 1 }

Write-Host "Token saved. Checking access..."
doppler run --scope $scope --no-fallback -- node (Join-Path $PSScriptRoot "check-openai-key.mjs")
