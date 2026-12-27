// Same helper, isolated registry keys. No user PATH changes in these test cases.
using Microsoft.Win32;
using System;

class CliPathTest {
    static void Main() {
        string root = @"Software\JieyuTest-" + Guid.NewGuid();
        string env = root + @"\Environment", state = root + @"\State", bin = @"C:\Program Files\Jieyu\bin";
        Action<string> change = cmd => {
            if (UserPath.Change(new[]{cmd, bin},env,state) != 0) throw new Exception(cmd);
        };
        try {
            if (UserPath.Change(new[]{"remove", @"C:\Foo;Bar\bin"}, env, state) != 0) throw new Exception("Unowned path refused");
            if (Registry.CurrentUser.OpenSubKey(state)!=null || Registry.CurrentUser.OpenSubKey(env)!=null) throw new Exception("Unexpected key");
            using(var key=Registry.CurrentUser.CreateSubKey(env)) key.SetValue("Path",1,RegistryValueKind.DWord);
            change("remove");
            using(var key=Registry.CurrentUser.OpenSubKey(env)) if((int)key.GetValue("Path")!=1) throw new Exception("Unowned PATH changed");
            Action<string,RegistryValueKind> write=(value,kind)=>{
                using(var key=Registry.CurrentUser.CreateSubKey(env)){
                    if(value==null)key.DeleteValue("Path",false);
                    else key.SetValue("Path",value,kind);
                }
            };
            {
                Func<string> read = () => {
                    using(var key=Registry.CurrentUser.OpenSubKey(env))return (string)key.GetValue("Path", null, RegistryValueOptions.DoNotExpandEnvironmentNames);
                };
                foreach(var value in new string[]{null,"",@"%USERPROFILE%\tools;D:\tools;",bin}) {
                    write(value,value==""?RegistryValueKind.String:RegistryValueKind.ExpandString);
                    if (read()!=value) throw new Exception("Registry could not roundtrip initial fixture: " + (value??"NULL"));
                    change("add");
                    change("add");
                    string expected=String.IsNullOrEmpty(value)||value==bin ? bin : value+";"+bin;
                    if(read()!=expected) throw new Exception("Incorrect append " + value + " actual " + read());
                    change("remove");
                    change("remove");
                    if(read()!=value) throw new Exception("Did not restore original PATH " + (value??"NULL") + " got " + (read()??"NULL"));
                }
                write("before",RegistryValueKind.String);
                using(var marker=Registry.CurrentUser.CreateSubKey(state)) marker.SetValue("JieyuCliOwnedPath",bin);
                change("add");
                write(read()+";after",RegistryValueKind.String);
                change("remove");
                if(read()!="before;after") throw new Exception("Interrupted install " + read());
                using(var key=Registry.CurrentUser.OpenSubKey(env)) if(key.GetValueKind("Path")!=RegistryValueKind.String) throw new Exception("Path type changed");
                change("retire");
                using(var key=Registry.CurrentUser.OpenSubKey(state))
                    if(key.GetValue("JieyuCliUpgradePath")!=null) throw new Exception("Unowned upgrade");
                change("add");
                change("retire");
                using(var key=Registry.CurrentUser.OpenSubKey(state))
                    if((string)key.GetValue("JieyuCliUpgradePath")!=bin || key.GetValue("JieyuCliOwnedPath")!=null || read()!="before;after")
                        throw new Exception("Lost upgrade intent");
                change("add");
                if(read()!="before;after;"+bin) throw new Exception("Did not recover upgrade");
                using(var key=Registry.CurrentUser.OpenSubKey(state,true)) {
                    if(key.GetValue("JieyuCliUpgradePath")!=null) throw new Exception("Upgrade intent not consumed");
                    key.SetValue("JieyuCliUpgradePath",bin);
                }
                change("remove");
                if(read()!="before;after") throw new Exception("Upgrade uninstall");
                using(var key=Registry.CurrentUser.OpenSubKey(state,true)) {
                    if(key.GetValue("JieyuCliOwnedPath")!=null || key.GetValue("JieyuCliUpgradePath")!=null) throw new Exception("Stale ownership");
                    key.SetValue("JieyuCliUpgradePath",bin);
                }
                change("remove");
                using(var key=Registry.CurrentUser.OpenSubKey(state))
                    if(key.GetValue("JieyuCliUpgradePath")!=null || read()!="before;after") throw new Exception("Unowned recovery");
            }
        } finally { Registry.CurrentUser.DeleteSubKeyTree(root,false); }
        Console.WriteLine("PATH restoration checks passed");
    }
}
