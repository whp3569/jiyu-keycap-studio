# 자비스 PC 에이전트 — 목동 PC용 (2026-12-01)
#
#   목적: 자비스가 이 PC에서 명령을 실행하고, 화면을 보고, 마우스를 움직일 수 있게 한다.
#         AnyDesk·크롬 원격 데스크톱이 막혀서, 이미 쓰는 구글 창구(앱스크립트)를 명령 큐로 쓴다.
#
#   실행:  자비스-에이전트.bat 더블클릭  (창을 닫으면 끝. 서비스·레지스트리 등록 없음, 관리자 권한 불필요)
#   점검:  powershell -NoProfile -ExecutionPolicy Bypass -File jarvis-agent.ps1 -SelfTest
#   한 번:  -Once  (명령 하나 처리하고 종료)
#
#   두 가지 길
#     직결  127.0.0.1:8765 의 작은 HTTP 창구 + cloudflared 터널 — 자비스가 바로 부른다(빠름)
#     큐    구글 앱스크립트 명령 큐 — 터널이 없거나 죽었을 때(느림, 폴백)
#
#   명령 종류(자비스가 큐에 넣는 것)
#     run    {script}                          파워셸 명령 실행 → 출력·오류·종료코드
#     shot   {titles?, title?, mon?, max?, q?, bring?}  화면 캡처. titles 의 창마다 한 장, 없으면 전체 화면 한 장
#     focus  {title}                           창 제목 일부로 그 창을 앞으로
#     move   {x, y}                            커서 이동
#     click  {x, y, double?, expect?}          한 번 클릭(expect: 그 지점 창 제목에 이 말이 없으면 누르지 않음)
#     info   {}                                화면·커서·창 목록
#
#   ⚠ 이 파일은 아직 실제 PC에서 한 번도 돌려 보지 못했다(이 작업 환경은 리눅스). -SelfTest 로 판정한다(7단계에서 직결 창구·터널까지 본다).

param(
  [double]$IntervalSec = 0,
  [switch]$SelfTest,
  [switch]$Once,
  [switch]$Install,
  [switch]$ShowLog,
  [string]$ConfigPath = ''
)

$ErrorActionPreference = 'Stop'

$script:AgentDir = $PSScriptRoot
if (-not $script:AgentDir) { $script:AgentDir = Split-Path -Parent $MyInvocation.MyCommand.Path }
if (-not $ConfigPath) { $ConfigPath = Join-Path $script:AgentDir 'config.json' }
$script:LogPath = Join-Path $script:AgentDir 'agent.log'
$script:Chunk = 6500          # 창구 한 주소 길이 8KB 안(실측: 8,000자 200 / 16,000자 400)
$script:MaxText = 8000        # 출력·오류는 각 8,000자까지
$script:Cfg = $null

try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch { }
try { $script:Host.UI.RawUI.WindowTitle = '자비스 에이전트' } catch { }

Add-Type -AssemblyName System.Drawing, System.Windows.Forms | Out-Null

Add-Type -Namespace Jv -Name Win -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
[StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, System.UIntPtr e);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT p);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
'@
[Jv.Win]::SetProcessDPIAware() | Out-Null

function Say($msg, $color = 'Gray') { Write-Host $msg -ForegroundColor $color }
function Step($n, $msg) { Write-Host ("[{0}] {1}" -f $n, $msg) -ForegroundColor Cyan }

function Write-Log([string]$msg) {
  $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + '  ' + $msg
  try {
    Add-Content -Path $script:LogPath -Value $line -Encoding UTF8
    $lines = @(Get-Content -Path $script:LogPath -Encoding UTF8 -ErrorAction SilentlyContinue)
    if ($lines.Count -gt 260) {
      Set-Content -Path $script:LogPath -Value ($lines | Select-Object -Last 200) -Encoding UTF8
    }
  } catch { }
  if ($ShowLog) { Write-Host $line -ForegroundColor DarkGray }
}

function J-Esc([string]$s) {
  if ($null -eq $s) { return '' }
  return $s.Replace('\', '\\').Replace('"', '\"').Replace("`r", ' ').Replace("`n", ' ')
}

# JSON 문자열 하나 — 따옴표·역슬래시·줄바꿈·제어문자를 안전하게
function J-Str([string]$s) {
  if ($null -eq $s) { return '""' }
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $s.ToCharArray()) {
    $c = [int][char]$ch
    if ($ch -eq '"') { [void]$sb.Append('\"'); continue }
    if ($ch -eq '\') { [void]$sb.Append('\\'); continue }
    if ($c -eq 10) { [void]$sb.Append('\n'); continue }
    if ($c -eq 13) { [void]$sb.Append('\r'); continue }
    if ($c -eq 9) { [void]$sb.Append('\t'); continue }
    if ($c -lt 32) { [void]$sb.Append('\u' + $c.ToString('x4')); continue }
    [void]$sb.Append($ch)
  }
  return '"' + $sb.ToString() + '"'
}

# ══════════ 1. 설정 ══════════
function Read-Config {
  if (-not (Test-Path $ConfigPath)) { throw "설정 파일이 없습니다: $ConfigPath" }
  $c = Get-Content -Raw -Encoding UTF8 $ConfigPath | ConvertFrom-Json
  if (-not $c.endpoint) { throw 'config.json 에 endpoint(창구 주소)가 없습니다.' }
  if (-not $c.key) { throw 'config.json 에 key(운영자 키)가 없습니다.' }
  if (-not $c.agent) { $c | Add-Member -NotePropertyName agent -NotePropertyValue ('pc-' + $env:COMPUTERNAME) -Force }
  if (-not $c.intervalSec) { $c | Add-Member -NotePropertyName intervalSec -NotePropertyValue 4 -Force }
  if (-not $c.capture) {
    $c | Add-Member -NotePropertyName capture -NotePropertyValue ([pscustomobject]@{ titles = @('해외 주식 주문', '데이터 표', '1분봉', '15분봉'); maxEdge = 2000; quality = 75; maxBytes = 650000 }) -Force
  }
  if (-not $c.capture.titles) {
    $c.capture | Add-Member -NotePropertyName titles -NotePropertyValue @('해외 주식 주문', '데이터 표', '1분봉', '15분봉') -Force
  }
  if (-not $c.capture.maxEdge) { $c.capture | Add-Member -NotePropertyName maxEdge -NotePropertyValue 2000 -Force }
  if (-not $c.capture.quality) { $c.capture | Add-Member -NotePropertyName quality -NotePropertyValue 75 -Force }
  if (-not $c.capture.maxBytes) { $c.capture | Add-Member -NotePropertyName maxBytes -NotePropertyValue 650000 -Force }
  if (-not $c.run) { $c | Add-Member -NotePropertyName run -NotePropertyValue ([pscustomobject]@{ timeoutSec = 120 }) -Force }
  if (-not $c.mouse) { $c | Add-Member -NotePropertyName mouse -NotePropertyValue ([pscustomobject]@{ enabled = $true; shotBefore = $false; shotAfter = $true }) -Force }
  # 직결 창구(로컬 HTTP + cloudflared 터널) — 설정에 없으면 기본값으로 켠다
  if (-not $c.local) {
    $c | Add-Member -NotePropertyName local -NotePropertyValue ([pscustomobject]@{ enabled = $true; port = 8765; tunnel = $true; pollSec = 20; fallbackSec = 5; reportSec = 600 }) -Force
  } else {
    if ($null -eq $c.local.enabled) { $c.local | Add-Member -NotePropertyName enabled -NotePropertyValue $true -Force }
    if (-not $c.local.port) { $c.local | Add-Member -NotePropertyName port -NotePropertyValue 8765 -Force }
    if ($null -eq $c.local.tunnel) { $c.local | Add-Member -NotePropertyName tunnel -NotePropertyValue $true -Force }
    if (-not $c.local.pollSec) { $c.local | Add-Member -NotePropertyName pollSec -NotePropertyValue 20 -Force }
    if (-not $c.local.fallbackSec) { $c.local | Add-Member -NotePropertyName fallbackSec -NotePropertyValue 5 -Force }
    if (-not $c.local.reportSec) { $c.local | Add-Member -NotePropertyName reportSec -NotePropertyValue 600 -Force }
  }
  return $c
}

# ══════════ 2. 창구 호출 (GET 만 쓴다) ══════════
function Invoke-Api([string]$op, [hashtable]$q) {
  $parts = New-Object System.Collections.Generic.List[string]
  $parts.Add('pq=agent')
  $parts.Add('op=' + $op)
  $parts.Add('k=' + [uri]::EscapeDataString([string]$script:Cfg.key))
  foreach ($key in $q.Keys) {
    $v = $q[$key]
    if ($null -eq $v) { continue }
    $parts.Add([string]$key + '=' + [uri]::EscapeDataString([string]$v))
  }
  $base = [string]$script:Cfg.endpoint
  $sep = if ($base.Contains('?')) { '&' } else { '?' }
  $url = $base + $sep + ($parts -join '&')
  if ($url.Length -gt 7800) { throw ("주소가 너무 깁니다({0}자) — 조각이 큽니다" -f $url.Length) }
  $last = $null
  for ($try = 1; $try -le 2; $try++) {
    try {
      return Invoke-RestMethod -Uri $url -Method Get -TimeoutSec 25
    } catch {
      $last = $_
      Start-Sleep -Milliseconds 700
    }
  }
  throw ('창구 응답 없음: ' + $last.Exception.Message)
}

# ══════════ 3. 화면 ══════════
function Get-ScreenRect([int]$mon) {
  if ($mon -eq 0) { $b = [System.Windows.Forms.SystemInformation]::VirtualScreen }
  else { $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds }
  return @{ x = $b.X; y = $b.Y; w = $b.Width; h = $b.Height }
}

function Capture-Rect([int]$x, [int]$y, [int]$w, [int]$h) {
  if ($w -lt 8 -or $h -lt 8) { throw "캡처 크기가 너무 작습니다: ${w}x${h}" }
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size($w, $h)))
  $g.Dispose()
  return $bmp
}

