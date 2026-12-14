$ErrorActionPreference = 'Stop'
& python (Join-Path $PSScriptRoot 'review-shared-bom.py')
if ($LASTEXITCODE -ne 0) { throw "Live Site BOM review exited with code $LASTEXITCODE" }
