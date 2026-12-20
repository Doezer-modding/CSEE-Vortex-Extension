// What sets this game apart. The rest of the extension is shared by the three Enhanced
// Editions: tools/package.py puts the matching game.js in each ZIP.
module.exports = {
  // keeps page, test and column ids apart when several of these extensions are installed
  key: 'cs',
  id: 'stalkerclearskyenhancededition',
  name: 'S.T.A.L.K.E.R Clear Sky Enhanced Edition',
  short: 'Clear Sky',
  steamId: '2427420',
  gogId: '1709591792',
  // Nexus page of the original game
  classicId: 'stalkerclearsky',
  fsgame: 'fsgame_cs.ltx',
  // under "Saved Games", with one subfolder per store
  savesDir: 'stalker clear sky - ee',
  // the folder of gamedata that holds the .ltx and .xml files
  configDir: 'configs'
}