# 캡처가 온통 검은지 — 관리자 권한 창·보호된 창·GPU 오버레이면 이렇게 나온다
function Test-BlackFrame($bmp) {
  if ($bmp.Width -lt 4 -or $bmp.Height -lt 4) { return $true }
  $dark = 0; $n = 0
  for ($yy = 0; $yy -lt $bmp.Height; $yy += [Math]::Max(1, [int]($bmp.Height / 30))) {
    for ($xx = 0; $xx -lt $bmp.Width; $xx += [Math]::Max(1, [int]($bmp.Width / 30))) {
      $c = $bmp.GetPixel($xx, $yy); $n++
      if (($c.R + $c.G + $c.B) -lt 30) { $dark++ }
    }
  }
  return ($n -gt 0 -and ($dark / $n) -gt 0.95)
}

function ConvertTo-Jpeg($bmp, [int]$maxEdge, [int]$quality) {
  $w = $bmp.Width; $h = $bmp.Height
  $long = [Math]::Max($w, $h)
  $src = $bmp
  if ($long -gt $maxEdge) {
    $k = $maxEdge / $long
    $nw = [int][Math]::Max(1, [Math]::Round($w * $k))
    $nh = [int][Math]::Max(1, [Math]::Round($h * $k))
    $small = New-Object System.Drawing.Bitmap($nw, $nh)
    $g = [System.Drawing.Graphics]::FromImage($small)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($bmp, 0, 0, $nw, $nh)
    $g.Dispose()
    $src = $small
  }
  $ms = New-Object System.IO.MemoryStream
  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
  $ps = New-Object System.Drawing.Imaging.EncoderParameters(1)
  $ps.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]$quality)
  $src.Save($ms, $codec, $ps)
  $bytes = $ms.ToArray()
  $ms.Dispose()
  $res = @{ bytes = $bytes; w = $src.Width; h = $src.Height }
  if ($src -ne $bmp) { $src.Dispose() }
  return $res
}

function Find-Window([string]$like) {
  if (-not $like) { return $null }
  $all = @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | Sort-Object -Property MainWindowTitle -Unique)
  $hit = $all | Where-Object { $_.MainWindowTitle -like "*$like*" } | Select-Object -First 1
  if (-not $hit) { return $null }
  return @{ h = $hit.MainWindowHandle; title = $hit.MainWindowTitle; pid = $hit.Id }
}

function Get-WindowRect($h) {
  $r = New-Object Jv.Win+RECT
  [void][Jv.Win]::GetWindowRect($h, [ref]$r)
  return @{ x = $r.Left; y = $r.Top; w = ($r.Right - $r.Left); h = ($r.Bottom - $r.Top) }
}

function Get-WindowTitleAt([int]$x, [int]$y) {
  $pt = New-Object Jv.Win+POINT
  $pt.X = $x; $pt.Y = $y
  $h = [Jv.Win]::WindowFromPoint($pt)
  if ($h -eq [IntPtr]::Zero) { return '' }
  $root = [Jv.Win]::GetAncestor($h, 2)   # GA_ROOT
  $sb = New-Object System.Text.StringBuilder 512
  [void][Jv.Win]::GetWindowText($root, $sb, 512)
  return $sb.ToString()
}

function Get-CursorPoint {
  $pt = New-Object Jv.Win+POINT
  [void][Jv.Win]::GetCursorPos([ref]$pt)
  return @{ x = $pt.X; y = $pt.Y }
}

