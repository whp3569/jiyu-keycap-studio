# 자비스 PC 에이전트 설치·갱신 (0.5초 폴링)
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:USERPROFILE '자비스에이전트'
New-Item -ItemType Directory -Force -Path $dir | Out-Null

# 실행 중인 기존 에이전트 종료
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
  Where-Object { $_.CommandLine -like '*jarvis-agent.ps1*' } |
  ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch {} }
Start-Sleep -Milliseconds 500

$base = 'https://raw.githubusercontent.com/whp3569/jiyu-keycap-studio/2fd45f4/qc/'
$agent = Join-Path $dir 'jarvis-agent.ps1'
Invoke-WebRequest ($base + 'jarvis-agent.ps1?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) -OutFile $agent -UseBasicParsing
Unblock-File $agent

# 기존 설정이 있으면 0.5초·백오프 끔으로 고치고, 없으면 새로 만든다
$cfgPath = Join-Path $dir 'config.json'
if (Test-Path $cfgPath) {
  $cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
} else {
  $cfg = [pscustomobject]@{
    endpoint = 'https://script.google.com/macros/s/AKfycbxEItMAVKBbZF92yDHe_1MvWZr2z4m00Uo2JO0lJnyGDYMI5kT_kIfmEUQGNuAn-MiKDIw/exec'
    key      = 'MP8OlBeIcJjClcnTHflABewcnp1y182f'
    agent    = 'mokdong-pc'
    capture  = [pscustomobject]@{ titles = @('해외 주식 주문','데이터 표','1분봉','15분봉'); maxEdge = 2000; quality = 75; maxBytes = 650000 }
    run      = [pscustomobject]@{ timeoutSec = 120 }
    mouse    = [pscustomobject]@{ enabled = $true; showBefore = $false; shotAfter = $true }
  }
}
$cfg | Add-Member -Force -NotePropertyName intervalSec -NotePropertyValue 0.5
$cfg | Add-Member -Force -NotePropertyName idleBackoff -NotePropertyValue $false
[IO.File]::WriteAllText($cfgPath, ($cfg | ConvertTo-Json -Depth 8), (New-Object System.Text.UTF8Encoding($false)))

Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',('"' + $agent + '"')
Write-Host ''
Write-Host '완료: 자비스 에이전트를 0.5초 간격으로 다시 띄웠습니다. 이 창은 닫지 마세요.' -ForegroundColor Green
