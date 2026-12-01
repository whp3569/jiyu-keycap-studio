# 자비스 PC 에이전트 — 목동 PC용 (2026-12-01)
#
#   목적: 자비스가 이 PC에서 명령을 실행하고, 화면을 보고, 마우스를 움직일 수 있게 한다.
#         AnyDesk·크롬 원격 데스크톱이 막혀서, 이미 쓰는 구글 창구(앱스크립트)를 명령 큐로 쓴다.
#
#   실행:  자비스-에이전트.bat 더블클릭  (창을 닫으면 끝. 서비스·레지스트리 등록 없음, 관리자 권한 불필요)
#   점검:  powershell -NoProfile -ExecutionPolicy Bypass -File jarvis-agent.ps1 -SelfTest
#   한 번:  -Once  (명령 하나 처리하고 종료)
#
#   명령 종류(자비스가 큐에 넣는 것)
#     run    {script}                          파워셸 명령 실행 → 출력·오류·종료코드
#     shot   {titles?, title?, mon?, max?, q?, bring?}  화면 캡처. titles 의 창마다 한 장, 없으면 전체 화면 한 장
#     focus  {title}                           창 제목 일부로 그 창을 앞으로
#     move   {x, y}                            커서 이동
#     click  {x, y, double?, expect?}          한 번 클릭(expect: 그 지점 창 제목에 이 말이 없으면 누르지 않음)
#     info   {}                                화면·커서·창 목록
#
#   ⚠ 이 파일은 아직 실제 PC에서 한 번도 돌려 보지 못했다(이 작업 환경은 리눅스). -SelfTest 로 판정한다.

param(
  [int]$IntervalSec = 0,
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
  $out = ''
  $err = ''
  try { $out = $oTask.Result } catch { }
  try { $err = $eTask.Result } catch { }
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

function Invoke-Command2($cmd) {
  $id = [string]$cmd.id
  $kind = [string]$cmd.kind
  $a = $null
  if ($cmd.args) { try { $a = $cmd.args | ConvertFrom-Json } catch { $a = $null } }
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

  try {
    $end = Send-Result $id $kind $res $shots $note
    if (-not $end.ok) { Write-Log ('결과 마무리 실패: ' + ($end | ConvertTo-Json -Compress)) }
  } catch {
    Write-Log ('결과 올리기 실패: ' + $_.Exception.Message)
  }
}

# ══════════ 7. 자체 점검 ══════════
function Invoke-SelfTest {
  Say ''
  Say '=== 자비스 에이전트 점검 ===' Cyan
  $fail = @()

  Step '1/6' '설정 파일'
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

  Step '2/6' '창구 연결 (구글)'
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

  Step '3/6' '화면 캡처'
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

  Step '4/6' '지금 열려 있는 창 제목'
  Say '   (자비스에게 그대로 보내면 그 창만 찍게 설정합니다)' DarkGray
  $i = 0
  foreach ($p in @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | Sort-Object -Property MainWindowTitle -Unique)) {
    $i++
    if ($i -gt 20) { break }
    Say ('     · ' + $p.MainWindowTitle) 'DarkGray'
  }

  Step '5/6' '명령 실행'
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

  Step '6/6' '결과 올리기 (자비스가 볼 수 있는지)'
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
    Say '다음: 같은 폴더의 「자비스-에이전트.bat」을 더블클릭해 두면 4초마다 명령을 받습니다.' Cyan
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

# ══════════ 9. 본체 ══════════
function Start-Agent {
  if (-not $script:Cfg) { $script:Cfg = Read-Config }
  $interval = [double]$IntervalSec
  if ($interval -le 0) { $interval = [int]$script:Cfg.intervalSec }
  if ($interval -lt 0.5) { $interval = 0.5 }
  Say ('자비스 에이전트 시작 — ' + $interval + '초마다 명령을 확인합니다. 창을 닫으면 멈춥니다.') Cyan
  Say ('창구 ' + $script:Cfg.endpoint) 'DarkGray'
  Write-Log ('시작 · 간격 ' + $interval + '초')
  $lastBeat = Get-Date
  $idleSince = Get-Date
  while ($true) {
    $wait = $interval
    try {
      $r = Invoke-Api 'poll' @{ id = [string]$script:Cfg.agent }
      if ($r -and $r.cmd) {
        Say ('[' + (Get-Date).ToString('HH:mm:ss') + '] 명령 ' + $r.cmd.kind + ' (' + $r.cmd.id + ')') Yellow
        Invoke-Command2 $r.cmd
        $idleSince = Get-Date
        if ($Once) { return }
        continue
      }
      # 한가하면 확인 간격을 늘린다 — 앱스크립트 하루 실행 한도(90분)를 호가 수집기와 나눠 쓰기 위해서
      $idleMin = ((Get-Date) - $idleSince).TotalMinutes
      if ($false) {
        if ($idleMin -ge 15) { $wait = [Math]::Max($interval, 15) }
        elseif ($idleMin -ge 2) { $wait = [Math]::Max($interval, 8) }
      }
      if (((Get-Date) - $lastBeat).TotalMinutes -ge 10) {
        Say ('[' + (Get-Date).ToString('HH:mm:ss') + '] 듣는 중… (' + $wait + '초 간격)') DarkGray
        $lastBeat = Get-Date
      }
    } catch {
      Say ('[' + (Get-Date).ToString('HH:mm:ss') + '] 연결 실패: ' + $_.Exception.Message) Red
      Write-Log ('poll 실패: ' + $_.Exception.Message)
      Start-Sleep -Seconds 8
    }
    if ($Once) { return }
    if ($wait -ne $interval) { Write-Log ('한가해서 확인 간격 ' + $wait + '초') }
    Start-Sleep -Milliseconds ([int]($wait * 1000))
  }
}

if ($Install) { $b = Install-Bat; Say ('bat: ' + $b) Green; return }
if ($SelfTest) { [void](Install-Bat); Invoke-SelfTest; return }
$script:Cfg = Read-Config
[void](Install-Bat)
Start-Agent