# 한 영역을 찍어 JPEG 로 — 크면 줄이고, 그래도 크면 품질을 낮춰 다시 찍는다
function New-ShotFromRect($rect, [string]$tag, [int]$max, [int]$quality, [int]$maxBytes) {
  $bmp = Capture-Rect ([int]$rect.x) ([int]$rect.y) ([int]$rect.w) ([int]$rect.h)
  $black = Test-BlackFrame $bmp
  $q = $quality
  $me = $max
  $jpg = ConvertTo-Jpeg $bmp $me $q
  for ($i = 0; $i -lt 6 -and $jpg.bytes.Length -gt $maxBytes; $i++) {
    $q = [Math]::Max(38, $q - 8)
    $me = [int][Math]::Max(900, $me * 0.85)
    $jpg = ConvertTo-Jpeg $bmp $me $q
  }
  $bmp.Dispose()
  return @{
    tag      = $tag
    notFound = $false
    b64      = [Convert]::ToBase64String($jpg.bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=')
    w        = $jpg.w
    h        = $jpg.h
    bytes    = $jpg.bytes.Length
    quality  = $q
    black    = $black
    note     = $(if ($black) { '화면이 거의 검게 나왔습니다(관리자 권한 창·보호된 창·GPU 화면).' } else { '' })
  }
}

# 인자에서 찍을 창 제목 목록을 뽑는다 — titles(배열/콤마 문자열) → title → config.capture.titles
function Get-ShotTitles($a) {
  $list = @()
  if ($a -and $a.titles) {
    if ($a.titles -is [string]) { $list = @(([string]$a.titles) -split ',') }
    else { $list = @($a.titles) }
  } elseif ($a -and $a.title) {
    $list = @([string]$a.title)
  } elseif ($script:Cfg.capture.titles) {
    $list = @($script:Cfg.capture.titles)
  }
  return @($list | ForEach-Object { ([string]$_).Trim() } | Where-Object { $_ })
}

function Get-ShotArgs($a) {
  $max = [int]$script:Cfg.capture.maxEdge
  if ($a -and $a.max) { $max = [int]$a.max }
  $q = [int]$script:Cfg.capture.quality
  if ($a -and $a.q) { $q = [int]$a.q }
  $mb = [int]$script:Cfg.capture.maxBytes
  $mon = 0
  if ($a -and $null -ne $a.mon) { $mon = [int]$a.mon }
  return @{ max = $max; q = $q; mb = $mb; mon = $mon }
}

# 창 제목 목록마다 한 장. 제목이 없으면 전체 화면 한 장.
function Get-Shots($a) {
  $opt = Get-ShotArgs $a
  $titles = Get-ShotTitles $a
  $shots = @()
  if ($titles.Count -eq 0) {
    $rect = Get-ScreenRect $opt.mon
    $shots += (New-ShotFromRect $rect '전체 화면' $opt.max $opt.q $opt.mb)
    return $shots
  }
  foreach ($t in $titles) {
    $win = Find-Window $t
    if (-not $win) {
      $shots += @{ tag = $t; notFound = $true; b64 = ''; w = 0; h = 0; bytes = 0; quality = 0; black = $false; note = ("'" + $t + "' 가 들어간 창을 못 찾았습니다.") }
      continue
    }
    if ($a -and $a.bring) {
      [void][Jv.Win]::ShowWindow($win.h, 9)
      [void][Jv.Win]::SetForegroundWindow($win.h)
      Start-Sleep -Milliseconds 350
    }
    if ([Jv.Win]::IsIconic($win.h)) {
      $shots += @{ tag = $t; notFound = $true; b64 = ''; w = 0; h = 0; bytes = 0; quality = 0; black = $false; note = ("'" + $win.title + "' 창이 최소화되어 있습니다.") }
      continue
    }
    $rect = Get-WindowRect $win.h
    if ($rect.w -lt 20 -or $rect.h -lt 20) {
      $shots += @{ tag = $t; notFound = $true; b64 = ''; w = 0; h = 0; bytes = 0; quality = 0; black = $false; note = '창 크기를 읽지 못했습니다.' }
      continue
    }
    $shots += (New-ShotFromRect $rect $t $opt.max $opt.q $opt.mb)
  }
  return $shots
}

function Get-FullShot($a) {
  $opt = Get-ShotArgs $a
  $rect = Get-ScreenRect $opt.mon
  return (New-ShotFromRect $rect '전체 화면' $opt.max $opt.q $opt.mb)
}

# ══════════ 4. 파워셸 실행 ══════════
function Test-Denied([string]$code) {
  $t = [string]$code
  $danger = ($t -match 'Remove-Item|rm\s|del\s|erase\s|rd\s|rmdir|Stop-Process|taskkill|shutdown|Restart-Computer|Stop-Computer|Format-Volume|Clear-Disk|Initialize-Disk|diskpart|reg\s+delete|Set-ExecutionPolicy')
  if ($danger -and ($t -match 'jarvis-agent|config\.json|agent\.log|자비스|agent\\')) {
    return '에이전트 자신의 파일·설정을 건드리는 명령이라 실행하지 않았습니다.'
  }
  if ($t -match 'Remove-Item[^\r\n]*-Recurse[^\r\n]*([A-Za-z]:\\|\$env:USERPROFILE\s*$)') {
    return '드라이브·사용자 폴더 전체를 지우는 명령이라 실행하지 않았습니다.'
  }
  return $null
}

function Invoke-RunScript([string]$code, [int]$timeoutSec) {
  $tmp = Join-Path $env:TEMP ('jarvis-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.ps1')
  $head = @'
$ProgressPreference = 'SilentlyContinue'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
'@
  [System.IO.File]::WriteAllText($tmp, ($head + "`r`n" + $code + "`r`n"), (New-Object System.Text.UTF8Encoding($true)))

  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = 'powershell.exe'
  $psi.Arguments = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $tmp + '"'
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true
  $psi.WorkingDirectory = [Environment]::GetFolderPath('UserProfile')
  $psi.StandardOutputEncoding = New-Object System.Text.UTF8Encoding($false)
  $psi.StandardErrorEncoding = New-Object System.Text.UTF8Encoding($false)

  $p = New-Object System.Diagnostics.Process
  $p.StartInfo = $psi
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  [void]$p.Start()
  $oTask = $p.StandardOutput.ReadToEndAsync()
  $eTask = $p.StandardError.ReadToEndAsync()
  $killed = $false
  if (-not $p.WaitForExit($timeoutSec * 1000)) {
    $killed = $true
    try { $p.Kill() } catch { }
  }
  [void]$p.WaitForExit(5000)
  # 자식이 뒤에 다른 프로세스를 남기면 출력 파이프가 닫히지 않아 ReadToEnd 가 영영 끝나지 않는다(실측).
  # 5초까지만 기다리고, 못 받은 몫은 비워 둔 채로 결과를 돌려준다.
  $out = ''
  $err = ''
  $lost = $false
  try { if ($oTask.Wait(5000)) { $out = $oTask.Result } else { $lost = $true } } catch { }
  try { if ($eTask.Wait(5000)) { $err = $eTask.Result } else { $lost = $true } } catch { }
  if ($lost) { $err = $err + "`r`n(출력을 다 받지 못했습니다 — 이 명령이 뒤에 살아 있는 프로세스를 남겼습니다)" }
  $code2 = -1
  try { $code2 = $p.ExitCode } catch { }
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  if ($killed) { $err = $err + "`r`n(시간 초과 " + $timeoutSec + "초 — 강제 종료했습니다)" }
  return @{ exit = $code2; out = $out; err = $err; sec = [int]$sw.Elapsed.TotalSeconds; killed = $killed }
}

# ══════════ 5. 결과 올리기 ══════════
function Send-B64Parts([string]$id, [string]$f, [string]$b64) {
  if (-not $b64) { return 0 }
  $n = 0
  for ($p = 0; $p -lt $b64.Length; $p += $script:Chunk) {
    $n++
    $piece = $b64.Substring($p, [Math]::Min($script:Chunk, $b64.Length - $p))
    $null = Invoke-Api 'part' @{ id = $id; f = $f; i = [string]$n; d = $piece }
  }
  return $n
}

function Send-Text([string]$id, [string]$f, [string]$text) {
  if (-not $text) { return }
  if ($text.Length -gt $script:MaxText) { $text = $text.Substring(0, $script:MaxText) + "`r`n…(앞 8,000자에서 잘림)" }
  $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($text)).Replace('+', '-').Replace('/', '_').TrimEnd('=')
  [void](Send-B64Parts $id $f $b64)
}

# $shots: 배열(창마다 한 장) 또는 한 개
function Send-Result([string]$id, [string]$kind, $res, $shots, [string]$note) {
  # 1) 빠른 길 — POST 한 번으로 전부 올린다
  try {
    $end = Send-Put $id $kind $res $shots $note
    if ($end -and $end.ok) { return $end }
    Write-Log ('빠른 길 거절: ' + ($end | ConvertTo-Json -Compress -Depth 3))
  } catch {
    Write-Log ('빠른 길 실패 — 조각으로 다시 올립니다: ' + $_.Exception.Message)
  }

  # 2) 느린 길 — 조각내어 올린다
  $at = (Get-Date).ToString('o')
  $null = Invoke-Api 'begin' @{ id = $id; kind = $kind; exit = [string]$res.exit; dur = [string]$res.sec; at = $at }
  Send-Text $id 'o' ([string]$res.out)
  Send-Text $id 'e' ([string]$res.err)
  $items = @()
  $idx = 0
  foreach ($s in @($shots)) {
    if (-not $s) { continue }
    $idx++
    if ($s.notFound) {
      $items += ('{"tag":"' + (J-Esc $s.tag) + '","w":0,"h":0,"len":0,"notFound":true}')
      continue
    }
    [void](Send-B64Parts $id ('s' + $idx) ([string]$s.b64))
    $items += ('{"tag":"' + (J-Esc $s.tag) + '","w":' + $s.w + ',"h":' + $s.h + ',"len":' + ([string]$s.b64).Length + ',"notFound":false}')
  }
  $q = @{ id = $id; shots = ('[' + ($items -join ',') + ']') }
  if ($note) { $q.note = $note }
  return (Invoke-Api 'end' $q)
}

# 빠른 길 — 결과 전체를 POST 한 번으로(창구가 스트림마다 Firestore 문서 하나에 쓴다)
function Send-Put([string]$id, [string]$kind, $res, $shots, [string]$note) {
  $out = [string]$res.out
  $err = [string]$res.err
  if ($out.Length -gt $script:MaxText) { $out = $out.Substring(0, $script:MaxText) + "`r`n…(앞 8,000자에서 잘림)" }
  if ($err.Length -gt $script:MaxText) { $err = $err.Substring(0, $script:MaxText) + "`r`n…(앞 8,000자에서 잘림)" }
  $items = @()
  foreach ($s in @($shots)) {
    if ($null -eq $s) { continue }
    if ($s.notFound) {
      $items += ('{"tag":' + (J-Str $s.tag) + ',"w":0,"h":0,"notFound":true}')
      continue
    }
    $items += ('{"tag":' + (J-Str $s.tag) + ',"w":' + $s.w + ',"h":' + $s.h + ',"len":' + ([string]$s.b64).Length + ',"notFound":false,"b64":"' + $s.b64 + '"}')
  }
  $body = '{"id":' + (J-Str $id) + ',"kind":' + (J-Str $kind) + ',"exit":' + [int]$res.exit + ',"dur":' + [int]$res.sec + ',"at":' + (J-Str (Get-Date).ToString('o')) + ',"out":' + (J-Str $out) + ',"err":' + (J-Str $err) + ',"note":' + (J-Str $note) + ',"shots":[' + ($items -join ',') + ']}'
  $base = [string]$script:Cfg.endpoint
  $sep = if ($base.Contains('?')) { '&' } else { '?' }
  $url = $base + $sep + 'pq=agent&op=put&k=' + [uri]::EscapeDataString([string]$script:Cfg.key)
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
  $r = Invoke-RestMethod -Uri $url -Method Post -Body $bytes -ContentType 'text/plain; charset=utf-8' -TimeoutSec 90
  return $r
}

