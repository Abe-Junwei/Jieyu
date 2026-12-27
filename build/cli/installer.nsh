!include "nsDialogs.nsh"
!include "FileFunc.nsh"
!ifndef BUILD_UNINSTALLER
  Var JieyuPathCheck
  Var JieyuPathChoice
  Var JieyuPriorBin
  ; Capture the previous per-user selection before electron-builder removes the old version.
  !macro customInit
    ReadRegStr $JieyuPriorBin HKCU "Software\Jieyu\CLI" "JieyuCliOwnedPath"
    ${If} $JieyuPriorBin == ""
      ReadRegStr $JieyuPriorBin HKCU "Software\Jieyu\CLI" "JieyuCliUpgradePath"
    ${EndIf}
    ClearErrors
  !macroend
  !macro customPageAfterChangeDir
    Page custom JieyuPathPage JieyuPathLeave
  Function JieyuPathPage
    ${If} ${isUpdated}
    ${OrIf} $installMode != "CurrentUser"
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "jieyu" "PATH"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
      Abort
    ${EndIf}
    ${If} $LANGUAGE == 2052
      ${NSD_CreateCheckbox} 0 8u 100% 24u "将 jieyu 命令加入当前用户的 PATH（新终端生效）"
    ${Else}
      ${NSD_CreateCheckbox} 0 8u 100% 24u "Add jieyu to the current user's PATH for new terminals"
    ${EndIf}
    Pop $JieyuPathCheck
    ${If} $JieyuPriorBin == "$INSTDIR\bin"
      ${NSD_Check} $JieyuPathCheck
    ${EndIf}
    nsDialogs::Show
  FunctionEnd
  Function JieyuPathLeave
    ${NSD_GetState} $JieyuPathCheck $JieyuPathChoice
  FunctionEnd
  !macroend
!endif

!macro ChangeJieyuPath action
  InitPluginsDir
  File "/oname=$PLUGINSDIR\JieyuUserPath.exe" "${PROJECT_DIR}\.tmp\cli-windows\UserPath.exe"
  nsExec::Exec '"$PLUGINSDIR\JieyuUserPath.exe" ${action} "$INSTDIR\bin"'
  Pop $0
  ${If} $0 != 0
    MessageBox MB_ICONSTOP "jieyu PATH: $0" /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=3000
!macroend

!macro customInstall
  ${GetParameters} $R0
  StrCpy $R1 ""
  ClearErrors
  ${GetOptions} $R0 "/JIEYUCLI=" $R1
  ${If} $JieyuPathChoice == ""
  ${AndIf} $JieyuPriorBin == "$INSTDIR\bin"
    StrCpy $JieyuPathChoice ${BST_CHECKED}
  ${EndIf}
  ${If} $JieyuPathChoice == ${BST_CHECKED}
  ${OrIf} $R1 == 1
    ${If} $installMode == "CurrentUser"
      !insertmacro ChangeJieyuPath add
    ${EndIf}
  ${EndIf}
  ; An explicit opt-out also consumes the saved choice for this directory.
  ReadRegStr $R1 HKCU "Software\Jieyu\CLI" "JieyuCliUpgradePath"
  ${If} $R1 == "$INSTDIR\bin"
    DeleteRegValue HKCU "Software\Jieyu\CLI" "JieyuCliUpgradePath"
  ${EndIf}
  ClearErrors
!macroend

!ifdef BUILD_UNINSTALLER
  Var JieyuRetirePath
  ; The builder runs customUnInstall before attempting to move the old files.
  ; Leave PATH and ownership intact if the move fails and it restores those files.
  Function un.onUninstSuccess
    ${If} $JieyuRetirePath == 1
      !insertmacro ChangeJieyuPath retire
    ${EndIf}
  FunctionEnd
!endif
!macro customUnInstall
  ${If} $installMode == "CurrentUser"
    ${If} ${isUpdated}
      StrCpy $JieyuRetirePath 1
    ${Else}
      !insertmacro ChangeJieyuPath remove
    ${EndIf}
  ${EndIf}
!macroend
