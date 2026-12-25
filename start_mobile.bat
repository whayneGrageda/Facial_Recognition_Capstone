@echo off
echo ============================================
echo  FaceTrack Mobile - Starting Expo
echo ============================================
echo.
echo Make sure your phone is on the same WiFi as this PC.
echo API calls go through Cloudflare tunnel (works anywhere after load).
echo.
echo Starting Expo...
echo Scan the QR code with Expo Go on your phone.
echo.
start "FaceTrack Mobile" cmd /k "cd /d %~dp0FaceTrack_Mobile && set REACT_NATIVE_PACKAGER_HOSTNAME=192.168.8.200 && npx expo start"
echo.
echo Expo is starting in a new window.
pause >nul