# ══════════ 6. 명령 처리 ══════════
function Get-InfoText {
  $r = Get-ScreenRect 0
  $c = Get-CursorPoint
  $lines = New-Object System.Collections.Generic.List[string]
  $lines.Add('PC: ' + $env:COMPUTERNAME + ' · 사용자 ' + $env:USERNAME)
  $lines.Add(('화면(전체 모니터 합): 원점 {0},{1} 크기 {2}x{3}' -f $r.x, $r.y, $r.w, $r.h))
  $lines.Add(('커서: {0},{1} · 그 지점 창: {2}' -f $c.x, $c.y, (Get-WindowTitleAt $c.x $c.y)))
  $i = 0
  foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
    $i++
    $lines.Add(('모니터 {0}: 원점 {1},{2} 크기 {3}x{4} 주화면={5}' -f $i, $s.Bounds.X, $s.Bounds.Y, $s.Bounds.Width, $s.Bounds.Height, $s.Primary))
  }
  $lines.Add('── 열린 창 (앞 25개) ──')
  $i = 0
  foreach ($p in @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | Sort-Object -Property MainWindowTitle -Unique)) {
    $i++
    if ($i -gt 25) { break }
    $lines.Add((' · {0}  [{1}]' -f $p.MainWindowTitle, $p.ProcessName))
  }
  return ($lines -join "`r`n")
}

# 큐에서 받은 명령 하나 — 처리하고 결과를 창구에 올린다
function Invoke-Command2($cmd) {
  $id = [string]$cmd.id
  $kind = [string]$cmd.kind
  $a = $null
  if ($cmd.args) { try { $a = $cmd.args | ConvertFrom-Json } catch { $a = $null } }
  $r = $null
  try { $r = Invoke-CmdCore $kind $a } catch {
    Write-Log ('명령 처리 오류: ' + $_.Exception.Message)
    $r = @{ res = @{ exit = -1; out = ''; err = ('명령 처리 중 오류: ' + $_.Exception.Message); sec = 0; killed = $false }; shots = @(); note = '' }
  }
  try {
    $end = Send-Result $id $kind $r.res $r.shots $r.note
    if (-not $end.ok) { Write-Log ('결과 마무리 실패: ' + ($end | ConvertTo-Json -Compress)) }
  } catch {
    Write-Log ('결과 올리기 실패: ' + $_.Exception.Message)
  }
}

# 명령 하나를 실제로 처리한다 — 큐(앱스크립트)든 직결(HTTP)이든 이 함수 하나를 같이 쓴다
function Invoke-CmdCore([string]$kind, $a) {
  $res = @{ exit = 0; out = ''; err = ''; sec = 0; killed = $false }
  $shots = @()
  $note = ''

  switch ($kind) {
    'run' {
      $code = ''
      if ($a -and $a.script) { $code = [string]$a.script }
      if (-not $code) { $res.exit = 2; $res.err = 'script 인자가 비어 있습니다.'; break }
      $deny = Test-Denied $code
      if ($deny) {
        $res.exit = 3; $res.err = $deny
        Write-Log ('거부: ' + $code.Substring(0, [Math]::Min(80, $code.Length)))
        break
      }
      $to = [int]$script:Cfg.run.timeoutSec
      if ($a.timeoutSec) { $to = [int]$a.timeoutSec }
      if ($to -lt 5) { $to = 5 }
      if ($to -gt 300) { $to = 300 }
      Write-Log ('실행: ' + $code.Substring(0, [Math]::Min(80, $code.Length)))
      $res = Invoke-RunScript $code $to
      if ($a -and $a.shot) { $shots = @(Get-FullShot $a) }
    }
    'shot' {
      $shots = @(Get-Shots $a)
      $lines = @()
      foreach ($s in $shots) {
        if ($s.notFound) { $lines += ('✗ ' + $s.tag + ' — ' + $s.note) }
        else { $lines += ('✓ ' + $s.tag + ' — ' + $s.w + 'x' + $s.h + ' · JPEG ' + [int]($s.bytes / 1024) + 'KB' + $(if ($s.note) { ' · ' + $s.note } else { '' })) }
      }
      $res.out = ($lines -join "`r`n")
      Write-Log ('화면 캡처 ' + $shots.Count + '장: ' + (($shots | ForEach-Object { $_.tag }) -join ', '))
    }
    'focus' {
      $t = ''
      if ($a -and $a.title) { $t = [string]$a.title }
      $win = Find-Window $t
      if (-not $win) { $res.exit = 1; $res.out = ("'{0}' 가 들어간 창이 없습니다." -f $t); break }
      [void][Jv.Win]::ShowWindow($win.h, 9)
      [void][Jv.Win]::SetForegroundWindow($win.h)
      Start-Sleep -Milliseconds 300
      $res.out = '앞으로 가져왔습니다: ' + $win.title
      Write-Log ('창 앞으로: ' + $win.title)
    }
    'move' {
      $x = 0; $y = 0
      if ($a) { $x = [int]$a.x; $y = [int]$a.y }
      $r = Get-ScreenRect 0
      if ($x -lt $r.x -or $x -ge ($r.x + $r.w) -or $y -lt $r.y -or $y -ge ($r.y + $r.h)) {
        $res.exit = 4
        $res.out = ("화면 밖 좌표입니다: {0},{1} (화면 범위 {2},{3} ~ {4},{5})" -f $x, $y, $r.x, $r.y, ($r.x + $r.w - 1), ($r.y + $r.h - 1))
        break
      }
      [void][Jv.Win]::SetCursorPos($x, $y)
      Start-Sleep -Milliseconds 120
      $c = Get-CursorPoint
      $res.out = ("커서를 {0},{1} 로 옮겼습니다(지금 {2},{3}). 그 지점 창: {4}" -f $x, $y, $c.x, $c.y, (Get-WindowTitleAt $x $y))
      Write-Log ("커서 이동: {0},{1}" -f $x, $y)
    }
    'click' {
      if (-not $script:Cfg.mouse.enabled) { $res.exit = 5; $res.out = 'config.json 에서 마우스 제어를 꺼 두었습니다(mouse.enabled=false).'; break }
      $x = 0; $y = 0
      if ($a) { $x = [int]$a.x; $y = [int]$a.y }
      $r = Get-ScreenRect 0
      if ($x -lt $r.x -or $x -ge ($r.x + $r.w) -or $y -lt $r.y -or $y -ge ($r.y + $r.h)) {
        $res.exit = 4; $res.out = ("화면 밖 좌표입니다: {0},{1}" -f $x, $y); break
      }
      $atTitle = Get-WindowTitleAt $x $y
      $expect = ''
      if ($a -and $a.expect) { $expect = [string]$a.expect }
      if ($expect -and ($atTitle -notlike "*$expect*")) {
        $res.exit = 6
        $res.out = ("누르지 않았습니다. {0},{1} 지점의 창이 '{2}' 인데, 기대한 창은 '{3}' 입니다." -f $x, $y, $atTitle, $expect)
        Write-Log ("클릭 보류(창 불일치): {0},{1} / {2}" -f $x, $y, $atTitle)
        break
      }
      [void][Jv.Win]::SetCursorPos($x, $y)
      Start-Sleep -Milliseconds 150
      [Jv.Win]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 50
      [Jv.Win]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
      $clicks = 1
      if ($a -and $a.double) {
        Start-Sleep -Milliseconds 90
        [Jv.Win]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
        Start-Sleep -Milliseconds 50
        [Jv.Win]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
        $clicks = 2
      }
      Start-Sleep -Milliseconds 350
      $cp = Get-CursorPoint
      $res.out = ("{0},{1} 를 {2}번 눌렀습니다. 누른 지점 창: '{3}'. 커서 지금: {4},{5}" -f $x, $y, $clicks, $atTitle, $cp.x, $cp.y)
      Write-Log ("클릭 {0}회: {1},{2} / 창 '{3}'" -f $clicks, $x, $y, $atTitle)
      if ($script:Cfg.mouse.shotBefore) { $shots += (Get-FullShot $a) }
      if ($script:Cfg.mouse.shotAfter) { $shots += (Get-FullShot $a) }
    }
    'info' {
      $res.out = Get-InfoText
    }
    default {
      $res.exit = 7
      $res.out = "모르는 명령 종류입니다: $kind"
    }
  }

  return @{ res = $res; shots = $shots; note = $note }
}

