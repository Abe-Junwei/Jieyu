// Installer-only helper. Preserve unexpanded variables, registry type and unrelated entries.
using System;
using System.Linq;
using Microsoft.Win32;

class UserPath {
    const string Marker = "JieyuCliOwnedPath";
    const string Pending = "JieyuCliUpgradePath";
    static void ConsumeUpgrade(RegistryKey state, string bin) {
        if (bin.Equals(state.GetValue(Pending))) state.DeleteValue(Pending,false);
    }
    static int Main(string[] args) {
        return Change(args, "Environment", @"Software\Jieyu\CLI");
    }

    internal static int Change(string[] args, string environmentKey, string stateKey) {
        if (args.Length != 2 || (args[0] != "add" && args[0] != "remove" && args[0] != "retire")) return 2;
        string bin = args[1];
        if (args[0] != "add") {
            using (var prior = Registry.CurrentUser.OpenSubKey(stateKey, true)) {
                if (args[0] == "remove" && prior != null) ConsumeUpgrade(prior,bin);
                if (prior == null || !bin.Equals(prior.GetValue(Marker))) return 0;
            }
        } else if (bin.Contains(";")) return 2;
        using (var env = Registry.CurrentUser.CreateSubKey(environmentKey))
        using (var state = Registry.CurrentUser.CreateSubKey(stateKey)) {
            object raw = env.GetValue("Path", null, RegistryValueOptions.DoNotExpandEnvironmentNames);
            var kind = raw == null ? RegistryValueKind.ExpandString : env.GetValueKind("Path");
            if (kind != RegistryValueKind.String && kind != RegistryValueKind.ExpandString) return 3;
            var parts = raw == null || (string)raw == "" ? new string[0] : ((string)raw).Split(';');
            var owned = (string)state.GetValue(Marker);
            if (args[0] == "add") {
                if (parts.Any(p => String.Equals(Environment.ExpandEnvironmentVariables(p.Trim('"')).TrimEnd('\\'),bin,StringComparison.OrdinalIgnoreCase))) {
                    ConsumeUpgrade(state,bin);
                    return 0;
                }
                if (owned != null && owned != bin) return 4;
                state.SetValue(Marker,bin);
                if (raw == null) state.SetValue("InitiallyMissing",1);
                env.SetValue("Path", String.Join(";",parts.Concat(new[]{bin})),kind);
                ConsumeUpgrade(state,bin);
            } else if (owned == bin) {
                // A retry may start in a new installer process after the old files are gone.
                if (args[0] == "retire") state.SetValue(Pending,bin);
                int i = Array.LastIndexOf(parts,bin);
                if (i >= 0) {
                    if (parts.Length == 1 && state.GetValue("InitiallyMissing") != null) env.DeleteValue("Path",false);
                    else env.SetValue("Path",String.Join(";",parts.Where((p,index)=>index!=i)),kind);
                }
                state.DeleteValue(Marker,false);
                state.DeleteValue("InitiallyMissing",false);
            }
        }
        return 0;
    }
}
