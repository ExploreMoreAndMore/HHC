param(
    [string]$ShortcutName = 'HHC Music - Pitch Practice'
)

$ErrorActionPreference = 'Stop'
$projectRoot = [System.IO.Path]::GetFullPath((Split-Path -Parent $MyInvocation.MyCommand.Path))
$desktopPath = [Environment]::GetFolderPath('Desktop')
$shortcutPath = Join-Path $desktopPath ($ShortcutName + '.lnk')
$targetPath = Join-Path $projectRoot 'start.bat'
$iconPath = Join-Path $projectRoot 'assets\hhc-music.ico'

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $targetPath
$shortcut.WorkingDirectory = $projectRoot
$shortcut.IconLocation = $iconPath + ',0'
$shortcut.Description = 'Launch HHC Music word-by-word pitch practice.'
$shortcut.Save()

Write-Host 'Desktop shortcut created:' -ForegroundColor Cyan
Write-Host $shortcutPath -ForegroundColor Green
