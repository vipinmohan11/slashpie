import { expect, mock, test } from 'claude-code/testing'

import type { MenuProps } from './menu'
import { NO_EXTRAS, shelf } from './shelf'

const BAND = {
  plugin: 'slashpie',
  component: 'AbovePrompt',
  requestId: 'above-prompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 40, bodyColumns: 70, scroll: { offset: 0, bodyRows: 39 }, view: {} },
} as const

const skill = (name: string, description = 'x') => ({ name, description })
const extras = { ...NO_EXTRAS, categories: { Mine: ['my-notes'] }, descriptions: { 'my-notes': 'Keep notes' }, examples: { 'my-notes': 'about <topic>' }, prefixes: ['my-'] }

// The size of a real install, so the tree limits are tried too.
const FILLER = Array.from({ length: 150 }, (_, i) => ({ name: `vidiq:extra-${i}`, description: 'word '.repeat(60), source: 'plugin' as const }))

test('orders categories and skills', () => {
  const s = shelf({
    skills: [skill('humanizer'), skill('copy-editing'), skill('contagious'), skill('my-notes'), skill('odd:thing'), skill('superpowers:tdd'), skill('mattpocock-skills:tdd')],
    counts: { humanizer: 2, contagious: 5 },
    used: [],
    cat: 'Writing',
    extras,
  })
  // Your own first, built-in ones A to Z, Other last.
  expect(s.categories.map(([c]) => c)).toEqual(['Mine', 'Build', 'Writing', 'Other'])
  // Most used first, then A to Z.
  expect(s.rows.map(r => r.name)).toEqual(['contagious', 'humanizer', 'copy-editing'])
  expect(s.title('my-notes')).toBe('Notes')
  // Two skills with one title keep their full names.
  expect(s.title('superpowers:tdd')).toBe('superpowers:tdd')
  expect(s.about(skill('my-notes'))).toBe('Keep notes')
  expect(s.example(skill('my-notes'))).toBe('about <topic>')
  expect(s.example(skill('odd:thing'))).toBe('')
  // A name that is also a JavaScript built-in gets its own description, not a function.
  expect(s.about(skill('constructor', 'Builds things'))).toBe('Builds things')
  expect(s.example(skill('toString'))).toBe('')
})

test('counts a skill by its short name only when that name is its own', () => {
  const s = shelf({
    skills: [skill('superpowers:brainstorming'), skill('a:tdd'), skill('b:tdd')],
    counts: { brainstorming: 1, 'superpowers:brainstorming': 3, tdd: 7 },
    used: ['brainstorming', 'tdd'],
    cat: '',
    extras: NO_EXTRAS,
  })
  expect(s.uses('superpowers:brainstorming')).toBe(4)
  expect(s.isActive('superpowers:brainstorming')).toBe(true)
  expect(s.uses('a:tdd')).toBe(0)
  expect(s.isActive('a:tdd')).toBe(false)
})

