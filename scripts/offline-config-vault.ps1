param([Parameter(Mandatory=$true)][ValidateSet('status','save','remove')][string]$Action)
$ErrorActionPreference = 'Stop'
$stage = 'INIT'
try {
 Add-Type -AssemblyName System.Security
 $dir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'CryptoBridge\OfflineConfigFixture'
 if ($env:CB_CONFIG_FIXTURE_TEST_DIR) { $dir = $env:CB_CONFIG_FIXTURE_TEST_DIR }
 $path = Join-Path $dir 'fixture.dpapi'
 $entropy = [Text.Encoding]::UTF8.GetBytes('CryptoBridge Offline Fixture v1')
 $pattern = '\ADEMO-ID-[0-9]{1,8}\|DEMO-SECRET-[0-9]{1,8}\z'
 function Assert-Fixture([byte[]]$bytes) {
  if ([Text.Encoding]::UTF8.GetString($bytes) -cnotmatch $pattern) { throw 'INVALID_FIXTURE' }
 }
 function Read-State {
  if (!(Test-Path -LiteralPath $path)) { return 'NOT_CONFIGURED' }
  $plain = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($path),$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
  try { Assert-Fixture $plain; return 'CONFIGURED' }
  finally { [Array]::Clear($plain,0,$plain.Length) }
 }
 if ($Action -eq 'save') {
  $stage = 'INPUT'
  $id = [Console]::ReadLine()
  $secret = [Console]::ReadLine()
  if ($id -cnotmatch '\ADEMO-ID-[0-9]{1,8}\z' -or $secret -cnotmatch '\ADEMO-SECRET-[0-9]{1,8}\z') { throw 'FIXTURE_ONLY' }
  $plain = [Text.Encoding]::UTF8.GetBytes($id+'|'+$secret)
  $id=$null;$secret=$null
  $stage = 'PROTECT'
  try { $cipher = [Security.Cryptography.ProtectedData]::Protect($plain,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser) }
  finally { [Array]::Clear($plain,0,$plain.Length) }
  [IO.Directory]::CreateDirectory($dir) | Out-Null
  $tmp = Join-Path $dir ([Guid]::NewGuid().ToString()+'.tmp')
  try {
   $stage = 'WRITE'
   [IO.File]::WriteAllBytes($tmp,$cipher)
   $stage = 'VERIFY'
   $check = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($tmp),$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser)
   try { Assert-Fixture $check }
   finally { [Array]::Clear($check,0,$check.Length) }
   if ([IO.File]::Exists($path)) {
    $stage = 'REPLACE'
    $backup = Join-Path $dir ([Guid]::NewGuid().ToString()+'.bak')
    try { [IO.File]::Replace($tmp,$path,$backup) }
    catch {
     if ([IO.File]::Exists($backup)) {
      if ([IO.File]::Exists($path)) { [IO.File]::Replace($backup,$path,($backup+'.rollback')) }
      else { [IO.File]::Move($backup,$path) }
      if ([IO.File]::Exists($backup+'.rollback')) { [IO.File]::Delete($backup+'.rollback') }
     }
     throw
    }
    [IO.File]::Delete($backup)
   } else { $stage = 'MOVE'; [IO.File]::Move($tmp,$path) }
  } finally { if ([IO.File]::Exists($tmp)) { [IO.File]::Delete($tmp) } }
 } elseif ($Action -eq 'remove') {
  if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
 }
 $stage = 'STATUS'
 [Console]::WriteLine((Read-State))
} catch { [Console]::Error.WriteLine('CONFIG_OPERATION_FAILED_'+$stage); exit 1 }
