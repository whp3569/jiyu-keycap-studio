# 자비스 호가 수집기 — 목동 PC용 (2026-12-01 3단계)
#
#   목적: 미래에셋 카이로스 HTS 화면에서 미국주식 **매도 1~3호가 / 매수 1~3호가**(가격·잔량)를 읽어
#         1초 간격으로 창구(앱스크립트)에 보낸다.
#         창구가 파생 지표는 공개 칸(posbook_pub), 원본 3단은 운영자 전용 칸(posbook_raw)에 나눠 저장한다.
#
#   실행: 자비스-호가수집.bat 더블클릭 (관리자 권한 불필요)
#   점검: -SelfTest    → 5단계를 순서대로 판정해 한국어로 어디서 막혔는지 알려 준다
#   보정: -Calibrate   → 지금 화면을 캡처해 두고, 12칸 위치를 config.json 에 적는 방법을 안내한다
#   종료: 창을 닫으면 끝난다. 서비스·레지스트리 등록 없음.
#
#   ⚠ 이 파일은 아직 실제 PC에서 한 번도 돌려 보지 못했다. -SelfTest 를 통과하기 전까지 값은 신뢰하지 않는다.
#   ⚠ 글자 인식은 '글자 견본(templates)'이 있어야 동작한다. 견본이 없으면 SelfTest 가 그 사실을 말하고
#     캡처 파일만 남긴다(그 파일로 견본을 만들어 오면 다음 판에서 인식까지 넘어간다).

param(
  [ValidateSet('api','hts')] [string]$Source = 'hts',
  [int]$IntervalSec = 1,
  [switch]$SelfTest,
  [switch]$Calibrate,
  [string]$ConfigPath = (Join-Path $PSScriptRoot 'config.json')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, System.Windows.Forms | Out-Null

Add-Type -Namespace Jv -Name Win -MemberDefinition @'
[StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
'@
[Jv.Win]::SetProcessDPIAware() | Out-Null

function Say($msg, $color = 'Gray') { Write-Host $msg -ForegroundColor $color }
function Step($n, $msg) { Write-Host ("[{0}] {1}" -f $n, $msg) -ForegroundColor Cyan }

# ══════════ 1. 설정 ══════════
function Read-Config {
  if (-not (Test-Path $ConfigPath)) {
    throw "설정 파일이 없습니다: $ConfigPath`n같은 폴더의 config.example.json 을 config.json 으로 복사한 뒤 키를 채워 주세요."
  }
  $c = Get-Content -Raw -Encoding UTF8 $ConfigPath | ConvertFrom-Json
  if (-not $c.endpoint) { throw "config.json 에 endpoint(창구 주소)가 없습니다." }
  if (-not $c.key) { throw "config.json 에 key(쓰기키)가 없습니다." }
  return $c
}

# ══════════ 2. HTS 창 ══════════
function Find-HtsWindow($cfg) {
  $want = [string]$cfg.hts.windowTitleLike
  $all = @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle })
  $hit = $null
  if ($want) { $hit = $all | Where-Object { $_.MainWindowTitle -like "*$want*" } | Select-Object -First 1 }
  if (-not $hit) {
    # 설정 제목이 안 맞으면 흔한 이름으로 한 번 더 찾는다(카이로스 창 제목은 판마다 다르다)
    foreach ($t in @('카이로스','KAIROS','Kairos','해외주식','미국주식','현재가','HTS','미래에셋','mirae','xAIPlus','Xing')) {
      $hit = $all | Where-Object { $_.MainWindowTitle -like "*$t*" -or $_.ProcessName -like "*$t*" } | Select-Object -First 1
      if ($hit) { break }
    }
  }
  return @{ proc = $hit; titles = @($all | ForEach-Object { $_.MainWindowTitle }) }
}

function Get-WindowRect($p) {
  $r = New-Object Jv.Win+RECT
  [Jv.Win]::GetWindowRect($p.MainWindowHandle, [ref]$r) | Out-Null
  return @{ x = $r.Left; y = $r.Top; w = ($r.Right - $r.Left); h = ($r.Bottom - $r.Top) }
}

