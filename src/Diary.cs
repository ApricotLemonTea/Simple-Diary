// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

using System;
using System.IO;
using System.Threading.Tasks;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Map = System.Collections.Generic.Dictionary<string, object>;

class Store
{
    readonly string root;
    readonly JavaScriptSerializer json = new JavaScriptSerializer
    {
        MaxJsonLength = int.MaxValue
    };
    readonly Dictionary<string, string> originals = new Dictionary<string, string>();
    public Store(string dir)
    {
        root = dir;
        Directory.CreateDirectory(Path.Combine(root, "records"));
    }

    string FileFor(string key)
    {
        if (key == "settings")
            return Path.Combine(root, "settings.json");
        if (!Regex.IsMatch(key, @"\A[0-9]{4}-(0[1-9]|1[012])\z"))
            throw new Exception("月份无效");
        return Path.Combine(root, "records", key + ".json");
    }

    string Read(string path)
    {
        return File.Exists(path) ? File.ReadAllText(path, new UTF8Encoding(false, true)) : null;
    }

    Map Load(string key)
    {
        string raw = Read(FileFor(key));
        originals[key] = raw;
        if (raw == null)
            return null;
        try
        {
            Map m = json.DeserializeObject(raw) as Map;
            if (m == null)
                throw new Exception();
            return m;
        }
        catch
        {
            throw new Exception(key + ".json 读取失败，请检查文件内容。原文件已保留。");
        }
    }

    public object Start()
    {
        var records = new Map();
        foreach (string path in Directory.GetFiles(Path.Combine(root, "records"), "*.json"))
        {
            string k = Path.GetFileNameWithoutExtension(path);
            var month = Load(k);
            foreach (var row in month)
            {
                DateTime dt;
                if (!row.Key.StartsWith(k + "-") ||
                    !DateTime.TryParseExact(
                        row.Key, "yyyy-MM-dd",
                        System.Globalization.CultureInfo.InvariantCulture,
                        System.Globalization.DateTimeStyles.None, out dt) ||
                    !(row.Value is Map))
                    throw new Exception(k + ".json 日期或记录格式错误");
                records.Add(row.Key, row.Value);
            }
        }

        var settings = Load("settings");
        if (settings == null && records.Count > 0)
            throw new Exception("缺少 settings.json，请先恢复原有设置文件。");
        return new
        {
            systemLanguage = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName,
            settings = settings,
            records = records,
            folder = root
        };
    }

    // Only rewrite whitespace outside string literals. Preserve number spelling and escapes.
    public static string Pretty(string raw)
    {
        var output = new StringBuilder(raw.Length);
        int depth = 0;
        bool quoted = false;
        char previous = '\0';
        for (int i = 0; i < raw.Length; i++)
        {
            char c = raw[i];
            if (quoted)
            {
                output.Append(c);
                if (c == '\\')
                    output.Append(raw[++i]);
                else if (c == '"')
                    quoted = false;
                continue;
            }
            if (char.IsWhiteSpace(c))
                continue;
            bool opening = c == '{' || c == '[';
            bool closing = c == '}' || c == ']';
            bool first = previous == '{' || previous == '[';
            if (closing)
                depth--;
            if ((closing && !first) || (!closing && first) || previous == ',')
                output.Append('\n').Append(' ', depth * 2);
            output.Append(c);
            if (c == ':')
                output.Append(' ');
            if (opening)
                depth++;
            quoted = c == '"';
            previous = c;
        }
        return output.Append('\n').ToString();
    }


    public void Save(string key, string date, string raw)
    {
        string path = FileFor(key), old;
        originals.TryGetValue(key, out old);
        if (Read(path) != old)
            throw new Exception("文件已被其他程序修改，请重新打开应用后再试。");
        var item = json.DeserializeObject(raw) as Map;
        if (item == null)
            throw new Exception("数据格式错误");
        if (key != "settings")
        {
            DateTime parsed;
            if (!Regex.IsMatch(date, @"\A[0-9]{4}-[0-9]{2}-[0-9]{2}\z") ||
                !date.StartsWith(key + "-") ||
                !DateTime.TryParseExact(
                    date, "yyyy-MM-dd",
                    System.Globalization.CultureInfo.InvariantCulture,
                    System.Globalization.DateTimeStyles.None, out parsed) ||
                !item.ContainsKey("balance") ||
                !item.ContainsKey("diary"))
                throw new Exception("记录格式错误");
            var month = old == null ? new Map() : (Map)json.DeserializeObject(old);
            month[date] = item;
            raw = json.Serialize(month);
        }
        else if (!item.ContainsKey("accounts") || !item.ContainsKey("tags"))
            throw new Exception("设置格式错误");
        Write(key, old, Pretty(raw));
    }