test('cuts a long description at a whole word', () => {
  const long = 'Read files, write notes and check every link: then stop, with many more words after this point.'
  const about = shelf({ skills: [], counts: {}, used: [], cat: '', extras: NO_EXTRAS }).about(skill('unknown', long))
  expect(about).toBe('Read files, write notes and check every link: then stop, with many more words…')
  expect(about.length).toBeLessThanOrEqual(80)
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`lists, fills, counts and marks use on ${surface}`, async ($, on) => {
    mock.env(on, { USERPROFILE: 'C:/u' })
    mock.store(on)
    const filled: string[] = []
    on('command.list', () => ({
      value: [
        { name: 'copy-editing', description: 'x', source: 'user' },
        { name: 'humanizer', description: 'x', source: 'user' },
        { name: 'contagious', description: 'x', source: 'user' },
        { name: 'my-notes', description: 'x', source: 'user' },
        { name: 'superpowers:brainstorming', description: 'x', source: 'plugin' },
        { name: 'help', description: 'builtin', source: 'builtin' },
        ...['hyperframes', 'tdd', 'code-review', 'research', 'pdf'].map(name => ({ name, description: 'x', source: 'user' as const })),
        { name: 'design:ux-copy', description: 'x', source: 'plugin' },
        ...FILLER,
      ],
    }))
    on('fs.read', (_, e) => {
      if (e.path.endsWith('slashpie.json')) return { value: JSON.stringify(extras) }
      return { value: JSON.stringify({ skillUsage: { 'copy-editing': { usageCount: 13 }, brainstorming: { usageCount: 1 }, 'superpowers:brainstorming': { usageCount: 3 } } }) }
    })
    on('session.messages', () => ({
      value: [
        { role: 'assistant', text: '', toolUses: [{ tool_use_id: 't', tool: 'Skill', input: { skill: 'copy-editing' } }] },
        // Typed commands count; a command only mentioned, or after other text, does not.
        { role: 'user', text: '<command-message>pdf</command-message>\n<command-name>/pdf</command-name>', toolUses: [] },
        { role: 'user', text: 'try <command-name>/research</command-name>', toolUses: [] },
        { role: 'assistant', text: '<command-name>/tdd</command-name>', toolUses: [] },
      ],
    }))
    on('prompt.read', () => ({ value: { text: 'use now', cursor: 3 } }))
    on('prompt.fill', (_, e) => {
      filled.push(`${e.mode}:${e.text}`)
      return { isFilled: true }
    })
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    on('ui.status', () => ({ value: undefined }))
    mock.clock(on)
    on('tool.call', () => ({ result: {} }))

    await $.session.start({ cwd: '/', surface, isInteractive: true })
    const ui = await $.ui.mount({ ...BAND, surface })
    // The terminal's menu is buttons; the desktop's is drawn by menu.tsx and clicked with the pointer.
    const menu = async () => ((await ui.find({ key: 'menu' }))?.props.props as MenuProps | undefined)
    const canPick = async (category: string) => {
      if (surface === 'terminal') return (await ui.find({ key: `cat-${category}` })) !== undefined
      const shown = await menu()
      return !!shown?.entries.some(entry => entry.category === category) && shown.current !== category
    }
    const pickCategory = async (category: string) => {
      if (surface === 'terminal') return void (await ui.press({ key: `cat-${category}` }))
      const index = (await menu())?.entries.findIndex(entry => entry.category === category) ?? -1
      // Two names to a row; any width wide enough to tell them apart.
      await ui.resize({ columns: 30, rows: 5, in: 'menu' })
      const at = { x: index % 2 === 0 ? 2 : 20, y: Math.floor(index / 2) }
      await ui.pointer({ type: 'move', ...at })
      await ui.pointer({ type: 'up', ...at, button: 'left' })
    }

    // Closed: only what this session used, and a press inserts at the cursor.
    expect(await ui.find({ key: 'skill-copy-editing' })).toBeUndefined()
    expect(await ui.find({ key: 'quick-humanizer' })).toBeUndefined()
    expect(await ui.find({ key: 'quick-pdf' })).toBeDefined()
    // The tags sit in their own wrapping column, beside the toggle and not under it.
    const beside = await ui.find({ key: 'beside' })
    expect(beside?.props.flexWrap).toBe('wrap')
    expect(beside?.text).toContain('Pdf')
    expect(beside?.text).not.toContain('Skills')
    expect(await ui.find({ key: 'quick-research' })).toBeUndefined()
    expect(await ui.find({ key: 'quick-tdd' })).toBeUndefined()
    await ui.press({ key: 'quick-copy-editing' })
    expect(filled).toEqual(['insert: /copy-editing'])

    // Your own category from slashpie.json opens first.
    await ui.press({ key: 'toggle' })
    expect(await canPick('Mine')).toBe(false)
    expect((await ui.find({ key: 'row-my-notes' }))?.text).toContain('Notes')
    await ui.press({ key: 'ex-my-notes' })
    expect(filled.at(-1)).toBe('insert: /my-notes about <topic>')

    await pickCategory('Writing')
    if (surface === 'desktop') {
      // Under the pointer a name brightens; the others stay dim, the picked one orange.
      type Node = { type?: string; props?: Record<string, unknown>; children?: unknown[] }
      const textOf = (node: Node, name: string): Node | undefined =>
        node.type === 'Text' && node.children?.[0] === name
          ? node
          : (node.children ?? []).map(child => (typeof child === 'object' && child ? textOf(child as Node, name) : undefined)).find(Boolean)
      const look = async (name: string) => textOf((await ui.drawn({ in: 'menu' })) as Node, name)?.props
      expect(await look('Writing')).toMatchObject({ bold: true, color: 'claude' })
      await ui.pointer({ type: 'move', x: 20, y: 0 })
      expect(await look('Build')).toMatchObject({ dimColor: false })
      expect(await look('Mine')).toMatchObject({ dimColor: true })
      await ui.pointer({ type: 'leave', x: 20, y: 0 })
      expect(await look('Build')).toMatchObject({ dimColor: true })
    }
    expect(await ui.find({ key: 'skill-superpowers:brainstorming' })).toBeUndefined()
    await ui.press({ key: 'skill-copy-editing' })
    expect(filled).toHaveLength(3)
    // '?' shows the help text and hides it again.
    expect(await ui.find({ type: 'Text', text: /slashpie-describe/ })).toBeUndefined()
    await ui.press({ key: 'help' })
    expect(await ui.find({ type: 'Text', text: /slashpie-describe/ })).toBeDefined()
    await ui.press({ key: 'help' })
    expect(await ui.find({ type: 'Text', text: /slashpie-describe/ })).toBeUndefined()
    // Opening shows details at once; 'size' switches to names and back.
    expect((await ui.find({ key: 'size' }))?.props.label).toBe('Compact')
    expect(await ui.find({ key: 'row-copy-editing' })).toBeDefined()
    await ui.press({ key: 'size' })
    expect(await ui.find({ key: 'row-copy-editing' })).toBeUndefined()
    // Times used show in brackets in both views; the selected category is text, not a button.
    expect((await ui.find({ key: 'cell-copy-editing' }))?.text).toContain('(13×)')
    // The dot has its own slot, as wide for a skill that did not run, so names line up.
    const ran = await ui.find({ key: 'mark-copy-editing' })
    const idle = await ui.find({ key: 'mark-humanizer' })
    expect(ran?.text).toContain('●')
    expect(idle?.text ?? '').not.toContain('●')
    expect(idle?.props.width).toBe(ran?.props.width)
    expect((await ui.find({ key: 'skill-copy-editing' }))?.text).not.toContain('●')
    expect(await canPick('Writing')).toBe(false)
    await ui.press({ key: 'size' })
    expect((await ui.find({ key: 'row-copy-editing' }))?.text).toContain('13×')
    expect((await ui.find({ key: 'dot-copy-editing' }))?.text).toContain('●')
    expect((await ui.find({ key: 'row-humanizer' }))?.text).not.toContain('×')
    expect((await ui.find({ key: 'dot-humanizer' }))?.text ?? '').not.toContain('●')
    // The most used come first: Copy editing before Contagious, though A to Z says otherwise.
    const names = (await ui.find({ key: 'col-names' }))?.text ?? ''
    expect(names.indexOf('Copy editing')).toBeLessThan(names.indexOf('Contagious'))
    expect(names.indexOf('Contagious')).toBeGreaterThan(-1)

    // A skill run during the session gets its dot without a reload.
    await $.tool.call({ tool: 'Skill', skill: 'humanizer' })
    expect((await ui.find({ key: 'dot-humanizer' }))?.text).toContain('●')

    await pickCategory('Plan')
    expect((await ui.find({ key: 'row-superpowers:brainstorming' }))?.text).toContain('4×')

    // Try pastes the command and its sample prompt at the cursor.
    await ui.press({ key: 'ex-superpowers:brainstorming' })
    expect(filled.at(-1)).toBe('insert: /superpowers:brainstorming ideas for a new video series about AI tools')

    // Every row of a category is drawn; the desktop scrolls a tall band itself.
    expect(await canPick('Files')).toBe(true)
    await pickCategory('YouTube')
    expect(await ui.find({ key: 'row-vidiq:extra-0' })).toBeDefined()
    expect(await ui.find({ key: 'row-vidiq:extra-99' })).toBeDefined()
    await pickCategory('Plan')

    await ui.press({ key: 'close' })
    expect(await ui.find({ key: 'row-superpowers:brainstorming' })).toBeUndefined()
    await ui.unmount()
  })
}

