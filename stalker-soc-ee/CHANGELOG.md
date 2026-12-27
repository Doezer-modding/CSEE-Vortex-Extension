# Changelog

## 1.1.4

- Patch-only mods can add code at multiple positions in one script and supply translation XML files. Existing patches still install as before.

## 1.1.3

- Installs patch-only mods that use the `xray-script-patches.json` format. Vortex applies each patch to the player's own copy of the stock script when installing, so the download does not need to include replacement game scripts.

## 1.1.2

- The Mod conflicts page now names this game ("the original Shadow of Chornobyl") instead of "the original 2008 game".

## 1.1.1

- Fixed: mods from the original game's Nexus page added from a file on disk failed their update check with a 404, because Vortex asked the Enhanced Edition's page. They are now pointed at the original game's page when Vortex starts, when the game is selected and after each install.
- Fixed: removing a mod while a deployment was running could stop it with "Failed to deploy mods" (ENOENT) when that mod's file was being merged. The missing file is now left out and the deployment goes on.

## 1.1.0

- New, off by default: **Merge .script files when deploying** on the Mod conflicts page. Mods that each add their own lines to the same script now both apply, merged line by line against the game's own copy. A change several mods make is applied once. When two mods change the same lines, or the game has no copy of the file, the file is not merged: the page names it and the mods, and mod order decides as before.
- While .script merging is on, Vortex's own conflict warnings are hidden for .script files, as they are for .ltx files. Restart Vortex after changing the switch.

## 1.0.3

- Fixed: after disabling the mods whose `fsgame_soc.ltx` was merged, the game's own copy was not put back and Vortex reported it missing. It is now restored after each deployment and when Vortex starts.

## 1.0.2

- With merging on, `fsgame_soc.ltx` is now merged like the other `.ltx` files. Before, two mods shipping it hid the conflict and one silently replaced the other.

## 1.0.1

- A saved merge choice now counts only while the setting still clashes and a mod, or the original game, still has that value. Choices left by a removed or updated mod no longer override your other mods.

## 1.0.0

- First stable release, tested in Vortex.

## 0.1.0

- First version, built from the Clear Sky Enhanced Edition extension.
