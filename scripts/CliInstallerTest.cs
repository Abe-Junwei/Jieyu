// Windows runner only. Use the installed NSIS UI, not a second implementation of its choices.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Text;
using System.Threading;

public static class CliInstallerTest {
    delegate bool Callback(IntPtr window, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, Callback callback, IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr parent, int id);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr window,StringBuilder text,int length);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h,int msg,int param,StringBuilder text);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,int msg,int param,IntPtr value);
    [DllImport("userenv.dll",SetLastError=true)] static extern bool CreateEnvironmentBlock(out IntPtr block, IntPtr token, bool inherit);
    [DllImport("userenv.dll")] static extern bool DestroyEnvironmentBlock(IntPtr block);

    public static string FreshPath() {
        using (var identity = WindowsIdentity.GetCurrent()) {
            IntPtr block;
            if (!CreateEnvironmentBlock(out block,identity.Token,false)) throw new System.ComponentModel.Win32Exception();
            try {
                for (var current = block;;) {
                    string entry = Marshal.PtrToStringUni(current);
                    if (String.IsNullOrEmpty(entry)) throw new Exception("PATH missing");
                    if (entry.StartsWith("Path=",StringComparison.OrdinalIgnoreCase)) return entry.Substring(5);
                    current = IntPtr.Add(current,(entry.Length+1)*2);
                }
            } finally { DestroyEnvironmentBlock(block); }
        }
    }

    const int GetCheck=0xF0, SetCheck=0xF1, Click=0xF5, GetText=13;
    static bool Checked(IntPtr button) {
        return SendMessage(button,GetCheck,0,null).ToInt32()==1;
    }

    public static void Install(string exe, string destination) {
        // The builder's init and assisted page parse /currentuser and --currentuser respectively.
        var start = new ProcessStartInfo(exe,"/currentuser --currentuser /D="+destination) { UseShellExecute=false };
        using (var job=Process.Start(start)) {
            bool selected=false, finished=false;
            var timer=Stopwatch.StartNew();
            while (!job.WaitForExit(100)) {
                if (timer.Elapsed.TotalSeconds>180) { job.Kill(); throw new TimeoutException("NSIS installer"); }
                job.Refresh();
                var window=job.MainWindowHandle;
                var next=GetDlgItem(window,1);
                if (finished || next==IntPtr.Zero || !IsWindowEnabled(next)) continue;
                IntPtr option=IntPtr.Zero, launch=IntPtr.Zero;
                EnumChildWindows(window,delegate(IntPtr child,IntPtr unused) {
                    if (!IsWindowVisible(child)) return true;
                    var text=new StringBuilder(512);
                    GetClassName(child,text,text.Capacity);
                    if (!String.Equals(text.ToString(),"Button",StringComparison.OrdinalIgnoreCase)) return true;
                    SendMessage(child,GetText,text.Capacity,text);
                    if (text.ToString().Contains("PATH")) option=child;
                    else if (Checked(child)) launch=child;
                    return true;
                },IntPtr.Zero);
                if (!selected && option!=IntPtr.Zero) {
                    if (Checked(option)) throw new Exception("PATH opted in by default");
                    SendMessage(option,Click,0,null);
                    if (!Checked(option)) throw new Exception("Cannot opt in");
                    selected=true;
                    PostMessage(next,Click,0,IntPtr.Zero);
                } else if (selected && option==IntPtr.Zero && launch!=IntPtr.Zero) {
                    // The assisted installer has a checked Run option on the finish page.
                    SendMessage(launch,SetCheck,0,null);
                    finished=true;
                    PostMessage(next,Click,0,IntPtr.Zero);
                }
            }
            if (!selected || job.ExitCode!=0) throw new Exception("Interactive installation failed");
        }
    }
}
