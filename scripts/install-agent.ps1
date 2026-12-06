param(
  [ValidateSet("usb", "wifi")]
  [string]$Transport = "usb"
)

$ErrorActionPreference = "Stop"
$AgentDir = Resolve-Path (Join-Path $PSScriptRoot "..\apps\desktop-agent")
$Node = (Get-Command node -ErrorAction Stop).Source
$TaskName = "PhoneBox Lite Agent"
$Action = New-ScheduledTaskAction -Execute $Node -Argument "dist/index.js" -WorkingDirectory $AgentDir
$Trigger = New-ScheduledTaskTrigger -AtLogOn
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Force | Out-Null
Write-Host "Registered '$TaskName' as a per-user logon task."