function Get-FullRect {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  return @{ x = $b.X; y = $b.Y; w = $b.Width; h = $b.Height }
}

function Capture-Region([int]$x, [int]$y, [int]$w, [int]$h) {
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($x, $y, 0, 0, (New-Object System.Drawing.Size($w, $h)))
  $g.Dispose()
  return $bmp
}

# 캡처가 온통 검은지 — 관리자 권한 HTS·보호된 창이면 이렇게 나온다
function Test-BlackFrame($bmp) {
  if ($bmp.Width -lt 4 -or $bmp.Height -lt 4) { return $true }
  $dark = 0; $n = 0
  for ($yy = 0; $yy -lt $bmp.Height; $yy += [Math]::Max(1, [int]($bmp.Height / 40))) {
    for ($xx = 0; $xx -lt $bmp.Width; $xx += [Math]::Max(1, [int]($bmp.Width / 40))) {
      $c = $bmp.GetPixel($xx, $yy); $n++
      if (($c.R + $c.G + $c.B) -lt 30) { $dark++ }
    }
  }
  return ($n -gt 0 -and ($dark / $n) -gt 0.95)
}

# ══════════ 3. 숫자 읽기(등폭 글자 견본) ══════════
function Get-InkBitmap($bmp) {
  $w = $bmp.Width; $h = $bmp.Height
  $rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
  $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $stride = $data.Stride
  $bytes = New-Object byte[] ($stride * $h)
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
  $bmp.UnlockBits($data)
  $gray = New-Object 'int[,]' $w, $h
  $sum = 0.0
  for ($yy = 0; $yy -lt $h; $yy++) {
    $row = $yy * $stride
    for ($xx = 0; $xx -lt $w; $xx++) {
      $i = $row + $xx * 3
      $v = [int](0.114 * $bytes[$i] + 0.587 * $bytes[$i + 1] + 0.299 * $bytes[$i + 2])
      $gray[$xx, $yy] = $v
      $sum += $v
    }
  }
  return ,@($gray, $w, $h, ($sum / ($w * $h)))
}

function Get-CellValue($ink, [int]$x0, [int]$y0, [int]$w, [int]$h, [int]$digits, $templates) {
  $g = $ink[0]; $mean = $ink[3]
  $thr = $mean - 34
  $top = -1; $bot = -1
  for ($yy = $y0; $yy -lt ($y0 + $h); $yy++) {
    for ($xx = $x0; $xx -lt ($x0 + $w); $xx++) {
      if ($g[$xx, $yy] -lt $thr) { if ($top -lt 0) { $top = $yy }; $bot = $yy; break }
    }
  }
  if ($top -lt 0) { return $null }
  $hh = $bot - $top + 1
  if ($hh -lt 8) { return $null }
  $s = ''
  for ($d = 0; $d -lt $digits; $d++) {
    $cx0 = [int]($x0 + $w * $d / $digits)
    $cx1 = [int]($x0 + $w * ($d + 1) / $digits)
    $best = '?'; $bestD = [double]::MaxValue
    foreach ($t in $templates.PSObject.Properties) {
      $acc = 0.0
      for ($ty = 0; $ty -lt 24; $ty++) {
        for ($tx = 0; $tx -lt 16; $tx++) {
          $sx = [int]($cx0 + ($cx1 - $cx0) * $tx / 16)
          $sy = [int]($top + $hh * $ty / 24)
          $bit = if ($g[$sx, $sy] -lt $thr) { 1 } else { 0 }
          $acc += [Math]::Abs($bit - [int]$t.Value[$ty * 16 + $tx])
        }
      }
      if ($acc -lt $bestD) { $bestD = $acc; $best = $t.Name }
    }
    $s += $best
  }
  return $s
}

function Read-BookHts($bmp, $cfg) {
  $ink = Get-InkBitmap $bmp
  $vals = [ordered]@{}
  foreach ($k in 'ask1','ask2','ask3','bid1','bid2','bid3','askq1','askq2','askq3','bidq1','bidq2','bidq3') {
    $c = $cfg.hts.cells.$k
    if (-not $c) { $vals[$k] = $null; continue }
    $vals[$k] = Get-CellValue $ink ([int]$c.x) ([int]$c.y) ([int]$c.w) ([int]$c.h) ([int]$c.digits) $cfg.hts.templates
  }
  return $vals
}

