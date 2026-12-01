# 자비스 PC 에이전트 — 목동 PC용 (2026-12-01)
#
#   목적: 자비스가 이 PC에서 명령을 실행하고, 화면을 보고, 마우스를 움직일 수 있게 한다.
#         AnyDesk·크롬 원격 데스크톱이 막혀서, 이미 쓰는 구글 창구(앱스크립트)를 명령 큐로 쓴다.
#
#   실행:  자비스-에이전트.bat 더블클릭  (창을 닫으면 끝)
#   상주:  powershell -NoProfile -ExecutionPolicy Bypass -File jarvis-agent.ps1 -InstallResident
#          로그온마다 숨김 창으로 자동 시작(작업 스케줄러 JarvisAgent). 해제는 -RemoveResident
#          -Resident 는 그 작업이 쓰는 표시(스스로 판단용) · -Handover 는 옛 창을 닫고 상주로 바꾸는 길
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
  [switch]$InstallResident,
  [switch]$RemoveResident,
  [switch]$Resident,
  [switch]$Handover,
  [switch]$ShowLog,
  [string]$ConfigPath = '',
  [string]$Cmd = '',
  [string]$ArgsJson = '',
  [string]$ArgsFile = ''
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

# ══════════ 2-1. 창·컨트롤 찾기 / 누르기 / 클릭 안전장치 ══════════
#   find·press 명령과 click·move 의 안전장치가 여기 있다.
#   좌표계: find/press 의 사각형은 실제 화면 좌표 — click/move 의 SetCursorPos 와 같은 좌표계라 보정이 필요 없다.
#           배율(scale)은 캡처 그림에만 붙는다(그림은 용량 때문에 줄어 온다).
#   쓰는 법: 스크립트 맨 위에서  . C:\Users\admin\jvtools\jvlib.ps1
#
#   좌표계 주의
#     find/press 가 돌려주는 사각형은 창 API 의 실제 화면 좌표다. click/move 가 쓰는
#     SetCursorPos 와 같은 좌표계라서 배율 보정이 필요 없다.
#     배율(scale)은 오직 '캡처 그림'에만 붙는다 — 캡처는 용량 때문에 줄여 오므로
#     그림 좌표 → 화면 좌표로 옮길 때 scale 을 곱해야 한다(shot 이 scale·ox·oy 를 같이 준다).


if (-not ('Jv.Ctl' -as [type])) {
Add-Type -Namespace Jv -Name Ctl -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
[StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
public delegate bool EnumProc(IntPtr h, IntPtr p);
[DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr p);
[DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr p);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr h);
[DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, System.Text.StringBuilder s, int n);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
[DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint c);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
[DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, System.UIntPtr e);
[DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
'@
}

$script:WM_CLICK = 0x00F5
$script:JvBasePath = 'C:\Users\admin\자비스에이전트\winbase.json'
$script:JvMainTitle = '미래에셋증권'
$script:JvDangerWords = @('업데이트', '종목 업데이트', '알림', '공지', '재시작', '다시 시작', '로그인', '인증', '만료')
$script:JvKnownTitles = @('자비스 에이전트', 'Windows PowerShell', 'Windows 입력 환경', 'Gmail', 'Chrome',
                         '미래에셋증권', '설정', 'Radeon', 'AnyDesk', 'OneDrive', 'Logi', 'Program Manager')

# ── 기본 ─────────────────────────────────────────────────
function JvText([IntPtr]$h) {
  $n = [Jv.Ctl]::GetWindowTextLength($h)
  if ($n -le 0) { return '' }
  $sb = New-Object System.Text.StringBuilder ($n + 2)
  [void][Jv.Ctl]::GetWindowText($h, $sb, $n + 2)
  return $sb.ToString()
}

function JvClass([IntPtr]$h) {
  $sb = New-Object System.Text.StringBuilder 256
  [void][Jv.Ctl]::GetClassName($h, $sb, 256)
  return $sb.ToString()
}

function JvRect([IntPtr]$h) {
  $r = New-Object Jv.Ctl+RECT
  [void][Jv.Ctl]::GetWindowRect($h, [ref]$r)
  return @{ x = $r.Left; y = $r.Top; w = ($r.Right - $r.Left); h = ($r.Bottom - $r.Top) }
}

function JvKind([string]$cls) {
  switch -regex ($cls) {
    '^Button$' { return 'Button' }
    '^Edit$|^RichEdit' { return 'Edit' }
    '^Static$' { return 'Text' }
    '^ComboBox' { return 'ComboBox' }
    '^SysListView32$' { return 'List' }
    '^SysTreeView32$' { return 'Tree' }
    '^SysTabControl32' { return 'Tab' }
    '^#32770$' { return 'Dialog' }
    default { return 'Other' }
  }
}

# ── 창 열거 ───────────────────────────────────────────────
function JvTopWindows {
  $list = New-Object System.Collections.Generic.List[object]
  $cb = [Jv.Ctl+EnumProc]{
    param($h, $p)
    try {
      $t = JvText $h
      $r = JvRect $h
      if (-not $t -and ($r.w -le 0 -or $r.h -le 0)) { return $true }
      $pid2 = 0
      [void][Jv.Ctl]::GetWindowThreadProcessId($h, [ref]$pid2)
      $list.Add([pscustomobject]@{ h = $h; cls = (JvClass $h); text = $t; pid = [int]$pid2; rect = $r
                                   vis = [Jv.Ctl]::IsWindowVisible($h); en = [Jv.Ctl]::IsWindowEnabled($h) })
    } catch { }
    return $true
  }
  [void][Jv.Ctl]::EnumWindows($cb, [IntPtr]::Zero)
  return $list
}

function JvDirectChildren([IntPtr]$parent) {
  $out = New-Object System.Collections.Generic.List[object]
  $h = [Jv.Ctl]::GetWindow($parent, 5)      # GW_CHILD
  while ($h -ne [IntPtr]::Zero) {
    try {
      $out.Add([pscustomobject]@{ h = $h; cls = (JvClass $h); text = (JvText $h); rect = (JvRect $h)
                                  vis = [Jv.Ctl]::IsWindowVisible($h); en = [Jv.Ctl]::IsWindowEnabled($h) })
    } catch { }
    $h = [Jv.Ctl]::GetWindow($h, 2)          # GW_HWNDNEXT
  }
  return $out
}

# 자손 재귀(깊이 제한) — 형제 걷기 기반. EnumChildWindows+재귀는 3만 개에서 30초 걸린다.
function JvDescendants([IntPtr]$parent, [int]$maxDepth = 3) {
  $out = New-Object System.Collections.Generic.List[object]
  function _walk([IntPtr]$p, [int]$d) {
    foreach ($c in (JvDirectChildren $p)) {
      $c | Add-Member -NotePropertyName depth -NotePropertyValue $d -Force
      $out.Add($c)
      if ($d -lt $maxDepth) { _walk $c.h ($d + 1) }
    }
  }
  if ($maxDepth -ge 1) { _walk $parent 1 }
  return $out
}

# 글자 포함 여부 — -like 는 '[' ']' 를 와일드카드로 먹어서 제목에 대괄호가 있으면 엉뚱한 창이 잡힌다(2026-12-01 실측).
function JvHas([string]$hay, [string]$needle) {
  if (-not $needle) { return $false }
  if (-not $hay) { return $false }
  return ($hay.IndexOf($needle, [StringComparison]::OrdinalIgnoreCase) -ge 0)
}

function JvFindWin([string]$like) {
  if (-not $like) { return $null }
  $all = @(JvTopWindows)
  $hit = $all | Where-Object { $_.vis -and (JvHas $_.text $like) } | Select-Object -First 1
  if (-not $hit) { $hit = $all | Where-Object { JvHas $_.text $like } | Select-Object -First 1 }
  return $hit
}

# 글자로 창을 못 찾으면 자식 창(대화상자)에서도 찾는다 — 카이로스의 주문/확인 창은 MDI 자식이다
function JvFindWinDeep([string]$like) {
  $w = JvFindWin $like
  if ($w) { return $w }
  $main = JvFindWin $script:JvMainTitle
  if (-not $main) { return $null }
  foreach ($c in (JvDescendants $main.h 3)) {
    if ($c.vis -and (JvHas $c.text $like)) {
      return [pscustomobject]@{ h = $c.h; cls = $c.cls; text = $c.text; pid = $main.pid; rect = $c.rect; vis = $true; en = $c.en }
    }
  }
  return $null
}

# ── 화면 ─────────────────────────────────────────────────
function JvScreenRect {
  $b = [System.Windows.Forms.SystemInformation]::VirtualScreen
  return @{ x = $b.X; y = $b.Y; w = $b.Width; h = $b.Height }
}

function JvGrab([int]$x, [int]$y, [int]$w, [int]$h) {
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size($w, $h)))
  $g.Dispose()
  return $bmp
}

