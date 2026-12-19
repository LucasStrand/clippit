using System.IO;
using System.Diagnostics;
using System.Text.Json;
using Wox.Plugin;

namespace Clippit;

public class Main : IPlugin, IPluginI18n
{
    public static string PluginID => "D25475D011194FC099EA0C2068101212";
    public string Name => "Clippit";
    public string Description => "Desktop notes, searches and macros. Type !settings to edit.";
    public string GetTranslatedPluginTitle() => Name;
    public string GetTranslatedPluginDescription() => Description;
    private PluginInitContext context = null!;
    private string dir = "";
    private readonly string config = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        "Clippit", "commands.json");
    private record Shortcut(string key, string name, string type, bool? enabled = null);
    private record Launcher(string exe, string root);

    public void Init(PluginInitContext context)
    {
        this.context = context;
        dir = context.CurrentPluginMetadata.PluginDirectory;
    }

    private Shortcut[] ReadActions()
    {
        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(config));
            return doc.RootElement.GetProperty("actions").Deserialize<Shortcut[]>() ?? [];
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException or KeyNotFoundException)
        {
            return [];
        }
    }

    public List<Result> Query(Query query)
    {
        var raw = string.IsNullOrEmpty(query.RawUserQuery) ? query.RawQuery ?? "" : query.RawUserQuery;
        if (raw.Length == 0 || char.IsLetterOrDigit(raw[0])) return [];
        var actions = ReadActions().Append(new Shortcut("!settings", "Command settings", "settings"));
        foreach (var a in actions.OrderByDescending(a => a.key.Length))
        {
            if (!raw.StartsWith(a.key, StringComparison.OrdinalIgnoreCase)) continue;
            if (a.enabled == false || (a.enabled == null && a.key.Equals("!ai4", StringComparison.OrdinalIgnoreCase))) return [];
            var rest = raw[a.key.Length..];
            if (a.type != "note" && rest.Length > 0 && !char.IsWhiteSpace(rest[0])) continue;
            if (a.type == "note" && raw.StartsWith("##") && a.key == "#") continue;
            var text = rest.Trim();
            return [new Result {
                Title = text.Length == 0 ? a.name : text,
                SubTitle = "Clippit · " + a.name,
                IcoPath = Path.Combine(dir, "icon.png"),
                Score = 10000,
                Action = _ => (a.type != "note" || text.Length > 0) && Launch(raw)
            }];
        }
        return [];
    }

    private bool Launch(string raw)
    {
        try
        {
            var target = JsonSerializer.Deserialize<Launcher>(File.ReadAllText(Path.Combine(dir, "launcher.json")))!;
            var psi = new ProcessStartInfo(target.exe) { UseShellExecute = false, WorkingDirectory = target.root };
            psi.Environment.Remove("ELECTRON_RUN_AS_NODE");
            psi.ArgumentList.Add(target.root);
            psi.ArgumentList.Add("--clippit-command=" + raw);
            using var child = Process.Start(psi);
            return child != null;
        }
        catch (Exception e)
        {
            context.API.ShowMsg(Name, e.Message, string.Empty, false);
            return false;
        }
    }
}
