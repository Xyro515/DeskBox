param(
  [Parameter(Mandatory = $true)]
  [ValidateLength(24, 256)]
  [string]$Token,

  [ValidateRange(1, 65535)]
  [int]$Port = 8787
)

$env:PHONEBOX_TOKEN = $Token
$env:PHONEBOX_PORT = $Port.ToString()
$env:PHONEBOX_TRANSPORT = "usb"

node (Join-Path $PSScriptRoot "dist/index.js")
