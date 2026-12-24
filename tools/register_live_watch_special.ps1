# LiveWatch for non-Sunday services (2026-12-24): Christmas 12/25 10:15-14:00, New Year's Eve 12/31 22:15 - 01:45.
# Keep in step with SPECIAL in js/live-status.js. Separate task so the Sunday task (LiveWatch) is untouched.
$ErrorActionPreference = "Stop"
$pyw = (Get-ScheduledTask -TaskName LiveWatch).Actions[0].Execute
$action = New-ScheduledTaskAction -Execute $pyw -Argument ('"' + (Join-Path $PSScriptRoot "live_watch.py") + '"') -WorkingDirectory $PSScriptRoot
$two = New-TimeSpan -Minutes 2
$t = @(
  (New-ScheduledTaskTrigger -Once -At "2026-12-25 10:15" -RepetitionInterval $two -RepetitionDuration (New-TimeSpan -Minutes 225)),
  (New-ScheduledTaskTrigger -Once -At "2026-12-31 22:15" -RepetitionInterval $two -RepetitionDuration (New-TimeSpan -Minutes 210))
)
$s = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 3) -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName "LiveWatchSpecial" -Action $action -Trigger $t -Settings $s -Description "Church homepage: YouTube live check for Christmas and New Year's Eve services" -Force | Out-Null
(Get-ScheduledTaskInfo LiveWatchSpecial).NextRunTime
