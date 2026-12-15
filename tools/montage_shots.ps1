param(
  [string]$Queries = "",      # JSON: [{q:"hspin=0", n:"name"}, ...]
  [string]$Out = "montage.png",
  [int]$Cols = 4,
  [int]$CellW = 0,
  [int]$CellH = 0
)
# 用 System.Drawing 把多张 PNG 拼成一张（避免逐张读图的 token 开销）
Add-Type -AssemblyName System.Drawing
$items = $Queries | ConvertFrom-Json
$shots = @()
foreach ($it in $items) {
  $env:HS_DSF = "2"
  if (-not $env:HS_CLIP) { $env:HS_CLIP = "0.30,0.45,0.45,0.45" }
  $res = & node "$PSScriptRoot\hand_shot.cjs" $it.q $it.n 1280 800
  Write-Host $res
  $shots += "E:\游戏开发区\02_塔防原型_浏览器版\验收输出\手部建模\$($it.n)_crop.png"
}
$imgs = $shots | Where-Object { Test-Path $_ } | ForEach-Object { [System.Drawing.Image]::FromFile($_) }
if ($imgs.Count -eq 0) { throw "no images" }
$cw = $CellW; if ($cw -le 0) { $cw = $imgs[0].Width }
$ch = $CellH; if ($ch -le 0) { $ch = $imgs[0].Height }
$rows = [math]::Ceiling($imgs.Count / $Cols)
$bmp = New-Object System.Drawing.Bitmap(($cw * $Cols), ($ch * $rows))
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::FromArgb(16, 20, 25))
$font = New-Object System.Drawing.Font("Consolas", 14)
$brush = [System.Drawing.Brushes]::Aqua
for ($i = 0; $i -lt $imgs.Count; $i++) {
  $x = ($i % $Cols) * $cw; $y = [math]::Floor($i / $Cols) * $ch
  $g.DrawImage($imgs[$i], $x, $y, $cw, $ch)
  $g.DrawString($items[$i].n, $font, $brush, ($x + 8), ($y + 6))
}
$g.Dispose()
$outPath = "E:\游戏开发区\02_塔防原型_浏览器版\验收输出\手部建模\$Out"
$bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Host "MONTAGE $outPath"