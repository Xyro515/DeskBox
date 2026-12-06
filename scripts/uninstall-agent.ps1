$ErrorActionPreference = "Stop"
$TaskName = "PhoneBox Lite Agent"

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($task) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
  Write-Host "Removed '$TaskName'."
} else {
  Write-Host "'$TaskName' was not registered."
}