# 보정·견본이 실제로 채워져 있는가 — 예시값(x=0,y=0, templates 빈 것)은 '준비 안 됨'으로 본다
function Test-Ready($cfg) {
  $cells = $cfg.hts.cells
  if (-not $cells) { return '칸 위치(cells)가 없습니다' }
  $zero = 0
  foreach ($k in 'ask1','ask2','ask3','bid1','bid2','bid3','askq1','askq2','askq3','bidq1','bidq2','bidq3') {
    $c = $cells.$k
    if (-not $c) { return "칸 '$k' 가 없습니다" }
    if ([int]$c.w -le 0 -or [int]$c.h -le 0) { return "칸 '$k' 의 크기(w·h)가 0 입니다" }
  }
  if ([int]$cells.ask1.x -eq 0 -and [int]$cells.ask1.y -eq 0) { $zero++ }
  $tpl = 0
  if ($cfg.hts.templates) { $tpl = @($cfg.hts.templates.PSObject.Properties).Count }
  if ($tpl -lt 10) { return "글자 견본(templates)이 $tpl 개뿐입니다 — 0~9 견본이 필요합니다" }
  if ($zero -gt 0) { return '칸 위치가 아직 예시값(x=0,y=0)입니다' }
  return $null
}

# ══════════ 4. 전송(창구) ══════════
# 창구 계약(2026-12-01): GET {endpoint}?pq=book&k=<키>&kind=pub|raw&sym=SYM&d=<JSON>
#   앱스크립트 웹앱은 POST 에도 302 를 주고, 리다이렉트를 따라가면 POST 가 GET 으로 바뀌어 본문이 사라진다.
#   그래서 GET 한 갈래만 쓴다.
function Send-Quote($cfg, [string]$kind, [string]$sym, $obj) {
  $json = $obj | ConvertTo-Json -Compress -Depth 6
  $q = 'pq=book&k=' + [uri]::EscapeDataString([string]$cfg.key) +
       '&kind=' + $kind + '&sym=' + $sym + '&d=' + [uri]::EscapeDataString($json)
  $url = [string]$cfg.endpoint
  $sep = if ($url.Contains('?')) { '&' } else { '?' }
  $res = Invoke-RestMethod -Uri ($url + $sep + $q) -Method Get -TimeoutSec 12
  return $res
}

# ══════════ 5. 검증·지표 ══════════
function Test-Book($b) {
  if (-not $b) { return '자료 없음' }
  $ask = @($b.ask); $bid = @($b.bid)
  if ($ask.Count -lt 3 -or $bid.Count -lt 3) { return '호가 단계가 3개가 아닙니다' }
  if (-not ($ask[2].p -ge $ask[1].p -and $ask[1].p -ge $ask[0].p)) { return '매도 호가 순서가 뒤집혔습니다' }
  if (-not ($bid[0].p -ge $bid[1].p -and $bid[1].p -ge $bid[2].p)) { return '매수 호가 순서가 뒤집혔습니다' }
  if (-not ($ask[0].p -gt $bid[0].p)) { return '스프레드가 0 이하입니다' }
  foreach ($l in @($ask) + @($bid)) {
    if (-not ($l.sz -ge 1)) { return '잔량이 1주 미만인 칸이 있습니다' }
    if (-not ($l.p -gt 0)) { return '가격이 0 인 칸이 있습니다' }
  }
  return $null
}

function Get-Indicators($b, [string]$at, [bool]$ok = $true) {
  $A = $b.ask[0].sz + $b.ask[1].sz + $b.ask[2].sz
  $B = $b.bid[0].sz + $b.bid[1].sz + $b.bid[2].sz
  $sp = $b.ask[0].p - $b.bid[0].p
  $lv = 0
  if (($A + $B) -gt 0) { $lv = [Math]::Max(0, [Math]::Min(9, [int][Math]::Floor([Math]::Log10($A + $B)) - 2)) }
  return [ordered]@{
    spr_c    = [Math]::Round($sp, 4)
    spr_bp   = [int][Math]::Round($sp / $b.bid[0].p * 10000)
    imb      = [Math]::Round(($B - $A) / ($B + $A) * 100, 1)
    rb12     = [Math]::Round($b.bid[0].sz / ($b.bid[0].sz + $b.bid[1].sz), 2)
    ra12     = [Math]::Round($b.ask[0].sz / ($b.ask[0].sz + $b.ask[1].sz), 2)
    ratio    = [Math]::Round($B / $A, 2)
    depth_lv = $lv
    ok       = $ok
    at       = $at
  }
}