    string Versions { get { return Path.Combine(root, "backup", "versions"); } }
    const string VersionPattern = @"\A\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}_(manual|auto)_[0-9a-f]{32}\z";

    public List<string> VersionsList()
    {
        var list = new List<string>();
        if (Directory.Exists(Versions))
            foreach (string path in Directory.GetDirectories(Versions))
            {
                string id = Path.GetFileName(path);
                if (Regex.IsMatch(id, VersionPattern)) list.Add(id);
            }
        list.Sort(StringComparer.Ordinal);
        list.Reverse();
        return list;
    }

    static string Digest(string text)
    {
        using (var sha = System.Security.Cryptography.SHA256.Create())
            return Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(text)));
    }

    void CheckCurrent()
    {
        foreach (var pair in originals)
            if (Read(FileFor(pair.Key)) != pair.Value)
                throw new Exception("文件已被其他程序修改，请重新打开应用后再试。");
        foreach (string path in Directory.GetFiles(Path.Combine(root, "records"), "*.json"))
            if (!originals.ContainsKey(Path.GetFileNameWithoutExtension(path)))
                throw new Exception("文件已变化，请重新打开应用");
    }

    public string Backup(bool automatic)
    {
        CheckCurrent();
        if (!originals.ContainsKey("settings") || originals["settings"] == null)
            throw new Exception("缺少 settings.json，请先恢复原有设置文件。");
        string id = DateTime.Now.ToString("yyyy-MM-dd_HH-mm-ss-fff", System.Globalization.CultureInfo.InvariantCulture)
            + (automatic ? "_auto_" : "_manual_") + Guid.NewGuid().ToString("N");
        string staging = Path.Combine(Versions, id + ".tmp");
        var copy = new Store(staging);
        var hashes = new Dictionary<string, string>();
        foreach (var pair in originals)
        {
            if (pair.Value == null) continue;
            copy.Write(pair.Key, null, pair.Value);
            hashes.Add(pair.Key, Digest(pair.Value));
        }
        File.WriteAllText(Path.Combine(staging, "manifest.json"), json.Serialize(hashes));
        CheckCurrent();
        Directory.Move(staging, Path.Combine(Versions, id));
        return id;
    }

    public void DeleteBackup(string id)
    {
        const string invalid = "无法安全删除该备份，请检查备份目录。";
        if (!Regex.IsMatch(id, VersionPattern)) throw new Exception(invalid);
        string folder = Path.Combine(Versions, id);
        string records = Path.Combine(folder, "records");
        foreach (string path in new[] { Path.Combine(root, "backup"), Versions, folder })
            if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new Exception(invalid);

        // Only remove files belonging to this version. Never follow links or recurse.
        var files = new List<string>();
        foreach (string path in Directory.GetFileSystemEntries(folder))
        {
            var attrs = File.GetAttributes(path);
            if ((attrs & FileAttributes.ReparsePoint) != 0) throw new Exception(invalid);
            if (path == records && (attrs & FileAttributes.Directory) != 0)
            {
                foreach (string month in Directory.GetFileSystemEntries(records))
                {
                    if (!Regex.IsMatch(Path.GetFileName(month), @"\A[0-9]{4}-(0[1-9]|1[012])\.json\z") ||
                        (File.GetAttributes(month) & (FileAttributes.Directory | FileAttributes.ReparsePoint)) != 0)
                        throw new Exception(invalid);
                    files.Add(month);
                }
            }
            else if ((attrs & FileAttributes.Directory) == 0 &&
                     (Path.GetFileName(path) == "settings.json" || Path.GetFileName(path) == "manifest.json"))
                files.Add(path);
            else throw new Exception(invalid);
        }
        foreach (string file in files) File.Delete(file);
        if (Directory.Exists(records)) Directory.Delete(records);
        Directory.Delete(folder);
    }

    public void Restore(string id)
    {
        if (!Regex.IsMatch(id, VersionPattern)) throw new Exception("备份不完整或已损坏");
        string folder = Path.Combine(Versions, id);
        Store copy;
        try
        {
            if (!Directory.Exists(Path.Combine(folder, "records"))) throw new InvalidDataException();
            copy = new Store(folder);
            copy.Start();
            var hashes = json.Deserialize<Dictionary<string, string>>(Read(Path.Combine(folder, "manifest.json")));
            if (hashes.Count != copy.originals.Count || copy.originals["settings"] == null)
                throw new InvalidDataException();
            foreach (var pair in copy.originals)
                if (hashes[pair.Key] != Digest(pair.Value)) throw new InvalidDataException();
        }
        catch { throw new Exception("备份不完整或已损坏"); }

        // Keep a complete recovery point, including months absent from the chosen version.
        Backup(true);
        ApplySnapshot(copy.originals, "回滚未完成，请使用恢复前的自动备份。");
    }

    public void ResetData()
    {
        // Only operate on the loaded live files. Never traverse the backup directory.
        if ((File.GetAttributes(Path.Combine(root, "records")) & FileAttributes.ReparsePoint) != 0)
            throw new Exception("记录目录无效");
        CheckCurrent();
        ApplySnapshot(new Dictionary<string, string>(), "初始化回滚未完成，请检查数据文件。");
    }

    void ApplySnapshot(Dictionary<string, string> target, string rollbackError)
    {
        var before = new Dictionary<string, string>(originals);
        var keys = new HashSet<string>(before.Keys);
        keys.UnionWith(target.Keys);
        var written = new Stack<string>();
        try
        {
            foreach (string key in keys)
            {
                string value;
                target.TryGetValue(key, out value);
                if (ApplyVersionFile(key, value)) written.Push(key);
            }
        }
        catch
        {
            bool failed = false;
            foreach (string key in written)
            {
                string value;
                before.TryGetValue(key, out value);
                try { ApplyVersionFile(key, value); }
                catch { failed = true; }
            }
            if (failed) throw new Exception(rollbackError);
            throw;
        }
    }

    bool ApplyVersionFile(string key, string value)
    {
        string old;
        originals.TryGetValue(key, out old);
        if (old == value) return false;
        if (value != null) Write(key, old, value);
        else
        {
            string path = FileFor(key);
            if (Read(path) != old) throw new Exception("文件已变化，请重新打开应用");
            File.Delete(path);
            originals.Remove(key);
        }
        return true;
    }

    public void RenameCategory(string from, string to, string settings)
    {
        if (String.IsNullOrWhiteSpace(from) || String.IsNullOrWhiteSpace(to))
            throw new Exception("数据格式错误");
        var changes = new Dictionary<string, string>();
        var previous = new Dictionary<string, string>();
        foreach (string path in Directory.GetFiles(Path.Combine(root, "records"), "*.json"))
        {
            string key = Path.GetFileNameWithoutExtension(path), raw;
            if (!originals.TryGetValue(key, out raw) || Read(path) != raw)
                throw new Exception("文件已被其他程序修改，请重新打开应用后再试。");
            var month = (Map)json.DeserializeObject(raw);
            bool changed = false;
            foreach (Map day in month.Values)
            {
                object rows;
                if (!day.TryGetValue("expenses", out rows) || rows == null) continue;
                foreach (Map row in (object[])rows)
                {
                    object category;
                    if (row.TryGetValue("category", out category) && category is string &&
                        ((string)category).Trim() == from)
                    {
                        row["category"] = to;
                        changed = true;
                    }
                }
            }
            if (changed)
            {
                previous[key] = raw;
                changes[key] = Pretty(json.Serialize(month));
            }
        }
        foreach (var entry in originals)
            if (entry.Value != null && !File.Exists(FileFor(entry.Key)))
                throw new Exception("文件已变化，请重新打开应用");
        var written = new Stack<string>();
        try
        {
            foreach (var change in changes)
            {
                Write(change.Key, previous[change.Key], change.Value);
                written.Push(change.Key);
            }
            Save("settings", "", settings);
        }
        catch
        {
            foreach (string key in written)
                Write(key, changes[key], previous[key]);
            throw;
        }
    }

    void Write(string key, string old, string raw)
    {
        string path = FileFor(key);
        string tmp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(tmp, raw, new UTF8Encoding(false));
            if (Read(tmp) != raw || !(json.DeserializeObject(Read(tmp)) is Map))
                throw new Exception("写入校验失败");
            if (Read(path) != old)
                throw new Exception("文件已变化，请重新打开应用");
            if (old == null)
                File.Move(tmp, path);
            else
                File.Replace(tmp, path, null);
            originals[key] = raw;
        }
        finally
        {
            if (File.Exists(tmp))
                File.Delete(tmp);
        }
    }
}

