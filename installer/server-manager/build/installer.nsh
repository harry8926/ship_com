; Ship DevOps Server – additions to the electron-builder NSIS setup.
;  - a page for the MySQL root password (generated or your own) and the ports (skipped on an update);
;  - after the files are installed: install.ps1 sets up MySQL (my.ini, data folder, service ShipDevOpsMySQL),
;    the database and the web server service ShipDevOps;
;  - uninstall: stops and removes both services; asks whether to delete the data.

!include nsDialogs.nsh
!include LogicLib.nsh

!ifndef BUILD_UNINSTALLER
  !include StrFunc.nsh
  ${StrStr}

  Var SdvGen
  Var SdvOwn
  Var SdvPw
  Var SdvPw2
  Var SdvPort
  Var SdvDbPort
  Var SdvUpdate
  Var SdvPwValue
  Var SdvPortValue
  Var SdvDbPortValue

  !macro customInit
    ReadEnvStr $0 "ProgramData"
    ${If} ${FileExists} "$0\ShipDevOps\mysql-data\mysql.ibd"
      MessageBox MB_ICONSTOP "This server has MySQL 8 data. The MySQL 5.5 setup needs a separate data folder. Export your data before migrating."
      Abort
    ${EndIf}
  !macroend

  !macro customPageAfterChangeDir
    Page custom SdvPage SdvLeave
  !macroend

  Function SdvPage
    ; an existing installation keeps its passwords and ports
    ReadEnvStr $0 "ProgramData"
    ${If} ${FileExists} "$0\ShipDevOps\credentials.txt"
      StrCpy $SdvUpdate "1"
      Abort
    ${EndIf}
    nsDialogs::Create 1018
    Pop $1
    ${If} $1 == error
      Abort
    ${EndIf}
    ${NSD_CreateLabel} 0 0 100% 20u "MySQL root password. It is saved in $0\ShipDevOps\credentials.txt, which only administrators can read."
    Pop $1
    ${NSD_CreateRadioButton} 0 24u 100% 12u "&Generate a random password (recommended)"
    Pop $SdvGen
    ${NSD_CreateRadioButton} 0 40u 100% 12u "&Use this password:"
    Pop $SdvOwn
    ${NSD_CreatePassword} 12u 56u 120u 12u ""
    Pop $SdvPw
    ${NSD_CreateLabel} 140u 58u 34u 10u "Repeat:"
    Pop $1
    ${NSD_CreatePassword} 176u 56u 120u 12u ""
    Pop $SdvPw2
    ${NSD_CreateLabel} 12u 72u 100% 10u "8 to 64 characters: letters, digits and  ! # % & * + , - . : ; = ? @ ^ _ ~"
    Pop $1
    ${NSD_CreateLabel} 0 94u 90u 10u "Web server port:"
    Pop $1
    ${NSD_CreateNumber} 92u 92u 50u 12u "3000"
    Pop $SdvPort
    ${NSD_CreateLabel} 150u 94u 150u 10u "browsers and desktop clients use it"
    Pop $1
    ${NSD_CreateLabel} 0 112u 90u 10u "MySQL port:"
    Pop $1
    ${NSD_CreateNumber} 92u 110u 50u 12u "3315"
    Pop $SdvDbPort
    ${NSD_CreateLabel} 150u 112u 150u 10u "this computer only"
    Pop $1
    ${NSD_Check} $SdvGen
    ${NSD_OnClick} $SdvGen SdvToggleClick
    ${NSD_OnClick} $SdvOwn SdvToggleClick
    Call SdvToggle
    nsDialogs::Show
  FunctionEnd

  Function SdvToggleClick
    Pop $0
    Call SdvToggle
  FunctionEnd

  Function SdvToggle
    ${NSD_GetState} $SdvOwn $0
    ${If} $0 == ${BST_CHECKED}
      EnableWindow $SdvPw 1
      EnableWindow $SdvPw2 1
    ${Else}
      EnableWindow $SdvPw 0
      EnableWindow $SdvPw2 0
    ${EndIf}
  FunctionEnd

  Function SdvLeave
    ${NSD_GetText} $SdvPort $SdvPortValue
    ${NSD_GetText} $SdvDbPort $SdvDbPortValue
    ${If} $SdvPortValue < 1
    ${OrIf} $SdvPortValue > 65535
    ${OrIf} $SdvDbPortValue < 1
    ${OrIf} $SdvDbPortValue > 65535
      MessageBox MB_ICONEXCLAMATION "Ports must be numbers from 1 to 65535."
      Abort
    ${EndIf}
    ${If} $SdvPortValue == $SdvDbPortValue
      MessageBox MB_ICONEXCLAMATION "The web server and MySQL need different ports."
      Abort
    ${EndIf}
    StrCpy $SdvPwValue ""
    ${NSD_GetState} $SdvOwn $0
    ${If} $0 == ${BST_CHECKED}
      ${NSD_GetText} $SdvPw $1
      ${NSD_GetText} $SdvPw2 $2
      StrLen $3 $1
      ${If} $3 < 8
      ${OrIf} $3 > 64
        MessageBox MB_ICONEXCLAMATION "The password needs 8 to 64 characters."
        Abort
      ${EndIf}
      ${If} $1 S!= $2
        MessageBox MB_ICONEXCLAMATION "The two passwords are not the same."
        Abort
      ${EndIf}
      ; every character must be in the allowed set
      StrCpy $4 0
      ${Do}
        StrCpy $5 $1 1 $4
        ${If} $5 == ""
          ${Break}
        ${EndIf}
        ${StrStr} $6 "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!#%&*+,-.:;=?@^_~" $5
        ${If} $6 == ""
          MessageBox MB_ICONEXCLAMATION "The character $\"$5$\" is not allowed in the password."
          Abort
        ${EndIf}
        IntOp $4 $4 + 1
      ${Loop}
      StrCpy $SdvPwValue $1
    ${EndIf}
  FunctionEnd
