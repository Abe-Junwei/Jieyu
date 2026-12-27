// Build with the Windows .NET Framework compiler. Never invoke a shell.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;

class JieyuConsole {
    [DllImport("kernel32.dll")]
    static extern IntPtr GetStdHandle(int id);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool WriteConsoleW(IntPtr handle, string text, int count, out int written, IntPtr reserved);

    // Windows Electron can emit a CRLF before the application starts, including on
    // stderr-only errors. CLI stdout is one bounded result (at most 100 log records).
    static async Task ForwardResult(Stream source) {
        using (var result = new MemoryStream()) {
            await source.CopyToAsync(result);
            var bytes = result.GetBuffer();
            result.Position = result.Length >= 2 && bytes[0] == '\r' && bytes[1] == '\n' ? 2 : 0;
            await Forward(result, false);
        }
    }

    static async Task Forward(Stream source, bool error) {
        if (error ? Console.IsErrorRedirected : Console.IsOutputRedirected) {
            await source.CopyToAsync(error ? Console.OpenStandardError() : Console.OpenStandardOutput());
            return;
        }
        // Direct console output must not depend on or change the caller's code page.
        var handle = GetStdHandle(error ? -12 : -11);
        using (var reader = new StreamReader(source, Encoding.UTF8)) {
            var buffer = new char[4096];
            int count;
            while ((count = await reader.ReadAsync(buffer, 0, buffer.Length)) > 0) {
                for (int offset = 0; offset < count;) {
                    int written;
                    if (!WriteConsoleW(handle, new string(buffer, offset, count - offset),
                                       count - offset, out written, IntPtr.Zero) || written == 0)
                        throw new System.ComponentModel.Win32Exception();
                    offset += written;
                }
            }
        }
    }

    static string Quote(string arg) {
        var output = new StringBuilder("\"");
        int slashes = 0;
        foreach (char c in arg) {
            if (c == '\\') { slashes++; continue; }
            output.Append('\\', c == '"' ? slashes * 2 + 1 : slashes);
            output.Append(c);
            slashes = 0;
        }
        return output.Append('\\', slashes * 2).Append('"').ToString();
    }

    static int Main(string[] args) {
        var exe = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "..", "\u89e3\u8bed.exe");
        var start = new ProcessStartInfo(exe, "--jieyu-cli -- " + String.Join(" ", Array.ConvertAll(args, Quote))) {
            UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardOutput = true, RedirectStandardError = true
        };
        using (var child = Process.Start(start)) {
            var stdout = ForwardResult(child.StandardOutput.BaseStream);
            var stderr = Forward(child.StandardError.BaseStream, true);
            child.WaitForExit();
            Task.WaitAll(stdout, stderr);
            return child.ExitCode;
        }
    }
}
