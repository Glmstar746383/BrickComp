# Persistent DPI-aware WinRT OCR worker for TFT 3-augment card scanning
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Runtime.WindowsRuntime

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class WinDpiHelper {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern int GetSystemMetrics(int nIndex);
}
'@
[WinDpiHelper]::SetProcessDPIAware() | Out-Null

$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
$null = [Windows.Globalization.Language, Windows.Foundation, ContentType = WindowsRuntime]

$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq "AsTask" -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq "IAsyncOperation``1"
})[0]

function Await($op, [Type]$type) {
  $task = $asTask.MakeGenericMethod($type).Invoke($null, @($op))
  $task.Wait(-1) | Out-Null
  $task.Result
}

$lang = [Windows.Globalization.Language]::new("en-US")
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
if ($null -eq $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
if ($null -eq $engine) {
  [Console]::Out.WriteLine("ERR no-ocr-engine")
  exit 1
}

[Console]::Out.WriteLine("READY")

while ($true) {
  $cmd = [Console]::In.ReadLine()
  if ($null -eq $cmd) { break }
  if ($cmd.Trim() -eq "QUIT") { break }

  try {
    # Capture TRUE physical screen resolution (handles 125% / 150% Windows DPI scaling)
    $sw = [WinDpiHelper]::GetSystemMetrics(0)
    $sh = [WinDpiHelper]::GetSystemMetrics(1)
    $cxCenter = $sw / 2.0
    $dx = 0.372 * $sh
    $centers = @(($cxCenter - $dx), $cxCenter, ($cxCenter + $dx))
    $ry = [int]($sh * 0.445)
    $rw = [Math]::Max(80, [int]($sh * 0.28))
    $rh = [Math]::Max(40, [int]($sh * 0.11))

    $results = @()
    foreach ($cx in $centers) {
      $rx = [Math]::Max(0, [int]($cx - ($rw / 2.0)))
      if ($rx + $rw -gt $sw) { $rw = $sw - $rx }

      $bmp = New-Object System.Drawing.Bitmap($rw, $rh)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.CopyFromScreen($rx, $ry, 0, 0, (New-Object System.Drawing.Size($rw, $rh)))
      $g.Dispose()

      $scaled = New-Object System.Drawing.Bitmap(($rw * 3), ($rh * 3))
      $g2 = [System.Drawing.Graphics]::FromImage($scaled)
      $g2.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g2.DrawImage($bmp, 0, 0, ($rw * 3), ($rh * 3))
      $g2.Dispose()
      $bmp.Dispose()

      $ms = New-Object System.IO.MemoryStream
      $scaled.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
      $scaled.Dispose()
      $ms.Position = 0

      $ras = [System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream($ms)
      $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($ras)) ([Windows.Graphics.Imaging.BitmapDecoder])
      $sb = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
      $ocrRes = Await ($engine.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
      $ras.Dispose()
      $ms.Dispose()

      $txt = ($ocrRes.Text -replace "\s+", " ").Trim()
      $results += $txt
    }

    $json = ConvertTo-Json -InputObject $results -Compress
    [Console]::Out.WriteLine($json)
  } catch {
    [Console]::Out.WriteLine('["","",""]')
  }
}
