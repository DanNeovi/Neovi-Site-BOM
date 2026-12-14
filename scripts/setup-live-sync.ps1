$ErrorActionPreference = 'Stop'
Write-Output 'The source review uses the shared read endpoint. No writer credential or setup is needed.'
& (Join-Path $PSScriptRoot 'run-live-sync.ps1')
