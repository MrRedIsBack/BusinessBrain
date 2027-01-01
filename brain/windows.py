"""The few things that are specific to Windows. They do nothing anywhere else."""
import os
import subprocess
import sys
from pathlib import Path

ON_WINDOWS = sys.platform == "win32"


def prefers_dark():
    """True if Windows itself (taskbar and Start) or its apps are set to dark."""
    if not ON_WINDOWS:
        return False
    import winreg
    try:
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                            r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize") as key:
            for name in ("SystemUsesLightTheme", "AppsUseLightTheme"):
                try:
                    if winreg.QueryValueEx(key, name)[0] == 0:
                        return True
                except FileNotFoundError:
                    continue
    except OSError:
        pass
    return False


def shortcut_path():
    return Path(os.environ["APPDATA"]) / "Microsoft/Windows/Start Menu/Programs/BusinessBrain.lnk"


def add_to_start_menu():
    """Point a Start menu shortcut at this .exe, so Windows search finds the app.

    Runs at every start, so moving the .exe and opening it once repairs the shortcut.
    Returns True if the shortcut is there afterwards.
    """
    if not ON_WINDOWS or not getattr(sys, "frozen", False):
        return False
    script = ("$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:BB_LINK);"
              "if ($s.TargetPath -ne $env:BB_EXE) { $s.TargetPath = $env:BB_EXE;"
              "$s.WorkingDirectory = Split-Path $env:BB_EXE; $s.Description = 'BusinessBrain'; $s.Save() }")
    link = shortcut_path()
    try:
        # Paths go in through the environment, so odd characters in them can't change the command.
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", script], timeout=60, check=True,
                       env={**os.environ, "BB_LINK": str(link), "BB_EXE": sys.executable},
                       stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                       creationflags=subprocess.CREATE_NO_WINDOW)
    except (OSError, subprocess.SubprocessError):
        return False
    return link.exists()
