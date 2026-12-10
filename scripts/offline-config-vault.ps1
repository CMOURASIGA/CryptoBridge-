param([Parameter(Mandatory=$true)][ValidateSet('status','save','remove')][string]$Action)
$ErrorActionPreference = 'Stop'
try {
 Add-Type -AssemblyName System.Security
 $dir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'CryptoBridge\OfflineConfigFixture'
 if ($env:CB_CONFIG_FIXTURE_TEST_DIR) { $dir = $env:CB_CONFIG_FIXTURE_TEST_DIR }
 $path = Join-Path $dir 'fixture.dpapi'
 $entropy = [Text.Encoding]::UTF8.GetBytes('CryptoBridge Offline Fixture v1')
 function Read-State {
  if (!(Test-Path -LiteralPath $path)) { return 'NOT_CONFIGURED' }
  $plain = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
  try { if ([Text.Encoding]::UTF8.GetString($plain) -cnotmatch '^DEMO-ID-[0-9]{1,8}\|DEMO-SECRET-[0-9]{1,8}$') { throw 'INVALID_FIXTURE' }; return 'CONFIGURED' }
  finally { [Array]::Clear($plain,0,$plain.Length) }
 }
 if ($Action -eq 'save') {
  $id = [Console]::ReadLine()
  $secret = [Console]::ReadLine()
  if ($id -cnotmatch '^DEMO-ID-[0-9]{1,8}$' -or $secret -cnotmatch '^DEMO-SECRET-[0-9]{1,8}$') { throw 'FIXTURE_ONLY' }
  $plain = [Text.Encoding]::UTF8.GetBytes($id+'|'+$secret)
  $id=$null;$secret=$null
  try { $cipher = [Security.Cryptography.ProtectedData]::Protect($plain,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser) }
  finally { [Array]::Clear($plain,0,$plain.Length) }
  [IO.Directory]::CreateDirectory($dir) | Out-Null
  $tmp = Join-Path $dir ([Guid]::NewGuid().ToString()+'.tmp')
  try {
   [IO.File]::WriteAllBytes($tmp,$cipher)
   if ([IO.File]::Exists($path)) { [IO.File]::Replace($tmp,$path,$null) } else { [IO.File]::Move($tmp,$path) }
  } finally { if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) } }
 } elseif ($Action -eq 'remove') {
  if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
 }
 [Console]::WriteLine((Read-State))
} catch { [Console]::Error.WriteLine('CONFIG_OPERATION_FAILED'); exit 1 }
