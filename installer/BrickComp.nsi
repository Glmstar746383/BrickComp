Unicode true
SetCompressor /SOLID lzma

!ifndef APP_VERSION
  !define APP_VERSION "1.0.2"
!endif
!ifndef SOURCE_DIR
  !define SOURCE_DIR "d:\build ap\BrickComp"
!endif
!ifndef ICON_PATH
  !define ICON_PATH "d:\build ap\tft-companion\src-tauri\icons\icon.ico"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "d:\build ap\BrickComp\releases\BrickComp-Setup-${APP_VERSION}.exe"
!endif

!define APP_NAME "BrickComp"
!define APP_EXE "BrickComp.exe"
!define UNINSTALL_REG_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\BrickComp"
!define APP_REG_KEY "Software\BrickComp"

Name "${APP_NAME} v${APP_VERSION}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\BrickComp"
InstallDirRegKey HKCU "${APP_REG_KEY}" "InstallDir"
RequestExecutionLevel user
ShowInstDetails show
ShowUnInstDetails show

!include "MUI2.nsh"
!include "FileFunc.nsh"

!define MUI_ICON "${ICON_PATH}"
!define MUI_UNICON "${ICON_PATH}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Mở ${APP_NAME} ngay"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Vietnamese"
!insertmacro MUI_LANGUAGE "English"

Section "BrickComp" SecMain
  SetShellVarContext current

  ; Close running instance (and WebView2 children) before overwriting files in-place
  DetailPrint "Đang đóng ${APP_NAME} nếu đang chạy..."
  nsExec::ExecToStack '"$SYSDIR\taskkill.exe" /F /IM ${APP_EXE} /T'
  Pop $0
  Pop $1
  Sleep 900

  SetOutPath "$INSTDIR"
  SetOverwrite on

  File "${SOURCE_DIR}\BrickComp.exe"
  File "${SOURCE_DIR}\WebView2Loader.dll"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Persist install directory so future versions automatically overwrite in-place
  WriteRegStr HKCU "${APP_REG_KEY}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${APP_REG_KEY}" "Version" "${APP_VERSION}"

  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayName" "${APP_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "Publisher" "BrickComp"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "URLInfoAbout" "https://github.com/Glmstar746383/BrickComp"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "DisplayIcon" "$INSTDIR\${APP_EXE}"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_REG_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REG_KEY}" "NoRepair" 1

  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/NOSHORTCUTS" $R1
  IfErrors create_shortcuts skip_shortcuts
  create_shortcuts:
    CreateDirectory "$SMPROGRAMS\BrickComp"
    CreateShortcut "$SMPROGRAMS\BrickComp\BrickComp.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
    CreateShortcut "$SMPROGRAMS\BrickComp\Gỡ cài đặt BrickComp.lnk" "$INSTDIR\Uninstall.exe"
    CreateShortcut "$DESKTOP\BrickComp.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\${APP_EXE}" 0
  skip_shortcuts:

  ; Auto-relaunch after silent self-update unless /NOLAUNCH is specified
  IfSilent check_launch done_install
  check_launch:
    ClearErrors
    ${GetOptions} $R0 "/NOLAUNCH" $R2
    IfErrors do_launch done_install
  do_launch:
    Exec '"$INSTDIR\${APP_EXE}"'
  done_install:
SectionEnd

Section "Uninstall"
  SetShellVarContext current

  nsExec::ExecToStack '"$SYSDIR\taskkill.exe" /F /IM ${APP_EXE}'
  Pop $0
  Pop $1
  Sleep 500

  Delete "$INSTDIR\BrickComp.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"

  Delete "$DESKTOP\BrickComp.lnk"
  Delete "$SMPROGRAMS\BrickComp\BrickComp.lnk"
  Delete "$SMPROGRAMS\BrickComp\Gỡ cài đặt BrickComp.lnk"
  RMDir "$SMPROGRAMS\BrickComp"

  DeleteRegKey HKCU "${UNINSTALL_REG_KEY}"
  DeleteRegKey HKCU "${APP_REG_KEY}"
SectionEnd
