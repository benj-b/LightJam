# Tries the Windows installer for real: over the previous version, in a chosen folder, as an update,
# with a double-click on a .show file, then uninstalled. For a computer of GitHub (windows.yml): it
# installs and removes LightJam, so never run it on a computer where LightJam is used.
param([string]$Setup, [string]$Previous, [string]$Shots)
$ErrorActionPreference = 'Stop'
if (-not $env:GITHUB_ACTIONS) { throw 'Only on a computer of GitHub.' }
New-Item -ItemType Directory -Force $Shots | Out-Null

Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class Win {
  public delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern int GetDlgCtrlID(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, StringBuilder l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int L, T, R, B; }
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  public static IntPtr Dialog(uint pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => {
      uint p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h) && GetDlgItem(h, 1) != IntPtr.Zero) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static IntPtr Child(IntPtr parent, int id) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(parent, (h, l) => {
      if (GetDlgCtrlID(h) == id && IsWindowVisible(h)) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static string Text(IntPtr h) { var s = new StringBuilder(1024); SendMessage(h, 0x0D, (IntPtr)1024, s); return s.ToString(); }
  public static void SetText(IntPtr h, string t) { SendMessage(h, 0x0C, IntPtr.Zero, t); }
  public static void Uncheck(IntPtr h) { SendMessage(h, 0xF1, IntPtr.Zero, (string)null); }
  public static void Click(IntPtr h) { PostMessage(h, 0xF5, IntPtr.Zero, IntPtr.Zero); }
}
'@

function Check([string]$What, [bool]$Ok) {
  if (-not $Ok) { throw "ÉCHEC : $What" }
  Write-Host "ok  $What"
}

function Save-Shot([IntPtr]$Window, [string]$Name) {
  $r = New-Object Win+Rect
  [Win]::GetWindowRect($Window, [ref]$r) | Out-Null
  if ($r.R -le $r.L) { return }
  $image = New-Object Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
  $g = [Drawing.Graphics]::FromImage($image)
  $g.CopyFromScreen($r.L, $r.T, 0, 0, $image.Size)
  $image.Save((Join-Path $Shots "$Name.png"))
}

# Goes through the pages as a user would; returns the folder first offered.
function Install-ByHand([string]$Name, [string]$Folder) {
  $p = Start-Process $Setup -PassThru
  $offered = $null
  $page = 0
  $end = (Get-Date).AddMinutes(6)
  while (-not $p.HasExited) {
    if ((Get-Date) -gt $end) { throw "L'installateur ne finit pas ($Name)" }
    Start-Sleep -Milliseconds 700
    $w = [Win]::Dialog($p.Id)
    if ($w -eq [IntPtr]::Zero) { continue }
    $next = [Win]::GetDlgItem($w, 1)
    if (-not [Win]::IsWindowVisible($next) -or -not [Win]::IsWindowEnabled($next)) { continue }
    [Win]::SetForegroundWindow($w) | Out-Null
    $edit = [Win]::Child($w, 1019)
    if ($edit -ne [IntPtr]::Zero -and $null -eq $offered) {
      $offered = [Win]::Text($edit)
      if ($Folder) { [Win]::SetText($edit, $Folder) }
      Start-Sleep -Milliseconds 300
    }
    # The box « start LightJam » of the last page.
    $run = [Win]::Child($w, 1203)
    if ($run -ne [IntPtr]::Zero) { [Win]::Uncheck($run) }
    $page++
    Save-Shot $w "$Name-$page"
    Write-Host "    page $page : $([Win]::Text($next))"
    [Win]::Click($next)
  }
  Check "$Name : l'installateur finit bien ($($p.ExitCode))" ($p.ExitCode -eq 0)
  return $offered
}

function Get-Installed {
  Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' |
    Where-Object { $_.DisplayName -like 'LightJam*' }
}

$old = Join-Path $env:LOCALAPPDATA 'Programs\lightjam'
$root = 'C:\Essai Morceaux LightJam'
$new = Join-Path $root 'lightjam'
$mine = @((Join-Path $new 'mon morceau.show'), (Join-Path $new 'morceaux\un autre.show'))

# 1. The previous version, which asked nothing.
Start-Process $Previous '/S' -Wait
Check 'version précédente installée' (Test-Path "$old\lightjam.exe")

# 2. The new one over it, in another folder.
$offered = Install-ByHand 'autre-dossier' $root
Check "le dossier d'avant est proposé ($offered)" ($offered -eq $old)
Check 'installé dans son propre dossier, là où on a choisi' (Test-Path "$new\lightjam.exe")
Check "l'ancien dossier est parti" (-not (Test-Path $old))
Check 'une seule installation connue de Windows' (@(Get-Installed).Count -eq 1)

# 3. An update with songs in the folder: same place offered, songs kept.
New-Item -ItemType Directory -Force "$new\morceaux" | Out-Null
$mine | ForEach-Object { Set-Content $_ 'à moi' }
Set-Content "$new\resources\ancien.txt" 'version précédente'
$offered = Install-ByHand 'mise-a-jour' ''
Check "la mise à jour propose le même dossier ($offered)" ($offered -eq $new)
Check 'mise à jour au même endroit' (Test-Path "$new\lightjam.exe")
Check "l'ancienne version a bien été retirée" (-not (Test-Path "$new\resources\ancien.txt"))
$mine | ForEach-Object { Check "gardé : $_" ((Get-Content $_) -eq 'à moi') }

# 4. Double-click on a .show file.
$show = Join-Path $root 'double clic.show'
Set-Content $show 'essai'
Start-Process $show
$found = $null
foreach ($i in 1..60) {
  $found = Get-CimInstance Win32_Process -Filter "Name='lightjam.exe'" |
    Where-Object { $_.CommandLine -like '*double clic.show*' }
  if ($found) { break }
  Start-Sleep -Milliseconds 500
}
Check 'le double-clic sur un .show ouvre LightJam avec ce fichier' ([bool]$found)
Check 'celui du dossier choisi' (@($found)[0].ExecutablePath -eq "$new\lightjam.exe")
Get-Process lightjam -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep 2

# 5. The installed app starts.
$env:LIGHTJAM_APP = "$new\lightjam.exe"
npx playwright test packaged recents
Check "l'appli installée marche" ($LASTEXITCODE -eq 0)

# 6. Uninstalled: the app goes, the songs stay.
$uninstall = (Get-ChildItem $new -Filter 'Uninstall*.exe').FullName
Start-Process $uninstall '/S' -Wait
foreach ($i in 1..60) { if (-not (Get-Installed)) { break }; Start-Sleep 1 }
Check 'désinstallé' (-not (Get-Installed))
$left = @(Get-ChildItem $new -Recurse -File | ForEach-Object FullName)
Check "il ne reste que mes fichiers ($($left -join ', '))" (-not (Compare-Object $left $mine))
