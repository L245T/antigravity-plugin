[CmdletBinding()]
param(
 [switch]$Launch,
 [switch]$Watch,
 [switch]$Stop,
 [string]$SourceDir='',
 [string]$SourceKind='',
 [string]$AppExe=''
)
$ErrorActionPreference='Stop'
$folder=if($env:AGPA_LEGACY_RUNTIME -eq '1'){'antigravity-project-appearance'}else{'antigravity-plugin'}
$configDir=Join-Path $env:APPDATA $folder
$defaultRuntime=Join-Path $env:LOCALAPPDATA $folder
$record=Join-Path $configDir 'installation.json'
$installation=$null
if(Test-Path -LiteralPath $record){
 try{$installation=Get-Content -LiteralPath $record -Raw -Encoding UTF8|ConvertFrom-Json}catch{$installation=$null}
}

function Resolve-AntigravityExe([string]$Preferred){
 if($Preferred -and (Test-Path -LiteralPath $Preferred)){return (Resolve-Path -LiteralPath $Preferred).Path}
 $candidates=@(
  (Join-Path $env:LOCALAPPDATA 'Programs\Antigravity\Antigravity.exe'),
  (Join-Path $env:ProgramFiles 'Antigravity\Antigravity.exe')
 )
 $found=$candidates|Where-Object {Test-Path -LiteralPath $_}|Select-Object -First 1
 if($found){return (Resolve-Path -LiteralPath $found).Path}
 return $null
}

function Invoke-BootstrapSync([string]$Exe,[string]$BootstrapScript,[string]$Source,[string]$Runtime,[string]$Config,[string]$Kind){
 $bArgs='"'+$BootstrapScript+'" --source "'+$Source+'" --runtime-dir "'+$Runtime+'" --config-dir "'+$Config+'" --app-exe "'+$Exe+'" --source-kind "'+$Kind+'"'
 $bInfo=New-Object System.Diagnostics.ProcessStartInfo
 $bInfo.FileName=$Exe;$bInfo.Arguments=$bArgs
 $bInfo.WorkingDirectory=$Source;$bInfo.UseShellExecute=$false;$bInfo.CreateNoWindow=$true
 $bInfo.EnvironmentVariables['ELECTRON_RUN_AS_NODE']='1'
 $bProc=[System.Diagnostics.Process]::Start($bInfo)
 [void]$bProc.WaitForExit(15000)
}

$scriptRootParent=Split-Path -Parent $PSScriptRoot
if(!$Stop){
 $syncSource=$null
 $syncKind='bundle'
 if($SourceDir -and (Test-Path -LiteralPath (Join-Path $SourceDir 'common\distribution.json'))){
  $syncSource=(Resolve-Path -LiteralPath $SourceDir).Path
  $syncKind=if($SourceKind){$SourceKind}else{'source'}
 }elseif($installation -and $installation.PSObject.Properties['sourceDir'] -and $installation.sourceDir -and (Test-Path -LiteralPath (Join-Path $installation.sourceDir 'common\distribution.json'))){
  $syncSource=$installation.sourceDir
  $syncKind=if($installation.PSObject.Properties['sourceKind'] -and $installation.sourceKind){$installation.sourceKind}else{'source'}
 }elseif(!$installation -and (Test-Path -LiteralPath (Join-Path $scriptRootParent 'common\distribution.json'))){
  $syncSource=$scriptRootParent
  $syncKind=if($SourceKind){$SourceKind}else{'bundle'}
 }
 if($syncSource){
  $bootstrapExe=if($installation -and $installation.appExe -and (Test-Path -LiteralPath $installation.appExe)){$installation.appExe}else{Resolve-AntigravityExe $AppExe}
  $bootstrapScript=Join-Path $syncSource 'windows\bootstrap.cjs'
  if(!(Test-Path -LiteralPath $bootstrapScript)){$bootstrapScript=Join-Path $PSScriptRoot 'bootstrap.cjs'}
  if($bootstrapExe -and (Test-Path -LiteralPath $bootstrapScript)){
   $targetRuntime=if($installation -and $installation.PSObject.Properties['runtimeDir'] -and $installation.runtimeDir){$installation.runtimeDir}else{$defaultRuntime}
   Invoke-BootstrapSync $bootstrapExe $bootstrapScript $syncSource $targetRuntime $configDir $syncKind
   if(Test-Path -LiteralPath $record){
    $installation=Get-Content -LiteralPath $record -Raw -Encoding UTF8|ConvertFrom-Json
   }
  }
 }
}

if(!$installation -or $installation.version -ne 1 -or !(Test-Path -LiteralPath $installation.appExe)){throw 'Run windows\install.ps1 first.'}
$command=if($Stop){'--stop'}elseif($Watch){'--watch'}else{'--launch'}
$runtimeBase=if($installation.PSObject.Properties['runtimeDir'] -and $installation.runtimeDir -and (Test-Path -LiteralPath (Join-Path $installation.runtimeDir 'windows\launcher.cjs'))){$installation.runtimeDir}else{$scriptRootParent}
$script=Join-Path $runtimeBase 'windows\launcher.cjs'
$info=New-Object System.Diagnostics.ProcessStartInfo
$info.FileName=$installation.appExe;$info.Arguments='"'+$script+'" '+$command
$info.WorkingDirectory=(Split-Path -Parent $script);$info.UseShellExecute=$false;$info.CreateNoWindow=$true
$info.EnvironmentVariables['ELECTRON_RUN_AS_NODE']='1'
$process=[System.Diagnostics.Process]::Start($info)
if($Stop){[void]$process.WaitForExit(5000)}