# ══════════ 7. 자체 점검 ══════════
function Invoke-SelfTest {
  Say ''
  Say '=== 자비스 에이전트 점검 ===' Cyan
  $fail = @()

  Step '1/7' '설정 파일'
  try {
    $script:Cfg = Read-Config
    Say ('   창구 ' + $script:Cfg.endpoint) 'DarkGray'
    Say ('   이 PC 이름 ' + $script:Cfg.agent + ' · 간격 ' + $script:Cfg.intervalSec + '초') 'DarkGray'
    Say ('   캡처할 창 제목: ' + ((Get-ShotTitles $null) -join ' / ')) 'DarkGray'
  } catch {
    Say ('   ✗ ' + $_.Exception.Message) Red
    Say ''
    Say '설정을 읽지 못해 멈춥니다. 위 문장을 그대로 자비스에게 보내 주세요.' Red
    return
  }
  $script:IntervalSec = [int]$script:Cfg.intervalSec

  Step '2/7' '창구 연결 (구글)'
  try {
    $p = Invoke-Api 'ping' @{}
    if (-not $p.ok) { throw ('창구가 거절했습니다: ' + $p.why) }
    $seen = '없음'
    if ($p.seen -and $p.seen.t) { $seen = $p.seen.t }
    Say ('   ✓ 연결됨 · 마지막 접속 ' + $seen + ' · 대기 명령 ' + $p.pending + '건') Green
  } catch {
    Say ('   ✗ ' + $_.Exception.Message) Red
    Say '   → 인터넷·방화벽 또는 config.json 의 key 를 확인해야 합니다(자비스에게 알려 주세요).' Yellow
    $fail += '창구 연결'
  }

  Step '3/7' '화면 캡처'
  $shots = @()
  try {
    $shots = @(Get-Shots $null)
    foreach ($s in $shots) {
      if ($s.notFound) { Say ('   – ' + $s.tag + ' — ' + $s.note) Yellow }
      else { Say ('   ✓ ' + $s.tag + ' · ' + $s.w + 'x' + $s.h + ' · ' + [int]($s.bytes / 1024) + 'KB (JPEG, 품질 ' + $s.quality + ')') Green }
    }
    if (@($shots | Where-Object { -not $_.notFound }).Count -eq 0) {
      Say '   – 설정한 창을 하나도 못 찾아 전체 화면 한 장으로 대신 찍습니다.' Yellow
      $shots = @(Get-FullShot $null)
      Say ('   ✓ 전체 화면 · ' + $shots[0].w + 'x' + $shots[0].h + ' · ' + [int]($shots[0].bytes / 1024) + 'KB') Green
    }
  } catch {
    Say ('   ✗ ' + $_.Exception.Message) Red
    $fail += '화면 캡처'
  }

  Step '4/7' '지금 열려 있는 창 제목'
  Say '   (자비스에게 그대로 보내면 그 창만 찍게 설정합니다)' DarkGray
  $i = 0
  foreach ($p in @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | Sort-Object -Property MainWindowTitle -Unique)) {
    $i++
    if ($i -gt 20) { break }
    Say ('     · ' + $p.MainWindowTitle) 'DarkGray'
  }

  Step '5/7' '명령 실행'
  try {
    $r = Invoke-RunScript '$PSVersionTable.PSVersion.ToString(); (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")' 30
    if ($r.exit -eq 0 -and $r.out.Trim()) {
      Say ('   ✓ 파워셸 ' + ($r.out.Trim() -replace "`r`n", ' / ')) Green
    } else {
      Say ('   ✗ 출력이 없습니다(종료코드 ' + $r.exit + ') ' + $r.err) Red
      $fail += '명령 실행'
    }
  } catch {
    Say ('   ✗ ' + $_.Exception.Message) Red
    $fail += '명령 실행'
  }

  Step '6/7' '직결 창구 (구글을 거치지 않고 바로 부르기)'
  try {
    try { Add-Type -AssemblyName System.Net.Http -ErrorAction SilentlyContinue } catch { }
    $script:LocalToken = Get-LocalToken
    $ls = Start-LocalServer
    $u = 'http://127.0.0.1:' + $script:LocalPort + '/cmd'
    $client = New-Object System.Net.Http.HttpClient
    $client.Timeout = [TimeSpan]::FromSeconds(30)
    $body = '{"kind":"info","args":{}}'

    # (1) 토큰을 달고 부른다 → 실행되어 결과가 와야 한다
    $req = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Post, $u)
    [void]$req.Headers.Add('x-jv-token', $script:LocalToken)
    $req.Content = New-Object System.Net.Http.StringContent($body, [System.Text.Encoding]::UTF8, 'application/json')
    $task = $client.SendAsync($req)
    $ctxTask = $ls.GetContextAsync()
    if ($ctxTask.Wait(20000)) { Handle-LocalRequest $ctxTask.Result }
    [void]$task.Wait(20000)
    $resp1 = $task.Result
    $txt = [string]$resp1.Content.ReadAsStringAsync().Result
    $json = $null
    try { $json = $txt | ConvertFrom-Json } catch { $json = $null }
    if ($resp1.IsSuccessStatusCode -and $json -and $json.ok) {
      Say ('   ✓ 토큰을 달면 실행됩니다 (' + [int]$json.ms + 'ms)') Green
    } else {
      Say ('   ✗ 토큰을 달았는데 실행되지 않습니다 — ' + $resp1.StatusCode.ToString() + ' ' + $txt.Substring(0, [Math]::Min(120, $txt.Length))) Red
      $fail += '직결 창구'
    }

    # (2) 토큰 없이 부른다 → 401 이어야 한다
    $req2 = New-Object System.Net.Http.HttpRequestMessage([System.Net.Http.HttpMethod]::Post, $u)
    $req2.Content = New-Object System.Net.Http.StringContent($body, [System.Text.Encoding]::UTF8, 'application/json')
    $task2 = $client.SendAsync($req2)
    $ctxTask = $ls.GetContextAsync()
    if ($ctxTask.Wait(20000)) { Handle-LocalRequest $ctxTask.Result }
    [void]$task2.Wait(20000)
    if ([int]$task2.Result.StatusCode -eq 401) {
      Say '   ✓ 토큰이 없으면 401 로 막힙니다' Green
    } else {
      Say ('   ✗ 토큰 없이도 열립니다 — ' + [int]$task2.Result.StatusCode) Red
      $fail += '직결 인증'
    }

    try { $client.Dispose() } catch { }
    try { $ls.Close() } catch { }
  } catch {
    Say ('   ✗ ' + $_.Exception.Message) Red
    $fail += '직결 창구'
  }

  # 터널 — cloudflared 가 있으면 30초 안에 주소가 나오는지 본다
  if (Get-TunnelExe) {
    try {
      Start-Tunnel
      $t0 = Get-Date
      $found = ''
      while ((((Get-Date) - $t0).TotalSeconds -lt 30) -and -not $found) {
        Start-Sleep -Milliseconds 700
        $found = Read-TunnelUrl
      }
      if ($found) {
        Say ('   ✓ 터널 주소 ' + $found) Green
        $script:TunnelUrl = $found
        [void](Send-TunnelEvent)
        Say '   ✓ 주소를 창구에 올렸습니다(자비스가 이 주소로 직접 부릅니다)' Green
      } else {
        Say '   – 터널 주소가 30초 안에 나오지 않았습니다. 큐로만 동작합니다(치명적이지 않음).' Yellow
      }
    } catch {
      Say ('   – 터널 실패: ' + $_.Exception.Message) Yellow
    } finally {
      if ($script:TunnelProc) { try { $script:TunnelProc.Kill() } catch { } }
      $script:TunnelProc = $null
      $script:TunnelUrl = ''
    }
  } else {
    Say '   – cloudflared.exe 가 없어 터널은 건너뜁니다(큐로만 동작).' Yellow
  }

  Step '7/7' '결과 올리기 (자비스가 볼 수 있는지)'
  try {
    $id = 'st' + (Get-Date).ToString('yyMMddHHmmss')
    $res = @{ exit = 0; out = ('자체 점검 성공 · ' + $env:COMPUTERNAME + ' · ' + (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + ' · 파워셸 ' + $PSVersionTable.PSVersion.ToString() + ' · 캡처 ' + $shots.Count + '장'); err = ''; sec = 0 }
    $end = Send-Result $id 'info' $res $shots '자체 점검에서 올린 결과(화면 포함)'
    if ($end.ok) { Say ('   ✓ 올렸습니다 (id ' + $id + ') — 자비스가 이 결과와 화면을 볼 수 있습니다') Green }
    else { throw ('마무리 거절: ' + ($end | ConvertTo-Json -Compress)) }
  } catch {
    Say ('   ✗ ' + $_.Exception.Message) Red
    $fail += '결과 올리기'
  }

  Say ''
  if ($fail.Count -eq 0) {
    Say '판정: 전부 통과 — 이제 자비스가 이 PC를 부를 수 있습니다.' Green
    Say ''
    Say '다음: 같은 폴더의 「자비스-에이전트.bat」을 더블클릭해 두면 명령을 받습니다.' Cyan
    Say '      (창을 닫으면 멈춥니다. 부팅 때 자동으로 켜려면 shell:startup 에 바로가기를 넣으세요.)' DarkGray
  } else {
    Say ('판정: 막힌 단계 — ' + ($fail -join ', ')) Red
    Say '위에 ✗ 가 붙은 줄을 그대로 자비스에게 보내 주세요.' Yellow
  }
  Say ''
}

