#requires -Version 5.1
<#
.SYNOPSIS
  Озвучивает текст русским голосом Windows (SAPI).

.EXAMPLE
  .\say.ps1 "Привет! Я Баарен, собираю мёд."

.EXAMPLE
  Get-Content answer.txt -Raw | .\say.ps1

.EXAMPLE
  .\say.ps1 -Rate -2 -Volume 90 "Медленный и тихий вариант"
#>
param(
  [Parameter(Position = 0)]
  [string]$Text = '',

  # -10 (медленно) … 10 (быстро), 0 — обычный темп
  [ValidateRange(-10, 10)]
  [int]$Rate = 0,

  [ValidateRange(0, 100)]
  [int]$Volume = 100,

  # По умолчанию — установленный русский голос
  [string]$Voice = 'Microsoft Irina Desktop',

  # Не ждать окончания речи (запускает отдельный процесс)
  [switch]$Background
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($Text)) {
  $stdin = [Console]::In.ReadToEnd()
  if (-not [string]::IsNullOrWhiteSpace($stdin)) { $Text = $stdin }
}

if ([string]::IsNullOrWhiteSpace($Text)) {
  Write-Error 'Нет текста для озвучивания. Передайте строку или STDIN.'
  exit 1
}

# Убираем markdown-разметку, чтобы голос не читал звёздочки и решётки
$clean = $Text `
  -replace '(?m)^\s{0,3}#{1,6}\s*', '' `
  -replace '\*\*(.+?)\*\*', '$1' `
  -replace '__(.+?)__', '$1' `
  -replace '`([^`]*)`', '$1' `
  -replace '\[(.+?)\]\([^)]*\)', '$1' `
  -replace '(?m)^\s*[-*•]\s+', '' `
  -replace '(?m)^\s*>\s?', '' `
  -replace '\r?\n+', '. ' `
  -replace '\s{2,}', ' ' `
  -replace '\.\s*\.', '.' `
  -replace '\.\s*(\.\s*)+', '. '

$clean = $clean.Trim()
if (-not $clean) { exit 0 }

function Invoke-Say {
  param([string]$SpeechText)

  Add-Type -AssemblyName System.Speech
  $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer

  $installed = $synth.GetInstalledVoices() | Where-Object { $_.Enabled }
  $ru = $installed | Where-Object { $_.VoiceInfo.Culture.Name -like 'ru-*' } | Select-Object -First 1
  $target = $installed | Where-Object { $_.VoiceInfo.Name -eq $Voice } | Select-Object -First 1
  if (-not $target) { $target = $ru }
  if (-not $target) { $target = $installed | Select-Object -First 1 }

  if ($target) {
    try { $synth.SelectVoice($target.VoiceInfo.Name) } catch { }
  }

  $synth.Rate = $Rate
  $synth.Volume = $Volume

  # SAPI 4-совместимое устройство по умолчанию; при отсутствии — без вывода в файл
  $synth.Speak($SpeechText)
  $synth.Dispose()
}

if ($Background) {
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($clean))
  $script = "Add-Type -AssemblyName System.Speech;" +
            "`$s=New-Object System.Speech.Synthesis.SpeechSynthesizer;" +
            "`$s.SelectVoice('$Voice');" +
            "`$s.Rate=$Rate;`$s.Volume=$Volume;" +
            "`$s.Speak([Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('$encoded')));"
  Start-Process -FilePath 'powershell.exe' `
    -ArgumentList @('-NoProfile', '-WindowStyle', 'Hidden', '-Command', $script) `
    -WindowStyle Hidden | Out-Null
} else {
  Invoke-Say -Value $clean
}
