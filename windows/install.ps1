[CmdletBinding()]
param([string]$AppExe,[switch]$Launch,[switch]$SourceSync,[switch]$NoDesktopShortcut)
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
if(!$AppExe){
 $candidates=@((Join-Path $env:LOCALAPPDATA 'Programs\Antigravity\Antigravity.exe'),(Join-Path $env:ProgramFiles 'Antigravity\Antigravity.exe'))
 $AppExe=$candidates|Where-Object {Test-Path -LiteralPath $_}|Select-Object -First 1
}
if(!$AppExe -or !(Test-Path -LiteralPath $AppExe)){throw 'Install the official Antigravity App first, or pass -AppExe with its path.'}
$AppExe=(Resolve-Path -LiteralPath $AppExe).Path
if([IO.Path]::GetFileName($AppExe) -ne 'Antigravity.exe'){throw 'Expected the official Antigravity.exe executable.'}
$signature=Get-AuthenticodeSignature -LiteralPath $AppExe
if($signature.Status -notin @('Valid','NotSigned') -or ($signature.Status -eq 'Valid' -and $signature.SignerCertificate.Subject -notmatch 'Google LLC')){throw 'The application signature is invalid or does not identify Google LLC.'}
$bytes=[IO.File]::ReadAllBytes($AppExe);$marker='dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX'
$offset=[Text.Encoding]::ASCII.GetString($bytes).IndexOf($marker,[StringComparison]::Ordinal)+$marker.Length
if($offset -lt $marker.Length -or $bytes[$offset] -ne 1 -or $bytes[$offset+1] -lt 4 -or $bytes[$offset+2] -ne 49){throw 'This build does not provide the supported companion runtime.'}
$nativeIcons=($bytes[$offset+5] -eq 49)
if(!$nativeIcons){throw 'This app build does not expose the supported native icon integration. The executable and its security fuses will remain unchanged.'}
$target=Join-Path $env:LOCALAPPDATA 'antigravity-plugin'
$config=Join-Path $env:APPDATA 'antigravity-plugin'
foreach($directory in @($target,$config)){
 if(Test-Path -LiteralPath $directory){if((Get-Item -LiteralPath $directory).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Integration folders must not be junctions or symbolic links.'}}
 [void](New-Item -ItemType Directory -Force -Path $directory)
}
$manifest=Get-Content -LiteralPath (Join-Path $root 'common\distribution.json') -Raw -Encoding UTF8|ConvertFrom-Json
if($manifest.version -ne 1){throw 'Unsupported distribution manifest.'}
$files=@($manifest.common)+@($manifest.windows)
$destinations=@{}
foreach($file in $files){
 $relative=$file
 foreach($mapping in $manifest.mappings.PSObject.Properties){if($file.StartsWith($mapping.Name)){$relative=$mapping.Value+$file.Substring($mapping.Name.Length);break}}
 if([IO.Path]::IsPathRooted($relative) -or $relative -match '(^|[\\/])\.\.([\\/]|$)' -or $destinations.ContainsKey($relative)){throw 'Invalid deployment target.'}
 $destinations[$relative]=$true
 if([IO.Path]::IsPathRooted($file) -or $file -match '(^|[\\/])\.\.([\\/]|$)' -or !(Test-Path -LiteralPath (Join-Path $root $file) -PathType Leaf)){throw 'Invalid distribution file.'}
}
function Invoke-PluginScript([string]$Script,[string]$Arguments=''){
 $info=New-Object System.Diagnostics.ProcessStartInfo
 $info.FileName=$AppExe;$info.Arguments='"'+$Script+'" '+$Arguments
 $info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.EnvironmentVariables['ELECTRON_RUN_AS_NODE']='1'
 $child=[System.Diagnostics.Process]::Start($info);$child.WaitForExit()
 if($child.ExitCode -ne 0){throw ('Plugin operation failed: '+[IO.Path]::GetFileName($Script)+'. Existing data was retained.')}
}
Invoke-PluginScript (Join-Path $root 'common\migration.cjs') '--prepare'
Invoke-PluginScript (Join-Path $root 'common\prepare-reload.cjs')
$runtimeFile=Join-Path $config 'updates\runtime.json';$previousPid=$null
if(Test-Path -LiteralPath $runtimeFile){try{$previousPid=(Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8|ConvertFrom-Json).pid}catch{}}
# Always stop through source code: moved old launch scripts still contain the old data path.
Invoke-PluginScript (Join-Path $root 'windows\launcher.cjs') '--stop'
if(($previousPid -is [int] -or $previousPid -is [long]) -and $previousPid -gt 0){
 for($attempt=0;$attempt -lt 60;$attempt++){
  if(!(Get-Process -Id $previousPid -ErrorAction SilentlyContinue)){break}
  if($attempt -eq 59){throw 'The previous helper is still stopping. Retry the installer shortly.'}
  Start-Sleep -Milliseconds 100
 }
}
foreach($file in $files){
 $relative=$file
 foreach($mapping in $manifest.mappings.PSObject.Properties){if($file.StartsWith($mapping.Name)){$relative=$mapping.Value+$file.Substring($mapping.Name.Length);break}}
 $destination=Join-Path $target $relative
 [void](New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destination))
 Copy-Item -LiteralPath (Join-Path $root $file) -Destination $destination -Force
}
$installRecord=@{version=1;appExe=$AppExe;nativeIconsSupported=$nativeIcons;runtimeDir=$target}
if($SourceSync){$installRecord['sourceDir']=$root;$installRecord['sourceKind']='source'}
[IO.File]::WriteAllText((Join-Path $config 'installation.json'),($installRecord|ConvertTo-Json),(New-Object Text.UTF8Encoding($false)))
$bootstrapArgs='--source "'+$root+'" --runtime-dir "'+$target+'" --config-dir "'+$config+'" --app-exe "'+$AppExe+'" --source-kind "source"'
if($SourceSync){$bootstrapArgs=$bootstrapArgs+' --record-source'}
Invoke-PluginScript (Join-Path $target 'windows\bootstrap.cjs') $bootstrapArgs
Invoke-PluginScript (Join-Path $target 'common\plugin-update-cli.cjs') ('receipt "'+$target+'"')
$psExe=Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$start=Join-Path $target 'windows\start.ps1'
$legacyStart=Join-Path $target 'start-windows.ps1'
$run='"'+$psExe+'" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$start+'" -Watch'
$runKey='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run';$valueName='AntigravityLocalCustomizations'
$previous=(Get-ItemProperty -LiteralPath $runKey -Name $valueName -ErrorAction SilentlyContinue).$valueName
$legacyRun='"'+$psExe+'" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$legacyStart+'" -Watch'
$oldTarget=Join-Path $env:LOCALAPPDATA 'antigravity-project-appearance'
$oldStart=Join-Path $oldTarget 'windows\start.ps1';$oldLegacyStart=Join-Path $oldTarget 'start-windows.ps1'
$oldRun='"'+$psExe+'" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$oldStart+'" -Watch'
$oldLegacyRun='"'+$psExe+'" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$oldLegacyStart+'" -Watch'
if($previous -and $previous -notin @($run,$legacyRun,$oldRun,$oldLegacyRun)){throw 'An unrelated helper startup entry already exists.'}
[void](New-Item -Path $runKey -Force);[void](New-ItemProperty -LiteralPath $runKey -Name $valueName -Value $run -PropertyType String -Force)
$shell=New-Object -ComObject WScript.Shell
$expectedLaunch='-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$start+'" -Launch'
$legacyLaunch='-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$legacyStart+'" -Launch'
$oldLaunch='-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$oldStart+'" -Launch'
$oldLegacyLaunch='-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$oldLegacyStart+'" -Launch'
$shortcutTargets=@((Join-Path ([Environment]::GetFolderPath('Programs')) 'Antigravity (customized).lnk'))
$desktopShortcutCreated=$false
if(!$NoDesktopShortcut){
 $desktopDir=[Environment]::GetFolderPath('Desktop')
 if($desktopDir -and (Test-Path -LiteralPath $desktopDir)){
  $shortcutTargets+=(Join-Path $desktopDir 'Antigravity (customized).lnk')
  $desktopShortcutCreated=$true
 }
}
foreach($shortcut in $shortcutTargets){
 $link=$shell.CreateShortcut($shortcut)
 if((Test-Path -LiteralPath $shortcut) -and ($link.Description -ne 'AGPA local customization launcher' -or $link.TargetPath -ne $psExe -or $link.Arguments -notin @($expectedLaunch,$legacyLaunch,$oldLaunch,$oldLegacyLaunch))){throw ('An unrelated customized launcher already exists: '+$shortcut)}
 $link.TargetPath=$psExe;$link.Arguments=$expectedLaunch
 $link.WorkingDirectory=$target;$link.WindowStyle=7;$link.IconLocation=$AppExe;$link.Description='AGPA local customization launcher';$link.Save()
}
$auto=Join-Path $target 'windows\autostart.ps1'
if((& $auto -Action Read|ConvertFrom-Json).enabled){& $auto -Action Enable|Out-Null}
& $start -Watch
Invoke-PluginScript (Join-Path $target 'common\prepare-reload.cjs') '--restore'
Invoke-PluginScript (Join-Path $target 'common\migration.cjs') '--finish'
if($Launch){& $start -Launch}
if($desktopShortcutCreated){Write-Output 'Installed for the current user. Open Antigravity (customized) from Start or Desktop.'}else{Write-Output 'Installed for the current user. Open Antigravity (customized) from Start.'}

# SIG # Begin signature block
# MIJSAAYJKoZIhvcNAQcCoIJR8TCCUe0CAQExDzANBglghkgBZQMEAgEFADB5Bgor
# BgEEAYI3AgEEoGswaTA0BgorBgEEAYI3AgEeMCYCAwEAAAQQH8w7YFlLCE63JNLG
# KX7zUQIBAAIBAAIBAAIBAAIBADAxMA0GCWCGSAFlAwQCAQUABCAI0zXTCxyaJmm3
# wwz2DYZ1KvK+/tOruU/OBjiSzwQ0LKCCDRowggZZMIIEQaADAgECAhAmp1OvIs8m
# F1R0juxlNSF8MA0GCSqGSIb3DQEBCwUAMFYxCzAJBgNVBAYTAlBMMSEwHwYDVQQK
# ExhBc3NlY28gRGF0YSBTeXN0ZW1zIFMuQS4xJDAiBgNVBAMTG0NlcnR1bSBDb2Rl
# IFNpZ25pbmcgMjAyMSBDQTAeFw0yNjEyMTkwNDMxMTRaFw0yNzEyMTkwNDMxMTNa
# MH8xCzAJBgNVBAYTAkNOMREwDwYDVQQIDAhTaGFuZ2hhaTERMA8GA1UEBwwIU2hh
# bmdoYWkxHjAcBgNVBAoMFU9wZW4gU291cmNlIERldmVsb3BlcjEqMCgGA1UEAwwh
# T3BlbiBTb3VyY2UgRGV2ZWxvcGVyIFNPTkdMSU4gTElVMIIBojANBgkqhkiG9w0B
# AQEFAAOCAY8AMIIBigKCAYEAi9tZ4ufznIPZOQvGhDQaOKGpP0BaIM8JeWn+zno6
# weXyR6QkijxFbEM9xaceKLKgcqhGXAJz4vBCzBt7zKJsLkWIV8SKZfbACMxhSNK2
# iZsxyE2Er/RScS+kL1AflwcIp9ouyp6vMJrthG6U7eDxp9jf3DQpBvPos5xVtKHv
# eouBVmawe9Vcn1CmMt9L9VE0RzDnS4m+oCT+ziSewxxGYfoKJ1cCmECBTr33++sl
# nyHRo4yFv36fJwwSHEcrGVEIDe5w7i88DHDc24P8GQIgb3olwfRaud2QSF1gbi04
# SGwMcodTKlyc4ryh45mcfr2uQyM+Bd1sA86diBttyBNIDFaaoEVLywRHZ7jhshhU
# TILPkwgchV7PmE3hKIUlJqwrZYjqXHOgRggAlOJ06bpeFwBz75WHuefuBjUN19M7
# SaIWAKjbX0NW12j1r7FOXPrHjberD9KMufAWzMkXqDy/HySQKCcM3BvkvQzZun9F
# H+ec4ohsTpG4/+twOpJTGMFhAgMBAAGjggF4MIIBdDAMBgNVHRMBAf8EAjAAMD0G
# A1UdHwQ2MDQwMqAwoC6GLGh0dHA6Ly9jY3NjYTIwMjEuY3JsLmNlcnR1bS5wbC9j
# Y3NjYTIwMjEuY3JsMHMGCCsGAQUFBwEBBGcwZTAsBggrBgEFBQcwAYYgaHR0cDov
# L2Njc2NhMjAyMS5vY3NwLWNlcnR1bS5jb20wNQYIKwYBBQUHMAKGKWh0dHA6Ly9y
# ZXBvc2l0b3J5LmNlcnR1bS5wbC9jY3NjYTIwMjEuY2VyMB8GA1UdIwQYMBaAFN10
# XUwA23ufoHTKsW73PMAywHDNMB0GA1UdDgQWBBQ2cgy6vkf4BL+nY281o2BIRL6F
# kTBLBgNVHSAERDBCMAgGBmeBDAEEATA2BgsqhGgBhvZ3AgUBBDAnMCUGCCsGAQUF
# BwIBFhlodHRwczovL3d3dy5jZXJ0dW0ucGwvQ1BTMBMGA1UdJQQMMAoGCCsGAQUF
# BwMDMA4GA1UdDwEB/wQEAwIHgDANBgkqhkiG9w0BAQsFAAOCAgEANeZpyKOu9lHl
# wks5XnH7Vmd0WF4zvxSmupV/M+h+U0M2ei4Z45my8MvUWmAObUx+YRmcZmnx11LA
# bt6hezT3U4yFGzFj0ZuGQEP7/AdkIofor2inYBbkRbCHApYzk6qhtZuO4yR2XY9s
# sVJPibsmtQ2ulLqj7CokvNGsATLJYKuHw5uVGXHqwpFhdJlYZ+XfBfE15r9XDcwV
# 3vIUqePLF0/G3noxW1PEvynlKh8sqxgyahBlHil9kbSsyMVBtsvJA1vDl0u6NJ1a
# KTjr43UwmvvV8SCHyS3JdCdd8W6athUxA/ecwg+rGg+GftkyxSoIRHamO/WXNWxo
# mZLS1VP7js3oczB2APcBO0MBbp/6wRF1Tfr1/8r5GcjT4VAZLkPWohbkW7ht2djK
# zc8+D89kLrOx87uSplZ91I5zwqCEe76ajCQs3DENBrbOWrQJ7LI6SyDq9Ctlqv4K
# q5bqKBPg6wvnWv4sM5TLmHRhNNzpbhVf05f0KlPVwFuxnm4geU7AOuIqsuCcsQFY
# YHGnV77ZeWltDnVA9qoUCHG1wGaZQ5fq+BofuUeCUvCHbiGoYXXhfV4/bo/fnfJw
# VZA6XdnOz83kwIPMh7jcNlqTsqzh/dNkMBn14gLezkfoMltmzTez443EZkLWwDoK
# UAETwCV+7gYzV1/YBvwwV0XJ7c0DmQgwgga5MIIEoaADAgECAhEAmaOACiZVO2Wr
# 3G6EprPqOTANBgkqhkiG9w0BAQwFADCBgDELMAkGA1UEBhMCUEwxIjAgBgNVBAoT
# GVVuaXpldG8gVGVjaG5vbG9naWVzIFMuQS4xJzAlBgNVBAsTHkNlcnR1bSBDZXJ0
# aWZpY2F0aW9uIEF1dGhvcml0eTEkMCIGA1UEAxMbQ2VydHVtIFRydXN0ZWQgTmV0
# d29yayBDQSAyMB4XDTIxMDUxOTA1MzIxOFoXDTM2MDUxODA1MzIxOFowVjELMAkG
# A1UEBhMCUEwxITAfBgNVBAoTGEFzc2VjbyBEYXRhIFN5c3RlbXMgUy5BLjEkMCIG
# A1UEAxMbQ2VydHVtIENvZGUgU2lnbmluZyAyMDIxIENBMIICIjANBgkqhkiG9w0B
# AQEFAAOCAg8AMIICCgKCAgEAnSPPBDAjO8FGLOczcz5jXXp1ur5cTbq96y34vuTm
# flN4mSAfgLKTvggv24/rWiVGzGxT9YEASVMw1Aj8ewTS4IndU8s7VS5+djSoMcbv
# IKck6+hI1shsylP4JyLvmxwLHtSworV9wmjhNd627h27a8RdrT1PH9ud0IF+njvM
# k2xqbNTIPsnWtw3E7DmDoUmDQiYi/ucJ42fcHqBkbbxYDB7SYOouu9Tj1yHIohzu
# C8KNqfcYf7Z4/iZgkBJ+UFNDcc6zokZ2uJIxWgPWXMEmhu1gMXgv8aGUsRdaCtVD
# 2bSlbfsq7BiqljjaCun+RJgTgFRCtsuAEw0pG9+FA+yQN9n/kZtMLK+Wo837Q4QO
# ZgYqVWQ4x6cM7/G0yswg1ElLlJj6NYKLw9EcBXE7TF3HybZtYvj9lDV2nT8mFSkc
# SkAExzd4prHwYjUXTeZIlVXqj+eaYqoMTpMrfh5MCAOIG5knN4Q/JHuurfTI5XDY
# O962WZayx7ACFf5ydJpoEowSP07YaBiQ8nXpDkNrUA9g7qf/rCkKbWpQ5boufUnq
# 1UiYPIAHlezf4muJqxqIns/kqld6JVX8cixbd6PzkDpwZo4SlADaCi2JSplKShBS
# ND36E/ENVv8urPS0yOnpG4tIoBGxVCARPCg1BnyMJ4rBJAcOSnAWd18Jx5n858JS
# qPECAwEAAaOCAVUwggFRMA8GA1UdEwEB/wQFMAMBAf8wHQYDVR0OBBYEFN10XUwA
# 23ufoHTKsW73PMAywHDNMB8GA1UdIwQYMBaAFLahVDkCw6A/joq8+tT4HKbROg79
# MA4GA1UdDwEB/wQEAwIBBjATBgNVHSUEDDAKBggrBgEFBQcDAzAwBgNVHR8EKTAn
# MCWgI6Ahhh9odHRwOi8vY3JsLmNlcnR1bS5wbC9jdG5jYTIuY3JsMGwGCCsGAQUF
# BwEBBGAwXjAoBggrBgEFBQcwAYYcaHR0cDovL3N1YmNhLm9jc3AtY2VydHVtLmNv
# bTAyBggrBgEFBQcwAoYmaHR0cDovL3JlcG9zaXRvcnkuY2VydHVtLnBsL2N0bmNh
# Mi5jZXIwOQYDVR0gBDIwMDAuBgRVHSAAMCYwJAYIKwYBBQUHAgEWGGh0dHA6Ly93
# d3cuY2VydHVtLnBsL0NQUzANBgkqhkiG9w0BAQwFAAOCAgEAdYhYD+WPUCiaU58Q
# 7EP89DttyZqGYn2XRDhJkL6P+/T0IPZyxfxiXumYlARMgwRzLRUStJl490L94C9L
# GF3vjzzH8Jq3iR74BRlkO18J3zIdmCKQa5LyZ48IfICJTZVJeChDUyuQy6rGDxLU
# UAsO0eqeLNhLVsgw6/zOfImNlARKn1FP7o0fTbj8ipNGxHBIutiRsWrhWM2f8pXd
# d3x2mbJCKKtl2s42g9KUJHEIiLni9ByoqIUul4GblLQigO0ugh7bWRLDm0CdY9rN
# LqyA3ahe8WlxVWkxyrQLjH8ItI17RdySaYayX3PhRSC4Am1/7mATwZWwSD+B7eMc
# ZNhpn8zJ+6MTyE6YoEBSRVrs0zFFIHUR08Wk0ikSf+lIe5Iv6RY3/bFAEloMU+vU
# BfSouCReZwSLo8WdrDlPXtR0gicDnytO7eZ5827NS2x7gCBibESYkOh1/w1tVxTp
# V2Na3PR7nxYVlPu1JPoRZCbH86gc96UTvuWiOruWmyOEMLOGGniR+x+zPF/2DaGg
# K2W1eEJfo2qyrBNPvF7wuAyQfiFXLwvWHamoYtPZo0LHuH8X3n9C+xN4YaNjt2yw
# zOr+tKyEVAotnyU9vyEVOaIYMk3IeBrmFnn0gbKeTTyYeEEUz/Qwt4HOUBCrW602
# NCmvO1nm+/80nLy5r0AZvCQxaQ4xgkQ8MIJEOAIBATBqMFYxCzAJBgNVBAYTAlBM
# MSEwHwYDVQQKExhBc3NlY28gRGF0YSBTeXN0ZW1zIFMuQS4xJDAiBgNVBAMTG0Nl
# cnR1bSBDb2RlIFNpZ25pbmcgMjAyMSBDQQIQJqdTryLPJhdUdI7sZTUhfDANBglg
# hkgBZQMEAgEFAKCCAQAwGQYJKoZIhvcNAQkDMQwGCisGAQQBgjcCAQQwHAYKKwYB
# BAGCNwIBCzEOMAwGCisGAQQBgjcCARUwLwYJKoZIhvcNAQkEMSIEIFWUZZZq2JB1
# EcBz+S7DZ//ReTK0+NudCjjuP6Hk8M1WMIGTBgorBgEEAYI3AgEMMYGEMIGBoFCA
# TgBBAG4AdABpAGcAcgBhAHYAaQB0AHkAIAAoAEMAdQBzAHQAbwBtAGkAegBlAGQA
# KQAgAFcAaQBuAGQAbwB3AHMAIABTAGMAcgBpAHAAdKEtgCtodHRwczovL2dpdGh1
# Yi5jb20vTDI0NVQvYW50aWdyYXZpdHktcGx1Z2luMA0GCSqGSIb3DQEBAQUABIIB
# gD/SjVp0o75fYQKphJZPAoL2xCyz+cKQEfaxIT7y5C6Br9HdR7JADYh2k4ybo99+
# pXuoF5LCz+G1Uxs7Z6PxH9x/TavFU/A9IWRZm/mhLP0kY9UfLR5gw078yHoDNFxS
# FXc4HpvZG/pSwQiE7mbz57OPdyVviQq2FoDVoCZQQTKgy+jzuiS6rBW+e+KHb4ce
# qoTfqxqDWnaPljm6CwtS2qwDlSWIAKKvbfCBa4eI7RUyp6/lp3TbTMgarmAcIdOK
# ry7oxj8JxT/+XHGiNGekrUW67sLus4BqaXH7AyXAEVlGFlZY0UERFi0jdn5MnsTf
# Uwf3k+8dzHAcpLDyhDhFeSnVX2Gfu/1gMx1d6V8B4N2aIPnTmOJy6u6s4zsSFCbV
# CH16ndjA2YA3eGeZUy6udaUv1QxLpRC3jN7FMdT/zbBAZVl/glRG5SzVH/eVThfU
# fk/YWoG0S0nI2Wo04dip9/742/QpU43yilCM32BQ6aXCdmP6iIwuZLhPThDhlS6m
# uqGCQR8wghgPBgorBgEEAYI3AwMBMYIX/zCCF/sGCSqGSIb3DQEHAqCCF+wwghfo
# AgEDMQ0wCwYJYIZIAWUDBAICMIHMBgsqhkiG9w0BCRABBKCBvASBuTCBtgIBAQYL
# KoRoAYb2dwIFAQswLzALBglghkgBZQMEAgEEIDvaZIMmN9h9t3Rl9XgTMWiRpO9Y
# HewQdph5q/mhK6eUAgcKqHx5+i6KGA8yMDI2MTIxOTExMjU1MlowAwIBAaBUpFIw
# UDELMAkGA1UEBhMCUEwxITAfBgNVBAoMGEFzc2VjbyBEYXRhIFN5c3RlbXMgUy5B
# LjEeMBwGA1UEAwwVQ2VydHVtIFRpbWVzdGFtcCAyMDI2oIITEDCCBoIwggRqoAMC
# AQICECjwd8EcNr3+X3QyR3AnLgMwDQYJKoZIhvcNAQEMBQAwVjELMAkGA1UEBhMC
# UEwxITAfBgNVBAoTGEFzc2VjbyBEYXRhIFN5c3RlbXMgUy5BLjEkMCIGA1UEAxMb
# Q2VydHVtIFRpbWVzdGFtcGluZyAyMDIxIENBMB4XDTI2MDMxMTA3MzQ1NFoXDTM2
# MDIyNzA3MzQ1NFowUDELMAkGA1UEBhMCUEwxITAfBgNVBAoMGEFzc2VjbyBEYXRh
# IFN5c3RlbXMgUy5BLjEeMBwGA1UEAwwVQ2VydHVtIFRpbWVzdGFtcCAyMDI2MIIC
# IjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAuL3N8HD7EjXaGLYX241AE05J
# ORMiLXd+6HcOJbJsjnf3ZsF8nDq07vMOztSo/+t6NV/jEVNTdc04+y44WQ/lI8Wy
# dbCfdUkv42E2Gy66O9ixC1pCe82jXCTjqt5ODCzUvw4UR0prGDKpPjM5DHzWYvA1
# lKpc1T1Gtv2gAlYkXgzJ3P4LV5u7QPT6+Aze2oBDxNTbTd+qAoI+oh0eWhoWof17
# JH7y2embLaGec3n1k62ay4d5HB/mJM6GWF/R3+qqq4s5IgY+AZUvUePlcFSjHY4T
# u1BGv6X/HE1svo67AE7gBrYRu7FiDftyle/mLb+VMvg0BIH925/1bh+MDdGj4Y/5
# sLnifY5iIzcKrzP3Z6PHwXkdY7Z7j/vl4L3kH20zD96rvXT0YPJbb7a63kGfSjwx
# clMRGTLKy1ZupydSSiYD3up+IMLC+la44x19M6Sxd71L7EPE4loJuLJOK+A+6XFx
# P619BNFcGvlTC0+9z4g2dp84SKXNUcDXW2/6kdzKWvLEFzTxxSKF/+22qRlLRubH
# dXFBrLy6iFpOnT/8QID29gZbnVIp0kwmFe8rIh0EvLxZg1yFO3zJEhO/0B3GD0mo
# a6OH5Oc/VtbdpCMW2USXtLOA14jw5UD8IkBZZS5FPcC71Og6kfL9+WuuSeE3iF4T
# Dv/ogsy/gdKyPRhnii0CAwEAAaOCAVAwggFMMHUGCCsGAQUFBwEBBGkwZzA7Bggr
# BgEFBQcwAoYvaHR0cDovL3N1YmNhLnJlcG9zaXRvcnkuY2VydHVtLnBsL2N0c2Nh
# MjAyMS5jZXIwKAYIKwYBBQUHMAGGHGh0dHA6Ly9zdWJjYS5vY3NwLWNlcnR1bS5j
# b20wHwYDVR0jBBgwFoAUvlQCL79AbHNDzqwJJU6eQ0Qa7uAwDAYDVR0TAQH/BAIw
# ADA5BgNVHR8EMjAwMC6gLKAqhihodHRwOi8vc3ViY2EuY3JsLmNlcnR1bS5wbC9j
# dHNjYTIwMjEuY3JsMBYGA1UdJQEB/wQMMAoGCCsGAQUFBwMIMA4GA1UdDwEB/wQE
# AwIHgDAiBgNVHSAEGzAZMAgGBmeBDAEEAjANBgsqhGgBhvZ3AgUBCzAdBgNVHQ4E
# FgQUIzlqKKuaEqekp/If+UWav43+ggMwDQYJKoZIhvcNAQEMBQADggIBAGb+k5us
# C95OpgU8JK2HE1XAEdNbhN+4FBjYoYJ0yUfoAuNU9h/ZcBE0YxNdJxHQlDb9zYvE
# umgceFHDEV/d33fcOEVLXrmtiPqI9JAqbjWtz0AylMKMx2ZqLVor2jzvSk7NPMtG
# FYVUjGb7lB/63hXnPXi0+hSwBZ19EoPVnO/N97kAeUT2vE5lwZE6JQvGzcR1/tkn
# xFkjSPMP2O6PagRfZdLsFUq40IrVbSHWaNqm/TbzKqjxS1mHn/UhvjxjKnzwENhK
# GHk9IZRS5Lm1hdV9x24g8F7c901NhFh1PlU3GTAuCMzMhyv/pIfZ96MUkOOcLGO9
# cu5qsSsmD8h0j6Fd0YgENU4a/XOuQXiS2hC8VkinkMgBiHQbDJSFzzuqqflRphOP
# b6LKIENI2HtoYKuS4CeqDtCHt+uFf5CEwZ4n1Kkumcbvqo3zmEvKO9hHqBFiItOP
# wbh/GOpXjTT9u4/DSsGj3IlnKr/xwZ0I4s85h/2ql59Nytkp472mD5QkfHxQAFtp
# OqLNHGbyxRITJxxwIIWEiK3cAj/fAa5I4AN6IDrvo1xDv52w/Thi/O903ulNk3KD
# rvZakEMl2DR4i0eXjKia814g5aHWqzhCo5bpMjw5yyLi5INMuivEtQOcFPApDPOn
# F3VhRy0SBGHfZHQn0WQWR4Su4lT3hGWMWvW4MIIGuTCCBKGgAwIBAgIRAOf/acc7
# Nc5LkSbYdHxopYcwDQYJKoZIhvcNAQEMBQAwgYAxCzAJBgNVBAYTAlBMMSIwIAYD
# VQQKExlVbml6ZXRvIFRlY2hub2xvZ2llcyBTLkEuMScwJQYDVQQLEx5DZXJ0dW0g
# Q2VydGlmaWNhdGlvbiBBdXRob3JpdHkxJDAiBgNVBAMTG0NlcnR1bSBUcnVzdGVk
# IE5ldHdvcmsgQ0EgMjAeFw0yMTA1MTkwNTMyMDdaFw0zNjA1MTgwNTMyMDdaMFYx
# CzAJBgNVBAYTAlBMMSEwHwYDVQQKExhBc3NlY28gRGF0YSBTeXN0ZW1zIFMuQS4x
# JDAiBgNVBAMTG0NlcnR1bSBUaW1lc3RhbXBpbmcgMjAyMSBDQTCCAiIwDQYJKoZI
# hvcNAQEBBQADggIPADCCAgoCggIBAOkSHwQ17bldesWmlUG+imV/TnfRbSV102aO
# 2/hhKH9/t4NAoVoipzu0ePujH67y8iwlmWuhqRR4xLeLdPxolEL55CzgUXQaq+Qz
# r5Zk7ySbNl/GZloFiYwuzwWS2AVgLPLCZd5DV8QTF+V57Y6lsdWTrrl5dEeMfsxh
# kjM2eOXabwfLy6UH2ZHzAv9bS/SmMo1PobSx+vHWST7c4aiwVRvvJY2dWRYpTipL
# Eu/XqQnqhUngFJtnjExqTokt4HyzOsr2/AYOm8YOcoJQxgvc26+LAfXHiBkbQkBd
# TfHak4DP3UlYolICZHL+XSzSXlsRgqiWD4MypWGU4A13xiHmaRBZowS8FET+QAbM
# iqBaHDM3Y6wohW07yZ/mw9ZKu/KmVIAEBhrXesxifPB+DTyeWNkeCGq4IlgJr/Ec
# r1px6/1QPtj66yvXl3uauzPPGEXUk6vUym6nZyE1IGXI45uGVI7XqvCt99WuD9LN
# op9Kd1LmzBGGvxucOo0lj1M3IRi8FimAX3krunSDguC5HgD75nWcUgdZVjm/R81V
# maDPEP25Wj+C1reicY5CPckLGBjHQqsJe7jJz1CJXBMUtZs10cVKMEK3n/xD2ku5
# GFWhx0K6eFwe50xLUIZD9GfT7s/5/MyBZ1Ep8Q6H+GMuudDwF0mJitk3G8g6EzZp
# rfMQMc3DAgMBAAGjggFVMIIBUTAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQWBBS+
# VAIvv0Bsc0POrAklTp5DRBru4DAfBgNVHSMEGDAWgBS2oVQ5AsOgP46KvPrU+Bym
# 0ToO/TAOBgNVHQ8BAf8EBAMCAQYwEwYDVR0lBAwwCgYIKwYBBQUHAwgwMAYDVR0f
# BCkwJzAloCOgIYYfaHR0cDovL2NybC5jZXJ0dW0ucGwvY3RuY2EyLmNybDBsBggr
# BgEFBQcBAQRgMF4wKAYIKwYBBQUHMAGGHGh0dHA6Ly9zdWJjYS5vY3NwLWNlcnR1
# bS5jb20wMgYIKwYBBQUHMAKGJmh0dHA6Ly9yZXBvc2l0b3J5LmNlcnR1bS5wbC9j
# dG5jYTIuY2VyMDkGA1UdIAQyMDAwLgYEVR0gADAmMCQGCCsGAQUFBwIBFhhodHRw
# Oi8vd3d3LmNlcnR1bS5wbC9DUFMwDQYJKoZIhvcNAQEMBQADggIBALiTWXfJTBX9
# lAcIoKd6oCzwQZOfARQkt0OmiQ390yEqMrStHmpfycggfPGlBHdMDDYhHDVTGyvY
# +WIbdsIWpJ1BNRt9pOrpXe8HMR5sOu71AWOqUqfEIXaHWOEs0UWmVs8mJb4lKclO
# HV8oSoR0p3GCX2tVO+XF8Qnt7E6fbkwZt3/AY/C5KYzFElU7TCeqBLuSagmM0X3O
# p56EVIMM/xlWRaDgRna0hLQze5mYHJGv7UuTCOO3wC1bzeZWdlPJOw5v4U1/Aljs
# NLgWZaGRFuBwdF62t6hOKs86v+jPIMqFPwxNJN/ou22DqzpP+7TyYNbDocrThlEN
# 9D2xvvtBXyYqA7jhYY/fW9edUqhZUmkUGM++Mvz9lyT/nBdfaKqM5otK0U5H8hCS
# L4SGfjOVyBWbbZlUIE8X6XycDBRRKEK0q5JTsaZksoKabFAyRKJYgtObwS1UPoDG
# cmGirwSeGMQTJSh+WR5EXZaEWJVA6ZZPBlGvjgjFYaQ0kLq1OitbmuXZmX7Z70ks
# 9h/elK0A8wOg8oiNVd3o1bb59ms1QF4OjZ45rkWfsGuz8ctB9/leCuKzkx5Rt1WA
# OsXy7E7pws+9k+jrePrZKw2DnmlNaT19QgX2I+hFtvhC6uOhj/CgjVEA4q1i1OJz
# poAmre7zdEg+kZcFIkrDHgokA5mcIMK1MIIFyTCCBLGgAwIBAgIQG7WPJSrfIwBJ
# KMmuPX7tJzANBgkqhkiG9w0BAQwFADB+MQswCQYDVQQGEwJQTDEiMCAGA1UEChMZ
# VW5pemV0byBUZWNobm9sb2dpZXMgUy5BLjEnMCUGA1UECxMeQ2VydHVtIENlcnRp
# ZmljYXRpb24gQXV0aG9yaXR5MSIwIAYDVQQDExlDZXJ0dW0gVHJ1c3RlZCBOZXR3
# b3JrIENBMB4XDTIxMDUzMTA2NDMwNloXDTI5MDkxNzA2NDMwNlowgYAxCzAJBgNV
# BAYTAlBMMSIwIAYDVQQKExlVbml6ZXRvIFRlY2hub2xvZ2llcyBTLkEuMScwJQYD
# VQQLEx5DZXJ0dW0gQ2VydGlmaWNhdGlvbiBBdXRob3JpdHkxJDAiBgNVBAMTG0Nl
# cnR1bSBUcnVzdGVkIE5ldHdvcmsgQ0EgMjCCAiIwDQYJKoZIhvcNAQEBBQADggIP
# ADCCAgoCggIBAL35ePjm1YAMZJ2GG5ZkZz8iOh51AX3v+1xnjMnMXGupkea5QuUg
# S5vam3u5mV3Zm4BL14RAKyfT6Lowuz4JGqdJle8rQCTCl8en7psl76gKAJeFWqqd
# 3CnJ4jUH63BNStbBs1a4oUE4m9H7MX+P4F/hsT8PjhZJYNcGjRj5qiYQqyrT0NFn
# jRtGvkcw1S5y0cVj2udjeUR+S2MkiYYuND8pTFKLKqfA4pEoibnAW/kd2ecnrf+a
# ApfBxlCSmwIsvam5NFkKv4RK/9/+s5/r2Z7gmCPspmt3FirbzK07HKSH3EZzXhli
# aEVX5JCCQrtC1vBh4MGjPWajXfQY7ojJjRdFKZkydQIx7ikmyGsC5rViRX83FVoj
# aInUPt5OJ7DwQAy8TRfLTaKzHtAGWt32k89XdZn1+oYaZ3izv5b+NNy951JW5bPl
# dXvXQZEF3F1p45UNQ7n8g5Y5lXtsgFpPE3LG130pekS6UqQq1UFGCSD+IqC2WzCN
# vIkM1ddw+IdS/drvrFEuB7NO/tAJ2nDvmPpW5m3btVdL3OUsJRXIni54TvjanJ6G
# LMpX8xrlyJKLGoKWesO8UBJp2A5aRos66yb6I8m2sIG+QgCk+Nb+MC7H0kb25Y51
# /fLMudCHW8wGEGC7gzW3XmfeR+yZSPGkoRX+rYxijjlVTzkWubFjnf+3AgMBAAGj
# ggE+MIIBOjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQWBBS2oVQ5AsOgP46KvPrU
# +Bym0ToO/TAfBgNVHSMEGDAWgBQIds3LB/8k9sXN7buQvOKEN0Z19zAOBgNVHQ8B
# Af8EBAMCAQYwLwYDVR0fBCgwJjAkoCKgIIYeaHR0cDovL2NybC5jZXJ0dW0ucGwv
# Y3RuY2EuY3JsMGsGCCsGAQUFBwEBBF8wXTAoBggrBgEFBQcwAYYcaHR0cDovL3N1
# YmNhLm9jc3AtY2VydHVtLmNvbTAxBggrBgEFBQcwAoYlaHR0cDovL3JlcG9zaXRv
# cnkuY2VydHVtLnBsL2N0bmNhLmNlcjA5BgNVHSAEMjAwMC4GBFUdIAAwJjAkBggr
# BgEFBQcCARYYaHR0cDovL3d3dy5jZXJ0dW0ucGwvQ1BTMA0GCSqGSIb3DQEBDAUA
# A4IBAQBRwqFYFiIQi/yGMdTCMtNc+EuiL2o+TfirCB7t1ej65wgN7LfGHg6ydQV6
# sQv613RqAAYfpM6q8mt92BHAEQjUDk1hxTqo+rHh45jq4mP9QfWTfQ28XZI7kZpl
# utBfTL5MjWgDEBbV8dAEioUz+TfnWy4maUI8us281HrpTZ3a50P7Y1KAhQTEJZVV
# 8H6nnwHFWyj44M6GcKYnOzn7OC6YU2UidS3X9t0iIpGW691o7T+jGZfTOyWI7DYS
# Pal+zgKNBZqSpyduRbKcYoY3DaQzjteoTtBKF0NMxfGnbNIeWGwUUX6KVKH27595
# el2BmhaQD+G78UoA+fndvu2q7M4KMYID7zCCA+sCAQEwajBWMQswCQYDVQQGEwJQ
# TDEhMB8GA1UEChMYQXNzZWNvIERhdGEgU3lzdGVtcyBTLkEuMSQwIgYDVQQDExtD
# ZXJ0dW0gVGltZXN0YW1waW5nIDIwMjEgQ0ECECjwd8EcNr3+X3QyR3AnLgMwDQYJ
# YIZIAWUDBAICBQCgggFWMBoGCSqGSIb3DQEJAzENBgsqhkiG9w0BCRABBDAcBgkq
# hkiG9w0BCQUxDxcNMjYxMjE5MTEyNTUyWjA3BgsqhkiG9w0BCRACLzEoMCYwJDAi
# BCCFvpDhCtJDjXzJKLavSLCasggXfOz4sBJsWNORBSXEPDA/BgkqhkiG9w0BCQQx
# MgQw96K6Er6LWLyWY98RzpLlEVvrWW9gHVTFc+HDpkKu/gVoO0Ns5sjWXA7EnTPt
# WnveMIGfBgsqhkiG9w0BCRACDDGBjzCBjDCBiTCBhgQUVxRoQQyoWvNCTvkWSlE2
# EPTTjZgwbjBapFgwVjELMAkGA1UEBhMCUEwxITAfBgNVBAoTGEFzc2VjbyBEYXRh
# IFN5c3RlbXMgUy5BLjEkMCIGA1UEAxMbQ2VydHVtIFRpbWVzdGFtcGluZyAyMDIx
# IENBAhAo8HfBHDa9/l90MkdwJy4DMA0GCSqGSIb3DQEBAQUABIICAJGh+XHLCfCS
# quEUlmlLhlNgytR1bcSnhoGvcJmx8QO5+MjUUSYlM2I6OxR8LHMI8Xduq8lMkESn
# G2SINky2wsGPWhal33zVlYHj3KxV13Kqvx6oY7fm9Xjl1liQ87FLRL2fhvq+9//E
# s6icU0d92dtEl9Schn68qavOO2pjjYHVXntSp0kK/t7oAA7AJJSxhCm0mrVEsjgt
# 4+7gW0QvXKx8XrcZo4D9pW5IMvfLjpRpfI+MoeW24OUSr6Le8OTyQ5QXwcLczLCZ
# dZ2rBwhoacsWD8QaPP7LRZEFeBqCCm2f6GNPdVyutu8ZvjjN7KQRt1SP2Z1Er8Jy
# mZhw8qTXIFEivvJdUmcl7b0ymxUza6HRd/v53UmlD+AexcGhclAryat3P7/t+6uz
# /bGqCWYHlMtmHAPlWcJyMyatiMWoh0rRl1cSC+U1SN9f54/rTrmgzx2uHvoHEgpz
# UbMs2x5K8g9l4MhKXWEC5YzjXGpRvwVliUcXYgrgWTvv4clG3h5i659E4iMBNoyY
# N4giABcYbbbgGZYAbiyYSVCMr2Mm8f8yX4JEd6GATc/hgbk1bIGBiEohuIvNSwAa
# vU9fXgU7vE0qVcjHvQIaMK1bWtY6mIpJIemMep5YW8i5IIOnMaATEIH0L0G5rDPY
# d5hR+flo4W5+QKoz6RwhAybtPaVSPPIEMIIpCAYKKwYBBAGCNwIEATGCKPgwgij0
# BgkqhkiG9w0BBwKggijlMIIo4QIBATEPMA0GCWCGSAFlAwQCAQUAMHkGCisGAQQB
# gjcCAQSgazBpMDQGCisGAQQBgjcCAR4wJgIDAQAABBAfzDtgWUsITrck0sYpfvNR
# AgEAAgEAAgEAAgEAAgEAMDEwDQYJYIZIAWUDBAIBBQAEIAjTNdMLHJomabfDDPYN
# hnUq8r7+06u5T84GOJLPBDQsoIINGjCCBlkwggRBoAMCAQICECanU68izyYXVHSO
# 7GU1IXwwDQYJKoZIhvcNAQELBQAwVjELMAkGA1UEBhMCUEwxITAfBgNVBAoTGEFz
# c2VjbyBEYXRhIFN5c3RlbXMgUy5BLjEkMCIGA1UEAxMbQ2VydHVtIENvZGUgU2ln
# bmluZyAyMDIxIENBMB4XDTI2MTIxOTA0MzExNFoXDTI3MTIxOTA0MzExM1owfzEL
# MAkGA1UEBhMCQ04xETAPBgNVBAgMCFNoYW5naGFpMREwDwYDVQQHDAhTaGFuZ2hh
# aTEeMBwGA1UECgwVT3BlbiBTb3VyY2UgRGV2ZWxvcGVyMSowKAYDVQQDDCFPcGVu
# IFNvdXJjZSBEZXZlbG9wZXIgU09OR0xJTiBMSVUwggGiMA0GCSqGSIb3DQEBAQUA
# A4IBjwAwggGKAoIBgQCL21ni5/Ocg9k5C8aENBo4oak/QFogzwl5af7OejrB5fJH
# pCSKPEVsQz3Fpx4osqByqEZcAnPi8ELMG3vMomwuRYhXxIpl9sAIzGFI0raJmzHI
# TYSv9FJxL6QvUB+XBwin2i7Knq8wmu2EbpTt4PGn2N/cNCkG8+iznFW0oe96i4FW
# ZrB71VyfUKYy30v1UTRHMOdLib6gJP7OJJ7DHEZh+gonVwKYQIFOvff76yWfIdGj
# jIW/fp8nDBIcRysZUQgN7nDuLzwMcNzbg/wZAiBveiXB9Fq53ZBIXWBuLThIbAxy
# h1MqXJzivKHjmZx+va5DIz4F3WwDzp2IG23IE0gMVpqgRUvLBEdnuOGyGFRMgs+T
# CByFXs+YTeEohSUmrCtliOpcc6BGCACU4nTpul4XAHPvlYe55+4GNQ3X0ztJohYA
# qNtfQ1bXaPWvsU5c+seNt6sP0oy58BbMyReoPL8fJJAoJwzcG+S9DNm6f0Uf55zi
# iGxOkbj/63A6klMYwWECAwEAAaOCAXgwggF0MAwGA1UdEwEB/wQCMAAwPQYDVR0f
# BDYwNDAyoDCgLoYsaHR0cDovL2Njc2NhMjAyMS5jcmwuY2VydHVtLnBsL2Njc2Nh
# MjAyMS5jcmwwcwYIKwYBBQUHAQEEZzBlMCwGCCsGAQUFBzABhiBodHRwOi8vY2Nz
# Y2EyMDIxLm9jc3AtY2VydHVtLmNvbTA1BggrBgEFBQcwAoYpaHR0cDovL3JlcG9z
# aXRvcnkuY2VydHVtLnBsL2Njc2NhMjAyMS5jZXIwHwYDVR0jBBgwFoAU3XRdTADb
# e5+gdMqxbvc8wDLAcM0wHQYDVR0OBBYEFDZyDLq+R/gEv6djbzWjYEhEvoWRMEsG
# A1UdIAREMEIwCAYGZ4EMAQQBMDYGCyqEaAGG9ncCBQEEMCcwJQYIKwYBBQUHAgEW
# GWh0dHBzOi8vd3d3LmNlcnR1bS5wbC9DUFMwEwYDVR0lBAwwCgYIKwYBBQUHAwMw
# DgYDVR0PAQH/BAQDAgeAMA0GCSqGSIb3DQEBCwUAA4ICAQA15mnIo672UeXCSzle
# cftWZ3RYXjO/FKa6lX8z6H5TQzZ6LhnjmbLwy9RaYA5tTH5hGZxmafHXUsBu3qF7
# NPdTjIUbMWPRm4ZAQ/v8B2Qih+ivaKdgFuRFsIcCljOTqqG1m47jJHZdj2yxUk+J
# uya1Da6UuqPsKiS80awBMslgq4fDm5UZcerCkWF0mVhn5d8F8TXmv1cNzBXe8hSp
# 48sXT8beejFbU8S/KeUqHyyrGDJqEGUeKX2RtKzIxUG2y8kDW8OXS7o0nVopOOvj
# dTCa+9XxIIfJLcl0J13xbpq2FTED95zCD6saD4Z+2TLFKghEdqY79Zc1bGiZktLV
# U/uOzehzMHYA9wE7QwFun/rBEXVN+vX/yvkZyNPhUBkuQ9aiFuRbuG3Z2MrNzz4P
# z2Qus7Hzu5KmVn3UjnPCoIR7vpqMJCzcMQ0Gts5atAnssjpLIOr0K2Wq/gqrluoo
# E+DrC+da/iwzlMuYdGE03OluFV/Tl/QqU9XAW7GebiB5TsA64iqy4JyxAVhgcadX
# vtl5aW0OdUD2qhQIcbXAZplDl+r4Gh+5R4JS8IduIahhdeF9Xj9uj9+d8nBVkDpd
# 2c7PzeTAg8yHuNw2WpOyrOH902QwGfXiAt7OR+gyW2bNN7PjjcRmQtbAOgpQARPA
# JX7uBjNXX9gG/DBXRcntzQOZCDCCBrkwggShoAMCAQICEQCZo4AKJlU7ZavcboSm
# s+o5MA0GCSqGSIb3DQEBDAUAMIGAMQswCQYDVQQGEwJQTDEiMCAGA1UEChMZVW5p
# emV0byBUZWNobm9sb2dpZXMgUy5BLjEnMCUGA1UECxMeQ2VydHVtIENlcnRpZmlj
# YXRpb24gQXV0aG9yaXR5MSQwIgYDVQQDExtDZXJ0dW0gVHJ1c3RlZCBOZXR3b3Jr
# IENBIDIwHhcNMjEwNTE5MDUzMjE4WhcNMzYwNTE4MDUzMjE4WjBWMQswCQYDVQQG
# EwJQTDEhMB8GA1UEChMYQXNzZWNvIERhdGEgU3lzdGVtcyBTLkEuMSQwIgYDVQQD
# ExtDZXJ0dW0gQ29kZSBTaWduaW5nIDIwMjEgQ0EwggIiMA0GCSqGSIb3DQEBAQUA
# A4ICDwAwggIKAoICAQCdI88EMCM7wUYs5zNzPmNdenW6vlxNur3rLfi+5OZ+U3iZ
# IB+AspO+CC/bj+taJUbMbFP1gQBJUzDUCPx7BNLgid1TyztVLn52NKgxxu8gpyTr
# 6EjWyGzKU/gnIu+bHAse1LCitX3CaOE13rbuHbtrxF2tPU8f253QgX6eO8yTbGps
# 1Mg+yda3DcTsOYOhSYNCJiL+5wnjZ9weoGRtvFgMHtJg6i671OPXIciiHO4Lwo2p
# 9xh/tnj+JmCQEn5QU0NxzrOiRna4kjFaA9ZcwSaG7WAxeC/xoZSxF1oK1UPZtKVt
# +yrsGKqWONoK6f5EmBOAVEK2y4ATDSkb34UD7JA32f+Rm0wsr5ajzftDhA5mBipV
# ZDjHpwzv8bTKzCDUSUuUmPo1govD0RwFcTtMXcfJtm1i+P2UNXadPyYVKRxKQATH
# N3imsfBiNRdN5kiVVeqP55piqgxOkyt+HkwIA4gbmSc3hD8ke66t9MjlcNg73rZZ
# lrLHsAIV/nJ0mmgSjBI/TthoGJDydekOQ2tQD2Dup/+sKQptalDlui59SerVSJg8
# gAeV7N/ia4mrGoiez+SqV3olVfxyLFt3o/OQOnBmjhKUANoKLYlKmUpKEFI0PfoT
# 8Q1W/y6s9LTI6ekbi0igEbFUIBE8KDUGfIwnisEkBw5KcBZ3XwnHmfznwlKo8QID
# AQABo4IBVTCCAVEwDwYDVR0TAQH/BAUwAwEB/zAdBgNVHQ4EFgQU3XRdTADbe5+g
# dMqxbvc8wDLAcM0wHwYDVR0jBBgwFoAUtqFUOQLDoD+Oirz61PgcptE6Dv0wDgYD
# VR0PAQH/BAQDAgEGMBMGA1UdJQQMMAoGCCsGAQUFBwMDMDAGA1UdHwQpMCcwJaAj
# oCGGH2h0dHA6Ly9jcmwuY2VydHVtLnBsL2N0bmNhMi5jcmwwbAYIKwYBBQUHAQEE
# YDBeMCgGCCsGAQUFBzABhhxodHRwOi8vc3ViY2Eub2NzcC1jZXJ0dW0uY29tMDIG
# CCsGAQUFBzAChiZodHRwOi8vcmVwb3NpdG9yeS5jZXJ0dW0ucGwvY3RuY2EyLmNl
# cjA5BgNVHSAEMjAwMC4GBFUdIAAwJjAkBggrBgEFBQcCARYYaHR0cDovL3d3dy5j
# ZXJ0dW0ucGwvQ1BTMA0GCSqGSIb3DQEBDAUAA4ICAQB1iFgP5Y9QKJpTnxDsQ/z0
# O23JmoZifZdEOEmQvo/79PQg9nLF/GJe6ZiUBEyDBHMtFRK0mXj3Qv3gL0sYXe+P
# PMfwmreJHvgFGWQ7XwnfMh2YIpBrkvJnjwh8gIlNlUl4KENTK5DLqsYPEtRQCw7R
# 6p4s2EtWyDDr/M58iY2UBEqfUU/ujR9NuPyKk0bEcEi62JGxauFYzZ/yld13fHaZ
# skIoq2XazjaD0pQkcQiIueL0HKiohS6XgZuUtCKA7S6CHttZEsObQJ1j2s0urIDd
# qF7xaXFVaTHKtAuMfwi0jXtF3JJphrJfc+FFILgCbX/uYBPBlbBIP4Ht4xxk2Gmf
# zMn7oxPITpigQFJFWuzTMUUgdRHTxaTSKRJ/6Uh7ki/pFjf9sUASWgxT69QF9Ki4
# JF5nBIujxZ2sOU9e1HSCJwOfK07t5nnzbs1LbHuAIGJsRJiQ6HX/DW1XFOlXY1rc
# 9HufFhWU+7Uk+hFkJsfzqBz3pRO+5aI6u5abI4Qws4YaeJH7H7M8X/YNoaArZbV4
# Ql+jarKsE0+8XvC4DJB+IVcvC9Ydqahi09mjQse4fxfef0L7E3hho2O3bLDM6v60
# rIRUCi2fJT2/IRU5ohgyTch4GuYWefSBsp5NPJh4QRTP9DC3gc5QEKtbrTY0Ka87
# Web7/zScvLmvQBm8JDFpDjGCGzAwghssAgEBMGowVjELMAkGA1UEBhMCUEwxITAf
# BgNVBAoTGEFzc2VjbyBEYXRhIFN5c3RlbXMgUy5BLjEkMCIGA1UEAxMbQ2VydHVt
# IENvZGUgU2lnbmluZyAyMDIxIENBAhAmp1OvIs8mF1R0juxlNSF8MA0GCWCGSAFl
# AwQCAQUAoIIBADAZBgkqhkiG9w0BCQMxDAYKKwYBBAGCNwIBBDAcBgorBgEEAYI3
# AgELMQ4wDAYKKwYBBAGCNwIBFTAvBgkqhkiG9w0BCQQxIgQgVZRllmrYkHURwHP5
# LsNn/9F5MrT4250KOO4/oeTwzVYwgZMGCisGAQQBgjcCAQwxgYQwgYGgUIBOAEEA
# bgB0AGkAZwByAGEAdgBpAHQAeQAgACgAQwB1AHMAdABvAG0AaQB6AGUAZAApACAA
# VwBpAG4AZABvAHcAcwAgAFMAYwByAGkAcAB0oS2AK2h0dHBzOi8vZ2l0aHViLmNv
# bS9MMjQ1VC9hbnRpZ3Jhdml0eS1wbHVnaW4wDQYJKoZIhvcNAQEBBQAEggGAP9KN
# WnSjvl9hAqmElk8CgvbELLP5wpAR9rEhPvLkLoGv0d1HskANiHaTjJuj336le6gX
# ksLP4bVTGztno/Ef3H9Nq8VT8D0hZFmb+aEs/SRj1R8tHmDDTvzIegM0XFIVdzge
# m9kb+lLBCITuZvPns493JW+JCrYWgNWgJlBBMqDL6PO6JLqsFb574odvhx6qhN+r
# GoNado+WOboLC1LarAOVJYgAoq9t8IFrh4jtFTKnr+WndNtMyBquYBwh04qvLujG
# PwnFP/5ccaI0Z6StRbruwu6zgGppcfsDJcARWUYWVljRQREWLSN2fkyexN9TB/eT
# 7x3McByksPKEOEV5KdVfYZ+7/WAzHV3pXwHg3Zog+dOY4nLq7qzjOxIUJtUIfXqd
# 2MDZgDd4Z5lTLq51pS/VDEulELeM3sUx1P/NsEBlWX+CVEblLNUf95VOF9R+T9ha
# gbRLScjZajTh2Kn3/vjb9ClTjfKKUIzfYFDppcJ2Y/qIjC5kuE9OEOGVLqa6oYIY
# EzCCGA8GCisGAQQBgjcDAwExghf/MIIX+wYJKoZIhvcNAQcCoIIX7DCCF+gCAQMx
# DTALBglghkgBZQMEAgIwgcwGCyqGSIb3DQEJEAEEoIG8BIG5MIG2AgEBBgsqhGgB
# hvZ3AgUBCzAvMAsGCWCGSAFlAwQCAQQgO9pkgyY32H23dGX1eBMxaJGk71gd7BB2
# mHmr+aErp5QCBwqofHniFa0YDzIwMjYxMjE5MTY1MzU5WjADAgEBoFSkUjBQMQsw
# CQYDVQQGEwJQTDEhMB8GA1UECgwYQXNzZWNvIERhdGEgU3lzdGVtcyBTLkEuMR4w
# HAYDVQQDDBVDZXJ0dW0gVGltZXN0YW1wIDIwMjagghMQMIIGgjCCBGqgAwIBAgIQ
# KPB3wRw2vf5fdDJHcCcuAzANBgkqhkiG9w0BAQwFADBWMQswCQYDVQQGEwJQTDEh
# MB8GA1UEChMYQXNzZWNvIERhdGEgU3lzdGVtcyBTLkEuMSQwIgYDVQQDExtDZXJ0
# dW0gVGltZXN0YW1waW5nIDIwMjEgQ0EwHhcNMjYwMzExMDczNDU0WhcNMzYwMjI3
# MDczNDU0WjBQMQswCQYDVQQGEwJQTDEhMB8GA1UECgwYQXNzZWNvIERhdGEgU3lz
# dGVtcyBTLkEuMR4wHAYDVQQDDBVDZXJ0dW0gVGltZXN0YW1wIDIwMjYwggIiMA0G
# CSqGSIb3DQEBAQUAA4ICDwAwggIKAoICAQC4vc3wcPsSNdoYthfbjUATTkk5EyIt
# d37odw4lsmyOd/dmwXycOrTu8w7O1Kj/63o1X+MRU1N1zTj7LjhZD+UjxbJ1sJ91
# SS/jYTYbLro72LELWkJ7zaNcJOOq3k4MLNS/DhRHSmsYMqk+MzkMfNZi8DWUqlzV
# PUa2/aACViReDMnc/gtXm7tA9Pr4DN7agEPE1NtN36oCgj6iHR5aGhah/XskfvLZ
# 6ZstoZ5zefWTrZrLh3kcH+YkzoZYX9Hf6qqrizkiBj4BlS9R4+VwVKMdjhO7UEa/
# pf8cTWy+jrsATuAGthG7sWIN+3KV7+Ytv5Uy+DQEgf3bn/VuH4wN0aPhj/mwueJ9
# jmIjNwqvM/dno8fBeR1jtnuP++XgveQfbTMP3qu9dPRg8ltvtrreQZ9KPDFyUxEZ
# MsrLVm6nJ1JKJgPe6n4gwsL6VrjjHX0zpLF3vUvsQ8TiWgm4sk4r4D7pcXE/rX0E
# 0Vwa+VMLT73PiDZ2nzhIpc1RwNdbb/qR3Mpa8sQXNPHFIoX/7bapGUtG5sd1cUGs
# vLqIWk6dP/xAgPb2BludUinSTCYV7ysiHQS8vFmDXIU7fMkSE7/QHcYPSahro4fk
# 5z9W1t2kIxbZRJe0s4DXiPDlQPwiQFllLkU9wLvU6DqR8v35a65J4TeIXhMO/+iC
# zL+B0rI9GGeKLQIDAQABo4IBUDCCAUwwdQYIKwYBBQUHAQEEaTBnMDsGCCsGAQUF
# BzAChi9odHRwOi8vc3ViY2EucmVwb3NpdG9yeS5jZXJ0dW0ucGwvY3RzY2EyMDIx
# LmNlcjAoBggrBgEFBQcwAYYcaHR0cDovL3N1YmNhLm9jc3AtY2VydHVtLmNvbTAf
# BgNVHSMEGDAWgBS+VAIvv0Bsc0POrAklTp5DRBru4DAMBgNVHRMBAf8EAjAAMDkG
# A1UdHwQyMDAwLqAsoCqGKGh0dHA6Ly9zdWJjYS5jcmwuY2VydHVtLnBsL2N0c2Nh
# MjAyMS5jcmwwFgYDVR0lAQH/BAwwCgYIKwYBBQUHAwgwDgYDVR0PAQH/BAQDAgeA
# MCIGA1UdIAQbMBkwCAYGZ4EMAQQCMA0GCyqEaAGG9ncCBQELMB0GA1UdDgQWBBQj
# OWooq5oSp6Sn8h/5RZq/jf6CAzANBgkqhkiG9w0BAQwFAAOCAgEAZv6Tm6wL3k6m
# BTwkrYcTVcAR01uE37gUGNihgnTJR+gC41T2H9lwETRjE10nEdCUNv3Ni8S6aBx4
# UcMRX93fd9w4RUteua2I+oj0kCpuNa3PQDKUwozHZmotWivaPO9KTs08y0YVhVSM
# ZvuUH/reFec9eLT6FLAFnX0Sg9Wc7833uQB5RPa8TmXBkTolC8bNxHX+2SfEWSNI
# 8w/Y7o9qBF9l0uwVSrjQitVtIdZo2qb9NvMqqPFLWYef9SG+PGMqfPAQ2EoYeT0h
# lFLkubWF1X3HbiDwXtz3TU2EWHU+VTcZMC4IzMyHK/+kh9n3oxSQ45wsY71y7mqx
# KyYPyHSPoV3RiAQ1Thr9c65BeJLaELxWSKeQyAGIdBsMlIXPO6qp+VGmE49vosog
# Q0jYe2hgq5LgJ6oO0Ie364V/kITBnifUqS6Zxu+qjfOYS8o72EeoEWIi04/BuH8Y
# 6leNNP27j8NKwaPciWcqv/HBnQjizzmH/aqXn03K2SnjvaYPlCR8fFAAW2k6os0c
# ZvLFEhMnHHAghYSIrdwCP98BrkjgA3ogOu+jXEO/nbD9OGL873Te6U2TcoOu9lqQ
# QyXYNHiLR5eMqJrzXiDlodarOEKjlukyPDnLIuLkg0y6K8S1A5wU8CkM86cXdWFH
# LRIEYd9kdCfRZBZHhK7iVPeEZYxa9bgwgga5MIIEoaADAgECAhEA5/9pxzs1zkuR
# Jth0fGilhzANBgkqhkiG9w0BAQwFADCBgDELMAkGA1UEBhMCUEwxIjAgBgNVBAoT
# GVVuaXpldG8gVGVjaG5vbG9naWVzIFMuQS4xJzAlBgNVBAsTHkNlcnR1bSBDZXJ0
# aWZpY2F0aW9uIEF1dGhvcml0eTEkMCIGA1UEAxMbQ2VydHVtIFRydXN0ZWQgTmV0
# d29yayBDQSAyMB4XDTIxMDUxOTA1MzIwN1oXDTM2MDUxODA1MzIwN1owVjELMAkG
# A1UEBhMCUEwxITAfBgNVBAoTGEFzc2VjbyBEYXRhIFN5c3RlbXMgUy5BLjEkMCIG
# A1UEAxMbQ2VydHVtIFRpbWVzdGFtcGluZyAyMDIxIENBMIICIjANBgkqhkiG9w0B
# AQEFAAOCAg8AMIICCgKCAgEA6RIfBDXtuV16xaaVQb6KZX9Od9FtJXXTZo7b+GEo
# f3+3g0ChWiKnO7R4+6MfrvLyLCWZa6GpFHjEt4t0/GiUQvnkLOBRdBqr5DOvlmTv
# JJs2X8ZmWgWJjC7PBZLYBWAs8sJl3kNXxBMX5XntjqWx1ZOuuXl0R4x+zGGSMzZ4
# 5dpvB8vLpQfZkfMC/1tL9KYyjU+htLH68dZJPtzhqLBVG+8ljZ1ZFilOKksS79ep
# CeqFSeAUm2eMTGpOiS3gfLM6yvb8Bg6bxg5yglDGC9zbr4sB9ceIGRtCQF1N8dqT
# gM/dSViiUgJkcv5dLNJeWxGCqJYPgzKlYZTgDXfGIeZpEFmjBLwURP5ABsyKoFoc
# MzdjrCiFbTvJn+bD1kq78qZUgAQGGtd6zGJ88H4NPJ5Y2R4IargiWAmv8RyvWnHr
# /VA+2PrrK9eXe5q7M88YRdSTq9TKbqdnITUgZcjjm4ZUjteq8K331a4P0s2in0p3
# UubMEYa/G5w6jSWPUzchGLwWKYBfeSu6dIOC4LkeAPvmdZxSB1lWOb9HzVWZoM8Q
# /blaP4LWt6JxjkI9yQsYGMdCqwl7uMnPUIlcExS1mzXRxUowQref/EPaS7kYVaHH
# Qrp4XB7nTEtQhkP0Z9Puz/n8zIFnUSnxDof4Yy650PAXSYmK2TcbyDoTNmmt8xAx
# zcMCAwEAAaOCAVUwggFRMA8GA1UdEwEB/wQFMAMBAf8wHQYDVR0OBBYEFL5UAi+/
# QGxzQ86sCSVOnkNEGu7gMB8GA1UdIwQYMBaAFLahVDkCw6A/joq8+tT4HKbROg79
# MA4GA1UdDwEB/wQEAwIBBjATBgNVHSUEDDAKBggrBgEFBQcDCDAwBgNVHR8EKTAn
# MCWgI6Ahhh9odHRwOi8vY3JsLmNlcnR1bS5wbC9jdG5jYTIuY3JsMGwGCCsGAQUF
# BwEBBGAwXjAoBggrBgEFBQcwAYYcaHR0cDovL3N1YmNhLm9jc3AtY2VydHVtLmNv
# bTAyBggrBgEFBQcwAoYmaHR0cDovL3JlcG9zaXRvcnkuY2VydHVtLnBsL2N0bmNh
# Mi5jZXIwOQYDVR0gBDIwMDAuBgRVHSAAMCYwJAYIKwYBBQUHAgEWGGh0dHA6Ly93
# d3cuY2VydHVtLnBsL0NQUzANBgkqhkiG9w0BAQwFAAOCAgEAuJNZd8lMFf2UBwig
# p3qgLPBBk58BFCS3Q6aJDf3TISoytK0eal/JyCB88aUEd0wMNiEcNVMbK9j5Yht2
# whaknUE1G32k6uld7wcxHmw67vUBY6pSp8QhdodY4SzRRaZWzyYlviUpyU4dXyhK
# hHSncYJfa1U75cXxCe3sTp9uTBm3f8Bj8LkpjMUSVTtMJ6oEu5JqCYzRfc6nnoRU
# gwz/GVZFoOBGdrSEtDN7mZgcka/tS5MI47fALVvN5lZ2U8k7Dm/hTX8CWOw0uBZl
# oZEW4HB0Xra3qE4qzzq/6M8gyoU/DE0k3+i7bYOrOk/7tPJg1sOhytOGUQ30PbG+
# +0FfJioDuOFhj99b151SqFlSaRQYz74y/P2XJP+cF19oqozmi0rRTkfyEJIvhIZ+
# M5XIFZttmVQgTxfpfJwMFFEoQrSrklOxpmSygppsUDJEoliC05vBLVQ+gMZyYaKv
# BJ4YxBMlKH5ZHkRdloRYlUDplk8GUa+OCMVhpDSQurU6K1ua5dmZftnvSSz2H96U
# rQDzA6DyiI1V3ejVtvn2azVAXg6NnjmuRZ+wa7Pxy0H3+V4K4rOTHlG3VYA6xfLs
# TunCz72T6Ot4+tkrDYOeaU1pPX1CBfYj6EW2+ELq46GP8KCNUQDirWLU4nOmgCat
# 7vN0SD6RlwUiSsMeCiQDmZwgwrUwggXJMIIEsaADAgECAhAbtY8lKt8jAEkoya49
# fu0nMA0GCSqGSIb3DQEBDAUAMH4xCzAJBgNVBAYTAlBMMSIwIAYDVQQKExlVbml6
# ZXRvIFRlY2hub2xvZ2llcyBTLkEuMScwJQYDVQQLEx5DZXJ0dW0gQ2VydGlmaWNh
# dGlvbiBBdXRob3JpdHkxIjAgBgNVBAMTGUNlcnR1bSBUcnVzdGVkIE5ldHdvcmsg
# Q0EwHhcNMjEwNTMxMDY0MzA2WhcNMjkwOTE3MDY0MzA2WjCBgDELMAkGA1UEBhMC
# UEwxIjAgBgNVBAoTGVVuaXpldG8gVGVjaG5vbG9naWVzIFMuQS4xJzAlBgNVBAsT
# HkNlcnR1bSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTEkMCIGA1UEAxMbQ2VydHVt
# IFRydXN0ZWQgTmV0d29yayBDQSAyMIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIIC
# CgKCAgEAvfl4+ObVgAxknYYblmRnPyI6HnUBfe/7XGeMycxca6mR5rlC5SBLm9qb
# e7mZXdmbgEvXhEArJ9PoujC7Pgkap0mV7ytAJMKXx6fumyXvqAoAl4Vaqp3cKcni
# NQfrcE1K1sGzVrihQTib0fsxf4/gX+GxPw+OFklg1waNGPmqJhCrKtPQ0WeNG0a+
# RzDVLnLRxWPa52N5RH5LYySJhi40PylMUosqp8DikSiJucBb+R3Z5yet/5oCl8HG
# UJKbAiy9qbk0WQq/hEr/3/6zn+vZnuCYI+yma3cWKtvMrTscpIfcRnNeGWJoRVfk
# kIJCu0LW8GHgwaM9ZqNd9BjuiMmNF0UpmTJ1AjHuKSbIawLmtWJFfzcVWiNoidQ+
# 3k4nsPBADLxNF8tNorMe0AZa3faTz1d1mfX6hhpneLO/lv403L3nUlbls+V1e9dB
# kQXcXWnjlQ1DufyDljmVe2yAWk8TcsbXfSl6RLpSpCrVQUYJIP4ioLZbMI28iQzV
# 13D4h1L92u+sUS4Hs07+0AnacO+Y+lbmbdu1V0vc5SwlFcieLnhO+NqcnoYsylfz
# GuXIkosagpZ6w7xQEmnYDlpGizrrJvojybawgb5CAKT41v4wLsfSRvbljnX98sy5
# 0IdbzAYQYLuDNbdeZ95H7JlI8aShFf6tjGKOOVVPORa5sWOd/7cCAwEAAaOCAT4w
# ggE6MA8GA1UdEwEB/wQFMAMBAf8wHQYDVR0OBBYEFLahVDkCw6A/joq8+tT4HKbR
# Og79MB8GA1UdIwQYMBaAFAh2zcsH/yT2xc3tu5C84oQ3RnX3MA4GA1UdDwEB/wQE
# AwIBBjAvBgNVHR8EKDAmMCSgIqAghh5odHRwOi8vY3JsLmNlcnR1bS5wbC9jdG5j
# YS5jcmwwawYIKwYBBQUHAQEEXzBdMCgGCCsGAQUFBzABhhxodHRwOi8vc3ViY2Eu
# b2NzcC1jZXJ0dW0uY29tMDEGCCsGAQUFBzAChiVodHRwOi8vcmVwb3NpdG9yeS5j
# ZXJ0dW0ucGwvY3RuY2EuY2VyMDkGA1UdIAQyMDAwLgYEVR0gADAmMCQGCCsGAQUF
# BwIBFhhodHRwOi8vd3d3LmNlcnR1bS5wbC9DUFMwDQYJKoZIhvcNAQEMBQADggEB
# AFHCoVgWIhCL/IYx1MIy01z4S6Ivaj5N+KsIHu3V6PrnCA3st8YeDrJ1BXqxC/rX
# dGoABh+kzqrya33YEcARCNQOTWHFOqj6seHjmOriY/1B9ZN9DbxdkjuRmmW60F9M
# vkyNaAMQFtXx0ASKhTP5N+dbLiZpQjy6zbzUeulNndrnQ/tjUoCFBMQllVXwfqef
# AcVbKPjgzoZwpic7Ofs4LphTZSJ1Ldf23SIikZbr3WjtP6MZl9M7JYjsNhI9qX7O
# Ao0FmpKnJ25FspxihjcNpDOO16hO0EoXQ0zF8ads0h5YbBRRfopUofbvn3l6XYGa
# FpAP4bvxSgD5+d2+7arszgoxggPvMIID6wIBATBqMFYxCzAJBgNVBAYTAlBMMSEw
# HwYDVQQKExhBc3NlY28gRGF0YSBTeXN0ZW1zIFMuQS4xJDAiBgNVBAMTG0NlcnR1
# bSBUaW1lc3RhbXBpbmcgMjAyMSBDQQIQKPB3wRw2vf5fdDJHcCcuAzANBglghkgB
# ZQMEAgIFAKCCAVYwGgYJKoZIhvcNAQkDMQ0GCyqGSIb3DQEJEAEEMBwGCSqGSIb3
# DQEJBTEPFw0yNjEyMTkxNjUzNTlaMDcGCyqGSIb3DQEJEAIvMSgwJjAkMCIEIIW+
# kOEK0kONfMkotq9IsJqyCBd87PiwEmxY05EFJcQ8MD8GCSqGSIb3DQEJBDEyBDA7
# Fp79wCfYJ1x7NIK3mqVaoTEPp82zoXV7WiGMZR4wBBhouo8BJ7C30ROgGgUJ92cw
# gZ8GCyqGSIb3DQEJEAIMMYGPMIGMMIGJMIGGBBRXFGhBDKha80JO+RZKUTYQ9NON
# mDBuMFqkWDBWMQswCQYDVQQGEwJQTDEhMB8GA1UEChMYQXNzZWNvIERhdGEgU3lz
# dGVtcyBTLkEuMSQwIgYDVQQDExtDZXJ0dW0gVGltZXN0YW1waW5nIDIwMjEgQ0EC
# ECjwd8EcNr3+X3QyR3AnLgMwDQYJKoZIhvcNAQEBBQAEggIAAH07sTBQOAEeZU2O
# 7tOueJSXaXk4NwSCWXonE8hGzSC6wq3U+KSGimeac5YKU5bZe9EYyPTfuWGKdwF0
# 1Ci10pSAtlduDHaqBcf0jwnl1YVySIDFo3+BmK6FUj+Vk5Aa1P3fJfR8HQ5x3tIh
# y2nMfnkuSUCvE3BsAT45gaqRJZaGT5guyITbSyHIOT1qpvkfGfA/QlbCAFEKwflJ
# C4S8XmCT6Csd/fxARiw+Lhju5hoMHFsuGBgbp1vi3MdBXfDOU2X9BXhAyJyPPTD6
# KsqRlbSprtkMhtbdzMiWVkNrNEri/jFy1LMT2KNWIMHtM9o0wYeY9a9N/e6lCK+/
# vPAj01AEx2/ZySrwlavyqKRAb83MCEjNabsTZvKtaw54GF60AaUFVt9idrOmca4/
# xVS1RxckY1OXcRi1wvRJanouGunGuKMQOyYBxeAlxPr/nivpLzmEn7jXImQ5GOwD
# 3Wyj96LlHwDDzJkUVa4ytON0ClIkNpo6PUCSNbOrBabhzBTgwVVibsUq72LCKgwu
# bfNnGhtURFMJM7wDXgaYQR9TTphHa+rPzHza5IbfVvFsCVuLV6R2TI+S4p1lBvr0
# 0X+KosBLq5tC41iu7JhQdBLXF7/I2D1Ie3AtIcUh2ueDjVCOOKAkAUiBCWWQsHVZ
# jQclA9PLi8wcQfPViSUnAglmwVQ=
# SIG # End signature block