# ══════════ 8. bat 만들기 ══════════
function Install-Bat {
  $bat = Join-Path $script:AgentDir '자비스-에이전트.bat'
  if (Test-Path $bat) { return $bat }
  $body = @"
@echo off
chcp 65001 >nul
title 자비스 에이전트
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0jarvis-agent.ps1" %*
echo.
echo 멈췄습니다. 창을 닫으려면 아무 키나 누르세요.
pause >nul
"@
  [System.IO.File]::WriteAllText($bat, $body, (New-Object System.Text.UTF8Encoding($false)))
  return $bat
}

# ══════════ 9. 직결 창구(로컬 HTTP) + 터널 ══════════
#
#   왜: 앱스크립트 큐를 거치면 명령 하나에 15~25초가 걸린다.
#       이 PC 안에 작은 HTTP 창구를 열고(127.0.0.1:8765) cloudflared 빠른 터널로 밖에서 닿게 하면,
#       자비스가 큐를 거치지 않고 바로 명령을 넣고 결과를 받는다.
#
#   인증: X-Jv-Token 헤더(또는 Authorization: Bearer)가 local-token.txt 값과 같아야 한다.
#         토큰이 없으면 401 — 터널 주소를 알아도 아무것도 실행되지 않는다.
#   알림: 터널 주소와 토큰을 창구(앱스크립트)의 tunnel 동작에 올린다. 그 동작이 없으면 결과 칸(put)에 대신 올린다.
#   폴백: 터널이 죽어도 기존 poll 큐는 그대로 돌아 명령이 들어온다.

$script:LocalPort = 8765
$script:LocalToken = ''
$script:DirectWant = $false
$script:DirectRetryAt = $null
$script:TunnelUrl = ''
$script:TunnelProc = $null
$script:TunnelStartAt = $null
$script:TunnelRetryAt = $null
$script:TunnelReportAt = $null
$script:TunnelOpOk = $true

# 직결 토큰 — 처음 한 번 무작위로 만들어 파일에 두고 계속 쓴다
function Get-LocalToken {
  $p = Join-Path $script:AgentDir 'local-token.txt'
  if (Test-Path $p) {
    $t = [string](Get-Content -Raw -Encoding ASCII $p)
    $t = $t.Trim()
    if ($t.Length -ge 24) { return $t }
  }
  $bytes = New-Object byte[] 24
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  $rng.GetBytes($bytes)
  $t = -join ($bytes | ForEach-Object { $_.ToString('x2') })
  [System.IO.File]::WriteAllText($p, $t, (New-Object System.Text.ASCIIEncoding))
  Write-Log '직결 토큰을 새로 만들었습니다(local-token.txt).'
  return $t
}

function Test-LocalToken([string]$t) {
  if (-not $script:LocalToken) { return $false }
  if (-not $t) { return $false }
  if ($t.Length -ne $script:LocalToken.Length) { return $false }
  return ($t -ceq $script:LocalToken)
}

# 127.0.0.1:포트 로 창구를 연다. 열지 못하면 localhost 로 한 번 더.
function Start-LocalServer {
  $port = 8765
  if ($script:Cfg.local -and $script:Cfg.local.port) { $port = [int]$script:Cfg.local.port }
  if ($port -lt 1024 -or $port -gt 65535) { $port = 8765 }
  $script:LocalPort = $port
  $listener = New-Object System.Net.HttpListener
  $lastErr = $null
  foreach ($h in @('127.0.0.1', 'localhost')) {
    try {
      $listener.Prefixes.Clear()
      $listener.Prefixes.Add(('http://{0}:{1}/' -f $h, $port))
      $listener.Start()
      Write-Log ('직결 창구 시작 · http://' + $h + ':' + $port + '/')
      return $listener
    } catch {
      $lastErr = $_
      try { $listener.Close() } catch { }
      $listener = New-Object System.Net.HttpListener
    }
  }
  throw ('직결 창구를 열지 못했습니다: ' + $lastErr.Exception.Message)
}

function Send-LocalJson($ctx, [int]$code, [string]$json) {
  $resp = $ctx.Response
  try {
    $resp.StatusCode = $code
    $resp.ContentType = 'application/json; charset=utf-8'
    $resp.Headers['Cache-Control'] = 'no-store'
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    $resp.ContentLength64 = $bytes.Length
    $resp.OutputStream.Write($bytes, 0, $bytes.Length)
    $resp.OutputStream.Flush()
    $resp.Close()
  } catch {
    try { $resp.Abort() } catch { }
  }
}

# 결과 하나를 직결 응답용 JSON 으로 — 출력·오류·캡처(base64)까지 한 번에
function New-ResultJson([string]$id, [string]$kind, $res, $shots, [string]$note, [int]$ms) {
  $out = [string]$res.out
  $err = [string]$res.err
  if ($out.Length -gt $script:MaxText) { $out = $out.Substring(0, $script:MaxText) + "`r`n…(앞 8,000자에서 잘림)" }
  if ($err.Length -gt $script:MaxText) { $err = $err.Substring(0, $script:MaxText) + "`r`n…(앞 8,000자에서 잘림)" }
  $items = New-Object System.Collections.Generic.List[string]
  foreach ($s in @($shots)) {
    if ($null -eq $s) { continue }
    if ($s.notFound) {
      $items.Add('{"tag":' + (J-Str $s.tag) + ',"w":0,"h":0,"notFound":true,"note":' + (J-Str $s.note) + '}')
      continue
    }
    $items.Add('{"tag":' + (J-Str $s.tag) + ',"w":' + [int]$s.w + ',"h":' + [int]$s.h + ',"len":' + ([string]$s.b64).Length + ',"notFound":false,"black":' + $(if ($s.black) { 'true' } else { 'false' }) + ',"note":' + (J-Str $s.note) + ',"b64":"' + $s.b64 + '"}')
  }
  return '{"ok":true,"id":' + (J-Str $id) + ',"kind":' + (J-Str $kind) + ',"exit":' + [int]$res.exit + ',"dur":' + [int]$res.sec + ',"ms":' + $ms + ',"at":' + (J-Str (Get-Date).ToString('o')) + ',"out":' + (J-Str $out) + ',"err":' + (J-Str $err) + ',"note":' + (J-Str $note) + ',"shots":[' + ($items -join ',') + ']}'
}

