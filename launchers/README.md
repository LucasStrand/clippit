# Desktop commands

Run `npm ci` in the Clippit checkout, then `npm run commands`. This opens the shortcut editor without installing Claude hooks or downloading character artwork. Keep the checkout in place while using the launchers. These adapters run the source checkout.

| Input | Action |
| --- | --- |
| `#buy milk` | Make an editable desktop sticky note and a separate local text file |
| `#` with a copied image, or `#caption C:\pics\shot.png` | Tape a Polaroid to the desktop. A caption is handwritten on the white chin; hover and click **Write** to put it on the photo or split it into a sticky plus Polaroid |
| `!g cats` | Google |
| `!ai question` | ChatGPT |
| `!ant question` | Claude |
| `!xai question` | Grok |
| `!alphabet question` | Gemini |
| `!ai4 question` | Disabled example. When enabled, open Claude Code, Codex, Antigravity and Grok Build side by side, sending the same question to all four |
| `!settings` | Edit shortcuts, try a command or open the notes folder |

In **!settings**, expand **!ai4**, check **Enabled** and save changes to opt in. Until then the example remains visible in settings and cannot start any clients. **Start Clippit** opens the animated assistant.

Choose **Note style** to preview new defaults. Hover a sticky and click **Style** to customize only that note, or select **Use for new notes too**. Choose a pen for its handwriting, ink and pressure preset. Type an installed font name into **Writing** to override it. Adjust variation, size and tilt, pick a paper color or import your own image. While editing, the caret follows regular letter spacing. Click away to see the finished handwriting.

Each note saves while you type. Drag the top strip to move it, pin it to keep it on top or open it in Notepad on Windows and your default editor elsewhere. Closing a note keeps its file. The notes folder is under `%APPDATA%\Clippit` on Windows, `~/Library/Application Support/Clippit` on macOS and `$XDG_CONFIG_HOME/clippit` (normally `~/.config/clippit`) on Linux. Notes are plain text. Web shortcuts pass the query to the selected site as a URL parameter, which may appear in browser history.

## Windows · PowerToys Run

Use the .NET 10 SDK and PowerToys Run with the .NET 10 plugin API. From the repository root in PowerShell, run `.\launchers\windows\install.ps1`. Supply `-Dotnet` or `-PowerToysDir` for nonstandard paths. Quit PowerToys before updating an existing plugin, then restart it. The installer runs the Node tests and builds the plugin. It does not register a URL handler, access GitHub credentials or modify other plugins.

In PowerToys Run settings, enable Clippit in global results and give it the action keyword `!`. If the Services or Value Generator plugins already own `!` or `#`, manually set their keywords to `!svc` and `##`. Disable any other conflicting plugin. PowerToys reserves its own action keywords before global plugins see a query. Use your configured PowerToys Run hotkey, type a shortcut and press Enter. To uninstall, quit PowerToys and remove only the Clippit directory under `%LOCALAPPDATA%\Microsoft\PowerToys\PowerToys Run\Plugins`.

## macOS · Raycast

Run `chmod +x launchers/mac/clippit.sh`. In Raycast's Script Commands settings add the `launchers/mac` directory. Assign a hotkey or alias to **Clippit**, invoke it and enter the shortcut in its argument field. An empty argument opens settings. Raycast does not intercept unrelated searches.

## Linux · Fuzzel or rofi

Use `chmod +x launchers/linux/clippit` and bind the absolute path of that script to a desktop shortcut. It opens Fuzzel if available, then falls back to rofi or the built-in command box. You can also run `./launchers/linux/clippit '#remember this'`. Linux builds of node-pty need Python, make and a C++ compiler. Use X11 or XWayland. A tiling compositor may require a floating window rule to honor requested bounds.

## Create a macro

Expand a row in **!settings** or click **Add shortcut**. Choose **Run programs** to start programs in parallel, or **Tiled terminals** to give each command an interactive terminal on the monitor under the pointer. Windows tiles host PowerShell. macOS and Linux run the executable directly. The working directory is your home directory. Enter one JSON array per line and save. For example, a two-window shortcut could contain

```jsonl
["claude","--","{text}"]
["codex","--","{text}"]
```

For custom logic, point a command at your own script, e.g. `["python","C:/Tools/note.py","{text}"]`. The program name is fixed. Each remaining item is one argument. Use trusted scripts and pass text as data. Avoid interpolating it into shell code. For Windows tiles use native binaries or PowerShell scripts instead of batch wrappers.

The four-way preset requires signed-in `claude`, `codex`, `agy` and `grok` commands. Each provider may charge for its own request and prompt for login or workspace trust. The commands start concurrently and each client decides when to submit. Edit the command paths if your GUI launcher has a different PATH from your shell.

## Verification

- `npm test` exercises the parser, storage and tiling calculations.
- `npx --no-install electron test/desktop-smoke.mjs` opens temporary notes, edits settings and runs four local echo commands. Add `--versions` to check the four installed clients without sending a question.
- On Windows with default shortcuts configured, `dotnet run --project test/powertoys` checks the plugin against PowerToys' query API.

## Optional Luna bitmaps

The settings windows can use local XP NormalBlue artwork. Place the caption, frame and button PNG strips from an authorized theme set in `app/assets/luna/` using the filenames in `app/luna.css`. The app uses the original sizing margins and active, hover, pressed and inactive states. The bitmap set stays local and is excluded from Git and packaged releases. The CSS theme works without it.
