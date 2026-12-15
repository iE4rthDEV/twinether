!macro customUnInstall
  IfFileExists "$INSTDIR\resources\metric-helper.exe" 0 portalCleanupDone
  ExecWait '"$INSTDIR\resources\metric-helper.exe" portal-uninstall' $0
  ${If} $0 != 0
    SetErrorLevel 2
    MessageBox MB_ICONSTOP "TwinEther could not clean up Portal DNS. Open TwinEther to check recovery before uninstalling." /SD IDOK
    Abort
  ${EndIf}
  portalCleanupDone:
!macroend
