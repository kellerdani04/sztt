; Modelio Describe-UML -- Windows telepito varazslo (Inno Setup 6)
; Forditas:  ISCC.exe setup.iss   (kimenet: ..\..\dist\ModelioDescribeUML-Setup-<verzio>.exe)
; Csendes telepites:  Setup.exe /VERYSILENT /DIR="%USERPROFILE%\.modelio\5.4" /COMPONENTS="macros,runtime,model" /MODELFILE="C:\\...\uml.gguf"
;                     (vagy /TOKEN=<github token> a privat release-bol valo letolteshez)

#define AppVer "1.0.0"

[Setup]
AppId={{B3D5C6E2-7C1A-4B6E-9D0A-5A1D3A8F4C11}
AppName=Modelio Describe-UML
AppVersion={#AppVer}
AppPublisher=Modelio Describe-UML
DefaultDirName={%USERPROFILE}\.modelio\5.4
UsePreviousAppDir=no
DirExistsWarning=no
AppendDefaultDirName=no
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
OutputDir=..\..\dist
OutputBaseFilename=ModelioDescribeUML-Setup-{#AppVer}
LicenseFile=..\..\LICENSE
UninstallFilesDir={app}\uml-setup

[Languages]
Name: "hu"; MessagesFile: "compiler:Languages\Hungarian.isl"
Name: "en"; MessagesFile: "compiler:Default.isl"

[Types]
Name: "full"; Description: "{cm:TypeFull}"
Name: "custom"; Description: "{cm:TypeCustom}"; Flags: iscustom

[Components]
Name: "macros"; Description: "{cm:CompMacros}"; Types: full custom; Flags: fixed
Name: "runtime"; Description: "{cm:CompRuntime}"; Types: full
Name: "model"; Description: "{cm:CompModel}"; Types: full

[Files]
Source: "..\..\macros\*"; DestDir: "{app}\macros"; Flags: recursesubdirs ignoreversion; Components: macros
Source: "..\manifest.json"; DestDir: "{app}\uml-setup"; Flags: ignoreversion; Components: macros
Source: "install-helper.ps1"; DestDir: "{app}\uml-setup"; Flags: ignoreversion; Components: macros

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\uml-setup\install-helper.ps1"" -Target ""{app}"" -Manifest ""{app}\uml-setup\manifest.json"" -Uninstall"; Flags: runhidden; RunOnceId: "UmlSetupCleanup"

[CustomMessages]
hu.TypeFull=Teljes telepítés (makrók + futtatókörnyezet + modell)
hu.TypeCustom=Egyéni telepítés
hu.CompMacros=Makrók (Leírás → UML, AI beállítások, gyors diagramok)
hu.CompRuntime=Helyi futtatókörnyezet (llama.cpp, ~25 MB letöltés)
hu.CompModel=Finomhangolt UML-modell (~2,7 GB)
hu.ModelioTitle=Modelio nem található
hu.ModelioDesc=A Modelio Open Source nincs telepítve ezen a gépen.
hu.ModelioText=A makrók a Modelio-ban futnak. Letölthetem és elindíthatom a hivatalos Modelio 5.4.1 telepítőt (~330 MB).
hu.ModelioOpt=Modelio 5.4.1 letöltése és telepítése
hu.SrcTitle=A modell forrása
hu.SrcDesc=Honnan szerezze be a telepítő a finomhangolt UML-modellt?
hu.SrcText=Válassz forrást:
hu.SrcGithub=Letöltés a privát GitHub release-ből (GitHub token szükséges)
hu.SrcFile=Már megvan a .gguf fájl (helyi másolat)
hu.SrcSkip=Kihagyom (később külön telepítem, vagy felhő-AI-t használok)
hu.TokenTitle=GitHub hozzáférés
hu.TokenDesc=A modell privát repóból töltődik le.
hu.TokenText=Add meg a GitHub személyes hozzáférési tokent (Contents: Read jog elég). A token csak a letöltéshez kell, nem kerül mentésre.
hu.TokenLabel=GitHub token:
hu.FileTitle=Modellfájl
hu.FileDesc=Add meg a már letöltött modellfájlt.
hu.FileText=Válaszd ki az uml-*.gguf fájlt:
hu.ErrToken=Add meg a GitHub tokent.
hu.ErrFile=A megadott modellfájl nem létezik.
hu.Working=Letöltés és beállítás folyamatban...
hu.SetupFailed=A makrók települtek, de a következő lépés nem sikerült:%n%n%1%n%nA telepítőt újra lefuttathatod; napló: %2
hu.Finish=Indítsd újra a Modelio-t, jelölj ki egy csomagot a modellfában, majd futtasd a „Leírás - UML" makrót (Macros eszköztár).
en.TypeFull=Full installation (macros + runtime + model)
en.TypeCustom=Custom installation
en.CompMacros=Macros (Description -> UML, AI settings, quick diagrams)
en.CompRuntime=Local runtime (llama.cpp, ~25 MB download)
en.CompModel=Fine-tuned UML model (~2.7 GB)
en.ModelioTitle=Modelio not found
en.ModelioDesc=Modelio Open Source is not installed on this computer.
en.ModelioText=The macros run inside Modelio. I can download and start the official Modelio 5.4.1 installer (~330 MB).
en.ModelioOpt=Download and install Modelio 5.4.1
en.SrcTitle=Model source
en.SrcDesc=Where should the installer get the fine-tuned UML model from?
en.SrcText=Choose a source:
en.SrcGithub=Download from the private GitHub release (GitHub token required)
en.SrcFile=I already have the .gguf file (local copy)
en.SrcSkip=Skip (install separately later, or use a cloud AI)
en.TokenTitle=GitHub access
en.TokenDesc=The model is downloaded from a private repository.
en.TokenText=Enter a GitHub personal access token (Contents: Read is enough). The token is only used for the download and is not stored.
en.TokenLabel=GitHub token:
en.FileTitle=Model file
en.FileDesc=Select the model file you already have.
en.FileText=Select the uml-*.gguf file:
en.ErrToken=Please enter the GitHub token.
en.ErrFile=The selected model file does not exist.
en.Working=Downloading and configuring...
en.SetupFailed=The macros were installed, but the next step failed:%n%n%1%n%nYou can run the installer again; log: %2
en.Finish=Restart Modelio, select a package in the model tree, then run the "Leiras - UML" macro (Macros toolbar).

[Code]
type
  TMsgPoint = record
    X: Longint;
    Y: Longint;
  end;
  TWinMsg = record
    Wnd: LongWord;
    Message: LongWord;
    WParam: Longint;
    LParam: Longint;
    Time: LongWord;
    Pt: TMsgPoint;
  end;

function PeekMessage(var lpMsg: TWinMsg; hWnd: LongWord; wMsgFilterMin, wMsgFilterMax, wRemoveMsg: LongWord): Boolean;
  external 'PeekMessageW@user32.dll stdcall';
function TranslateMessage(const lpMsg: TWinMsg): Boolean;
  external 'TranslateMessage@user32.dll stdcall';
function DispatchMessage(const lpMsg: TWinMsg): Longint;
  external 'DispatchMessageW@user32.dll stdcall';

procedure PumpMessages;
var
  M: TWinMsg;
begin
  while PeekMessage(M, 0, 0, 0, 1) do
  begin
    TranslateMessage(M);
    DispatchMessage(M);
  end;
end;

var
  ModelioPage: TInputOptionWizardPage;
  SrcPage: TInputOptionWizardPage;
  TokenPage: TInputQueryWizardPage;
  FilePage: TInputFileWizardPage;
  ProgFile: String;

function ModelioFound: Boolean;
begin
  Result :=
    FileExists(ExpandConstant('{%USERPROFILE}\modelio\Modelio Open Source 5.4\modelio.exe')) or
    FileExists(ExpandConstant('{autopf}\Modelio Open Source 5.4\modelio.exe')) or
    FileExists(ExpandConstant('{commonpf}\Modelio Open Source 5.4\modelio.exe')) or
    FileExists(ExpandConstant('{commonpf64}\Modelio Open Source 5.4\modelio.exe'));
end;

function ModelioVersionFromDir: String;
var
  d: String;
begin
  d := ExtractFileName(RemoveBackslashUnlessRoot(WizardDirValue));
  if (Length(d) >= 3) and (d[1] >= '0') and (d[1] <= '9') and (Pos('.', d) > 0) then
    Result := d
  else
    Result := '5.4';
end;

procedure InitializeWizard;
begin
  ModelioPage := CreateInputOptionPage(wpSelectComponents, CustomMessage('ModelioTitle'), CustomMessage('ModelioDesc'),
    CustomMessage('ModelioText'), False, False);
  ModelioPage.Add(CustomMessage('ModelioOpt'));
  ModelioPage.Values[0] := True;

  SrcPage := CreateInputOptionPage(ModelioPage.ID, CustomMessage('SrcTitle'), CustomMessage('SrcDesc'),
    CustomMessage('SrcText'), True, False);
  SrcPage.Add(CustomMessage('SrcGithub'));
  SrcPage.Add(CustomMessage('SrcFile'));
  SrcPage.Add(CustomMessage('SrcSkip'));
  SrcPage.Values[0] := True;

  TokenPage := CreateInputQueryPage(SrcPage.ID, CustomMessage('TokenTitle'), CustomMessage('TokenDesc'), CustomMessage('TokenText'));
  TokenPage.Add(CustomMessage('TokenLabel'), True);

  FilePage := CreateInputFilePage(TokenPage.ID, CustomMessage('FileTitle'), CustomMessage('FileDesc'), CustomMessage('FileText'));
  FilePage.Add('', 'GGUF (*.gguf)|*.gguf|*.*|*.*', '.gguf');

  if ExpandConstant('{param:ModelFile|}') <> '' then
  begin
    SrcPage.Values[0] := False;
    SrcPage.Values[1] := True;
    FilePage.Values[0] := ExpandConstant('{param:ModelFile|}');
  end
  else if ExpandConstant('{param:Token|}') <> '' then
    TokenPage.Values[0] := ExpandConstant('{param:Token|}');
end;

function ShouldSkipPage(PageID: Integer): Boolean;
var
  noModel: Boolean;
begin
  Result := False;
  noModel := not WizardIsComponentSelected('model');
  if PageID = ModelioPage.ID then
    Result := ModelioFound
  else if PageID = SrcPage.ID then
    Result := noModel
  else if PageID = TokenPage.ID then
    Result := noModel or (not SrcPage.Values[0])
  else if PageID = FilePage.ID then
    Result := noModel or (not SrcPage.Values[1]);
end;

function NextButtonClick(CurPageID: Integer): Boolean;
begin
  Result := True;
  if CurPageID = TokenPage.ID then
  begin
    if Trim(TokenPage.Values[0]) = '' then
    begin
      MsgBox(CustomMessage('ErrToken'), mbError, MB_OK);
      Result := False;
    end;
  end
  else if CurPageID = FilePage.ID then
  begin
    if not FileExists(FilePage.Values[0]) then
    begin
      MsgBox(CustomMessage('ErrFile'), mbError, MB_OK);
      Result := False;
    end;
  end;
end;

procedure RunHelper;
var
  Comps, Src, Params, TokFile, AppDir, Msg, Line, Last: String;
  Rc, P, Idle: Integer;
  Done: Boolean;
  S: AnsiString;
begin
  AppDir := ExpandConstant('{app}');
  ProgFile := ExpandConstant('{tmp}\uml-progress.txt');
  DeleteFile(ProgFile);
  Comps := 'macros';
  if WizardIsComponentSelected('runtime') then Comps := Comps + ',runtime';
  if WizardIsComponentSelected('model') then Comps := Comps + ',model';
  Src := 'skip';
  if WizardIsComponentSelected('model') then
  begin
    if SrcPage.Values[0] then Src := 'github'
    else if SrcPage.Values[1] then Src := 'file';
  end;
  Params := '-NoProfile -ExecutionPolicy Bypass -File "' + AppDir + '\uml-setup\install-helper.ps1"' +
    ' -Target "' + RemoveBackslashUnlessRoot(AppDir) + '" -Manifest "' + AppDir + '\uml-setup\manifest.json"' +
    ' -Components "' + Comps + '" -ModelSource ' + Src + ' -ProgressFile "' + ProgFile + '"' +
    ' -ModelioVersion "' + ModelioVersionFromDir + '"';
  if Src = 'github' then
  begin
    TokFile := ExpandConstant('{tmp}\uml-token.txt');
    SaveStringToFile(TokFile, AnsiString(Trim(TokenPage.Values[0])), False);
    Params := Params + ' -TokenFile "' + TokFile + '"';
  end
  else if Src = 'file' then
    Params := Params + ' -ModelFile "' + FilePage.Values[0] + '"';
  if (not ModelioFound) and ModelioPage.Values[0] then
    Params := Params + ' -InstallModelio';

  WizardForm.StatusLabel.Caption := CustomMessage('Working');
  WizardForm.ProgressGauge.Min := 0;
  WizardForm.ProgressGauge.Max := 100;
  WizardForm.ProgressGauge.Position := 0;
  if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'), Params, '', SW_HIDE, ewNoWait, Rc) then
    Last := 'ERR|PowerShell'
  else
  begin
    Last := '';
    Idle := 0;
    Done := False;
    while not Done do
    begin
      Sleep(400);
      PumpMessages;
      if LoadStringFromFile(ProgFile, S) then
      begin
        Line := String(S);
        if Line <> Last then
        begin
          Last := Line;
          Idle := 0;
          P := Pos('|', Line);
          if (P > 0) and (Copy(Line, 1, P - 1) <> 'ERR') then
          begin
            WizardForm.ProgressGauge.Position := StrToIntDef(Copy(Line, 1, P - 1), 0);
            WizardForm.FilenameLabel.Caption := Copy(Line, P + 1, 200);
          end;
        end
        else
          Idle := Idle + 1;
        if (Copy(Line, 1, 4) = '100|') or (Copy(Line, 1, 4) = 'ERR|') then
          Done := True;
      end
      else
        Idle := Idle + 1;
      if Idle > 1500 then
      begin
        Last := 'ERR|timeout';
        Done := True;
      end;
    end;
  end;
  if Copy(Last, 1, 4) = 'ERR|' then
  begin
    Msg := Copy(Last, 5, 400);
    SuppressibleMsgBox(FmtMessage(CustomMessage('SetupFailed'), [Msg, AppDir + '\uml-setup.log']), mbError, MB_OK, IDOK);
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    RunHelper;
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID = wpFinished then
    WizardForm.FinishedLabel.Caption := WizardForm.FinishedLabel.Caption + #13#10#13#10 + CustomMessage('Finish');
end;