function JvDiffPct($a, $b) {
  if ($null -eq $a -or $null -eq $b) { return 0 }
  if ($a.Width -ne $b.Width -or $a.Height -ne $b.Height) { return 100 }
  $n = 0; $ch = 0
  for ($yy = 0; $yy -lt $a.Height; $yy += 8) {
    for ($xx = 0; $xx -lt $a.Width; $xx += 8) {
      $c1 = $a.GetPixel($xx, $yy); $c2 = $b.GetPixel($xx, $yy)
      $dd = [Math]::Abs($c1.R - $c2.R) + [Math]::Abs($c1.G - $c2.G) + [Math]::Abs($c1.B - $c2.B)
      $n++
      if ($dd -gt 90) { $ch++ }
    }
  }
  if ($n -eq 0) { return 0 }
  return [Math]::Round(100.0 * $ch / $n, 1)
}

# ── 기본 창 목록(안전 기준선) ─────────────────────────────
function JvSig($w) {
  $t = ([string]$w.text -replace '\s+', ' ').Trim()
  return ([string]$w.cls + '|' + $t)
}

function JvSnapshot {
  $rows = New-Object System.Collections.Generic.List[object]
  foreach ($w in (JvTopWindows)) {
    if (-not $w.vis) { continue }
    $rows.Add([pscustomobject]@{ cls = $w.cls; text = $w.text; rect = $w.rect; h = $w.h; level = 'top' })
  }
  $main = JvFindWin $script:JvMainTitle
  if ($main) {
    foreach ($c in (JvDescendants $main.h 2)) {
      if (-not $c.vis) { continue }
      $rows.Add([pscustomobject]@{ cls = $c.cls; text = $c.text; rect = $c.rect; h = $c.h; level = 'child' })
    }
  }
  return $rows
}

function JvLearnBaseline {
  $rows = @(JvSnapshot)
  $sigs = @($rows | ForEach-Object { JvSig $_ } | Sort-Object -Unique)
  $obj = [pscustomobject]@{ at = (Get-Date).ToString('o'); count = $sigs.Count; sigs = $sigs }
  $dir = Split-Path -Parent $script:JvBasePath
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  [System.IO.File]::WriteAllText($script:JvBasePath, ($obj | ConvertTo-Json -Depth 4), (New-Object System.Text.UTF8Encoding($false)))
  return $obj
}

function JvLoadBaseline {
  if (Test-Path $script:JvBasePath) {
    try { return (Get-Content -Raw -Encoding UTF8 $script:JvBasePath | ConvertFrom-Json) } catch { }
  }
  return (JvLearnBaseline)
}

