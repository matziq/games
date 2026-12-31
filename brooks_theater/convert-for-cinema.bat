@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Convert for ATC cinema
rem Drag one or more video files onto this file. Each one becomes "<name>_cinema.mp4" in the same
rem folder: H.264 video and AAC audio in an MP4, which every browser plays. Text subtitles inside the
rem file are saved next to it as "<name>_cinema.srt".
rem It only reads your video and writes new files next to it. It never changes or deletes the
rem original, and it never replaces a _cinema file that already exists.

where ffmpeg >nul 2>nul || call :findffmpeg
where ffmpeg >nul 2>nul || goto :noffmpeg
where ffprobe >nul 2>nul || goto :noffmpeg
if "%~1"=="" goto :usage

set "FAILED=0"
:nextfile
if "%~1"=="" goto :finished
set "IN=%~f1"
set "OUT=%~dpn1_cinema.mp4"
set "SUBOUT=%~dpn1_cinema.srt"
set "NAME=%~n1"
set "EXT=%~x1"
set "SHOWN=%~nx1"
call :convert
if errorlevel 1 set "FAILED=1"
shift
goto :nextfile

:finished
echo.
if "%FAILED%"=="1" (echo Finished, but some files did not convert. Read the messages above.) else (echo Finished. Load the files ending in _cinema.mp4 in the theater.)
echo.
pause
exit /b 0

:convert
echo.
echo ==== "%SHOWN%"
if not exist "%IN%" (echo That file was not found.& exit /b 1)
if exist "%IN%\" (echo That is a folder. Drag the video files themselves.& exit /b 1)
set "ISVIDEO="
for %%X in (.mkv .mp4 .m4v .mov .avi .wmv .webm .ts .m2ts .mts .mpg .mpeg .vob .flv .3gp .ogv .divx .rmvb .asf .f4v) do if /i "%EXT%"=="%%X" set "ISVIDEO=1"
if not defined ISVIDEO (echo Not a video file. Skipping.& exit /b 0)
if /i "%NAME:~-7%"=="_cinema" (echo Already converted. Skipping.& exit /b 0)
if exist "%OUT%" (echo "%NAME%_cinema.mp4" already exists, so this file is skipped. If that file is unfinished, delete it and try again.& exit /b 0)

rem V:0 is the main picture (cover art is skipped). a:0 and s:0 are the first sound and subtitle tracks.
set "V_codec_name=" & set "V_pix_fmt=" & set "V_color_transfer=" & set "A_codec_name=" & set "A_channels=" & set "S_codec_name="
for /f "usebackq tokens=1,2 delims==" %%A in (`ffprobe -v error -select_streams V:0 -show_entries stream^=codec_name^,pix_fmt^,color_transfer -of default^=nw^=1 "%IN%"`) do set "V_%%A=%%B"
for /f "usebackq tokens=1,2 delims==" %%A in (`ffprobe -v error -select_streams a:0 -show_entries stream^=codec_name^,channels -of default^=nw^=1 "%IN%"`) do set "A_%%A=%%B"
for /f "usebackq tokens=1,2 delims==" %%A in (`ffprobe -v error -select_streams s:0 -show_entries stream^=codec_name -of default^=nw^=1 "%IN%"`) do set "S_%%A=%%B"
if not defined V_codec_name (echo No video found in this file. Skipping.& exit /b 1)
set /a ACH=0
if defined A_channels set /a ACH=A_channels 2>nul

rem 8-bit H.264 is copied as is, so it keeps its quality and finishes in minutes.
set "VARGS=-c:v libx264 -preset medium -crf 20 -pix_fmt yuv420p -vf scale=trunc(iw/2)*2:trunc(ih/2)*2"
set "VNOTE=re-encoding %V_codec_name% %V_pix_fmt% to H.264. This takes a while."
if /i "%V_codec_name%"=="h264" if /i "%V_pix_fmt%"=="yuv420p" (set "VARGS=-c:v copy" & set "VNOTE=copying the H.264 video as is")
if /i "%V_codec_name%"=="h264" if /i "%V_pix_fmt%"=="yuvj420p" (set "VARGS=-c:v copy" & set "VNOTE=copying the H.264 video as is")