function Now-Iso { return (Get-Date).ToString('yyyy-MM-ddTHH:mm:sszzz') }

# ══════════ 6. 자체 점검 (5분 안에 판정) ══════════
function Invoke-SelfTest {
  Say '' ; Say '=== 자비스 호가 수집기 점검 ===' Cyan
  $fail = @()
  $cfg = $null

  Step '1/5' '설정 파일 읽기'
  try { $cfg = Read-Config; Say ("   창구 {0}" -f $cfg.endpoint) ; Say ("   종목 {0} · 간격 {1}초" -f $cfg.symbol, $IntervalSec) 'DarkGray' }
  catch { Say ("   ✗ {0}" -f $_.Exception.Message) Red; Say '' ; Say '점검을 멈춥니다 — 위 문장을 그대로 자비스에게 보내 주세요.' Red; return }

  Step '2/5' 'HTS 창 찾기'
  $w = Find-HtsWindow $cfg
  if (-not $w.proc) {
    Say ("   – 창 제목에 '{0}' 가 들어간 창이 없어 전체 화면을 대상으로 잡습니다." -f $cfg.hts.windowTitleLike) Yellow
    Say '   지금 열려 있는 창 제목(앞 12개):' DarkGray
    $w.titles | Select-Object -First 12 | ForEach-Object { Say ("     · {0}" -f $_) 'DarkGray' }
    Say '   → HTS 를 화면 한가운데에 두고 다음 단계로 넘어갑니다.' Yellow
  } else {
    Say ("   ✓ {0}" -f $w.proc.MainWindowTitle) Green
  }

  Step '3/5' '화면 캡처'
  $bmp = $null
  $r = if ($w.proc) { Get-WindowRect $w.proc } else { Get-FullRect }
  Say ("   대상 위치 {0},{1} 크기 {2}x{3}" -f $r.x, $r.y, $r.w, $r.h) 'DarkGray'
  $bmp = Capture-Region $r.x $r.y $r.w $r.h
  $out = Join-Path $PSScriptRoot 'selftest.png'
  try { $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png); Say ("   ✓ 캡처 저장: {0}" -f $out) Green }
  catch { Say ("   ✗ 캡처 저장 실패: {0}" -f $_.Exception.Message) Red }
  if (Test-BlackFrame $bmp) {
    Say '   ✗ 캡처가 온통 검습니다 — HTS 가 관리자 권한으로 떠 있으면 이렇게 됩니다.' Red
    Say '   → HTS 를 닫고 관리자 권한 없이 다시 실행한 뒤 점검을 다시 돌려 주세요.' Yellow
    $fail += '캡처가 검게 나옴'
  }

  Step '4/5' '12칸 숫자 읽기'
  $why = if ($cfg) { Test-Ready $cfg } else { '설정 없음' }
  if ($why) {
    Say ("   – 아직 준비 안 됨: {0}" -f $why) Yellow
    Say '   → 이 단계는 보정(칸 위치)과 글자 견본이 있어야 합니다. 지금은 캡처 파일(selftest.png)을' Yellow
    Say '     자비스에게 보내 주세요. 그 그림으로 칸 위치·글자 견본을 만들어 다음 판에 넣습니다.' Yellow
  } elseif ($bmp) {
    $vals = Read-BookHts $bmp $cfg
    Say '   읽은 값(화면과 눈으로 대조):' Cyan
    foreach ($k in $vals.Keys) { Say ("     {0,-6} {1}" -f $k, $vals[$k]) 'DarkGray' }
    $bad = @($vals.Values | Where-Object { $_ -and $_.Contains('?') }).Count
    $got = @($vals.Values | Where-Object { $_ }).Count
    if ($got -lt 12) { Say ("   ✗ 12칸 중 {0}칸만 읽혔습니다" -f $got) Red; $fail += '칸 일부를 못 읽음' }
    elseif ($bad -gt 0) { Say ("   ✗ 글자를 못 알아본 칸이 {0}개 있습니다(?). 견본을 다시 만들어야 합니다" -f $bad) Red; $fail += '글자 인식 실패' }
    else { Say '   ✓ 12칸 모두 읽혔습니다 — 위 숫자가 화면과 같은지 눈으로 확인해 주세요' Green }
  }

  Step '5/5' '창구로 전송 시험'
  try {
    $probe = [ordered]@{ spr_c = 0.01; spr_bp = 60; imb = 0; rb12 = 0.5; ra12 = 0.5; ratio = 1; depth_lv = 1; ok = $false; at = (Now-Iso) }
    $res = Send-Quote $cfg 'pub' 'TEST' $probe
    if ($res.ok) {
      Say '   ✓ 전송 성공 — 창구가 받았습니다(공개 칸, 시험용 종목 TEST)' Green
    } else {
      Say ("   ✗ 창구가 거절했습니다: {0}" -f ($res.why)) Red
      if ($res.why -eq 'key') { Say '     → config.json 의 key 가 창구에 등록된 쓰기키와 다릅니다. 자비스에게 키를 확인해 달라고 하세요.' Yellow }
      $fail += ('전송 거절(' + $res.why + ')')
    }
  } catch {
    Say ("   ✗ 전송 실패: {0}" -f $_.Exception.Message) Red
    Say '     → 인터넷·방화벽·주소(endpoint)를 확인해 주세요. 회사 PC 면 script.google.com 이 막혀 있을 수 있습니다.' Yellow
    $fail += '전송 실패'
  }

  Say ''
  if ($fail.Count -eq 0) {
    Say '판정: 전부 통과 — 이제 수집을 시작해도 됩니다.(자비스-호가수집.bat 더블클릭 → 2번 수집)' Green
  } elseif ($fail.Count -eq 1 -and $fail[0] -like '*준비*') {
    Say '판정: 전송까지 통과 · 인식 보정만 남음' Yellow
  } else {
    Say ('판정: 막힌 곳 — ' + ($fail -join ' / ')) Red
    Say '위 문장을 그대로 자비스에게 보내 주세요.' Yellow
  }
  Say ''
}

