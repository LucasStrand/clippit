using System.Diagnostics;
using System.Text;
using Wox.Plugin;

namespace JotitPlugin;

public class Main : IPlugin, IPluginI18n
{
    public static string PluginID => "7C3E8A1F4B2D4E6A9F0C1D2E3F4A5B6C";

    private PluginInitContext? _context;

    public string Name => "jotit";

    public string Description => "Append with #text, or open a search with !g !ai !ant !xai !alphabet";

    public string GetTranslatedPluginTitle() => Name;

    public string GetTranslatedPluginDescription() => Description;

    public void Init(PluginInitContext context)
    {
        _context = context;
    }

    private static readonly (string Bang, string Title, string Home, string Search)[] Bangs =
    [
        ("!alphabet", "Gemini", "https://gemini.google.com/app", "https://gemini.google.com/app?q="),
        ("!ant", "Claude", "https://claude.ai/new", "https://claude.ai/new?q="),
        ("!xai", "Grok", "https://grok.com/", "https://grok.com/?q="),
        ("!ai", "ChatGPT", "https://chatgpt.com/", "https://chatgpt.com/?q="),
        ("!g", "Google", "https://www.google.com/", "https://www.google.com/search?q="),
    ];

    public List<Result> Query(Query query)
    {
        var raw = query?.RawUserQuery;
        if (string.IsNullOrEmpty(raw))
            raw = query?.RawQuery ?? "";
        var icon = IconPath();
        if (TryBang(raw, out var bang, out var searchText))
        {
            var title = searchText.Length == 0 ? bang.Title : searchText;
            var subtitle = searchText.Length == 0 ? "Open " + bang.Title : bang.Title;
            return
            [
                new Result
                {
                    Title = title,
                    SubTitle = subtitle,
                    IcoPath = icon,
                    Score = 10000,
                    Action = _ => Open(bang, searchText),
                },
            ];
        }

        if (!raw.StartsWith('#'))
            return [];

        var text = raw[1..].Trim();
        if (text.Length == 0)
        {
            return
            [
                new Result
                {
                    Title = "#text",
                    SubTitle = "Text to append to the eureka README",
                    IcoPath = icon,
                    Score = 10000,
                    Action = _ => false,
                },
            ];
        }

        return
        [
            new Result
            {
                Title = text,
                SubTitle = "Append to the eureka README",
                IcoPath = icon,
                Score = 10000,
                Action = _ => Jot(text),
            },
        ];
    }

    private static bool TryBang(string raw, out (string Bang, string Title, string Home, string Search) bang, out string text)
    {
        foreach (var candidate in Bangs)
        {
            if (!raw.StartsWith(candidate.Bang, StringComparison.OrdinalIgnoreCase))
                continue;
            if (raw.Length == candidate.Bang.Length)
            {
                bang = candidate;
                text = "";
                return true;
            }

            if (raw[candidate.Bang.Length] != ' ')
                continue;
            bang = candidate;
            text = raw[(candidate.Bang.Length + 1)..].Trim();
            return true;
        }

        bang = default;
        text = "";
        return false;
    }

    private bool Open((string Bang, string Title, string Home, string Search) bang, string text)
    {
        var url = text.Length == 0 ? bang.Home : bang.Search + Uri.EscapeDataString(text);
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        return true;
    }

    private bool Jot(string raw)
    {
        var dir = Path.GetDirectoryName(typeof(Main).Assembly.Location);
        if (string.IsNullOrEmpty(dir))
        {
            Show("jotit plugin folder is missing");
            return false;
        }

        var exe = Path.Combine(dir, "jotit.exe");
        if (!File.Exists(exe))
        {
            Show("jotit.exe is not next to the plugin");
            return false;
        }

        var psi = new ProcessStartInfo
        {
            FileName = exe,
            Arguments = Quote(raw),
            WorkingDirectory = dir,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardError = true,
            RedirectStandardOutput = true,
        };

        using var process = Process.Start(psi);
        if (process == null)
        {
            Show("could not start jotit");
            return false;
        }

        var errTask = process.StandardError.ReadToEndAsync();
        var outTask = process.StandardOutput.ReadToEndAsync();
        if (!process.WaitForExit(30000))
        {
            try
            {
                process.Kill(entireProcessTree: true);
            }
            catch (InvalidOperationException)
            {
            }

            Show("jotit timed out");
            return false;
        }

        if (process.ExitCode == 0)
            return true;

        var err = errTask.GetAwaiter().GetResult().Trim();
        if (err.Length == 0)
            err = outTask.GetAwaiter().GetResult().Trim();
        Show(err.Length == 0 ? "jotit failed" : err);
        return false;
    }

    private void Show(string message)
    {
        _context?.API.ShowMsg("jotit", message, string.Empty, false);
    }

    private string IconPath()
    {
        var dir = _context?.CurrentPluginMetadata.PluginDirectory;
        if (string.IsNullOrEmpty(dir))
            return "Images\\jotit.dark.png";
        return Path.Combine(dir, "Images", "jotit.dark.png");
    }

    internal static string Quote(string value)
    {
        var builder = new StringBuilder();
        builder.Append('"');
        var slashes = 0;
        foreach (var ch in value)
        {
            if (ch == '\\')
            {
                slashes++;
                continue;
            }

            if (ch == '"')
            {
                builder.Append('\\', (slashes * 2) + 1);
                builder.Append('"');
                slashes = 0;
                continue;
            }

            if (slashes > 0)
            {
                builder.Append('\\', slashes);
                slashes = 0;
            }

            builder.Append(ch);
        }

        if (slashes > 0)
            builder.Append('\\', slashes * 2);
        builder.Append('"');
        return builder.ToString();
    }
}
