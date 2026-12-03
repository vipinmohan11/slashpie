import { expect, mock, test } from 'claude-code/testing'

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

    // Closed: only what this session used, and a press inserts at the cursor.
    expect(await ui.find({ key: 'skill-copy-editing' })).toBeUndefined()
    expect(await ui.find({ key: 'quick-humanizer' })).toBeUndefined()
    expect(await ui.find({ key: 'quick-pdf' })).toBeDefined()
    expect(await ui.find({ key: 'quick-research' })).toBeUndefined()
    expect(await ui.find({ key: 'quick-tdd' })).toBeUndefined()
    await ui.press({ key: 'quick-copy-editing' })
    expect(filled).toEqual(['insert: /copy-editing'])

    // Your own category from slashpie.json opens first.
    await ui.press({ key: 'toggle' })
    expect(await ui.find({ key: 'cat-Mine' })).toBeUndefined()
    expect((await ui.find({ key: 'row-my-notes' }))?.text).toContain('Notes')
    await ui.press({ key: 'ex-my-notes' })
    expect(filled.at(-1)).toBe('insert: /my-notes about <topic>')

    await ui.press({ key: 'cat-Writing' })
    expect(await ui.find({ key: 'skill-superpowers:brainstorming' })).toBeUndefined()
    await ui.press({ key: 'skill-copy-editing' })
    expect(filled).toHaveLength(3)
    // Opening shows details at once; 'size' switches to names and back.
    expect(await ui.find({ key: 'row-copy-editing' })).toBeDefined()
    await ui.press({ key: 'size' })
    expect(await ui.find({ key: 'row-copy-editing' })).toBeUndefined()
    // Times used show in brackets in both views; the selected category is text, not a button.
    expect((await ui.find({ key: 'cell-copy-editing' }))?.text).toContain('(13×)')
    expect(await ui.find({ key: 'cat-Writing' })).toBeUndefined()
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

    await ui.press({ key: 'cat-Plan' })
    expect((await ui.find({ key: 'row-superpowers:brainstorming' }))?.text).toContain('4×')

    // Try pastes the command and its sample prompt at the cursor.
    await ui.press({ key: 'ex-superpowers:brainstorming' })
    expect(filled.at(-1)).toBe('insert: /superpowers:brainstorming ideas for a new video series about AI tools')

    // Every row of a category is drawn; the desktop scrolls a tall band itself.
    expect(await ui.find({ key: 'cat-Files' })).toBeDefined()
    await ui.press({ key: 'cat-YouTube' })
    expect(await ui.find({ key: 'row-vidiq:extra-0' })).toBeDefined()
    expect(await ui.find({ key: 'row-vidiq:extra-99' })).toBeDefined()
    await ui.press({ key: 'cat-Plan' })

    await ui.press({ key: 'close' })
    expect(await ui.find({ key: 'row-superpowers:brainstorming' })).toBeUndefined()
    await ui.unmount()
  })
}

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