# 요청 하나 처리 — 토큰 검사 → /health 또는 /cmd → 결과 JSON
function Handle-LocalRequest($ctx) {
  $req = $ctx.Request
  $path = [string]$req.Url.AbsolutePath
  $tok = [string]$req.Headers['x-jv-token']
  if (-not $tok) {
    $auth = [string]$req.Headers['authorization']
    if ($auth -like 'Bearer *') { $tok = $auth.Substring(7).Trim() }
  }
  if (-not (Test-LocalToken $tok)) {
    Send-LocalJson $ctx 401 '{"ok":false,"why":"token"}'
    Write-Log ('직결 거절(토큰 없음): ' + $path)
    return
  }
  if ($path -eq '/health' -or $path -eq '/') {
    $h = '{"ok":true,"ver":"direct-1","pc":' + (J-Str $env:COMPUTERNAME) + ',"agent":' + (J-Str ([string]$script:Cfg.agent)) + ',"port":' + $script:LocalPort + ',"tunnel":' + (J-Str $script:TunnelUrl) + ',"at":' + (J-Str (Get-Date).ToString('o')) + '}'
    Send-LocalJson $ctx 200 $h
    return
  }
  if ($path -ne '/cmd') {
    Send-LocalJson $ctx 404 '{"ok":false,"why":"path"}'
    return
  }
  if ($req.HttpMethod -ne 'POST') {
    Send-LocalJson $ctx 405 '{"ok":false,"why":"method"}'
    return
  }
  if ($req.ContentLength64 -gt 2000000) {
    Send-LocalJson $ctx 413 '{"ok":false,"why":"too big"}'
    return
  }
  $body = ''
  try {
    $sr = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
    $body = $sr.ReadToEnd()
    $sr.Close()
  } catch { $body = '' }
  $o = $null
  try { $o = $body | ConvertFrom-Json } catch { $o = $null }
  if (-not $o) { Send-LocalJson $ctx 400 '{"ok":false,"why":"json"}'; return }
  $kind = [string]$o.kind
  if (-not $kind) { Send-LocalJson $ctx 400 '{"ok":false,"why":"kind"}'; return }
  $id = [string]$o.id
  if (-not $id) { $id = 'd' + (Get-Date).ToString('HHmmssfff') }
  $a = $null
  if ($o.args) { $a = $o.args }
  Say ('[' + (Get-Date).ToString('HH:mm:ss') + '] 직결 ' + $kind + ' (' + $id + ')') Yellow
  Write-Log ('직결 명령: ' + $kind + ' / ' + $id)
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $r = $null
  try { $r = Invoke-CmdCore $kind $a } catch {
    Write-Log ('직결 명령 오류: ' + $_.Exception.Message)
    $r = @{ res = @{ exit = -1; out = ''; err = ('명령 처리 중 오류: ' + $_.Exception.Message); sec = 0; killed = $false }; shots = @(); note = '' }
  }
  $sw.Stop()
  $ms = [int]$sw.ElapsedMilliseconds
  Send-LocalJson $ctx 200 (New-ResultJson $id $kind $r.res $r.shots $r.note $ms)
  Write-Log ('직결 완료: ' + $kind + ' · ' + $ms + 'ms · 종료코드 ' + [int]$r.res.exit)
}

# ── 터널 ──
function Get-TunnelExe {
  foreach ($n in @('cloudflared.exe', 'cloudflared')) {
    $p = Join-Path $script:AgentDir $n
    if (Test-Path $p) { return $p }
  }
  return $null
}

function Start-Tunnel {
  if ($script:TunnelProc -and -not $script:TunnelProc.HasExited) { return }
  $exe = Get-TunnelExe
  if (-not $exe) {
    Write-Log 'cloudflared 가 없어 터널을 건너뜁니다.'
    return
  }
  $log = Join-Path $script:AgentDir 'tunnel.log'
  try { if (Test-Path $log) { Remove-Item $log -Force -ErrorAction SilentlyContinue } } catch { }
  $hostHeader = '127.0.0.1:' + $script:LocalPort
  $argLine = 'tunnel --url http://' + $hostHeader + ' --protocol http2 --http-host-header ' + $hostHeader + ' --logfile "' + $log + '" --loglevel info --no-autoupdate'
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $exe
  $psi.Arguments = $argLine
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.WorkingDirectory = $script:AgentDir
  $script:TunnelProc = [System.Diagnostics.Process]::Start($psi)
  $script:TunnelStartAt = Get-Date
  $script:TunnelUrl = ''
  Write-Log ('터널 시작 · 127.0.0.1:' + $script:LocalPort + ' · http2')
}

