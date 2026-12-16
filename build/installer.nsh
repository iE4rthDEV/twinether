!macro customInstall
  WriteRegStr HKLM "Software\Microsoft\Windows\CurrentVersion\Run" "TwinEtherPortalDns" '"$INSTDIR\TwinEther.exe" --portal-notifier'
!macroend

!macro customUnInstall
  IfFileExists "$INSTDIR\resources\metric-helper.exe" portalHelperFound
  SetErrorLevel 2
  MessageBox MB_ICONSTOP "Portal DNS cleanup cannot be verified because the Helper is missing. Repair TwinEther before uninstalling." /SD IDOK
  Abort
  portalHelperFound:
  StrCpy $R8 "portal-uninstall"
  ${IfNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Delete your saved Portal DNS profiles and history? Choose No to keep them." /SD IDNO IDNO portalCleanupStart
    StrCpy $R8 "portal-uninstall-purge"
  ${EndIf}
  portalCleanupStart:
  nsExec::ExecToStack /TIMEOUT=90000 '"$INSTDIR\resources\metric-helper.exe" $R8'
  Pop $0
  Pop $1
  ${If} $0 != 0
    SetErrorLevel 2
    DetailPrint "Portal DNS cleanup failed ($0): $1"
    MessageBox MB_ICONSTOP "Portal DNS cleanup stopped ($0). $1 Open TwinEther to check recovery before uninstalling." /SD IDOK
    Abort
  ${EndIf}
  DeleteRegValue HKLM "Software\Microsoft\Windows\CurrentVersion\Run" "TwinEtherPortalDns"
  ClearErrors
  ReadRegStr $0 HKLM "Software\Microsoft\Windows\CurrentVersion\Run" "TwinEtherPortalDns"
  ${If} $0 != ""
    SetErrorLevel 2
    MessageBox MB_ICONSTOP "The Portal DNS sign-in entry could not be removed. Retry uninstalling as Administrator." /SD IDOK
    Abort
  ${EndIf}
!macroend
