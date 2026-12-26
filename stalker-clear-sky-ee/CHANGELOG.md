# Changelog

## 1.3.2

- Fixed: mods from the original game's Nexus page added from a file on disk failed their update check with a 404, because Vortex asked the Enhanced Edition's page. They are now pointed at the original game's page when Vortex starts, when the game is selected and after each install.
- Fixed: removing a mod while a deployment was running could stop it with "Failed to deploy mods" (ENOENT) when that mod's file was being merged. The missing file is now left out and the deployment goes on.

## 1.3.1

- While .script merging is on, Vortex's own conflict warnings are hidden for .script files, as they are for .ltx files. Restart Vortex after changing the switch.

## 1.3.0

- New, off by default: **Merge .script files when deploying** on the Mod conflicts page. Mods that each add their own lines to the same script (such as two hooks in `actor_menu.script`) now both apply, merged line by line against the game's own copy. A change several mods make is applied once. When two mods change the same lines, or the game has no copy of the file, the file is not merged: the page names it and the mods, and mod order decides as before.

## 1.2.3

- Fixed: after disabling the mods whose `fsgame_cs.ltx` was merged, the game's own copy was not put back and Vortex reported it missing. It is now restored after each deployment and when Vortex starts.

## 1.2.2

- With merging on, `fsgame_cs.ltx` is now merged like the other `.ltx` files. Before, two mods shipping it hid the conflict and one silently replaced the other.

## 1.2.1

- A saved merge choice now counts only while the setting still clashes and a mod, or the original game, still has that value. Choices left by a removed or updated mod no longer override your other mods.

## 1.2.0

- Fixed a `.ltx` merge that could stop the game from starting when a mod moves settings into new `#include` files.
- Fixed the broken layout of "Lines to keep or drop".
- New: **Load Order** tab. Drag mods to set which one wins a shared file.

## 1.1.1

- Classic mods added from a file on disk are now marked as such.
- The "Made for" choice on the Mod conflicts page also applies to the mod list column and the deployment warning.

## 1.1.0

- Meets the Vortex packaging guide: Nexus game ID, name and 16:9 artwork.
- Assistant answers show their Markdown formatting.
- The Mod conflicts page separates what a mod changes itself from Enhanced Edition changes it would undo. The original game is not needed.
- With merging on, lines a mod lacks and values left over from the original game are kept or dropped according to what the mod was made for, with a choice per line. This also applies to files only one mod ships.
- Prototype: **Assistant** page to ask Claude about your setup. Bring your own API key (Anthropic, or any OpenAI-compatible service such as OpenRouter or a local Ollama through a configurable base URL) (stored encrypted with the OS keychain when available); one-click analyses (crash, mod list, game log, Vortex log) write the prompt for you and send only what they need, and you can still ask your own question with the context you tick; a Refresh button lists the models available from the configured base URL; feedback links go to GitHub issues. What is sent (enabled mods, end of vortex.log, end of the game log), with your user name removed from paths.

## 1.0.0

- First numbered release. Same content as 0.4.0.

## 0.4.0

- The Mod conflicts page follows Vortex's look and has its own Deploy button.
- New Mod conflicts page: lists settings that mods change to different values, with the original value, and lets you pick one.
- Optional merging of .ltx files at deployment, so changes to different settings are combined. Off by default.
- "Classic mod" column in the mod list.
- "Unmanaged files" page, and an Ignore button on the manual files notification.
- Merged files are removed once their mods are disabled or merging is turned off.
- While merging is on, Vortex's own conflict warnings are hidden for .ltx files.
- The same page lists what each mod adds, removes and edits compared with the current game files, including original Clear Sky mods.
- Health check: warns when fsgame_cs.ltx does not load the gamedata folder, with a one-click fix.
- Warns when a ReShade preset mod is enabled and ReShade is not installed.

## 0.3.0

- Accepts downloads from the original Clear Sky Nexus page, and warns that they may not work.
- Warns when `gamedata` holds files Vortex did not install.
- Adds a button on the Mods page to open the game's logs and saves.

## 0.2.0

- Packed mods (`.db`, `.xdb`) are installed into `patches` (not yet confirmed in-game).
- A mod's `fsgame_cs.ltx` is skipped when it matches the game's own.
- After deployment, warns when several mods edit the same `.ltx` or `.script` file.

## 0.1.0

- Rewrote the mod installer: wrapper folders are stripped and extensionless files are kept.
- Fixed the GOG product ID.
- Archives with an unknown layout now go to Vortex's own installers.
