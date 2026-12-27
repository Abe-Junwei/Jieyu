// Build with the Windows .NET Framework compiler. Never invoke a shell.
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;

class JieyuConsole {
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
            var stdout = child.StandardOutput.BaseStream.CopyToAsync(Console.OpenStandardOutput());
            var stderr = child.StandardError.BaseStream.CopyToAsync(Console.OpenStandardError());
            child.WaitForExit();
            Task.WaitAll(stdout, stderr);
            return child.ExitCode;
        }
    }
}
