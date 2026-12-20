// What sets this game apart. The rest of the extension is shared by the three Enhanced
// Editions: tools/package.py puts the matching game.js in each ZIP.
module.exports = {
  // keeps page, test and column ids apart when several of these extensions are installed
  key: 'soc',
  id: 'stalkershadowofchornobylenhancededition',
  name: 'S.T.A.L.K.E.R Shadow of Chornobyl Enhanced Edition',
  short: 'Shadow of Chernobyl',
  steamId: '2427410',
  gogId: '1542429427',
  // Nexus page of the original game
  classicId: 'stalkershadowofchernobyl',
  fsgame: 'fsgame_soc.ltx',
  // under "Saved Games", with one subfolder per store
  savesDir: 'stalker shadow of chornobyl - ee',
  // the folder of gamedata that holds the .ltx and .xml files
  configDir: 'config'
}