rem Surround sound is kept, up to 5.1, so the theater's speakers can use it. -ac 6 writes standard
rem 5.1; without it, FFmpeg stores 5.1(side) sound with an extra layout header that not every player reads.
set "AARGS=-an"
set "ANOTE=none found"
if not defined A_codec_name goto :subs
set "AARGS=-c:a aac -b:a 192k"
set "ANOTE=converting %A_codec_name% to AAC"
if %ACH% GTR 2 (set "AARGS=-c:a aac -b:a 384k -ac 6" & set "ANOTE=converting %A_codec_name% to 5.1 AAC")
if /i "%A_codec_name%"=="aac" if %ACH% LEQ 6 (set "AARGS=-c:a copy" & set "ANOTE=copying the AAC audio as is")

:subs
rem Text subtitles become a .srt file, which the theater finds by its name. Picture-based ones
rem (from Blu-rays and DVDs) can't be turned into text here.
set "SUBS="
for %%S in (subrip srt ass ssa mov_text webvtt text) do if /i "%S_codec_name%"=="%%S" set "SUBS=1"

echo Video: %VNOTE%
echo Audio: %ANOTE%
if defined S_codec_name if not defined SUBS echo Subtitles: picture-based, so they can't be saved as text. They are left out.
if defined SUBS if exist "%SUBOUT%" (set "SUBS=" & echo Subtitles: "%NAME%_cinema.srt" already exists, so it is kept.)
if defined SUBS echo Subtitles: saving the first track as "%NAME%_cinema.srt"
if /i "%V_color_transfer%"=="smpte2084" echo Note: this is an HDR video, so colors might look pale after converting.
if /i "%V_color_transfer%"=="arib-std-b67" echo Note: this is an HDR video, so colors might look pale after converting.
if defined SUBS goto :withsubs
ffmpeg -hide_banner -loglevel error -stats -i "%IN%" -map 0:V:0 -map 0:a:0? -sn -dn %VARGS% %AARGS% -movflags +faststart -n "%OUT%"
goto :checked
:withsubs
ffmpeg -hide_banner -loglevel error -stats -i "%IN%" -map 0:V:0 -map 0:a:0? -sn -dn %VARGS% %AARGS% -movflags +faststart -n "%OUT%" -map 0:s:0 -c:s srt "%SUBOUT%"
:checked
if errorlevel 1 (
  echo This file did not convert.
  if exist "%OUT%" echo Delete the unfinished "%NAME%_cinema.mp4" before trying again.
  if defined SUBS if exist "%SUBOUT%" echo Delete "%NAME%_cinema.srt" too.
  exit /b 1
)
echo Saved "%NAME%_cinema.mp4"
if defined SUBS echo Saved "%NAME%_cinema.srt"
exit /b 0

:findffmpeg
rem A fresh "winget install" might not be on this window's PATH yet, so look where winget puts it.
if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\ffmpeg.exe" (set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%PATH%" & exit /b 0)
for /d %%D in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg*") do for /d %%E in ("%%~D\*") do if exist "%%~E\bin\ffmpeg.exe" set "PATH=%%~E\bin;%PATH%"
exit /b 0

:usage
echo Drag one or more video files onto convert-for-cinema.bat in File Explorer.
echo Each one becomes a new file ending in _cinema.mp4 next to the original.
echo.
pause
exit /b 0

:noffmpeg
echo This needs FFmpeg, a free video tool. Install it once:
echo.
echo   1. Open the Start menu, type cmd and press Enter.
echo   2. Run:  winget install Gyan.FFmpeg
echo   3. Close that window, then drag your video onto this file again.
echo.
pause
exit /b 1