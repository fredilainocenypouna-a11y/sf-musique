@echo off
REM Construit le paquet Microsoft Store (AppX/MSIX) de SF Musique.
REM
REM A lancer depuis une invite de commandes, de preference en administrateur :
REM l'outil makeappx.exe livre par electron-builder est extrait d'une archive qui
REM contient des liens symboliques macOS ; Windows refuse leur creation sans
REM privilege (mode developpeur active, ou session administrateur).
REM
REM   clic droit > "Executer en tant qu'administrateur"   (ou : npm run build:store)

setlocal
cd /d "%~dp0.."

if not exist "node_modules\electron-builder" (
  echo Dependances absentes : lancez d'abord "npm install".
  exit /b 1
)

call npm run build:icons || exit /b 1
call npm run build || exit /b 1
call npx electron-builder --win appx --x64 --publish never || exit /b 1

echo.
echo Paquet pret : dist-app\ (fichier .appx a deposer dans Partner Center)
endlocal
