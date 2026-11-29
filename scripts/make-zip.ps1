# Build a zip whose entry names always use forward slashes.
# Windows built-in tools write backslashes ("assets\app.js"), which Netlify and most
# unzip implementations treat as a literal file name - the whole site then 404s.
# Keep this file ASCII-only: PowerShell 5.1 misparses UTF-8 without BOM.
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [Parameter(Mandatory = $true)][string]$Destination
)
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

if (Test-Path $Destination) { Remove-Item $Destination -Force }
$sourceFull = (Resolve-Path $Source).Path.TrimEnd('\')
$zip = [System.IO.Compression.ZipFile]::Open($Destination, 'Create')
try {
  $files = Get-ChildItem -Path $sourceFull -Recurse -File
  foreach ($file in $files) {
    $relative = $file.FullName.Substring($sourceFull.Length + 1).Replace('\', '/')
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $zip, $file.FullName, $relative, [System.IO.Compression.CompressionLevel]::Optimal
    )
  }
} finally {
  $zip.Dispose()
}
$count = (Get-ChildItem -Path $sourceFull -Recurse -File).Count
$sizeMb = [math]::Round((Get-Item $Destination).Length / 1MB, 2)
Write-Output "zip: $Destination ($count files, $sizeMb MB)"
