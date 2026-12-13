// "Mod conflicts" page: settings that clash, and what each mod changes
const React = require('react')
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
  try {
    const files = await analyze(mods, archive)
    const assessments = []
    for (const mod of mods) {
      const result = await assess(mod, archive)
      if (result.files.length) assessments.push({ ...result, name: mod.name, classic: mod.classic })
    }
    // original Clear Sky mods first, then the ones removing the most
    assessments.sort((a, b) => b.classic - a.classic || b.removed - a.removed)
    return { files, assessments }
  } finally {
    archive.close()
  }
}

// One collapsible row per mod
function modRow (mod, open, toggle) {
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
      mod.classic ? h('span', { className: 'label label-info', style: { marginLeft: 8 } }, 'original Clear Sky') : null,
      note ? h('span', { className: 'label label-warning', style: { marginLeft: 8 } }, 'check you need it') : null),
    count(mod.added, 'adds', 'success'),
    count(mod.removed, 'removes', 'danger'),
    count(mod.edited, 'edits', 'primary')),
    open
      ? h('div', { style: { padding: '0 0 12px 28px' } },
        note ? h('div', { className: 'alert alert-warning' }, note) : null,
        mod.files.map(f => h('div', { key: f.file },
          h('h5', null, f.file),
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
      log('warn', 'Clear Sky conflict page failed', err.stack)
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

  const change = update => {
    update(merger.settings)
    setVersion(v => v + 1)
    merger.save()
      .then(() => api.store.dispatch(actions.setDeploymentNecessary(merger.gameId, true)))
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
  const mergeable = data.files.filter(f => f.mergeable)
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

  // one row per set of mods that share files
  const groups = new Map()
  for (const file of mergeable) {
    const key = file.mods.join('\n')
    const group = groups.get(key) || { mods: file.mods, files: [], clashes: 0 }
    group.files.push(file.file.split('/').pop())
    group.clashes += file.settings.length
    groups.set(key, group)
  }
  const merged = [...groups.values()].map(g => [
    h('b', null, g.mods.join('  +  ')),
    h('span', null, `${g.files.length} file(s): `, h('span', { style: { opacity: 0.7 } }, g.files.join(', '))),
    h('span', { className: `label label-${!settings.enabled ? 'danger' : g.clashes ? 'warning' : 'success'}` },
      !settings.enabled ? 'not merged, one mod wins'
        : g.clashes ? `merged, ${g.clashes} to choose` : 'merged')
  ])

  return frame(
    merged.length
      ? panel(settings.enabled ? 'Merged mods' : 'Mods sharing files',
        h('p', null, (merger.hidden
          ? 'Vortex\'s own conflict warnings are hidden for .ltx files. '
          : 'Vortex lists these as file conflicts because it compares file names only. ') +
          (settings.enabled ? 'Merged files keep the changes of every mod listed, once deployed.' : '')),
        settings.enabled !== merger.hidden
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
          table(['File', 'Mods'], whole.map(f => [f.file, f.mods.join(', ')])))
        : null),
    panel('What each mod changes in the game',
      h('p', null, 'Compared with your game. "Removes" is in your game but not in the mod\'s copy, so the mod takes it out. ' +
        'Changes inside existing code cannot be judged, and textures and sounds are not assessed.'),
      data.assessments.map(mod => modRow(mod, open[mod.name],
        () => setOpen({ ...open, [mod.name]: !open[mod.name] })))))
}

Page.collect = collect
module.exports = Page
