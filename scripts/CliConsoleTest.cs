// Native runner only. Keep code page changes confined to a disposable console.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

class CliConsoleTest {
    [DllImport("kernel32.dll")] static extern bool FreeConsole();
    [DllImport("kernel32.dll")] static extern bool AllocConsole();
    [DllImport("kernel32.dll")] static extern bool SetConsoleOutputCP(uint cp);
    [DllImport("kernel32.dll")] static extern uint GetConsoleOutputCP();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateFileW(string name, uint access, int share, IntPtr security, int mode, int flags, IntPtr template);
    [DllImport("kernel32.dll")] static extern bool SetStdHandle(int id, IntPtr handle);
    [DllImport("kernel32.dll")] static extern bool GetConsoleMode(IntPtr handle, out uint mode);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern bool ReadConsoleOutputCharacterW(IntPtr h, StringBuilder text, int length, int xy, out int read);

    static void Check(string exe, string args, uint page, int code, string expected) {
        FreeConsole();
        if (!AllocConsole() || !SetConsoleOutputCP(page)) throw new Exception("Console unavailable");
        var screen = CreateFileW("CONOUT$", 0xc0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
        uint mode;
        if (!GetConsoleMode(screen,out mode) || !SetStdHandle(-11,screen) || !SetStdHandle(-12,screen))
            throw new Exception("Failed to bind console handles");
        var start = new ProcessStartInfo(exe, args) { UseShellExecute = false };
        using (var child = Process.Start(start)) {
            if (!child.WaitForExit(30000)) { child.Kill(); throw new TimeoutException(); }
            if (child.ExitCode != code || GetConsoleOutputCP() != page)
                throw new Exception("Exit or output code page changed");
        }
        var buffer = new StringBuilder(4096);
        int read;
        if (!ReadConsoleOutputCharacterW(screen,buffer,4095,0,out read) ||
            !buffer.ToString().Replace(" ","").Contains(expected))
            throw new Exception("Unreadable console on " + page + " exit " + code + ": " + buffer.ToString().Trim());
        CloseHandle(screen);
    }

    static int Main(string[] args) {
        try {
            foreach (uint page in new uint[]{936,65001}) {
                Check(args[0], "inspect \"" + args[1] + "\"", page, 0, "\u683c\u5f0f\u7248\u672c");
                Check(args[0], "doctor \"" + args[1] + "-missing\"", page, 4, "\u4e0d\u662f\u89e3\u8bed\u9879\u76ee\u5e93");
            }
            return 0;
        } catch (Exception e) {
            File.WriteAllText(args[2],e.ToString());
            return 1;
        }
    }
}