function Read-TunnelUrl {
  $log = Join-Path $script:AgentDir 'tunnel.log'
  if (-not (Test-Path $log)) { return '' }
  # cloudflared 가 그 파일을 붙들고 쓰는 중이라 File.ReadAllText 는 잠금에 걸린다(실측).
  # 공유 읽기로 열고, 그것도 안 되면 Get-Content 로 한 번 더.
  $text = ''
  try {
    $fs = New-Object System.IO.FileStream($log, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    $sr = New-Object System.IO.StreamReader($fs, [System.Text.Encoding]::UTF8)
    $text = $sr.ReadToEnd()
    $sr.Close()
    $fs.Close()
  } catch {
    try { $text = [string](Get-Content -Raw -Encoding UTF8 $log -ErrorAction SilentlyContinue) } catch { return '' }
  }
  if (-not $text) { return '' }
  $m = [regex]::Match($text, 'https://[a-z0-9][a-z0-9-]*\.trycloudflare\.com')
  if ($m.Success) { return $m.Value }
  return ''
}

# 터널 주소·토큰을 창구에 올린다 — 자비스가 이걸 읽어 직접 부른다
function Send-TunnelEvent {
  if (-not $script:TunnelUrl) { return $false }
  if ($script:TunnelOpOk) {
    try {
      $r = Invoke-Api 'tunnel' @{ url = $script:TunnelUrl; tok = $script:LocalToken; port = [string]$script:LocalPort; pc = [string]$script:Cfg.agent }
      if ($r -and $r.ok) {
        Write-Log '터널 주소를 창구에 올렸습니다(tunnel).'
        return $true
      }
      if ($r -and $r.why -eq 'op') {
        $script:TunnelOpOk = $false
        Write-Log '창구에 tunnel 동작이 없습니다 — 결과 칸에 대신 올립니다.'
      }
    } catch { }
  }
  try {
    $info = '{"url":' + (J-Str $script:TunnelUrl) + ',"tok":' + (J-Str $script:LocalToken) + ',"port":' + $script:LocalPort + ',"pc":' + (J-Str ([string]$script:Cfg.agent)) + ',"at":' + (J-Str (Get-Date).ToString('o')) + '}'
    $body = '{"id":"tunnel","kind":"tunnel","exit":0,"dur":0,"at":' + (J-Str (Get-Date).ToString('o')) + ',"out":' + (J-Str $info) + ',"err":"","note":"터널 주소","shots":[]}'
    $base = [string]$script:Cfg.endpoint
    $sep = if ($base.Contains('?')) { '&' } else { '?' }
    $url = $base + $sep + 'pq=agent&op=put&k=' + [uri]::EscapeDataString([string]$script:Cfg.key)
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
    $r2 = Invoke-RestMethod -Uri $url -Method Post -Body $bytes -ContentType 'text/plain; charset=utf-8' -TimeoutSec 25
    if ($r2 -and $r2.ok) {
      Write-Log '터널 주소를 결과 칸에 올렸습니다(put tunnel).'
      return $true
    }
  } catch {
    Write-Log ('터널 주소 올리기 실패: ' + $_.Exception.Message)
  }
  return $false
}

# 시작·주소 확인·끊기면 다시 — 본체가 2초에 한 번 부른다
function Step-Tunnel {
  if (-not $script:DirectWant) { return }
  if ($script:Cfg.local -and $script:Cfg.local.tunnel -eq $false) { return }
  $now = Get-Date
  if (-not $script:TunnelUrl) {
    $u = Read-TunnelUrl
    if ($u) {
      $script:TunnelUrl = $u
      Say ('터널 주소: ' + $u) Green
      Write-Log ('터널 주소 ' + $u)
      [void](Send-TunnelEvent)
      $script:TunnelReportAt = $now
      return
    }
    $dead = ($null -eq $script:TunnelProc) -or $script:TunnelProc.HasExited
    $stale = $false
    if ($script:TunnelStartAt -ne $null) { $stale = (((($now - $script:TunnelStartAt).TotalSeconds) -gt 150)) }
    if ($dead -or $stale) {
      if ($dead -and $script:TunnelProc) { Write-Log ('터널 프로세스가 끝났습니다(' + $script:TunnelProc.Id + ').') }
      if ($script:TunnelRetryAt -eq $null -or $now -ge $script:TunnelRetryAt) {
        if (-not $dead) { try { $script:TunnelProc.Kill() } catch { } }
        $script:TunnelUrl = ''
        try { Start-Tunnel } catch { Write-Log ('터널 시작 실패: ' + $_.Exception.Message) }
        $script:TunnelRetryAt = $now.AddMinutes(2)
      }
    }
    return
  }
  if ($script:TunnelProc -and $script:TunnelProc.HasExited) {
    Write-Log '터널이 끊겼습니다 — 새 주소로 다시 띄웁니다.'
    $script:TunnelUrl = ''
    $script:TunnelReportAt = $null
    $script:TunnelRetryAt = $now.AddMinutes(2)
    return
  }
  $rep = 600
  if ($script:Cfg.local -and $script:Cfg.local.reportSec) { $rep = [int]$script:Cfg.local.reportSec }
  if ($script:TunnelReportAt -eq $null) { $script:TunnelReportAt = $now }
  if ((($now - $script:TunnelReportAt).TotalSeconds -ge $rep)) {
    [void](Send-TunnelEvent)
    $script:TunnelReportAt = $now
  }
}

# ══════════ 10. 본체 ══════════
function Start-Agent {
  if (-not $script:Cfg) { $script:Cfg = Read-Config }
  $interval = [double]$IntervalSec
  if ($interval -le 0) { $interval = [double]$script:Cfg.intervalSec }
  if ($interval -lt 0.5) { $interval = 0.5 }
  Say ('자비스 에이전트 시작 — ' + $interval + '초마다 명령을 확인합니다. 창을 닫으면 멈춥니다.') Cyan
  Say ('창구 ' + $script:Cfg.endpoint) 'DarkGray'
  Write-Log ('시작 · 간격 ' + $interval + '초')

  # ── 직결 창구(로컬 HTTP) + 터널 ──
  $listener = $null
  $script:DirectWant = ($script:Cfg.local -and $script:Cfg.local.enabled -ne $false)
  if ($script:DirectWant) {
    try {
      $script:LocalToken = Get-LocalToken
      $listener = Start-LocalServer
      Say ('직결 창구 열림 — 127.0.0.1:' + $script:LocalPort) Green
    } catch {
      $listener = $null
      Say ('직결 창구를 열지 못했습니다(큐로만 동작): ' + $_.Exception.Message) Yellow
      Write-Log ('직결 창구 실패: ' + $_.Exception.Message)
      $script:DirectRetryAt = (Get-Date).AddSeconds(30)
    }
  }
  if ($listener -and $script:Cfg.local.tunnel -ne $false) {
    try { Start-Tunnel } catch { Write-Log ('터널 시작 실패: ' + $_.Exception.Message) }
  }
  $ctxTask = $null
  if ($listener) { $ctxTask = $listener.GetContextAsync() }

  $lastBeat = Get-Date
  $lastPoll = [DateTime]::MinValue
  $lastTunnelStep = Get-Date
  $tunnelLastUp = Get-Date
  $burstUntil = Get-Date
  $pollSec = $interval

  while ($true) {
    $now = Get-Date

    # 1) 직결 요청이 왔는지 200ms 동안 본다
    if ($ctxTask) {
      $ready = $false
      $taskErr = ''
      try { $ready = $ctxTask.Wait(200) } catch { $taskErr = $_.Exception.Message }
      if ($taskErr) {
        Write-Log ('직결 창구 대기가 끊겼습니다 — 다시 엽니다: ' + $taskErr)
        try { $listener.Close() } catch { }
        $listener = $null
        $ctxTask = $null
        $script:DirectRetryAt = (Get-Date).AddSeconds(30)
      } elseif ($ready) {
        try {
          Handle-LocalRequest $ctxTask.Result
        } catch {
          Write-Log ('직결 처리 오류: ' + $_.Exception.Message)
        }
        try {
          $ctxTask = $listener.GetContextAsync()
        } catch {
          Write-Log ('직결 창구를 다시 열지 못했습니다: ' + $_.Exception.Message)
          try { $listener.Close() } catch { }
          $listener = $null
          $ctxTask = $null
          $script:DirectRetryAt = (Get-Date).AddSeconds(30)
        }
        $lastPoll = Get-Date
      }
    } elseif ($script:DirectWant) {
      if ($script:DirectRetryAt -eq $null -or $now -ge $script:DirectRetryAt) {
        try {
          $listener = Start-LocalServer
          $ctxTask = $listener.GetContextAsync()
          Say ('직결 창구 다시 열림 — 127.0.0.1:' + $script:LocalPort) Green
        } catch {
          try { if ($listener) { $listener.Close() } } catch { }
          $listener = $null
          $ctxTask = $null
          $script:DirectRetryAt = $now.AddSeconds(30)
        }
      }
    }

    # 2) 터널 주소 확인·보고 (2초에 한 번)
    if ((($now - $lastTunnelStep).TotalSeconds -ge 2)) {
      $lastTunnelStep = $now
      try { Step-Tunnel } catch { Write-Log ('터널 점검 오류: ' + $_.Exception.Message) }
    }

    # 3) 큐 확인 — 직결이 살아 있으면 뜸하게, 아니면 빠르게
    #    앱스크립트는 계정 전체 하루 실행 한도(90분)를 호가 수집기와 나눠 쓴다.
    #    직결이 도는 동안 큐는 20초에 한 번이면 충분하고(하루 ~11분), 직결이 없으면 5초로 당긴다.
    if ($script:TunnelUrl) {
      $tunnelLastUp = $now
      $pollSec = [double]$script:Cfg.local.pollSec
      if ($pollSec -lt 2) { $pollSec = 2 }
    } elseif ((($now - $tunnelLastUp).TotalMinutes) -lt 3) {
      $pollSec = $interval
    } elseif ($now -lt $burstUntil) {
      $pollSec = $interval          # 방금 명령을 처리했다 — 30초는 촘촘히 본다
    } else {
      $pollSec = [double]$script:Cfg.local.fallbackSec
      if ($pollSec -lt 1) { $pollSec = 1 }
    }
    if ((($now - $lastPoll).TotalSeconds -ge $pollSec)) {
      $lastPoll = Get-Date
      try {
        $r = Invoke-Api 'poll' @{ id = [string]$script:Cfg.agent }
        if ($r -and $r.cmd) {
          Say ('[' + (Get-Date).ToString('HH:mm:ss') + '] 명령 ' + $r.cmd.kind + ' (' + $r.cmd.id + ')') Yellow
          Invoke-Command2 $r.cmd
          $burstUntil = (Get-Date).AddSeconds(30)
          if ($Once) { return }
          continue
        }
        if (((Get-Date) - $lastBeat).TotalMinutes -ge 10) {
          Say ('[' + (Get-Date).ToString('HH:mm:ss') + '] 듣는 중… (직결 ' + $(if ($script:TunnelUrl) { '켜짐' } else { '없음' }) + ' · 큐 ' + $pollSec + '초 간격)') DarkGray
          $lastBeat = Get-Date
        }
      } catch {
        Say ('[' + (Get-Date).ToString('HH:mm:ss') + '] 연결 실패: ' + $_.Exception.Message) Red
        Write-Log ('poll 실패: ' + $_.Exception.Message)
        Start-Sleep -Seconds 8
      }
    }

    if ($Once) { return }
    if ($ctxTask) { Start-Sleep -Milliseconds 50 }
    else { Start-Sleep -Milliseconds ([int]($interval * 1000)) }
  }
}

if ($Install) { $b = Install-Bat; Say ('bat: ' + $b) Green; return }
if ($SelfTest) { [void](Install-Bat); Invoke-SelfTest; return }
$script:Cfg = Read-Config
[void](Install-Bat)
Start-Agent
