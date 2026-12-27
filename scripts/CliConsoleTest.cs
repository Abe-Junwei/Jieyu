// Native runner only. Keep code page changes confined to a disposable console.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

class CliConsoleTest {
    [DllImport("kernel32.dll")] static extern bool FreeConsole();
    [DllImport("kernel32.dll")] static extern bool AllocConsole();
    [DllImport("kernel32.dll")] static extern bool SetConsoleOutputCP(uint cp);
    [DllImport("kernel32.dll")] static extern uint GetConsoleOutputCP();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateFileW(string name, uint access, int share, IntPtr security, int mode, int flags, IntPtr template);
    [DllImport("kernel32.dll")] static extern bool SetStdHandle(int id, IntPtr handle);
    [DllImport("kernel32.dll")] static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);
    [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int id);
    [DllImport("kernel32.dll")] static extern bool GetConsoleMode(IntPtr handle, out uint mode);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool ReadConsoleOutputCharacterW(IntPtr h, [Out] char[] text, int length, int xy, out int read);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern bool WriteConsoleW(IntPtr h, string text, int length, out int written, IntPtr reserved);

    static void Run(string exe, string args, int code, uint page) {
        // Redirecting stdin makes .NET Framework explicitly pass both output handles
        // in STARTUPINFO. They must be inheritable and still point at a real console.
        var start = new ProcessStartInfo(exe, args) { UseShellExecute = false, RedirectStandardInput = true };
        using (var child = Process.Start(start)) {
            child.StandardInput.Close();
            if (!child.WaitForExit(30000)) { child.Kill(); throw new TimeoutException(); }
            if (child.ExitCode != code || GetConsoleOutputCP() != page)
                throw new Exception("Unexpected exit " + child.ExitCode + " or code page " + GetConsoleOutputCP());
        }
    }

    static string Read(IntPtr screen) {
        var buffer = new char[1024];
        int read;
        if (!ReadConsoleOutputCharacterW(screen,buffer,buffer.Length,0,out read))
            throw new System.ComponentModel.Win32Exception();
        return new string(buffer,0,read).Replace(" ","").Replace("\0","");
    }

    static void Check(string exe, string args, uint page, int code, string expected) {
        FreeConsole();
        if (!AllocConsole() || !SetConsoleOutputCP(page)) throw new Exception("Console unavailable");
        var screen = CreateFileW("CONOUT$", 0xc0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
        uint mode;
        if (!GetConsoleMode(screen,out mode) || !SetHandleInformation(screen,1,1) ||
            !SetStdHandle(-11,screen) || !SetStdHandle(-12,screen))
            throw new Exception("Failed to bind console handles");
        try {
            Run(typeof(CliConsoleTest).Assembly.Location,"--probe",0,page);
            if (!Read(screen).Contains("OUT/ERR/")) throw new Exception("Console inheritance failed on " + page);
            Run(exe,args,code,page);
            var output = Read(screen);
            if (!output.Contains(expected))
                throw new Exception("Unreadable console on " + page + " exit " + code + ": " + output);
        } finally { CloseHandle(screen); }
    }

    static int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--probe") {
            int written;
            return WriteConsoleW(GetStdHandle(-11),"OUT/",4,out written,IntPtr.Zero) &&
                WriteConsoleW(GetStdHandle(-12),"ERR/",4,out written,IntPtr.Zero) ? 0 : 10;
        }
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
