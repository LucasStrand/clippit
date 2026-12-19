using Wox.Plugin;
using System.IO;

// Exercise the real PowerToys query class and plugin without starting any actions.
var plugin = new Clippit.Main();
foreach (var (raw, title) in new Dictionary<string,string> {
    ["#"] = "Sticky note",
    ["#\"great idea\" from Anna"] = "\"great idea\" from Anna",
    ["#50%20 off"] = "50%20 off",
    ["#\"unfinished"] = "\"unfinished",
    ["!ai4 hello"] = "",
    ["!ai hello"] = "hello",
    ["!settings"] = "Command settings",
    ["!ant"] = "Claude", ["!alphabet"] = "Gemini", ["!g"] = "Google", ["!xai"] = "Grok",
    ["##"] = "", ["!svc"] = "", ["!ai42"] = "", ["ordinary text"] = ""
}) {
    var results = plugin.Query(new Query(raw, raw));
    if ((results.SingleOrDefault()?.Title ?? "") != title)
        throw new Exception($"Unexpected result for {raw}");
}
Console.WriteLine("PowerToys shortcut checks passed.");