# ══════════ 7. 보정 안내 ══════════
function Invoke-Calibrate {
  Say '' ; Say '=== 보정(1회) ===' Cyan
  $cfg = Read-Config
  $w = Find-HtsWindow $cfg
  $r = if ($w.proc) { Get-WindowRect $w.proc } else { Get-FullRect }
  Say ("대상 위치 {0},{1} 크기 {2}x{3}" -f $r.x, $r.y, $r.w, $r.h) 'DarkGray'
  $bmp = Capture-Region $r.x $r.y $r.w $r.h
  $out = Join-Path $PSScriptRoot 'calibrate.png'
  $bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
  Say ("지금 화면을 저장했습니다: {0}" -f $out) Green
  Say '이 그림을 자비스에게 보내면 칸 위치(cells)와 글자 견본(templates)을 만들어 config.json 에 넣어 드립니다.' Yellow
  Say '직접 적으려면: 그림을 그림판으로 열어 매도1 가격 칸의 왼쪽위(x,y)와 크기(w,h)를 읽어' 'DarkGray'
  Say 'config.json 의 hts.cells.ask1 에 적고, 나머지 11칸은 행 간격(px)을 기준으로 채우면 됩니다.' 'DarkGray'
  Say ''
  $p = [System.Windows.Forms.Cursor]::Position
  Say ("지금 마우스 위치(참고): {0},{1} — 창 기준으로는 {2},{3}" -f $p.X, $p.Y, ($p.X - $r.x), ($p.Y - $r.y)) 'DarkGray'
}

# ══════════ 8. 본체 ══════════
if ($SelfTest) { Invoke-SelfTest; return }
if ($Calibrate) { Invoke-Calibrate; return }

