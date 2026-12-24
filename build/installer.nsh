; Additions to the Windows installer of electron-builder, which includes this file by itself.
;
; The folder of LightJam is chosen by the user, who may well keep songs in it. By default an update
; or an uninstallation deletes that folder whole: here, only what LightJam put there.
; tests/e2e/packaged.spec.ts checks that this list is complete.
!macro customRemoveFiles
  ; Out of the folder, or Windows would not let it go.
  SetOutPath $TEMP
  ClearErrors
  Delete "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${if} ${Errors}
    ; Still running: nothing else is touched.
    Abort "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${endif}
  Delete "$INSTDIR\LICENSE.electron.txt"
  Delete "$INSTDIR\LICENSES.chromium.html"
  Delete "$INSTDIR\chrome_100_percent.pak"
  Delete "$INSTDIR\chrome_200_percent.pak"
  Delete "$INSTDIR\d3dcompiler_47.dll"
  Delete "$INSTDIR\dxcompiler.dll"
  Delete "$INSTDIR\dxil.dll"
  Delete "$INSTDIR\ffmpeg.dll"
  Delete "$INSTDIR\icudtl.dat"
  Delete "$INSTDIR\resources.pak"
  Delete "$INSTDIR\snapshot_blob.bin"
  Delete "$INSTDIR\v8_context_snapshot.bin"
  Delete "$INSTDIR\vk_swiftshader.dll"
  Delete "$INSTDIR\vk_swiftshader_icd.json"
  Delete "$INSTDIR\vulkan-1.dll"
  Delete "$INSTDIR\uninstallerIcon.ico"
  Delete "$INSTDIR\${UNINSTALL_FILENAME}"
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\resources"
  ; Goes away only when empty.
  RMDir "$INSTDIR"
!macroend

; LightJam always gets a folder of its own: « D:\ » gives « D:\lightjam ». By default a name that
; merely contains « lightjam », such as « D:\Morceaux LightJam », was taken as it is.
!macro customPageAfterChangeDir
  !undef MUI_PAGE_CUSTOMFUNCTION_PRE
  !define MUI_PAGE_CUSTOMFUNCTION_PRE ownFolder

  Function ownFolder
    ${ifNot} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      ${GetFileName} "$INSTDIR" $0
      ${if} $0 != "${APP_FILENAME}"
        StrCpy $0 $INSTDIR 1 -1
        ${if} $0 == "\"
          StrCpy $INSTDIR $INSTDIR -1
        ${endif}
        StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
      ${endif}
    ${endif}
    Call instFilesPre
  FunctionEnd
!macroend
