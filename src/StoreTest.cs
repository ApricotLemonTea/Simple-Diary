// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

using System;
using System.IO;
using System.Text;

class StoreTest
{
    public static void Main()
    {
        string root = Path.Combine(Environment.CurrentDirectory, "isolation");
        var store = new Store(root);
        store.Start();
        store.Save("settings", "", "{\"accounts\":[],\"tags\":[]}");
        string sample = "{\"balance\":{},\"diary\":{},\"other\":{},\"expenses\":[]}";
        store.Save("2026-01", "2026-01-01", sample);
        store.Save("2026-01", "2026-01-02", sample);
        var p = Path.Combine(root, "records", "2026-01.json");
        if (!File.ReadAllText(p).Contains("2026-01-01"))
            throw new Exception("lost day");
        var other = Path.Combine(root, "records", "2026-02.json");
        var day = sample.Replace("[]", "[{\"category\":\"old\",\"amount\":32}]");
        store.Save("2026-01", "2026-01-02", day);
        store.Save("2026-02", "2026-02-01", day);
        string jan = File.ReadAllText(p), feb = File.ReadAllText(other);
        bool rejected = false;
        try { store.RenameCategory("old", "new", "{}"); }
        catch { rejected = true; }
        if (!rejected || File.ReadAllText(p) != jan || File.ReadAllText(other) != feb)
            throw new Exception("rename rollback failed");
        store.RenameCategory("old", "new", "{\"accounts\":[],\"tags\":[]}");
        if (File.ReadAllText(p) != jan.Replace("old", "new") ||
            File.ReadAllText(other) != feb.Replace("old", "new"))
            throw new Exception("rename failed");
        Console.WriteLine("PASS cross-month rename and rollback");
        string first = store.Backup(false);
        string settingsPath = Path.Combine(root, "settings.json");
        string originalSettings = File.ReadAllText(settingsPath);
        string originalJan = File.ReadAllText(p);
        store.Save("2026-01", "2026-01-02", sample);
        store.Save("2026-03", "2026-03-01", day);
        store.Save("settings", "", "{\"accounts\":[],\"tags\":[],\"language\":\"ja\"}");
        string latestSettings = File.ReadAllText(settingsPath);
        string latestJan = File.ReadAllText(p);
        string march = Path.Combine(root, "records", "2026-03.json");
        string second = store.Backup(false);
        if (first == second || store.VersionsList().Count != 2) throw new Exception("missing versions");
        store.Restore(first);
        if (File.Exists(march) || File.ReadAllText(settingsPath) != originalSettings ||
            File.ReadAllText(p) != originalJan) throw new Exception("restore mismatch");
        string auto = store.VersionsList().Find(id => id.Contains("_auto_"));
        store.Restore(auto);
        if (!File.Exists(march) || File.ReadAllText(settingsPath) != latestSettings ||
            File.ReadAllText(p) != latestJan) throw new Exception("automatic backup mismatch");
        File.AppendAllText(Path.Combine(root, "backup", "versions", first, "settings.json"), " ");
        bool damaged = false;
        try { store.Restore(first); } catch { damaged = true; }
        if (!damaged || File.ReadAllText(settingsPath) != latestSettings || !File.Exists(march))
            throw new Exception("damaged backup accepted");
        Console.WriteLine("PASS version restore, recovery backup and corruption check");
        bool blockedPath = false;
        try { store.DeleteBackup("../records"); } catch { blockedPath = true; }
        if (!blockedPath) throw new Exception("invalid version accepted");
        store.DeleteBackup(first);
        if (store.VersionsList().Contains(first) || !store.VersionsList().Contains(second))
            throw new Exception("wrong version deleted");
        store.Restore(second);
        if (File.ReadAllText(p) != latestJan || File.ReadAllText(settingsPath) != latestSettings)
            throw new Exception("remaining version not preserved");
        Console.WriteLine("PASS targeted backup deletion and restore");
        var versions = String.Join(",", store.VersionsList());
        store.ResetData();
        if (File.Exists(settingsPath) || Directory.GetFiles(Path.Combine(root, "records"), "*.json").Length != 0 ||
            String.Join(",", store.VersionsList()) != versions)
            throw new Exception("reset did not preserve backups");
        store.Start();
        store.Save("settings", "", "{\"accounts\":[],\"tags\":[]}");
        store.Restore(second);
        if (File.ReadAllText(p) != latestJan || File.ReadAllText(settingsPath) != latestSettings)
            throw new Exception("restore after reset failed");
        Console.WriteLine("PASS reset and restore existing version");
        File.WriteAllText(p, "bad");
        bool blocked = false;
        try
        {
            store.Save("2026-01", "2026-01-03", sample);
        }
        catch
        {
            blocked = true;
        }

        if (!blocked || File.ReadAllText(p) != "bad")
            throw new Exception("conflict failure");
        try
        {
            new Store(root).Start();
        }
        catch
        {
            Console.WriteLine("PASS month merge, conflict and corrupted JSON");
            return;
        }

        throw new Exception("invalid JSON accepted");
    }
}
