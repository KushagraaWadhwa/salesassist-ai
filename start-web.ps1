$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$WebRoot = Join-Path $ProjectRoot 'web'
$Npm = (Get-Command npm.cmd -ErrorAction Stop).Source
Set-Location -LiteralPath $WebRoot
Write-Host "Starting SalesAssist UI from $WebRoot"
& $Npm run dev -- --host 127.0.0.1