test('cuts long menu names and adds name columns on a wide screen', async ($, on) => {
  mock.env(on, { USERPROFILE: 'C:/u' })
  mock.store(on)
  mock.clock(on)
  on('command.list', () => ({ value: [{ name: 'my-notes', description: 'x', source: 'user' }, { name: 'other-one', description: 'x', source: 'user' }] }))
  on('fs.read', (_, e) => ({ value: e.path.endsWith('slashpie.json') ? '{"categories":{"My automations":["my-notes"],"Ten chars!":["other-one"]}}' : '{}' }))
  on('session.messages', () => ({ value: [] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const [bodyColumns, width] of [[70, '50%'], [120, '33%'], [200, '25%']] as const) {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop', props: { ...BAND.props, bodyColumns } })
    if (!(await ui.find({ key: 'menu' }))) await ui.press({ key: 'toggle' })
    const { entries } = (await ui.find({ key: 'menu' }))?.props.props as MenuProps
    // Longer than 10 characters: 8 and "..". Ten fit as they are.
    expect(entries.map(entry => entry.name)).toEqual(['My autom..', 'Ten chars!'])
    if (bodyColumns === 70) await ui.press({ key: 'size' })
    expect((await ui.find({ key: 'cell-my-notes' }))?.props.width).toBe(width)
    await ui.unmount()
  }
})

test('a line above the band shows only under another band', async ($, on) => {
  mock.env(on, { USERPROFILE: 'C:/u' })
  mock.store(on)
  mock.clock(on)
  on('command.list', () => ({ value: [{ name: 'my-notes', description: 'x', source: 'user' }] }))
  on('fs.read', () => ({ value: '{}' }))
  on('session.messages', () => ({ value: [] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  const redraws: string[] = []
  on('ui.invalidate', (_, e) => {
    redraws.push(e.event)
    return { value: undefined }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const stack = async (plugins: string[]) => {
    const tree = { type: 'Box', props: {}, children: [] }
    const list = await $.ui.mount({
      plugin: 'slashpie',
      component: 'AbovePromptList',
      requestId: 'above-prompt-list',
      surface: 'desktop',
      props: { ...BAND.props, rows: plugins.map(plugin => ({ plugin, tree })) },
    } as never)
    await list.unmount()
  }

  // The top band, open: no line.
  await stack(['slashpie', 'other'])
  expect(redraws).toEqual([])
  await ui.press({ key: 'toggle' })
  expect((await ui.findAll({ type: 'Svg' })).filter(svg => svg.props.alt === 'divider')).toHaveLength(0)
  // Under another band it asks to be drawn again, and the next drawing has the line above.
  // (The redraw is stood in for: the kit would stack only the rows it drew.)
  await stack(['other', 'slashpie'])
  expect(redraws).toEqual(['ui.render'])
  await ui.press({ key: 'size' })
  expect((await ui.findAll({ type: 'Svg' })).filter(svg => svg.props.alt === 'divider')).toHaveLength(1)
  // Back on top: one more redraw, and the line above goes.
  await stack(['slashpie', 'other'])
  expect(redraws).toHaveLength(2)
  await ui.press({ key: 'size' })
  expect((await ui.findAll({ type: 'Svg' })).filter(svg => svg.props.alt === 'divider')).toHaveLength(0)
  await ui.unmount()
})

test('a slashpie.json of the wrong shape is reported and ignored', async ($, on) => {
  const statuses: string[] = []
  mock.env(on, { USERPROFILE: 'C:/u' })
  mock.store(on)
  mock.clock(on)
  on('command.list', () => ({ value: [{ name: 'my-notes', description: 'x', source: 'user' }] }))
  on('fs.read', (_, e) => ({ value: e.path.endsWith('slashpie.json') ? '{"categories":{"Mine":"my-notes"}}' : '{}' }))
  on('session.messages', () => ({ value: [] }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.status', (_, e) => {
    statuses.push(e.text ?? '')
    return { value: undefined }
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  await ui.press({ key: 'toggle' })
  expect(statuses).toContain("slashpie: can't read slashpie.json; see the README")
  expect((await ui.find({ key: 'row-my-notes' }))?.text).toContain('My notes')
  await ui.unmount()
})

test('search ranks by name, root, word start and one typo', () => {
  const s = (query: string, skills: ReturnType<typeof skill>[]) =>
    shelf({ skills, counts: { 'b:plan-ahead': 4 }, used: [], cat: '', extras: NO_EXTRAS, query }).hits?.map(h => h.name)
  const skills = [
    skill('marketing-plan', 'Draft a marketing strategy for a launch'),
    skill('strategy', 'Think through choices'),
    skill('a:plan-ahead', 'Make strategic plans with a team'),
    skill('b:plan-ahead', 'Make strategic plans with a team'),
    skill('pdf', 'Read and fill PDF forms'),
  ]
  // The name first, then the same word, then its root; a tie goes to the more used.
  expect(s('strategy', skills)).toEqual(['strategy', 'marketing-plan', 'b:plan-ahead', 'a:plan-ahead'])
  // Half typed, a typo, more than one word, no match, nothing typed.
  expect(s('strat', skills)?.[0]).toBe('strategy')
  expect(s('stratgy', skills)?.[0]).toBe('strategy')
  expect(s('marketing strategy', skills)).toEqual(['marketing-plan'])
  expect(s('kubernetes', skills)).toEqual([])
  expect(s('  ', skills)).toBeUndefined()
  // A built-in category counts: copy-editing is in Writing.
  expect(s('writing', [skill('copy-editing'), skill('pdf')])).toEqual(['copy-editing'])
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`the lens searches in every view on ${surface}`, async ($, on) => {
    mock.env(on, { USERPROFILE: 'C:/u' })
    mock.store(on)
    mock.clock(on)
    on('command.list', () => ({
      value: [
        { name: 'copy-editing', description: 'Edit marketing copy', source: 'user' },
        { name: 'brainstorming', description: 'Explore a strategy before you build', source: 'user' },
        ...FILLER,
      ],
    }))
    on('fs.read', () => ({ value: '{}' }))
    on('session.messages', () => ({ value: [] }))
    on('session.start', (_, e) => ({ cwd: e.cwd }))
    await $.session.start({ cwd: '/', surface, isInteractive: true })
    const ui = await $.ui.mount({ ...BAND, surface })

    // Closed, the lens is there and opens the band with the field.
    expect(await ui.find({ key: 'lens-field' })).toBeUndefined()
    await ui.press({ key: 'lens' })
    expect(await ui.find({ key: 'lens-field' })).toBeDefined()
    expect(await ui.find({ key: 'size' })).toBeDefined()
    // Right of ? and left of ✕.
    const controls = (await ui.findAll({ type: 'Button' })).map(b => b.props.key).filter(k => ['size', 'help', 'lens', 'close'].includes(k as string))
    expect(controls).toEqual(['size', 'help', 'lens', 'close'])

    // Detailed: the matches, best first, from every category.
    await $.ui.input({ plugin: 'slashpie', key: 'lens-field', text: 'strategy', kind: 'change' })
    expect(await ui.find({ key: 'row-brainstorming' })).toBeDefined()
    expect(await ui.find({ key: 'row-copy-editing' })).toBeUndefined()
    expect((await ui.find({ key: 'found' }))?.text).toBe('1 skill')

    // Compact and with help, the same.
    await ui.press({ key: 'size' })
    await ui.press({ key: 'help' })
    expect(await ui.find({ key: 'cell-brainstorming' })).toBeDefined()
    expect(await ui.find({ key: 'lens-field' })).toBeDefined()

    // Nothing covers it.
    await $.ui.input({ plugin: 'slashpie', key: 'lens-field', text: 'kubernetes', kind: 'change' })
    expect((await ui.find({ key: 'none' }))?.text).toContain('No installed skill covers “kubernetes”')

    // Pressed again, the lens shuts and the category is back.
    await ui.press({ key: 'lens' })
    expect(await ui.find({ key: 'lens-field' })).toBeUndefined()
    expect(await ui.find({ key: 'none' })).toBeUndefined()
    expect(await ui.find({ key: 'cell-brainstorming' })).toBeDefined()
  })
}
