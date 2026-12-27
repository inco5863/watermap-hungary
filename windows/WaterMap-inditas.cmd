@echo off
chcp 65001 >nul
set DISTRO=Ubuntu-24.04
pushd "%~dp0.."
wsl -d %DISTRO% -u root -- true >nul 2>&1 && goto run
echo A WaterMap a Windows beépített Linux-alrendszerében (WSL) fut. Most telepítem.
wsl --install -d %DISTRO% --no-launch
wsl -d %DISTRO% -u root -- true >nul 2>&1 && goto run
echo.
echo Indítsd újra a gépet, majd kattints megint erre a fájlra.
echo Ha utána is ezt látod, nyisd meg egyszer az Ubuntu 24.04 alkalmazást a Start menüből.
pause
exit /b 1
:run
wsl -d %DISTRO% -u root --cd "%CD%" -- bash windows/inditas.sh %1
pause