$last = $null
$failStreak = 0
try {
  $cfg = Read-Config
  $why = Test-Ready $cfg
  if ($why) {
    Say ("아직 수집할 수 없습니다: {0}" -f $why) Red
    Say '먼저 1) 점검(-SelfTest) 을 돌려 캡처를 자비스에게 보내 주세요.' Yellow
    exit 2
  }
  $sym = [string]$cfg.symbol
  if (-not $sym) { $sym = 'BRAI' }

  Say ("수집 시작 (종목 {0} · {1}초 간격 · {2}). 창을 닫으면 종료됩니다." -f $sym, $IntervalSec, $Source) Cyan
  while ($true) {
    $t0 = [DateTime]::UtcNow
    try {
      if ($Source -eq 'api') { throw 'api 백엔드는 미래에셋 OpenAPI 확인 뒤 연결합니다(-Source hts 로 쓰세요).' }
      $w = Find-HtsWindow $cfg
      $r = if ($w.proc) { Get-WindowRect $w.proc } else { Get-FullRect }
      $bmp = Capture-Region $r.x $r.y $r.w $r.h
      $v = Read-BookHts $bmp $cfg
      $bmp.Dispose()

      $need = 'ask1','ask2','ask3','bid1','bid2','bid3','askq1','askq2','askq3','bidq1','bidq2','bidq3'
      foreach ($k in $need) { if (-not $v[$k] -or $v[$k].Contains('?')) { throw ("{0} 칸을 못 읽었습니다" -f $k) } }

      $book = @{
        ask = @(
          @{ p = [double]$v['ask1'];  sz = [long]$v['askq1'] },
          @{ p = [double]$v['ask2'];  sz = [long]$v['askq2'] },
          @{ p = [double]$v['ask3'];  sz = [long]$v['askq3'] })
        bid = @(
          @{ p = [double]$v['bid1'];  sz = [long]$v['bidq1'] },
          @{ p = [double]$v['bid2'];  sz = [long]$v['bidq2'] },
          @{ p = [double]$v['bid3'];  sz = [long]$v['bidq3'] })
        src = 'hts'; conf = 1.0
      }
      $bad = Test-Book $book
      if ($bad) { throw ("검증 실패: {0}" -f $bad) }

      $at = Now-Iso
      $ind = Get-Indicators $book $at $true
      $raw = [ordered]@{ bid = $book.bid; ask = $book.ask; src = 'hts'; conf = 1.0; at = $at }
      # 공개·원본을 한 번의 요청으로 — 앱스크립트 하루 호출 한도(2만) 안에 들게
      $r1 = Send-Quote $cfg 'both' $sym ([ordered]@{ pub = $ind; raw = $raw })
      if (-not $r1.ok) { throw ("창구 거절: {0} ({1})" -f $r1.why, $r1.part) }

      $last = $book; $failStreak = 0
      Write-Host ("`r{0}  {1}  매도1 {2} / 매수1 {3}   " -f $at.Substring(11, 8), $sym, $book.ask[0].p, $book.bid[0].p) -NoNewline
    } catch {
      $failStreak++
      Say ("`n[{0}] {1}" -f (Get-Date).ToString('HH:mm:ss'), $_.Exception.Message) 'DarkYellow'
      if ($failStreak -ge 3 -and $last) {
        try {
          $ind = Get-Indicators $last (Now-Iso) $false
          [void](Send-Quote $cfg 'pub' $sym $ind)
        } catch {}
      }
      if ($failStreak -eq 10) { Say '10번 연속 실패 — -SelfTest 로 원인을 확인한 뒤 다시 시작해 주세요.' Yellow }
    }
    $spent = ([DateTime]::UtcNow - $t0).TotalMilliseconds
    $wait = [int]($IntervalSec * 1000 - $spent)
    if ($wait -gt 0) { Start-Sleep -Milliseconds $wait }
  }
} catch {
  Say ("`n[오류] {0}" -f $_.Exception.Message) Red
  Say '이 문장을 그대로 자비스에게 보내 주세요.' Yellow
  exit 1
} finally {
  Say "`n수집기를 종료합니다." Cyan
}