class Diary : Form
{
    static readonly string UiLanguage = ReadLanguage();

    static string ReadLanguage()
    {
        try
        {
            string path = Path.Combine(Application.StartupPath, "data", "settings.json");
            if (File.Exists(path))
            {
                var settings = new JavaScriptSerializer().DeserializeObject(File.ReadAllText(path)) as Map;
                object value;
                if (settings != null && settings.TryGetValue("language", out value))
                {
                    string code = value as string;
                    if (code == "zh" || code == "ja" || code == "en") return code;
                }
            }
        }
        catch (Exception) { /* Store reports invalid settings after startup. */ }
        string system = System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
        return system == "zh" || system == "ja" ? system : "en";
    }

    static string Ui(string zh, string ja, string en)
    {
        return UiLanguage == "zh" ? zh : UiLanguage == "ja" ? ja : en;
    }

    // A .local host delays WebView2 navigation on some Windows setups.
    const string LocalHost = "diary.example";
    const string HomeUrl = "https://" + LocalHost + "/index.html";
    readonly Label loading = new Label
    {
        Dock = DockStyle.Fill,
        Text = Ui("正在打开日记…", "日記を開いています…", "Opening diary…"),
        TextAlign = ContentAlignment.MiddleCenter,
        Font = new Font("Microsoft YaHei UI", 11),
        ForeColor = Color.FromArgb(66, 102, 108),
        BackColor = Color.FromArgb(243, 246, 249)
    };