!endif

; after the files are copied: set up MySQL, the database and the services
!macro customInstall
  DetailPrint "Setting up MySQL and the Ship DevOps services (this takes a minute)…"
  SetDetailsPrint both
  StrCpy $R0 '-NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\server\install.ps1" -InstallDir "$INSTDIR\resources\server" -FromSetup -NoBrowser'
  ${If} $SdvUpdate != "1"
  ${AndIf} $SdvPortValue != ""
    StrCpy $R0 '$R0 -Port $SdvPortValue -DbPort $SdvDbPortValue'
    ${If} $SdvPwValue != ""
      InitPluginsDir
      FileOpen $R1 "$PLUGINSDIR\rootpw.txt" w
      FileWrite $R1 $SdvPwValue
      FileClose $R1
      StrCpy $R0 '$R0 -RootPasswordFile "$PLUGINSDIR\rootpw.txt"'
    ${EndIf}
  ${EndIf}
  nsExec::ExecToLog 'powershell.exe $R0'
  Pop $R2
  Delete "$PLUGINSDIR\rootpw.txt"
  ReadEnvStr $R3 "ProgramData"
  ${If} $R2 != "0"
    MessageBox MB_ICONSTOP "The services could not be set up (code $R2).$\r$\n$\r$\nSee $R3\ShipDevOps\logs\install.log. You can run the setup again after fixing the problem."
    SetErrorLevel 1
    Abort
  ${Else}
    DetailPrint "Ship DevOps Server is running. Passwords: $R3\ShipDevOps\credentials.txt"
  ${EndIf}
!macroend

; before files are removed (also when an update replaces the program): stop both services
!macro customUnInit
  nsExec::Exec 'sc.exe stop ShipDevOps'
  Pop $0
  nsExec::Exec 'sc.exe stop ShipDevOpsMySQL'
  Pop $0
  Sleep 4000
!macroend

; a real uninstall (not an update): remove the services and the firewall rule; ask about the data
!macro customUnInstall
  ${ifNot} ${isUpdated}
    nsExec::Exec 'sc.exe delete ShipDevOps'
    Pop $0
    nsExec::Exec 'sc.exe delete ShipDevOpsMySQL'
    Pop $0
    nsExec::Exec 'netsh advfirewall firewall delete rule name="Ship DevOps Server"'
    Pop $0
    ReadEnvStr $1 "ProgramData"
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete the database, uploaded files and passwords in $1\ShipDevOps?$\r$\n$\r$\nChoose No to keep them for a later installation." /SD IDNO IDNO sdv_keep
      RMDir /r "$1\ShipDevOps"
    sdv_keep:
  ${endIf}
!macroend
