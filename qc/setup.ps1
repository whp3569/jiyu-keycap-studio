# 자비스 PC 에이전트 설치·갱신 (직결 터널 포함)
#   PC 에서 관리자 권한 PowerShell 로 한 줄 실행하면 끝. 창은 닫지 않는다.
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:USERPROFILE '자비스에이전트'
New-Item -ItemType Directory -Force -Path $dir | Out-Null

# 실행 중인 기존 에이전트와 그 터널 프로세스 종료
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.CommandLine -like '*jarvis-agent.ps1*' } |
  ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch {} }
Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" |
  Where-Object { $_.ExecutablePath -like ('*' + $dir + '*') } |
  ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch {} }
Start-Sleep -Milliseconds 500

$base = 'https://raw.githubusercontent.com/whp3569/jiyu-keycap-studio/gh-pages/qc/'
$agent = Join-Path $dir 'jarvis-agent.ps1'
Invoke-WebRequest ($base + 'jarvis-agent.ps1?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -OutFile $agent -UseBasicParsing
Unblock-File $agent

# 기존 설정이 있으면 살리고 빠진 항목만 채운다, 없으면 새로 만든다
$cfgPath = Join-Path $dir 'config.json'
if (Test-Path $cfgPath) {
  $cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
} else {
  $cfg = [pscustomobject]@{
    endpoint = 'https://script.google.com/macros/s/AKfycbyEItMAVKBbZF92yDHe_1MvWZr2z4m00Uo2JO0lJnyGDYMI5kT_kIfmEUGNuAn-MiKDIw/exec'
    key      = 'MP8OlBeIcJjClcnTHflABewcnp1y182f'
    agent    = 'mokdong-pc'
    capture  = [pscustomobject]@{ titles = @('해외 주식 주문','데이터 표','1분봉','15분봉'); maxEdge = 2000; quality = 75; maxBytes = 650000 }
    run      = [pscustomobject]@{ timeoutSec = 120 }
    mouse    = [pscustomobject]@{ enabled = $true; shotBefore = $false; shotAfter = $true }
  }
}
# 창구 주소가 예전 값으로 남아 있으면 바로잡는다
$cfg | Add-Member -Force -NotePropertyName endpoint -NotePropertyValue 'https://script.google.com/macros/s/AKfycbyEItMAVKBbZF92yDHe_1MvWZr2z4m00Uo2JO0lJnyGDYMI5kT_kIfmEUGNuAn-MiKDIw/exec'
$cfg | Add-Member -Force -NotePropertyName intervalSec -NotePropertyValue 0.5
$cfg | Add-Member -Force -NotePropertyName idleBackoff -NotePropertyValue $false
if (-not $cfg.local) {
  $cfg | Add-Member -Force -NotePropertyName local -NotePropertyValue ([pscustomobject]@{
    enabled = $true; port = 8765; tunnel = $true; pollSec = 20; fallbackSec = 5; reportSec = 600
  })
}
[IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))

$cf = Join-Path $dir 'cloudflared.exe'
if (-not (Test-Path $cf)) {
  try {
    Invoke-WebRequest 'https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe' -OutFile $cf -UseBasicParsing
    Unblock-File $cf
  } catch {
    Write-Host '터널 프로그램을 받지 못했습니다(큐로만 동작합니다).' -ForegroundColor Yellow
  }
}

Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',('"' + $agent + '"'),'-IntervalSec','0.5'
Write-Host ''
Write-Host '완료: 자비스 에이전트를 다시 띄웠습니다. 이 창은 닫지 마세요.' -ForegroundColor Green
Write-Host '잠시 뒤 "직결 창구 열림" 과 "터널 주소: https://…trycloudflare.com" 이 보이면 정상입니다.' -ForegroundColor Green
