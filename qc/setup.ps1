# 자비스 PC 에이전트 설치·갱신 (직결 터널 포함 · 상주 등록)
#   PC 에서 관리자 권한 PowerShell 로 한 줄 실행하면 끝.
#   하는 일: 기존 에이전트 종료 → 새 파일 내려받기 → 설정 정리 → cloudflared 확보
#            → 로그온 자동 시작(작업 스케줄러 JarvisAgent) 등록 → 지금 바로 시작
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
# 상주용 간격: 직결이 살아 있으면 큐는 20초에 한 번, 직결이 없을 때만 2초로 당긴다
$cfg | Add-Member -Force -NotePropertyName intervalSec -NotePropertyValue 2
$cfg | Add-Member -Force -NotePropertyName idleBackoff -NotePropertyValue $true
if (-not $cfg.local) {
  $cfg | Add-Member -Force -NotePropertyName local -NotePropertyValue ([pscustomobject]@{
    enabled = $true; port = 8765; tunnel = $true; pollSec = 20; fallbackSec = 5; reportSec = 600
  })
} else {
  $cfg.local | Add-Member -Force -NotePropertyName enabled -NotePropertyValue $true
  $cfg.local | Add-Member -Force -NotePropertyName port -NotePropertyValue 8765
  $cfg.local | Add-Member -Force -NotePropertyName tunnel -NotePropertyValue $true
  $cfg.local | Add-Member -Force -NotePropertyName pollSec -NotePropertyValue 20
  $cfg.local | Add-Member -Force -NotePropertyName fallbackSec -NotePropertyValue 5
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

# 1) 로그온 자동 시작 등록 — 재부팅해도 저절로 살아난다
$resident = $false
try {
  & powershell -NoProfile -ExecutionPolicy Bypass -File $agent -InstallResident | Out-Null
  $resident = $true
} catch {
  Write-Host ('자동 시작 등록에 실패했습니다: ' + $_.Exception.Message) -ForegroundColor Yellow
}

# 2) 지금 바로 시작 — 자동 시작이 걸렸으면 작업으로, 아니면 예전처럼 창으로
if ($resident) {
  try { Start-ScheduledTask -TaskName 'JarvisAgent' } catch { $resident = $false }
}
if (-not $resident) {
  Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',('"' + $agent + '"')
}

# 3) 살아났는지 확인
Start-Sleep -Seconds 8
$alive = $false
$tokPath = Join-Path $dir 'local-token.txt'
if (Test-Path $tokPath) {
  try {
    $hdr = @{ 'X-Jv-Token' = ([string](Get-Content -Raw -Encoding ASCII $tokPath)).Trim() }
    $t = Invoke-RestMethod ('http://127.0.0.1:8765/health?_=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -Headers $hdr -TimeoutSec 5
    if ($t.ok) { $alive = $true }
  } catch { $alive = $false }
}
Write-Host ''
if ($alive) {
  Write-Host ('완료: 자비스 에이전트가 상주로 떴습니다 (직결 창구 ' + $t.port + ' · 터널 ' + $t.tunnel + ')') -ForegroundColor Green
  Write-Host '이 창은 닫으셔도 됩니다. 재부팅해도 알아서 다시 뜹니다.' -ForegroundColor Green
} else {
  Write-Host '에이전트가 아직 응답하지 않습니다. 20초 뒤 창 하나가 뜨면 그 창을 닫지 마세요.' -ForegroundColor Yellow
  Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',('"' + $agent + '"')
}
