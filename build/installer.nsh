# Custom NSIS hooks for CRReader.

# Older releases bundled Android build artifacts from node_modules inside
# resources/app.asar.unpacked. Some of those paths are long enough that the
# updater's "--updated" flow (which renames every file into %TEMP%\~nsu.tmp)
# fails with exit code 2, aborting the installation over an existing version.
#
# If the old uninstaller fails, remove the previous installation directly
# (using the \\?\ prefix so long paths are removed too) and clear its registry
# entries. The new installer then proceeds with a clean installation while
# keeping user data and shortcuts.
!macro customUnInstallCheck
  ${If} $R0 != 0
    DetailPrint `Old uninstaller failed (code $R0). Removing previous installation...`
    ClearErrors
    RMDir /r "$INSTDIR"
    nsExec::Exec `$SYSDIR\cmd.exe /C rd /s /q "\\?\$INSTDIR"`
    Pop $0
    DeleteRegKey SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}"
    !ifdef UNINSTALL_REGISTRY_KEY_2
      DeleteRegKey SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY_2}"
    !endif
    DeleteRegKey SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}"
    ClearErrors
    StrCpy $R0 0
  ${EndIf}
!macroend
