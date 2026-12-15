param(
    [string]$Python = (Get-Command python.exe -ErrorAction Stop).Source,
    [switch]$Run
)

$ErrorActionPreference = 'Stop'
$repository = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$taskName = 'Neovi-SiteBOM-Model-Intake'

if ($Run) {
    $state = if ($env:SITE_BOM_STATE_DIR) { $env:SITE_BOM_STATE_DIR } else {
        Join-Path $env:LOCALAPPDATA 'Neovi\SiteBOM'
    }
    New-Item -ItemType Directory -Path $state -Force | Out-Null
    $log = Join-Path $state 'model-intake.log'
    Add-Content -LiteralPath $log -Encoding UTF8 -Value ("[{0:o}] Checking project exports" -f [DateTimeOffset]::Now)
    $processor = Join-Path $PSScriptRoot 'auto_process_projects.py'
    # Capture native stderr without turning normal processor diagnostics into PowerShell errors.
    $ErrorActionPreference = 'Continue'
    & $Python -u $processor 2>&1 | ForEach-Object {
        Add-Content -LiteralPath $log -Encoding UTF8 -Value "$_"
    }
    exit $LASTEXITCODE
}

$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}" -Run -Python "{1}"' -f $PSCommandPath, $Python
$action = New-ScheduledTaskAction -Execute (Get-Command powershell.exe -ErrorAction Stop).Source -Argument $arguments -WorkingDirectory $repository
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(10) -RepetitionInterval (New-TimeSpan -Minutes 15)
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
Get-ScheduledTask -TaskName $taskName | Select-Object TaskName, State