    WebView2 view = new WebView2
    {
        Dock = DockStyle.Fill
    };
    string root = AppDomain.CurrentDomain.BaseDirectory;
    Store store;
    bool dirty = false;
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();
    // Startup problems can occur before the HTML dialog host exists.
    static void StartupNotice(Form owner, string text)
    {
        using (var box = new Form())
        {
            box.Text = Ui("日记", "日記", "Diary");
            box.StartPosition = owner == null ? FormStartPosition.CenterScreen : FormStartPosition.CenterParent;
            box.FormBorderStyle = FormBorderStyle.FixedDialog;
            box.MinimizeBox = false;
            box.MaximizeBox = false;
            box.ShowInTaskbar = false;
            box.BackColor = Color.White;
            box.ClientSize = new Size(420, 184);
            box.Font = new Font("Microsoft YaHei UI", 10);
            var description = new Label
            {
                Text = text,
                Size = new Size(380, 105),
                Location = new Point(20, 16),
                AutoEllipsis = true
            };
            var ok = new Button
            {
                Text = Ui("知道了", "OK", "OK"),
                Location = new Point(300, 130),
                Size = new Size(100, 36),
                DialogResult = DialogResult.OK,
                BackColor = Color.Teal,
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat
            };
            box.Controls.Add(description);
            box.Controls.Add(ok);
            box.AcceptButton = ok;
            box.ShowDialog(owner);
        }
    }

