// "Mod conflicts" page: settings that clash, and what each mod changes
const React = require('react')
const GAME = require('../game')
const { actions, log, Icon, MainPage, Toggle } = require('vortex-api')
const { analyze, assess, originals } = require('./conflicts')

const h = React.createElement
const LIMIT = 40

const button = (text, icon, onClick, style = 'default', disabled = false) =>
  h('button', { className: `btn btn-${style}`, onClick, disabled, style: { marginRight: 8 } },
    icon ? h(Icon, { name: icon }) : null, ' ', text)

// Vortex stretches panels to the page height, which hides the ones below
const fit = { height: 'auto', flex: '0 0 auto' }

const panel = (title, ...body) => h('div', { className: 'panel panel-default', style: fit },
  h('div', { className: 'panel-heading' }, h('h4', { className: 'panel-title' }, title)),
  h('div', { className: 'panel-body', style: fit }, ...body))

const count = (number, text, style) => h('span', {
  className: `label label-${number ? style : 'default'}`,
  style: { display: 'inline-block', minWidth: 90, marginLeft: 6, opacity: number ? 1 : 0.5 }
}, `${text} ${number}`)

function table (headers, rows) {
  return h('table', { className: 'table', style: { marginBottom: 0 } },
    h('thead', null, h('tr', null, headers.map(t => h('th', { key: t }, t)))),
    h('tbody', null, rows.map((cells, i) => h('tr', { key: i },
      cells.map((c, j) => h('td', { key: j, style: { verticalAlign: 'middle' } }, c))))))
}

function lines (title, items, style) {
  if (!items.length) return null
  return h('div', null,
    h('p', { style: { margin: '8px 0 4px' } }, h('span', { className: `label label-${style}` }, title)),
    h('pre', { style: { maxHeight: 220, overflow: 'auto' } },
      items.slice(0, LIMIT).join('\n') + (items.length > LIMIT ? `\n... and ${items.length - LIMIT} more` : '')))
}

async function collect (merger) {
  await merger.load()
  const mods = await merger.enabledMods()
  if (mods === null) return null
  const archive = originals(merger.gameDir())
  const { classic } = merger
  try {
    const files = await analyze(mods, archive, classic,
      { gameTime: await merger.gameTime?.(), lines: merger.settings.lines, scripts: merger.settings.scripts })
    const assessments = []
    for (const mod of mods) {
      const result = await assess(mod, archive, classic)
      if (result.files.length) assessments.push({ ...result, id: mod.id, detected: mod.detected, name: mod.name, classic: mod.classic })
    }
    // original Clear Sky mods first, then the ones removing the most
    assessments.sort((a, b) => b.classic - a.classic || b.removed - a.removed)
    return { files, assessments }
  } finally {
    archive.close()
  }
}

const describe = item => item.kind === 'missing' ? 'drops the line' : `uses ${item.value}`
const PAGE = 200