# ── 팝업 감시 (누르기 전) ─────────────────────────────────
function JvPopupCheck {
  $base = JvLoadBaseline
  $known = @{}
  foreach ($s in @($base.sigs)) { $known[[string]$s] = $true }
  $found = New-Object System.Collections.Generic.List[object]
  foreach ($w in (JvSnapshot)) {
    if ($known.ContainsKey((JvSig $w))) { continue }
    $t = [string]$w.text
    $isDanger = $false; $why = ''
    foreach ($dw in $script:JvDangerWords) {
      if ($t -and $t.Contains($dw)) { $isDanger = $true; $why = '단어:' + $dw; break }
    }
    if (-not $isDanger) {
      # 그 창이 놓인 모니터의 오른쪽 아래 1/4 — 모니터가 세 대라 '전체 화면' 기준으로 하면
      # 카이로스가 있는 모니터의 오른쪽 아래가 사각지대가 된다(2026-12-01 실측).
      $mm = JvMonitorOf ($w.rect.x + [int]($w.rect.w / 2)) ($w.rect.y + [int]($w.rect.h / 2))
      $qx = $mm.X + [int]($mm.Width * 0.75)
      $qy = $mm.Y + [int]($mm.Height * 0.5)
      $inQuad = ($w.rect.x -ge $qx) -and ($w.rect.y -ge $qy)
      if ($inQuad) {
        $kn = $false
        foreach ($k in $script:JvKnownTitles) { if ($t -and $t.Contains($k)) { $kn = $true; break } }
        if (-not $kn) { $isDanger = $true; $why = '오른쪽 아래 새 창' }
      }
    }
    if (-not $isDanger) { continue }
    $found.Add([pscustomobject]@{ h = [string]$w.h; cls = $w.cls; text = $t; why = $why; level = $w.level
                                  rect = @($w.rect.x, $w.rect.y, $w.rect.w, $w.rect.h) })
    if ($found.Count -ge 8) { break }
  }
  # 주의: @($genericList) 는 이 PowerShell(5.1.26100)에서 ArgumentException 을 던진다. ToArray() 를 쓴다.
  return @{ ok = ($found.Count -eq 0); popups = $found.ToArray() }
}

# 어떤 점이 속한 모니터의 사각형
function JvMonitorOf([int]$x, [int]$y) {
  foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
    $b = $s.Bounds
    if ($x -ge $b.X -and $x -lt ($b.X + $b.Width) -and $y -ge $b.Y -and $y -lt ($b.Y + $b.Height)) { return $b }
  }
  return [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
}

# ── 위험 구역 (오른쪽 아래 15%×15%) ───────────────────────
function JvCornerCheck([int]$x, [int]$y) {
  $mon = $null
  foreach ($s in [System.Windows.Forms.Screen]::AllScreens) {
    $b = $s.Bounds
    if ($x -ge $b.X -and $x -lt ($b.X + $b.Width) -and $y -ge $b.Y -and $y -lt ($b.Y + $b.Height)) { $mon = $b; break }
  }
  if (-not $mon) { $mon = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds }
  $cx = $mon.X + [int]($mon.Width * 0.85)
  $cy = $mon.Y + [int]($mon.Height * 0.85)
  return @{ hit = (($x -ge $cx) -and ($y -ge $cy)); x1 = $cx; y1 = $cy }
}

# ── 누른 뒤 감시 ──────────────────────────────────────────
function JvSpot([int]$x, [int]$y, [int]$w = 240, [int]$h = 120) {
  $scr = JvScreenRect
  $bx = [Math]::Max($scr.x, $x - [int]($w / 2))
  $by = [Math]::Max($scr.y, $y - [int]($h / 2))
  $bw = [Math]::Min($w, $scr.x + $scr.w - $bx)
  $bh = [Math]::Min($h, $scr.y + $scr.h - $by)
  if ($bw -lt 8 -or $bh -lt 8) { return $null }
  return (JvGrab $bx $by $bw $bh)
}

function JvAfterCheck($before, [int]$x, [int]$y, $popBefore) {
  Start-Sleep -Milliseconds 450
  $after = JvSpot $x $y
  $diff = JvDiffPct $before $after
  if ($after) { $after.Dispose() }
  $reasons = New-Object System.Collections.Generic.List[string]
  if ($diff -ge 20) { $reasons.Add('화면크게바뀜 ' + $diff + '%') }
  if (-not (JvFindWin $script:JvMainTitle)) { $reasons.Add('미래에셋증권 창 사라짐') }
  $newOnes = @()
  $pc = JvPopupCheck
  if (-not $pc.ok) {
    $beforeSigs = @()
    if ($popBefore -and $popBefore.popups) { $beforeSigs = @($popBefore.popups | ForEach-Object { ([string]$_.cls + '|' + ([string]$_.text -replace '\s+', ' ').Trim()) }) }
    foreach ($p in $pc.popups) {
      $sig = ([string]$p.cls + '|' + ([string]$p.text -replace '\s+', ' ').Trim())
      if ($beforeSigs -notcontains $sig) { $newOnes += $p; $reasons.Add('새 창:' + $p.text) }
    }
  }
  return @{ afterDanger = ($reasons.Count -gt 0); diffPct = $diff; why = @($reasons); popups = @($newOnes) }
}

