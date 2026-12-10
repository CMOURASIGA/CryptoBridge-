# Local interactive Windows only. Never run under transcription or screen recording.
$ErrorActionPreference = 'Stop'
if ($env:CI -or $env:GITHUB_ACTIONS -or [Console]::IsInputRedirected -or [Console]::IsOutputRedirected) { throw 'Interactive local console required.' }
if ((Read-Host 'Confirmed on MB site that the key is READ ONLY, without order, transfer or withdrawal permission? Type SOMENTE-LEITURA') -cne 'SOMENTE-LEITURA') { Write-Host 'Cancelled.'; exit 1 }
$node = Get-Command node -ErrorAction Stop
$id = $null
$secret = $null
$p = $null
try {
  $id = Read-Host 'API identifier (masked)' -AsSecureString
  $secret = Read-Host 'API secret (masked)' -AsSecureString
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $node.Source
  $psi.WorkingDirectory = (Split-Path $PSScriptRoot -Parent)
  $psi.Arguments = 'scripts/mb-balances-local.mjs --local-read-only'
  $psi.UseShellExecute = $false
  $psi.RedirectStandardInput = $true
  foreach ($name in @('NODE_OPTIONS','NODE_DEBUG','NODE_DEBUG_NATIVE','NODE_EXTRA_CA_CERTS','NODE_TLS_REJECT_UNAUTHORIZED','SSL_CERT_FILE','SSL_CERT_DIR','HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NODE_USE_ENV_PROXY','SSLKEYLOGFILE')) { $psi.EnvironmentVariables.Remove($name) }
  $p = [System.Diagnostics.Process]::Start($psi)
  foreach ($value in @($id,$secret)) {
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($value)
    try { $p.StandardInput.WriteLine([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
  }
  $p.StandardInput.Close()
  $p.WaitForExit()
  if ($p.ExitCode -ne 0) { throw 'Consulta encerrada sem sucesso. Veja apenas o codigo acima.' }
} finally {
  if ($p) { if (-not $p.HasExited) { $p.Kill() }; $p.Dispose() }
  if ($id) { $id.Dispose() }
  if ($secret) { $secret.Dispose() }
}
