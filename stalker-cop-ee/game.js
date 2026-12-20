// What sets this game apart. The rest of the extension is shared by the three Enhanced
// Editions: tools/package.py puts the matching game.js in each ZIP.
module.exports = {
  // keeps page, test and column ids apart when several of these extensions are installed
  key: 'cop',
  id: 'stalkercallofprypiatenhancededition',
  name: 'S.T.A.L.K.E.R Call of Prypiat Enhanced Edition',
  short: 'Call of Pripyat',
  steamId: '2427430',
  gogId: '1525093053',
  // Nexus page of the original game
  classicId: 'stalkercallofpripyat',
  fsgame: 'fsgame_cop.ltx',
  // under "Saved Games", with one subfolder per store
  savesDir: 'stalker call of prypiat - ee',
  // the folder of gamedata that holds the .ltx and .xml files
  configDir: 'configs'
}