# ── 찾기 ─────────────────────────────────────────────────
function JvUiaFind([IntPtr]$hwnd, [string]$text, [int]$max = 40) {
  $out = New-Object System.Collections.Generic.List[object]
  try { Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes -ErrorAction Stop } catch { return $out }
  try {
    $root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
    if (-not $root) { return $out }
    $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($e in $all) {
      $nm = ''
      try { $nm = $e.Current.Name } catch { }
      if (-not $nm) { continue }
      if ($text -and ($nm.IndexOf($text, [StringComparison]::OrdinalIgnoreCase) -lt 0)) { continue }
      $r = $null
      try { $r = $e.Current.BoundingRectangle } catch { }
      if (-not $r -or $r.Width -le 0) { continue }
      $pats = @()
      try { foreach ($p in $e.GetSupportedPatterns()) { $pats += ($p.ProgrammaticName -replace 'PatternIdentifiers\.', '' -replace 'Pattern$', '') } } catch { }
      $out.Add([pscustomobject]@{
        src = 'uia'; text = $nm; cls = $e.Current.ClassName
        type = ($e.Current.ControlType.ProgrammaticName -replace 'ControlType\.', '')
        hwnd = [string]$e.Current.NativeWindowHandle
        rect = @([int]$r.X, [int]$r.Y, [int]$r.Width, [int]$r.Height)
        center = @([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
        patterns = @($pats); el = $e
      })
      if ($out.Count -ge $max) { break }
    }
  } catch { }
  return $out
}

function JvChildFind([IntPtr]$main, [string]$text, [int]$depth = 4, [int]$max = 60) {
  $out = New-Object System.Collections.Generic.List[object]
  foreach ($c in (JvDescendants $main $depth)) {
    if (-not $c.vis) { continue }
    $t = [string]$c.text
    if ($text -and ($t.IndexOf($text, [StringComparison]::OrdinalIgnoreCase) -lt 0)) { continue }
    $out.Add([pscustomobject]@{
      src = 'child'; text = $t; cls = $c.cls; type = (JvKind $c.cls); hwnd = [string]$c.h
      rect = @($c.rect.x, $c.rect.y, $c.rect.w, $c.rect.h)
      center = @([int]($c.rect.x + $c.rect.w / 2), [int]($c.rect.y + $c.rect.h / 2))
      patterns = @(); el = $null
    })
    if ($out.Count -ge $max) { break }
  }
  return $out
}

# 글자 없는 버튼(카이로스는 전부 owner-draw 라 글자가 없다) — 모양으로 후보를 모은다
function JvButtonCandidates([IntPtr]$win, [int]$max = 60) {
  $out = New-Object System.Collections.Generic.List[object]
  foreach ($c in (JvDescendants $win 5)) {
    if (-not $c.vis -or -not $c.en) { continue }
    if ($c.text) { continue }
    if ($c.cls -notmatch 'AfxWnd110|Button') { continue }
    if ($c.rect.w -lt 26 -or $c.rect.w -gt 200) { continue }
    if ($c.rect.h -lt 16 -or $c.rect.h -gt 60) { continue }
    $out.Add([pscustomobject]@{
      src = 'shape'; text = ''; cls = $c.cls; type = (JvKind $c.cls); hwnd = [string]$c.h
      rect = @($c.rect.x, $c.rect.y, $c.rect.w, $c.rect.h)
      center = @([int]($c.rect.x + $c.rect.w / 2), [int]($c.rect.y + $c.rect.h / 2))
      patterns = @(); el = $null
    })
    if ($out.Count -ge $max) { break }
  }
  return $out
}

function JvFind($a) {
  $title = ''
  if ($a -and $a.title) { $title = [string]$a.title }
  $text = ''
  if ($a -and $a.text) { $text = [string]$a.text }
  $max = 20
  if ($a -and $a.max) { $max = [int]$a.max }
  $withButtons = ($a -and $a.buttons)
  $win = JvFindWinDeep $title
  $pc = JvPopupCheck
  if (-not $win) {
    return @{ ok = $false; why = ("'{0}' 가 들어간 창을 못 찾았습니다." -f $title); count = 0; controls = @(); popups = @($pc.popups) }
  }
  $items = @()
  if ($text) {
    $items = @(JvUiaFind $win.h $text $max) + @(JvChildFind $win.h $text 4 $max)
  } else {
    $items = @(JvUiaFind $win.h '' $max)
    if ($withButtons) { $items += @(JvButtonCandidates $win.h $max) }
  }
  $clean = @()
  $i = 0
  foreach ($it in $items) {
    $i++
    $clean += @{ i = $i; src = $it.src; type = $it.type; text = $it.text; cls = $it.cls; hwnd = $it.hwnd
                 rect = $it.rect; center = $it.center; patterns = @($it.patterns) }
  }
  $obj = @{ ok = $true; window = @{ title = $win.text; hwnd = [string]$win.h; cls = $win.cls
                                    rect = @($win.rect.x, $win.rect.y, $win.rect.w, $win.rect.h) }
            count = $clean.Count; controls = $clean; popups = @($pc.popups) }
  # 응답은 8,000자에서 잘린다 — 넘치면 뒤쪽 컨트롤을 덜어 내고 truncated 로 알린다
  $js = $obj | ConvertTo-Json -Depth 6 -Compress
  while ($js.Length -gt 7000 -and $clean.Count -gt 1) {
    $clean = $clean[0..($clean.Count - 2)]
    $obj.controls = $clean
    $obj.count = $clean.Count
    $obj.truncated = $true
    $js = $obj | ConvertTo-Json -Depth 6 -Compress
  }
  return $obj
}

# ── 누르기 ───────────────────────────────────────────────
function JvPress($a) {
  $title = ''
  if ($a -and $a.title) { $title = [string]$a.title }
  $want = ''
  if ($a -and $a.text) { $want = [string]$a.text }
  $hwndWant = ''
  if ($a -and $a.hwnd) { $hwndWant = [string]$a.hwnd }
  $exact = $true
  if ($a -and $null -ne $a.exact) { $exact = [bool]$a.exact }
  $allowCorner = ($a -and $a.allowCorner)
  $win = JvFindWinDeep $title
  if (-not $win) { return @{ exit = 1; ok = $false; why = ("'{0}' 창을 못 찾았습니다." -f $title) } }

  # 대상 고르기
  $target = $null
  if ($hwndWant) {
    $h = [IntPtr][int64]$hwndWant
    $r = JvRect $h
    $target = @{ src = 'hwnd'; text = (JvText $h); cls = (JvClass $h); hwnd = $hwndWant
                 rect = @($r.x, $r.y, $r.w, $r.h); center = @([int]($r.x + $r.w / 2), [int]($r.y + $r.h / 2)); el = $null }
    if ($want -and ($exact -and $target.text.Trim() -ne $want.Trim() -or (-not $exact) -and -not $target.text.Contains($want))) {
      return @{ exit = 6; ok = $false; why = ('누르지 않았습니다. 핸들 {0} 의 글자가 "{1}" 인데 기대값은 "{2}" 입니다.' -f $hwndWant, $target.text, $want) }
    }
  } else {
    $found = @(JvUiaFind $win.h $want 40) + @(JvChildFind $win.h $want 4 40)
    if ($found.Count -eq 0) {
      return @{ exit = 6; ok = $false; why = ('"{0}" 글자를 가진 컨트롤을 못 찾아 누르지 않았습니다(카이로스 버튼은 글자가 없어 모양으로 찾아야 합니다 — find 의 buttons:true).' -f $want) }
    }
    $pick = $found | Where-Object { $_.text.Trim() -eq $want.Trim() } | Select-Object -First 1
    if (-not $pick) {
      if ($exact) {
        return @{ exit = 6; ok = $false; why = ('글자가 정확히 "{0}" 인 컨트롤이 없어 누르지 않았습니다. 비슷한 것: {1}' -f $want, (($found | ForEach-Object { '"' + $_.text + '"' }) -join ', ')) }
      }
      $pick = $found[0]
    }
    $target = $pick
  }

  $x = [int]$target.center[0]; $y = [int]$target.center[1]
  $c = JvCornerCheck $x $y
  if ($c.hit -and -not $allowCorner) {
    return @{ exit = 8; ok = $false; x = $x; y = $y; why = ('대상이 오른쪽 아래 모서리 구역({0},{1} 부터)이라 누르지 않았습니다. 필요하면 allowCorner:true.' -f $c.x1, $c.y1) }
  }
  $pc = JvPopupCheck
  if (-not $pc.ok) {
    return @{ exit = 7; ok = $false; x = $x; y = $y; why = '팝업이 떠 있어 누르지 않았습니다.'; popups = @($pc.popups) }
  }

  $before = JvSpot $x $y
  $method = ''
  if ($target.el) {
    try {
      $ip = $target.el.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
      if ($ip) { $ip.Invoke(); $method = 'uia-invoke' }
    } catch { }
  }
  # BM_CLICK 은 진짜 Button 클래스에만 — 카이로스의 AfxWnd110(owner-draw)에는 먹지 않아서
  # 보냈다고 성공으로 착각하게 된다. 그런 컨트롤은 실제 마우스 클릭으로 간다.
  if (-not $method -and $target.hwnd -and $target.hwnd -ne '0' -and ([string]$target.cls -match '^Button$')) {
    try {
      [void][Jv.Ctl]::SendMessage([IntPtr][int64]$target.hwnd, $script:WM_CLICK, [IntPtr]::Zero, [IntPtr]::Zero)
      $method = 'bm-click'
    } catch { }
  }
  if (-not $method) {
    [void][Jv.Ctl]::SetCursorPos($x, $y)
    Start-Sleep -Milliseconds 150
    [Jv.Ctl]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 50
    [Jv.Ctl]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    $method = 'mouse'
  }
  $after = JvAfterCheck $before $x $y $pc
  if ($before) { $before.Dispose() }
  return @{ exit = 0; ok = $true; method = $method; x = $x; y = $y
            target = @{ text = $target.text; cls = $target.cls; hwnd = $target.hwnd; rect = $target.rect }
            afterDanger = $after.afterDanger; diffPct = $after.diffPct; why = @($after.why); popups = @($after.popups) }
}

# 캡처 그림 좌표 → 화면 좌표 (배율 보정)
#   srcW        캡처 그림의 가로 픽셀 수 (보통 2924 처럼 줄어든 값)
#   srcScreenW  그 그림이 담고 있는 화면 폭(화면 좌표계). 생략하면 주화면 폭(SM_CXSCREEN)
#   srcH, srcScreenH  세로도 같은 방식(생략하면 가로 배율을 그대로 쓴다)
#   ox, oy      그림이 시작하는 화면 좌표(창 캡처면 그 창의 왼쪽 위). 생략하면 0
#   srcW 가 없으면 보정 없이 1:1 (하위 호환)
function JvSrcToScreen($a) {
  $x = [int]$a.x; $y = [int]$a.y
  if (-not ($a -and $a.srcW)) { return @{ x = $x; y = $y; scale = 1.0; scaled = $false } }
  $srcW = [double]$a.srcW
  if ($srcW -le 0) { return @{ x = $x; y = $y; scale = 1.0; scaled = $false } }
  $screenW = [double][Jv.Ctl]::GetSystemMetrics(0)
  if ($a.srcScreenW) { $screenW = [double]$a.srcScreenW }
  $f = $screenW / $srcW
  if ($a.srcH) {
    $screenH = [double][Jv.Ctl]::GetSystemMetrics(1)
    if ($a.srcScreenH) { $screenH = [double]$a.srcScreenH }
    $fy = $screenH / [double]$a.srcH
  } else { $fy = $f }
  $ox = 0; $oy = 0
  if ($null -ne $a.ox) { $ox = [double]$a.ox }
  if ($null -ne $a.oy) { $oy = [double]$a.oy }
  return @{ x = [int][Math]::Round($ox + $x * $f); y = [int][Math]::Round($oy + $y * $fy); scale = [Math]::Round($f, 4); scaled = $true }
}

# ── 좌표 클릭 (안전장치 포함) ─────────────────────────────
function JvClick($a) {
  $sc = JvSrcToScreen $a
  $x = [int]$sc.x; $y = [int]$sc.y
  $allowCorner = ($a -and $a.allowCorner)
  $noGuard = ($a -and $a.noGuard)
  $double = ($a -and $a.double)
  $c = JvCornerCheck $x $y
  if ($c.hit -and -not $allowCorner) {
    return @{ exit = 8; ok = $false; x = $x; y = $y; why = ('오른쪽 아래 모서리 구역({0},{1} 부터)이라 누르지 않았습니다. 필요하면 allowCorner:true.' -f $c.x1, $c.y1) }
  }
  $pc = @{ ok = $true; popups = @() }
  if (-not $noGuard) {
    $pc = JvPopupCheck
    if (-not $pc.ok) {
      return @{ exit = 7; ok = $false; x = $x; y = $y; why = '팝업이 떠 있어 누르지 않았습니다.'; popups = @($pc.popups) }
    }
  }
  $before = JvSpot $x $y
  [void][Jv.Ctl]::SetCursorPos($x, $y)
  Start-Sleep -Milliseconds 150
  [Jv.Ctl]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 50
  [Jv.Ctl]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  $n = 1
  if ($double) {
    Start-Sleep -Milliseconds 90
    [Jv.Ctl]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 50
    [Jv.Ctl]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
    $n = 2
  }
  $after = JvAfterCheck $before $x $y $pc
  if ($before) { $before.Dispose() }
  return @{ exit = 0; ok = $true; x = $x; y = $y; clicks = $n
            afterDanger = $after.afterDanger; diffPct = $after.diffPct; why = @($after.why); popups = @($after.popups) }
}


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
# afterDanger 결과를 한 줄 JSON 으로 — 메인이 이 줄을 보고 즉시 멈출지 판단한다
function New-AfterJson($af) {
  $why = @()
  foreach ($w in @($af.why)) { $why += (J-Str ([string]$w)) }
  $pp = @()
  foreach ($p in @($af.popups)) { $pp += ('{"text":' + (J-Str ([string]$p.text)) + ',"cls":' + (J-Str ([string]$p.cls)) + ',"why":' + (J-Str ([string]$p.why)) + '}') }
  return ('{"afterDanger":' + $(if ($af.afterDanger) { 'true' } else { 'false' }) + ',"diffPct":' + $af.diffPct + ',"why":[' + ($why -join ',') + '],"popups":[' + ($pp -join ',') + ']}')
}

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
  elseif ($mon -ge 1) {
    $all = [System.Windows.Forms.Screen]::AllScreens
    $idx = [Math]::Min($mon, $all.Count) - 1
    $b = $all[$idx].Bounds
  }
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
  # EnumWindows 로 찾는다 — Get-Process 의 MainWindowTitle 은 카이로스에서 숨은 대화상자를 주 창으로 잡아
  # '미래에셋증권' 창을 아예 못 찾았다(2026-12-01 실측). 자식 창(주문·확인 창)도 이어서 본다.
  $w = JvFindWinDeep $like
  if (-not $w) { return $null }
  return @{ h = $w.h; title = $w.text; pid = $w.pid }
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
  # scale = 이 그림 1픽셀이 화면 몇 픽셀인가(화면 폭 / 그림 폭). 용량 때문에 줄여 왔으면 1 보다 크다.
  $scale = 1.0
  if ($jpg.w -gt 0) { $scale = [Math]::Round([double]$rect.w / [double]$jpg.w, 5) }
  return @{
    tag      = $tag
    notFound = $false
    b64      = [Convert]::ToBase64String($jpg.bytes).Replace('+', '-').Replace('/', '_').TrimEnd('=')
    w        = $jpg.w
    h        = $jpg.h
    bytes    = $jpg.bytes.Length
    quality  = $q
    black    = $black
    ox       = [int]$rect.x
    oy       = [int]$rect.y
    srcW     = [int]$rect.w
    srcH     = [int]$rect.h
    scale    = $scale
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
    $items += ('{"tag":"' + (J-Esc $s.tag) + '","w":' + $s.w + ',"h":' + $s.h + ',"len":' + ([string]$s.b64).Length + ',"scale":' + [string]$s.scale + ',"notFound":false}')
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
    $extra = ',"ox":' + [int]$s.ox + ',"oy":' + [int]$s.oy + ',"srcW":' + [int]$s.srcW + ',"srcH":' + [int]$s.srcH + ',"scale":' + [string]$s.scale
    $items += ('{"tag":' + (J-Str $s.tag) + ',"w":' + $s.w + ',"h":' + $s.h + ',"len":' + ([string]$s.b64).Length + ',"notFound":false' + $extra + ',"b64":"' + $s.b64 + '"}')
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
      $sc = JvSrcToScreen $a
      $x = [int]$sc.x; $y = [int]$sc.y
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
      $sc = JvSrcToScreen $a
      $x = [int]$sc.x; $y = [int]$sc.y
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
      # ── 안전장치 (2026-12-01 사장님 지시) ──
      # ① 오른쪽 아래 모서리 15%×15% 는 기본 거부(allowCorner:true 로만 허용)
      $cg = JvCornerCheck $x $y
      if ($cg.hit -and -not ($a -and $a.allowCorner)) {
        $res.exit = 8
        $res.out = ("오른쪽 아래 모서리 구역({0},{1} 부터)이라 누르지 않았습니다. 정말 필요하면 allowCorner:true." -f $cg.x1, $cg.y1)
        Write-Log ("클릭 보류(모서리): {0},{1}" -f $x, $y)
        break
      }
      # ② 위험한 새 창(업데이트·종목·알림…)이 떠 있으면 거부
      $pc = JvPopupCheck
      if ((-not ($a -and $a.noGuard)) -and (-not $pc.ok)) {
        $res.exit = 7
        $lines = @('팝업이 떠 있어 누르지 않았습니다(창이 닫힌 뒤 다시 시도하세요):')
        foreach ($p in $pc.popups) { $lines += (' · [' + $p.cls + '] "' + $p.text + '" ' + ($p.rect -join ',') + ' — ' + $p.why) }
        $res.out = ($lines -join "`r`n")
        Write-Log ('클릭 보류(팝업): ' + (($pc.popups | ForEach-Object { $_.text }) -join ' / '))
        break
      }
      $before = JvSpot $x $y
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
      # ③ 누른 뒤 같은 자리 240x120 을 다시 찍어 비교 — 크게 바뀌었거나 카이로스 창이 사라졌으면 afterDanger
      $af = JvAfterCheck $before $x $y $pc
      if ($before) { $before.Dispose() }
      $cp = Get-CursorPoint
      $scNote = ''
      if ($sc.scaled) { $scNote = (' (그림 {0},{1} × 배율 {2} = 화면 {3},{4})' -f [int]$a.x, [int]$a.y, $sc.scale, $x, $y) }
      $res.out = ("{0},{1} 를 {2}번 눌렀습니다{3}. 누른 지점 창: '{4}'. 커서 지금: {5},{6}" -f $x, $y, $clicks, $scNote, $atTitle, $cp.x, $cp.y)
      $res.out = $res.out + "`r`n" + (New-AfterJson $af)
      Write-Log ("클릭 {0}회: {1},{2} / 창 '{5}' / afterDanger {3} {4}%" -f $clicks, $x, $y, $af.afterDanger, $af.diffPct, $atTitle)
      if ($script:Cfg.mouse.shotBefore) { $shots += (Get-FullShot $a) }
      if ($script:Cfg.mouse.shotAfter) { $shots += (Get-FullShot $a) }
    }
    'find' {
      # 글자로 컨트롤 찾기 — 창 제목(부분) + 컨트롤 글자(부분). 원래 화면 좌표를 돌려준다(보정 불필요).
      $j = JvFind $a
      $res.out = ($j | ConvertTo-Json -Depth 6 -Compress)
      if (-not $j.ok) { $res.exit = 1 }
      Write-Log ('find ' + $(if ($a) { [string]$a.title } else { '' }) + ' / ' + $(if ($a) { [string]$a.text } else { '' }) + ' → ' + [int]$j.count)
    }
    'press' {
      # 찾은 컨트롤을 InvokePattern → BM_CLICK → 사각형 중앙 클릭 순으로 누른다. 글자가 다르면 exit 6.
      $pr = JvPress $a
      $res.exit = [int]$pr.exit
      $res.out = ($pr | ConvertTo-Json -Depth 6 -Compress)
      Write-Log ('press ' + $(if ($a) { [string]$a.title } else { '' }) + ' / ' + $(if ($a) { [string]$a.text } else { '' }) + ' → exit ' + [int]$pr.exit + ' ' + [string]$pr.method)
    }
    'winbase' {
      # 기본 창 목록(안전 기준선) — 팝업 감시가 이것과 비교한다
      $act = ''
      if ($a -and $a.action) { $act = [string]$a.action }
      if ($act -eq 'show') {
        $bs = JvLoadBaseline
        $res.out = ('기본 창 목록 ' + @($bs.sigs).Count + '개 (학습 ' + $bs.at + ')')
        foreach ($sg in @($bs.sigs)) { $res.out = $res.out + "`r`n· " + $sg }
      } else {
        $bs = JvLearnBaseline
        $res.out = ('기본 창 목록을 새로 기억했습니다 — ' + @($bs.sigs).Count + '개 · ' + $script:JvBasePath)
        Write-Log ('winbase 학습 ' + @($bs.sigs).Count + '개')
      }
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
# ══════════ 8-1. 한 벌만 돌기 + 상주 등록(작업 스케줄러) ══════════
#
#   왜: PC를 껐다 켜도 자비스가 계속 부를 수 있어야 한다(터널 포함). 창을 띄워 두는 방식은
#       재부팅·로그오프에 끊기고, 손으로 켠 창과 자동 시작이 겹치면 같은 명령을 두 번 실행한다.
#   방식: 로그온할 때마다 숨김 창으로 이 스크립트를 띄우는 작업(JarvisAgent)을 등록한다.
#         이미 돌고 있으면 새 인스턴스는 스스로 물러난다(이름 있는 뮤텍스).
#         5분마다 다시 시도하므로, 도중에 죽어도 5분 안에 다시 산다. 실패하면 1분 간격으로 재시작.

function Get-SingleInstance {
  if ($script:SingleMutex) { return $true }
  try {
    $m = New-Object System.Threading.Mutex($false, 'Global\JarvisAgent-mokdong')
    $script:SingleMutex = $m
    try { if (-not $m.WaitOne(0)) { return $false } } catch [System.Threading.AbandonedMutexException] { }
  } catch { }
  # 예전 버전은 뮤텍스가 없다 — 창구(8765)를 누가 잡고 있으면 그 아이가 돌고 있는 것이다
  if (Test-PortBusy $script:LocalPort) { return $false }
  return $true
}

function Test-PortBusy([int]$port) {
  $c = $null
  try {
    $c = New-Object System.Net.Sockets.TcpClient
    $iar = $c.BeginConnect('127.0.0.1', $port, $null, $null)
    if (-not $iar.AsyncWaitHandle.WaitOne(500)) { return $false }
    $c.EndConnect($iar)
    return $true
  } catch { return $false } finally { try { if ($c) { $c.Close() } } catch { } }
}

function Install-Resident {
  $taskName = 'JarvisAgent'
  $scriptPath = Join-Path $script:AgentDir 'jarvis-agent.ps1'
  $psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  if (-not (Test-Path $psExe)) { $psExe = 'powershell.exe' }
  $argLine = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $scriptPath + '" -Resident'
  $action = New-ScheduledTaskAction -Execute $psExe -Argument $argLine -WorkingDirectory $script:AgentDir
  $trigger = New-ScheduledTaskTrigger -AtLogOn
  $rep = $null
  # 기간을 주지 않으면 "계속 반복"(끝 없음)이 된다. 기간(MaxValue)을 주면 XML 범위를 넘어 등록이 거절된다.
  try {
    $rep = New-ScheduledTaskTrigger -Once -At ((Get-Date).Date) -RepetitionInterval (New-TimeSpan -Minutes 5)
  } catch { $rep = $null }
  if ($rep) { $trigger.Repetition = $rep.Repetition }
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -MultipleInstances IgnoreNew -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
  $who = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
  $principal = New-ScheduledTaskPrincipal -UserId $who -LogonType Interactive -RunLevel Highest
  Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal `
    -Description '자비스 PC 에이전트(직결 터널) 상주 — 로그온 때 숨김 창으로 시작' -Force | Out-Null
  return (Get-ScheduledTask -TaskName $taskName)
}

function Remove-Resident {
  $old = Get-ScheduledTask -TaskName 'JarvisAgent' -ErrorAction SilentlyContinue
  if ($old) { Stop-ScheduledTask -TaskName 'JarvisAgent' -ErrorAction SilentlyContinue; Unregister-ScheduledTask -TaskName 'JarvisAgent' -Confirm:$false }
}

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
$script:SingleMutex = $null
$script:ResidentMode = [bool]$Resident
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
    $items.Add('{"tag":' + (J-Str $s.tag) + ',"w":' + [int]$s.w + ',"h":' + [int]$s.h + ',"len":' + ([string]$s.b64).Length + ',"notFound":false,"black":' + $(if ($s.black) { 'true' } else { 'false' }) + ',"ox":' + [int]$s.ox + ',"oy":' + [int]$s.oy + ',"srcW":' + [int]$s.srcW + ',"srcH":' + [int]$s.srcH + ',"scale":' + [string]$s.scale + ',"note":' + (J-Str $s.note) + ',"b64":"' + $s.b64 + '"}')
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
    $h = '{"ok":true,"ver":"direct-1","pc":' + (J-Str $env:COMPUTERNAME) + ',"agent":' + (J-Str ([string]$script:Cfg.agent)) + ',"port":' + $script:LocalPort + ',"tunnel":' + (J-Str $script:TunnelUrl) + ',"res":' + $(if ($script:ResidentMode) { 'true' } else { 'false' }) + ',"pid":' + $PID + ',"at":' + (J-Str (Get-Date).ToString('o')) + '}'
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
  Clear-StaleTunnel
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

function Clear-StaleTunnel {
  # 지난번에 남은 터널 프로세스가 있으면 로그 파일을 같이 붙들고 주소 읽기를 방해한다 — 우리 폴더의 것만 정리
  try {
    Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" | ForEach-Object {
      $p = [string]$_.ExecutablePath
      if ($p -and ($p -like ('*' + $script:AgentDir + '*'))) {
        if (-not ($script:TunnelProc -and $_.ProcessId -eq $script:TunnelProc.Id)) {
          try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop; Write-Log ('남은 터널 프로세스 정리: ' + $_.ProcessId) } catch { }
        }
      }
    }
  } catch { }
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
  Write-Log ('시작' + $(if ($script:ResidentMode) { '(상주)' } else { '' }) + ' · 간격 ' + $interval + '초 · pid ' + $PID)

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

# 시험 모드 — 명령 하나만 처리하고 결과를 표준출력으로 낸다(사람이 확인할 때·배선 시험용)
if ($Cmd) {
  $script:Cfg = Read-Config
  $aa = $null
  if ($ArgsFile) { try { $aa = (Get-Content -Raw -Encoding UTF8 $ArgsFile) | ConvertFrom-Json } catch { $aa = $null } }
  elseif ($ArgsJson) { try { $aa = $ArgsJson | ConvertFrom-Json } catch { $aa = $null } }
  $r = Invoke-CmdCore $Cmd $aa
  $meta = @()
  foreach ($sh in @($r.shots)) {
    if (-not $sh) { continue }
    if ($sh.notFound) { $meta += @{ tag = $sh.tag; notFound = $true; note = $sh.note }; continue }
    $meta += @{ tag = $sh.tag; w = $sh.w; h = $sh.h; scale = $sh.scale; ox = $sh.ox; oy = $sh.oy; srcW = $sh.srcW; srcH = $sh.srcH; bytes = $sh.bytes; quality = $sh.quality }
  }
  $o = @{ exit = $r.res.exit; out = $r.res.out; err = $r.res.err; shots = $meta } | ConvertTo-Json -Depth 6 -Compress
  [Console]::Out.Write($o)
  return
}

if ($Install) { $b = Install-Bat; Say ('bat: ' + $b) Green; return }
if ($InstallResident) {
  [void](Install-Bat)
  try { $t = Install-Resident; Say ('상주 등록 완료 · ' + $t.TaskName + ' · 상태 ' + $t.State) Green }
  catch { Say ('상주 등록 실패: ' + $_.Exception.Message) Red; exit 1 }
  return
}
if ($RemoveResident) {
  try { Remove-Resident; Say '상주 등록을 지웠습니다.' Green } catch { Say ('지우지 못했습니다: ' + $_.Exception.Message) Yellow }
  return
}
if ($Handover) {
  # 옛 창(비상주)으로 돈 에이전트를 닫고 상주 작업을 띄운다 — 재부팅 없이 주인을 바꾸는 길.
  # 이 스크립트는 옛 에이전트의 자식으로 뜨지만 콘솔이 따로라 부모 창이 닫겨도 계속 돈다.
  $me = $PID
  $closed = @()
  Get-Process powershell -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $me -and $_.MainWindowTitle -eq '자비스 에이전트' } | ForEach-Object {
    try { if ($_.CloseMainWindow()) { $closed += $_.Id } } catch { }
  }
  Write-Log ('옛 에이전트 창 닫기 요청: ' + ($closed -join ','))
  Start-Sleep -Seconds 8
  try { Start-ScheduledTask -TaskName 'JarvisAgent'; Write-Log '상주 작업 시작 요청' } catch { Write-Log ('상주 작업 시작 실패: ' + $_.Exception.Message) }
  # 20초 안에 창구가 열리지 않으면 예전처럼 창으로 띄운다 — 빈틈을 남기지 않는다
  $ok = $false
  for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 1
    if (Test-PortBusy $script:LocalPort) { $ok = $true; break }
  }
  if (-not $ok) {
    try {
      Start-Process powershell -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',('"' + (Join-Path $script:AgentDir 'jarvis-agent.ps1') + '"')
      Write-Log '상주가 뜨지 않아 창으로 다시 띄웠다'
    } catch { Write-Log ('되돌림 실패: ' + $_.Exception.Message) }
  }
  Write-Log ('상주 전환 ' + $(if ($ok) { '완료' } else { '되돌림(창)' }))
  return
}
if ($SelfTest) { [void](Install-Bat); Invoke-SelfTest; return }
$script:Cfg = Read-Config
[void](Install-Bat)
# 같은 PC에서 두 벌이 돌면 명령이 두 번 실행된다 — 상주(자동 시작)와 손으로 켠 것이 겹치지 않게 한 벌만
if (-not $Once) {
  if (-not (Get-SingleInstance)) {
    Say '이미 자비스 에이전트가 돌고 있습니다 — 이 창은 그냥 닫으셔도 됩니다.' Yellow
    Write-Log '이미 실행 중(창구 8765 사용 중 또는 뮤텍스)이라 새 인스턴스를 띄우지 않았습니다.'
    return
  }
}
Start-Agent
