@echo off
rem 生成 Netlify 可上传的站点：build-netlify.cmd https://你的站点.netlify.app
rem 不带参数时沿用默认地址（GitHub Pages），用于本地预览。
setlocal
set "NODE=C:\Users\HP\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if not "%~1"=="" set "SITE_URL=%~1"
cd /d "%~dp0"
"%NODE%" scripts\build-site.mjs
if errorlevel 1 (
  echo 构建失败
  exit /b 1
)
if exist "dsh-plugins-site.zip" del "dsh-plugins-site.zip"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\make-zip.ps1" -Source "%~dp0site" -Destination "%~dp0dsh-plugins-site.zip"
echo.
echo 站点目录: %CD%\site
echo 压缩包:   %CD%\dsh-plugins-site.zip
echo.
echo 上传方式二选一:
echo   1) 打开 https://app.netlify.com/drop 把 site 文件夹拖进去
echo   2) 安装 Netlify CLI 后执行: netlify deploy --dir=site --prod
endlocal
