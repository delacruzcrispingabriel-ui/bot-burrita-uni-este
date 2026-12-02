
$taskName = "BotUNI-Forms"
$batPath = "c:\Users\JEANPAUL\OneDrive\Escritorio\bot-uni\run-bot.bat"
$workDir = "c:\Users\JEANPAUL\OneDrive\Escritorio\bot-uni"

$existing = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
if ($existing) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    Write-Host "Tarea anterior eliminada." -ForegroundColor Yellow
}

$action = New-ScheduledTaskAction -Execute $batPath -WorkingDirectory $workDir

$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At "18:58"

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -WakeToRun `
    -StartWhenAvailable `
    -ExecutionTimeLimit (New-TimeSpan -Hours 1)

$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Highest

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description "Bot Francotirador UNI - Despierta la laptop y envia formulario Google Forms automaticamente"

Write-Host ""
Write-Host "============================================" -ForegroundColor Green
Write-Host "  TAREA CREADA EXITOSAMENTE!" -ForegroundColor Green
Write-Host "============================================" -ForegroundColor Green
Write-Host ""
Write-Host "Nombre: $taskName"
Write-Host "Hora: 6:58 PM (Lunes a Viernes)"
Write-Host "Despertar laptop: SI"
Write-Host ""
Write-Host "Verificando..."
Get-ScheduledTask -TaskName $taskName | Format-List TaskName, State, Description