// Every line of every file in one list, so nothing has to be opened to be seen
function LinesPanel ({ files, settings, change }) {
  const [query, setQuery] = React.useState('')
  const [only, setOnly] = React.useState('all')
  const [shown, setShown] = React.useState(PAGE)

  const chosen = (file, key) => settings.lines?.[file]?.[key]
  const groups = []
  let total = 0
  let updates = 0
  let changed = 0
  const text = query.trim().toLowerCase()
  for (const { file, items } of files) {
    const keys = new Map()
    for (const item of items) {
      if (!keys.has(item.key)) keys.set(item.key, [])
      keys.get(item.key).push(item)
    }
    const rows = []
    for (const [key, own] of keys) {
      const update = own.some(i => i.update)
      const override = chosen(file, key)
      total++
      if (update) updates++
      if (override) changed++
      if ((only === 'update' && !update) || (only === 'changed' && !override)) continue
      if (text && ![file, key, ...own.map(i => i.mod)].some(t => t.toLowerCase().includes(text))) continue
      rows.push({ key, own, update, override })
    }
    if (rows.length) groups.push({ file, rows })
  }

  // value: 'ee', 'mod', or undefined to go back to the default
  const choose = (targets, value) => change(current => {
    const lines = current.lines = { ...current.lines }
    for (const { file, key } of targets) {
      const own = lines[file] = { ...lines[file] }
      if (value) own[key] = value
      else delete own[key]
    }
  }, true)

  const pick = (label, active, onClick, title) => h('button', {
    className: `btn btn-xs btn-${active ? 'primary' : 'default'}`,
    disabled: !settings.enabled,
    onClick,
    title
  }, label)

  // one row of buttons that never wraps; Vortex's btn-group does wrap in a narrow cell
  const buttons = (...children) => h('div', {
    style: { display: 'flex', flexWrap: 'nowrap', justifyContent: 'flex-end', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }
  }, ...children)
  // long values (ragdoll lists) scroll inside their cell instead of stretching the row
  const value = text => h('div', { style: { maxHeight: '4.5em', overflowY: 'auto', overflowWrap: 'anywhere' }, title: text }, text)

  // the lit button is what deployment will do
  const controls = (file, row) => {
    const follows = new Set(row.override ? [row.override === 'mod'] : row.own.map(i => i.follow))
    const target = [{ file, key: row.key }]
    return buttons(
      pick('Keep EE', follows.size === 1 && follows.has(false), () => choose(target, 'ee')),
      pick('Follow mod', follows.size === 1 && follows.has(true), () => choose(target, 'mod')),
      row.override
        ? h('button', { className: 'btn btn-xs btn-link', onClick: () => choose(target), title: 'Back to the default' }, 'reset')
        : h('span', { style: { display: 'inline-block', width: 42, opacity: 0.5, fontSize: '85%' } }, follows.size > 1 ? 'mixed' : 'auto'))
  }

  let left = shown
  const visible = groups.reduce((sum, g) => sum + g.rows.length, 0)
  const body = []
  for (const { file, rows } of groups) {
    if (left <= 0) break
    const all = rows.map(row => ({ file, key: row.key }))
    body.push(h('tr', { key: file, style: { background: 'rgba(127,127,127,0.18)' } },
      h('td', { colSpan: 3 }, h('b', null, file.replace(/^gamedata\//, '')), h('span', { style: { opacity: 0.6, marginLeft: 8 } }, `${rows.length} line(s)`)),
      h('td', null, buttons(
        h('span', { style: { opacity: 0.6 } }, 'all:'),
        pick('Keep EE', false, () => choose(all, 'ee')),
        pick('Follow mod', false, () => choose(all, 'mod')),
        pick('Default', false, () => choose(all))))))
    for (const row of rows.slice(0, left)) {
      body.push(h('tr', { key: file + row.key },
        h('td', { style: { fontFamily: 'monospace', overflowWrap: 'anywhere' } }, row.key,
          row.update ? h('span', { className: 'label label-warning', style: { marginLeft: 8 } }, 'game update?') : null),
        h('td', null, value(row.own[0].game ?? (row.own[0].kind === 'missing' ? '(present)' : '(not in the game)'))),
        h('td', { style: { overflowWrap: 'anywhere' } }, row.own.map(i => h('div', { key: i.mod },
          h('b', null, describe(i)), h('span', { style: { opacity: 0.6, marginLeft: 6 } }, i.mod)))),
        h('td', { style: { verticalAlign: 'middle' } }, controls(file, row))))
    }
    left -= rows.length
  }

  const filter = (value, label) => h('button', {
    className: `btn btn-sm btn-${only === value ? 'primary' : 'default'}`,
    onClick: () => { setOnly(value); setShown(PAGE) }
  }, label)

  return h('div', null,
    h('div', { style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 } },
      h('input', {
        className: 'form-control',
        style: { maxWidth: 280 },
        placeholder: 'Filter by file, line or mod',
        value: query,
        onChange: event => { setQuery(event.target.value); setShown(PAGE) }
      }),
      h('div', { className: 'btn-group' },
        filter('all', `All ${total}`),
        filter('update', `Game update? ${updates}`),
        filter('changed', `Changed by you ${changed}`))),
    body.length
      ? h('table', { className: 'table table-condensed', style: { marginBottom: 0, width: '100%', tableLayout: 'fixed' } },
        h('colgroup', null, ['18%', '40%', undefined, 250].map((width, i) => h('col', { key: i, style: { width } }))),
        h('thead', null, h('tr', null, ['Line', 'Enhanced Edition', 'What the mod does', ''].map(t => h('th', { key: t }, t)))),
        h('tbody', null, body))
      : h('p', null, 'Nothing matches.'),
    visible > shown
      ? h('button', { className: 'btn btn-default', onClick: () => setShown(shown + PAGE) }, `Show more (${visible - shown} left)`)
      : null)
}

// One collapsible row per mod
function modRow (mod, open, toggle, setOrigin) {
  const note = mod.existing > 0
    ? `${mod.existing} thing(s) it adds are already in your game. Check you still need this mod.`
    : mod.removed > 0 && mod.added === 0
      ? 'Adds nothing your game does not already have, and removes some of it. Check you still need this mod.'
      : null
  return h('div', { key: mod.name, style: { borderBottom: '1px solid rgba(127,127,127,0.25)' } },
    h('div', { role: 'button', tabIndex: 0, onClick: toggle, onKeyPress: toggle,
      style: { display: 'flex', alignItems: 'center', padding: '8px 4px', cursor: 'pointer' } },
    h(Icon, { name: open ? 'showhide-down' : 'showhide-right' }),
    h('span', { style: { flex: 1, marginLeft: 8 } }, mod.name,
      mod.classic ? h('span', { className: 'label label-info', style: { marginLeft: 8 } }, `original ${GAME.short}`) : null,
      note ? h('span', { className: 'label label-warning', style: { marginLeft: 8 } }, 'check you need it') : null),
    count(mod.added, 'adds', 'success'),
    count(mod.removed, 'removes', 'danger'),
    count(mod.edited, 'edits', 'primary'),
    mod.undone === undefined ? null : count(mod.undone, 'undoes EE', 'warning')),
    open
      ? h('div', { style: { padding: '0 0 12px 28px' } },
        note ? h('div', { className: 'alert alert-warning' }, note) : null,
        h('label', { style: { display: 'block', maxWidth: 320 } }, 'Made for',
          h('select', { className: 'form-control', value: mod.classic ? 'classic' : 'ee', onChange: e => setOrigin(mod, e.target.value) },
            h('option', { value: 'ee' }, 'Enhanced Edition'),
            h('option', { value: 'classic' }, `Original ${GAME.short}`))),
        mod.files.map(f => h('div', { key: f.file },
          h('h5', null, f.file),
          lines('Original game content where Enhanced Edition differs (see Lines to keep or drop)', f.undone || [], 'warning'),
          lines('Removes', f.removed, 'danger'),
          lines('Adds', f.added, 'success'),
          lines('Adds, but already in your game', f.existing, 'warning'),
          lines(f.file.endsWith('.ltx') ? 'Changes' : 'Edited lines', f.edited, 'primary'))))
      : null)
}

function Page ({ api, merger }) {
  const [data, setData] = React.useState(null)
  const [error, setError] = React.useState(null)
  const [, setVersion] = React.useState(0)
  const [deploying, setDeploying] = React.useState(false)
  const [open, setOpen] = React.useState({})

  const refresh = () => {
    setError(null)
    collect(merger).then(setData).catch(err => {
      log('warn', 'STALKER conflict page failed', err.stack)
      setError(err.message)
    })
  }
  React.useEffect(() => {
    refresh()
    api.events.on('did-deploy', refresh)
    return () => api.events.removeListener('did-deploy', refresh)
  }, [])

  const deploy = () => {
    setDeploying(true)
    api.events.emit('deploy-mods', err => {
      setDeploying(false)
      if (err) api.showErrorNotification('Deployment failed', err)
    })
  }

  const change = (update, reread) => {
    update(merger.settings)
    setVersion(v => v + 1)
    merger.save()
      .then(() => {
        api.store.dispatch(actions.setDeploymentNecessary(merger.gameId, true))
        if (reread) refresh()
      })
      .catch(err => api.showErrorNotification('Could not save the merge choices', err))
  }

  const frame = (...body) => h(MainPage, null,
    h(MainPage.Header, null,
      button(deploying ? 'Deploying...' : 'Deploy mods', 'deploy', deploy, 'primary', deploying),
      button('Refresh', 'refresh', refresh)),
    h(MainPage.Body, null, h('div', { style: { height: '100%', overflow: 'auto', paddingRight: 8 } }, ...body)))

  if (error) return frame(h('div', { className: 'alert alert-danger' }, error))
  if (!data) return frame(h('p', null, 'Reading mods and game files...'))

  const { settings } = merger
  const mergeable = data.files.filter(f => f.mergeable && f.shared !== false)
  const rows = []
  for (const file of mergeable) {
    for (const s of file.settings) {
      const winner = s.owners[s.owners.length - 1]
      const chosen = settings.choices[file.file]?.[s.key]
      rows.push([
        h('span', null, h('b', null, s.key), h('br'), file.file),
        s.original ?? '(not in the game)',
        s.owners.map(o => h('div', { key: o.mod },
          h('span', { className: 'label label-primary', style: { marginRight: 6 } }, o.value), o.mod)),
        h('select', {
          className: 'form-control',
          value: chosen ?? '',
          disabled: !settings.enabled,
          onChange: event => {
            const value = event.target.value
            change(current => {
              const choices = current.choices[file.file] = { ...current.choices[file.file] }
              if (value === '') delete choices[s.key]
              else choices[s.key] = value
            })
          }
        },
        h('option', { value: '' }, `Mod order: ${winner.value} (${winner.mod})`),
        s.original !== undefined && s.original !== null ? h('option', { value: s.original }, `Original: ${s.original}`) : null,
        s.owners.map(o => h('option', { key: o.mod, value: o.value }, `${o.value} (${o.mod})`)))
      ])
    }
  }
  const whole = data.files.filter(f => !f.mergeable)
  const choosable = data.files.filter(f => f.items?.length)
  // one row per set of mods that share files
  const groups = new Map()
  for (const file of mergeable) {
    const key = file.mods.join('\n')
    const group = groups.get(key) || { mods: file.mods, files: [], clashes: 0, ltx: false }
    group.files.push(file.file.split('/').pop())
    group.clashes += file.settings.length
    // a .script file is only listed here while its merge is on
    group.ltx = group.ltx || !file.file.endsWith('.script')
    groups.set(key, group)
  }
  const merged = [...groups.values()].map(g => {
    const on = settings.enabled || !g.ltx
    return [
      h('b', null, g.mods.join('  +  ')),
      h('span', null, `${g.files.length} file(s): `, h('span', { style: { opacity: 0.7 } }, g.files.join(', '))),
      h('span', { className: `label label-${!on ? 'danger' : g.clashes ? 'warning' : 'success'}` },
        !on ? 'not merged, one mod wins'
          : g.clashes ? `merged, ${g.clashes} to choose` : 'merged')
    ]
  })
  const why = f => f.overlap ? `${f.overlap} changes lines another mod changes: not merged` : ''

  return frame(
    merged.length
      ? panel(settings.enabled || settings.scripts ? 'Merged mods' : 'Mods sharing files',
        h('p', null, (merger.hidden || merger.hiddenScripts
          ? `Vortex's own conflict warnings are hidden for ${[merger.hidden && '.ltx', merger.hiddenScripts && '.script'].filter(Boolean).join(' and ')} files. `
          : 'Vortex lists these as file conflicts because it compares file names only. ') +
          (settings.enabled || settings.scripts ? 'Merged files keep the changes of every mod listed, once deployed.' : '')),
        settings.enabled !== merger.hidden || !!settings.scripts !== !!merger.hiddenScripts
          ? h('div', { className: 'alert alert-warning' }, 'Restart Vortex so its conflict warnings match the merge setting.')
          : null,
        table(['Mods', 'Shared files', 'Result'], merged))
      : null,
    panel('Conflicting settings',
      h('div', { style: { display: 'flex', alignItems: 'center', marginBottom: 8 } },
        h(Toggle, {
          checked: settings.enabled,
          onToggle: on => change(current => { current.enabled = on })
        }, 'Merge .ltx files when deploying')),
      h('div', { style: { display: 'flex', alignItems: 'center', marginBottom: 8 } },
        h(Toggle, {
          checked: settings.scripts === true,
          onToggle: on => change(current => { current.scripts = on }, true)
        }, 'Merge .script files when deploying (line by line, against the game\'s own copy)')),
      h('div', { className: settings.enabled ? 'alert alert-info' : 'alert alert-warning' },
        `${mergeable.length} file(s) are changed by several mods. ` +
        (settings.enabled
          ? 'Changes to different settings are combined. Deploy to apply.'
          : 'Merging is off: one mod wins each whole file and the others\' changes are lost.')),
      rows.length
        ? table(['Setting', 'Original', 'Mods', 'Use'], rows)
        : h('p', null, 'No setting is set to different values, so there is nothing for you to choose.'),
      whole.length
        ? h('div', null, h('h4', null, 'Cannot be merged (mod order decides the whole file)'),
          table(['File', 'Mods', ''], whole.map(f => [f.file, f.mods.join(', '), why(f)])))
        : null),
    choosable.length
      ? panel('Lines to keep or drop',
        h('p', null, 'Lines a mod lacks, and values it only has because the original 2008 game had them. ' +
          'Enhanced Edition mods are followed; for original ' + GAME.short + ' mods Enhanced Edition is kept. ' +
          'Set what a mod is made for in its row below.'),
        settings.enabled ? null : h('div', { className: 'alert alert-warning' },
          'Merging is off: the winning mod\'s whole file is used, so nothing here applies.'),
        h(LinesPanel, { files: choosable, settings, change }))
      : null,
    panel('What each mod changes in the game',
      h('p', null, 'Compared with your game. "Removes" is in your game but not in the mod\'s copy, so the mod takes it out. ' +
        'Changes inside existing code cannot be judged, and textures and sounds are not assessed.'),
      h('p', null, '"Removes", "Adds" and "Changes" are the mod\'s own doing. ' +
        '"Undoes EE" is where the mod only kept what the original 2008 game had.'),
      data.assessments.map(mod => modRow(mod, open[mod.name],
        () => setOpen({ ...open, [mod.name]: !open[mod.name] }),
        (target, origin) => change(current => {
          current.origins = { ...current.origins, [target.id]: origin }
        }, true)))))
}

Page.collect = collect
Page.LinesPanel = LinesPanel
module.exports = Page
