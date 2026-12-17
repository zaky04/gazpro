Add-Type -AssemblyName System.Drawing

$OutDir = Join-Path $PSScriptRoot '..\public'
$OutDir = [System.IO.Path]::GetFullPath($OutDir)
if (!(Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }

function New-RoundedPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($x, $y, $d, $d, 180, 90)
  $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $path.CloseFigure()
  return $path
}

function New-Icon {
  param(
    [int]$Size,
    [string]$File,
    [bool]$Maskable = $false
  )

  $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.Clear([System.Drawing.Color]::Transparent)

  $scale = $Size / 48.0
  $g.ScaleTransform($scale, $scale)

  # Fond
  $rect = New-Object System.Drawing.RectangleF(0, 0, 48, 48)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $rect,
    [System.Drawing.ColorTranslator]::FromHtml('#12896a'),
    [System.Drawing.ColorTranslator]::FromHtml('#063b30'),
    45.0
  )
  if ($Maskable) {
    $g.FillRectangle($brush, $rect)
  } else {
    $bg = New-RoundedPath 0 0 48 48 14
    $g.FillPath($brush, $bg)
    $bg.Dispose()
  }

  if ($Maskable) {
    $g.TranslateTransform(4.8, 4.8)
    $g.ScaleTransform(0.8, 0.8)
  }

  $light = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#E7F7EF'))
  $body = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#F4FCF8'))
  $flameBrush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#F59E0B'))

  # Bouchon et col
  $cap = New-RoundedPath 22 8.5 8 4 1.6
  $g.FillPath($light, $cap)
  $neck = New-RoundedPath 24 12 4 4 1.2
  $g.FillPath($light, $neck)
  # Corps
  $bodyPath = New-RoundedPath 18.5 16.5 15 23 5
  $g.FillPath($body, $bodyPath)
  # Flamme
  $flame = New-Object System.Drawing.Drawing2D.GraphicsPath
  $flame.StartFigure()
  $flame.AddBezier(26.0, 21.5, 27.1, 23.5, 29.2, 24.8, 29.2, 27.3)
  $flame.AddBezier(29.2, 27.3, 29.2, 29.6, 27.5, 31.4, 25.2, 31.4)
  $flame.AddBezier(25.2, 31.4, 22.9, 31.4, 21.1, 29.6, 21.1, 27.3)
  $flame.AddBezier(21.1, 27.3, 21.1, 25.8, 21.9, 24.5, 23.0, 23.3)
  $flame.AddBezier(23.0, 23.3, 23.2, 24.2, 23.7, 24.8, 24.4, 25.1)
  $flame.AddBezier(24.4, 25.1, 24.5, 23.8, 25.1, 22.6, 26.0, 21.5)
  $flame.CloseFigure()
  $g.FillPath($flameBrush, $flame)

  $target = Join-Path $OutDir $File
  $bmp.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)

  $flame.Dispose()
  $bodyPath.Dispose()
  $neck.Dispose()
  $cap.Dispose()
  $flameBrush.Dispose()
  $body.Dispose()
  $light.Dispose()
  $brush.Dispose()
  $g.Dispose()
  $bmp.Dispose()

  Write-Host "Icone generee : $target"
}

New-Icon -Size 192 -File 'pwa-192x192.png'
New-Icon -Size 512 -File 'pwa-512x512.png'
New-Icon -Size 512 -File 'maskable-512x512.png' -Maskable $true
New-Icon -Size 180 -File 'apple-touch-icon.png'