    [STAThread]
    static void Main()
    {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var single = new System.Threading.Mutex(false, @"Local\Diary_" + Application.StartupPath.ToUpperInvariant().GetHashCode()))
        {
            try
            {
                if (!single.WaitOne(0))
                {
                    StartupNotice(null, Ui("日记已在运行。", "日記は既に起動しています。", "Diary is already running."));
                    return;
                }
            }
            catch (System.Threading.AbandonedMutexException)
            {
            }

            Application.Run(new Diary());
        }
    }

    Diary()
    {
        BackColor = view.BackColor = loading.BackColor;
        // The controller can paint before the managed background property takes effect.
        Environment.SetEnvironmentVariable("WEBVIEW2_DEFAULT_BACKGROUND_COLOR", BackColor.ToArgb().ToString("X8"));
        view.DefaultBackgroundColor = BackColor;
        Text = Ui("日记", "日記", "Diary");
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(
            Math.Min(1280, Screen.PrimaryScreen.WorkingArea.Width - 40),
            Math.Min(860, Screen.PrimaryScreen.WorkingArea.Height - 80));
        MinimumSize = new Size(820, 600);
        Controls.Add(view);
        Controls.Add(loading);
        loading.BringToFront();
        FormClosing += (s, e) =>
        {
            if (!dirty || e.CloseReason != CloseReason.UserClosing)
                return;
            e.Cancel = true;
            view.CoreWebView2.ExecuteScriptAsync("window.requestDiaryExit()");
        };
    }

    string ReadSnapshot()
    {
        var json = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        try
        {
            return json.Serialize(new { result = store.Start() });
        }
        catch (Exception err)
        {
            return json.Serialize(new { error = err.Message });
        }
    }

    protected override async void OnShown(EventArgs args)
    {
        base.OnShown(args);
        try
        {
            store = new Store(Path.Combine(root, "data"));
            // Parse and serialize the first snapshot while WebView2 starts.
            var snapshot = Task.Run(new Func<string>(ReadSnapshot));
            var env = await CoreWebView2Environment.CreateAsync(
                null,
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DiaryLocal", "WebView"));
            await view.EnsureCoreWebView2Async(env);
            var web = view.CoreWebView2;
            web.SetVirtualHostNameToFolderMapping(
                LocalHost,
                Path.Combine(root, "ui"),
                CoreWebView2HostResourceAccessKind.Deny);
            web.Settings.AreDefaultContextMenusEnabled = false;
            web.Settings.AreBrowserAcceleratorKeysEnabled = false;
            web.Settings.IsStatusBarEnabled = false;
            web.Settings.IsSwipeNavigationEnabled = false;
            using (var graphics = CreateGraphics())
            {
                view.ZoomFactor = Math.Max(0.75, Math.Min(1.0, ClientSize.Width * 96.0 / graphics.DpiX / 1070));
            }

            web.NavigationStarting += (s, e) =>
            {
                if (e.Uri != HomeUrl)
                    e.Cancel = true;
            };
            web.NewWindowRequested += (s, e) =>
            {
                e.Handled = true;
                const string author = "https://github.com/ApricotLemonTea";
                if (!e.IsUserInitiated || web.Source != HomeUrl ||
                    (e.Uri != author && e.Uri != author + "?tab=repositories"))
                    return;
                try
                {
                    System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(e.Uri) { UseShellExecute = true });
                }
                catch (System.ComponentModel.Win32Exception err)
                {
                    MessageBox.Show(this, err.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            };
            web.WebMessageReceived += async (s, e) =>
            {
                if (e.Source != HomeUrl)
                    return;
                var js = new JavaScriptSerializer
                {
                    MaxJsonLength = int.MaxValue
                };
                try
                {
                    var m = js.Deserialize<Dictionary<string, string>>(e.WebMessageAsJson);
                    if (m["op"] == "painted")
                    {
                        loading.Visible = false;
                        return;
                    }

                    if(m["op"]=="dirty")
                    {
                        dirty = m["value"] == "yes";
                        return;
                    }

                    if (m["op"] == "exit")
                    {
                        dirty = false;
                        BeginInvoke(new Action(Close));
                        return;
                    }

                    if (m["op"] == "read")
                    {
                        string response = snapshot == null ? ReadSnapshot() : await snapshot;
                        snapshot = null;
                        if (IsDisposed || Disposing)
                            return;
                        web.PostWebMessageAsJson(response);
                        return;
                    }

                    object result = null;
                    if (m["op"] == "backup")
                        result = store.Backup(false);
                    else if (m["op"] == "versions")
                        result = store.VersionsList();
                    else if (m["op"] == "resetData")
                        store.ResetData();
                    else if (m["op"] == "deleteBackup")
                        store.DeleteBackup(m["key"]);
                    else if (m["op"] == "restore")
                        store.Restore(m["key"]);
                    else if (m["op"] == "renameCategory")
                        store.RenameCategory(m["key"], m["date"], m["raw"]);
                    else if (m["op"] == "save")
                        store.Save(m["key"], m["date"], m["raw"]);
                    else
                        throw new Exception("未知操作");
                    web.PostWebMessageAsJson(js.Serialize(new { result = result }));
                }
                catch (Exception err)
                {
                    web.PostWebMessageAsJson(js.Serialize(new { error = err.Message }));
                }
            };
            await web.AddScriptToExecuteOnDocumentCreatedAsync("window.diaryLanguage = '" + UiLanguage + "';");
            web.DocumentTitleChanged += (titleSender, titleArgs) =>
            {
                string title = web.DocumentTitle;
                if (title == "日记" || title == "日記" || title == "Diary") Text = title;
            };
            web.Navigate(HomeUrl);
        }
        catch (Exception err)
        {
            if (IsDisposed || Disposing)
                return;
            StartupNotice(this,err.Message);
            Close();
        }
    }
}
