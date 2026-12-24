# S.T.A.L.K.E.R.: Clear Sky Enhanced Edition support for Vortex

Lets Vortex detect the game and install its mods.

## Features

- Detects the GOG or Steam release (only a GOG install has been seen so far).
- Strips whatever folder wraps `gamedata` or `bin` in a mod archive.
- Places a bare `configs`, `scripts`, `textures`, etc. inside `gamedata`.
- Installs packed `.db`/`.xdb` mods into `patches` (not yet confirmed in-game).
- Skips a mod's `fsgame_cs.ltx` when it only repeats the game's own.
- Warns after deployment when mods edit the same `.ltx` or `.script` file, and can merge them
  (see Mod conflicts page).
- Accepts mods from the original Clear Sky Nexus page, with a warning.
- Warns about files in `gamedata` that Vortex did not install.
- Opens the game's logs and saves from the Mods page.
- Leaves FOMOD, multi-variant and unrecognised archives to Vortex's own installers.

## Installation

In Vortex, open **Extensions**, drop `StalkerClearSkyEE-Vortex-<version>.zip`
on the drop area, then restart Vortex.

Manually: extract the ZIP to `%APPDATA%\Vortex\plugins\stalker-clear-sky-ee`.

Mods installed with an earlier version must be reinstalled and redeployed.

## Uninstall

Remove the extension from Vortex's **Extensions** page and restart.

## Troubleshooting

Report the store, the mod's name and its archive layout.

[MIT licensed](LICENSE). Game imagery belongs to its respective owners.

The mod list has a "Classic mod" column marking mods downloaded from the original Clear Sky page.

## Unmanaged files page

Lists files in gamedata that Vortex did not install. Ignore them to silence the notification until new ones appear.

## Mod conflicts page

Open "Mod conflicts" in the game's menu. "Merge .ltx files when deploying" is off by default.
While it is on, Vortex's own conflict warnings are hidden for .ltx files (restart Vortex after changing it).
With it on, mods that change different settings of the same file both apply; where two mods set
the same value differently, mod order decides unless you pick a value. XML is not merged.
`fsgame_cs.ltx` is merged too, against the game's own copy.
"Merge .script files when deploying" is a separate switch, off by default. With it on, each mod's `.script`
file is compared line by line with the game's own copy and the changes of every mod are combined, in mod
order. Two mods adding lines at the same place both apply, and a change several mods make applies once.
When two mods change the same lines, or the game has no copy of the file, it is not merged: the page lists
it with the mods involved and Vortex's mod order decides as before. While this switch is on, Vortex's own
conflict warnings are hidden for .script files too (restart Vortex after changing it).
The assessment lists what each mod adds, removes and edits: settings, functions, menu items and text
entries, compared with your game files. It does not run the game or judge changes inside existing code,
and does not look at textures, sounds or other media.
"Undoes EE" lists what a mod has only because the original 2008 game did. You do not need that game:
the extension ships fingerprints of what differed.

"Lines to keep or drop" lists the `.ltx` lines a mod lacks and those old values. With merging on,
an Enhanced Edition mod is followed, and for an original Clear Sky mod the Enhanced Edition content is
kept; you can override each line. Only mods downloaded from the original game's page are recognised as
original, so set "Made for" on a mod's row for others. A line Enhanced Edition added, missing from a mod
file older than the game's data, is kept by default: file dates are only a hint.

## Load Order tab

Lists the enabled mods; drag them to set which one wins. When two mods have the same file, the lower one is
used (with `.ltx` merging on, their changes are combined and the lower mod wins where they clash). Moving a
mod replaces the Vortex load order rules between it and the mods it passes, so deploy afterwards. Conflicts
you have not moved are still Vortex's to ask about. Not yet confirmed in Vortex.

## Assistant (prototype)

The **Assistant** page analyses crashes and conflicts with an AI model, without you writing prompts. Click **Diagnose a crash**, **Review my mod list**, **Explain the game log** or **Check Vortex problems**: the extension writes the prompt and sends only what that analysis needs (each button says what it sends). You can also type your own question and tick the context to send.

You need your own API key; the extension never ships one. Open Settings on the page, paste the key and save it. The key is stored only on your PC. When you click, the data the analysis uses (mod list, log excerpts) is sent to the AI provider at the base URL in Settings, together with the key, and to no one else. Nothing is sent before you click, and with **Review before sending** (on by default) the page first shows the exact request (URL, headers with the key masked, full JSON body) and waits for you to press Send. A section on the page lists exactly what is sent: your key and the model name, the instructions and your question, the earlier messages of the chat (up to 20), the mod list if used (names, order and the original-Clear-Sky flag; no versions or paths), the last 12 KB of the chosen logs (debug lines are left out of the Vortex log, which covers all games; the game logs are the newest `xray.log` and engine report; only your Windows user name is removed from paths), and what any web request carries, such as your IP address. By default that is Anthropic (`https://api.anthropic.com`, model `claude-haiku-5-5`). In Settings, **Refresh models from this URL** asks the provider which models your key can use (it sends only the key, to that same URL, and never your mods or logs) and offers them in the Model field; some providers, such as OpenRouter or a local server, answer without a key. Choose **OpenAI-compatible** to use OpenRouter (`https://openrouter.ai/api/v1`), Ollama, LM Studio or any similar server: set its base URL, key and model name. The URL must be https, except for `localhost`, where no key is needed. User names are removed from file paths before sending.

The page links to GitHub issues for feedback and bug reports on this feature.
