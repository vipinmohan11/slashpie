// slashpie: your skills in a band above the prompt. A click puts the skill's command where your
// text cursor is and sends nothing. This module reads what the band needs and keeps it current.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { band } from './band'
import { NO_EXTRAS, shelf } from './shelf'
import type { Extras, Skill, View } from '../types'

const skills = atom({ plugin: 'slashpie', key: 'skills' } as const, [] as Skill[])
// Times each skill was ever used, as Claude Code counts them.
const counts = atom({ plugin: 'slashpie', key: 'counts' } as const, {} as Record<string, number>)
// Skills run in this session.
const used = atom({ plugin: 'slashpie', key: 'used' } as const, [] as string[])
const view = atom({ plugin: 'slashpie', key: 'view' } as const, 'closed' as View)
// The category on show.
const cat = atom({ plugin: 'slashpie', key: 'cat' } as const, '')
const extras = atom({ plugin: 'slashpie', key: 'extras' } as const, NO_EXTRAS)
// Whether the help text is showing.
const help = atom({ plugin: 'slashpie', key: 'help' } as const, false)
// What is typed in the search lens; null while the lens is shut.
const lens = atom({ plugin: 'slashpie', key: 'lens' } as const, null as string | null)

const isView = (v: unknown): v is View => v === 'closed' || v === 'list' || v === 'full'

// Claude Code's config folder is CLAUDE_CONFIG_DIR, or .claude in your home folder. Its
// .claude.json, which holds the use counts, sits in that folder only when the variable is set.
async function files($: EngineInterface) {
  const config = await $.env.get('CLAUDE_CONFIG_DIR')
  // Windows names the home folder USERPROFILE; macOS and Linux call it HOME.
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  return { counts: `${config ?? home}/.claude.json`, extras: `${config ?? `${home}/.claude`}/slashpie.json` }
}

// Your own and your plugins' skills, and the built-in anthropic-skills ones; not Claude Code's
// commands or MCP prompts.
async function listSkills($: EngineInterface): Promise<Skill[]> {
  const found = new Map<string, Skill>()
  for (const { name, description, source } of await $.command.list()) {
    if (source === 'user' || source === 'plugin' || name.startsWith('anthropic-skills:')) found.set(name, { name, description })
  }
  return [...found.values()]
}

async function readCounts($: EngineInterface, path: string): Promise<Record<string, number>> {
  const config = JSON.parse(await $.fs.read(path)) as { skillUsage?: Record<string, { usageCount?: number }> }
  const totals: Record<string, number> = {}
  for (const [name, usage] of Object.entries(config.skillUsage ?? {})) totals[name] = usage.usageCount ?? 0
  return totals
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every(t => typeof t === 'string')

// No file adds nothing. A file that can't be read, or has the wrong shape, throws, so the status
// line says so and the last good one stays.
async function readExtras($: EngineInterface, path: string): Promise<Extras> {
  const text = await $.fs.read(path).catch((err: Error) => {
    if (/ failed: ENOENT$/.test(err.message)) return undefined
    throw err
  })
  if (text === undefined) return NO_EXTRAS
  const raw: unknown = JSON.parse(text)
  if (!isObject(raw)) throw new Error('slashpie.json is not an object')
  const { categories = {}, descriptions = {}, examples = {}, prefixes = [] } = raw
  const textMap = (v: unknown) => isObject(v) && Object.values(v).every(t => typeof t === 'string')
  if (!(isObject(categories) && Object.values(categories).every(isTexts) && textMap(descriptions) && textMap(examples) && isTexts(prefixes))) {
    throw new Error('slashpie.json has the wrong shape')
  }
  return { categories, descriptions, examples, prefixes } as Extras
}

// A typed "/name" reaches the transcript as <command-name>/name</command-name>, perhaps after a
// <command-message> part. Anything else before it means the name was only mentioned.
const MESSAGE = '<command-message>'
const MESSAGE_END = '</command-message>'
const NAME_TAG = '<command-name>'
function typedCommand(text: string): string | undefined {
  let rest = text.trimStart()
  if (rest.startsWith(MESSAGE)) {
    const end = rest.indexOf('<', MESSAGE.length)
    if (end < 0 || !rest.startsWith(MESSAGE_END, end)) return undefined
    rest = rest.slice(end + MESSAGE_END.length).trimStart()
  }
  if (!rest.startsWith(NAME_TAG)) return undefined
  rest = rest.slice(NAME_TAG.length)
  if (rest.startsWith('/')) rest = rest.slice(1)
  const stop = rest.search(/[<\s]/)
  return stop > 0 && rest[stop] === '<' ? rest.slice(0, stop) : undefined
}

// Skills this conversation ran before slashpie was looking, as when a session is resumed.
async function usedSoFar($: EngineInterface): Promise<string[]> {
  return (await $.session.messages()).flatMap(message => {
    const called = message.toolUses.flatMap(call => (call.tool === 'Skill' && typeof call.input.skill === 'string' ? [call.input.skill] : []))
    const typed = message.role === 'user' ? typedCommand(message.text) : undefined
    return typed ? [...called, typed] : called
  })
}

async function markUsed($: EngineInterface, names: string[]) {
  if (names.length === 0) return
  await update($, used, before => {
    const after = new Set(before)
    for (const name of names) after.add(name.startsWith('/') ? name.slice(1) : name)
    return [...after]
  })
}

// Each part on its own: one that fails keeps its last good value.
async function refresh($: EngineInterface) {
  await listSkills($).then(list => update($, skills, () => list)).catch(() => $.ui.status('slashpie: no skill list'))
  await files($)
    .then(paths => readCounts($, paths.counts))
    .then(c => update($, counts, () => c))
    .catch(() => $.ui.status('slashpie: no use counts'))
  await files($)
    .then(paths => readExtras($, paths.extras))
    .then(x => update($, extras, () => x))
    .catch(() => $.ui.status("slashpie: can't read slashpie.json; see the README"))
  await usedSoFar($).then(names => markUsed($, names)).catch(() => undefined)
}

// Puts "/name", and the example if one is given, where the text cursor is, with a space on each
// side where the text has none. Never sends.
async function fill($: EngineInterface, name: string, example = '') {
  const { text, cursor } = await $.prompt.read()
  const before = text.slice(0, cursor)
  const after = text.slice(cursor)
  const command = example ? `/${name} ${example}` : `/${name}`
  const lead = before === '' || /\s$/.test(before) ? '' : ' '
  const trail = /^\s/.test(after) ? '' : ' '
  const { isFilled } = await $.prompt.fill({ text: `${lead}${command}${trail}`, mode: 'insert' })
  if (!isFilled) $.ui.toast(`Couldn't add it to the prompt. Type /${name} instead.`)
}

async function show($: EngineInterface, next: View) {
  await update($, view, () => next)
  await $.store.set('view', next)
  if (next !== 'closed') await refresh($)
}

async function pick($: EngineInterface, category: string) {
  await update($, cat, () => category)
  // Picking a category ends a search.
  await update($, lens, text => (text === null ? null : ''))
  await $.store.set('cat', category)
}

// The lens opens on the band, opening the band too if it is closed; pressed again, it shuts.
// Opened, it takes the keys, so the next key typed goes into the search.
async function openLens($: EngineInterface, requestId: string) {
  const isShut = (await read($, lens)) === null || (await read($, view)) === 'closed'
  if (isShut && (await read($, view)) === 'closed') await show($, 'full')
  await update($, lens, () => (isShut ? '' : null))
  if (isShut) await $.ui.focus({ requestId, key: 'lens-field' }).catch(() => undefined)
}

export const register: Register = on => {
  // Whether another mod's band sits above this one.
  let isUnder = false

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const savedView = await $.store.get('view')
    const savedCat = await $.store.get('cat')
    if (isView(savedView)) await update($, view, () => savedView)
    if (typeof savedCat === 'string') await update($, cat, () => savedCat)
    await refresh($)
    // Plugins may still be loading at start.
    $.clock.after(5000, () => void refresh($))
    return result
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') await update($, used, () => [])
    return next(e)
  })

  on('skill.prompt', async ($, e, next) => {
    await markUsed($, [e.skill])
    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Skill' }, async ($, e, next) => {
    const result = await next(e)
    if (result.deny === undefined && !result.isError) await markUsed($, [e.skill])
    return result
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    if (e.command) await markUsed($, [e.command.name])
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await refresh($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    // Other mods share this slot: whatever they draw stays, under the band.
    const below = await next(e).catch(() => undefined)
    const ui = $.ui.resolve(e)
    const model = shelf({
      skills: await read($, skills),
      counts: await read($, counts),
      used: await read($, used),
      cat: await read($, cat),
      extras: await read($, extras),
      query: (await read($, lens)) ?? '',
    })
    const drawn = band(ui, model, await read($, view), {
      fill: (name, example) => fill($, name, example),
      show: wanted => show($, wanted),
      pick: category => pick($, category),
      help: () => update($, help, shown => !shown),
      lens: () => openLens($, e.requestId),
      search: text => update($, lens, () => text),
    }, { isDesktop: e.surface === 'desktop', isUnder, isHelp: await read($, help), columns: e.props.bodyColumns, lens: (await read($, lens)) ?? undefined })
    return below ? <ui.Box flexDirection="column">{drawn}{below}</ui.Box> : drawn
  }).catch(($, e, next) => next(e))

  // Once the bands are stacked, see whether another mod's band sits above this one, and draw
  // the band again when that changes. A drawing can't write $.state, so a module variable
  // holds it; after a reload this hook runs again and sets it.
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    const hasBandAbove = e.props.rows.findIndex(row => row.plugin === 'slashpie') > 0
    if (hasBandAbove !== isUnder) {
      isUnder = hasBandAbove
      $.ui.invalidate('ui.render')
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // A click in the desktop menu (menu.tsx) picks its category.
  on('ui.message', async ($, e, next) => {
    const data = e.data as { pick?: unknown } | null
    if (typeof data?.pick === 'string') await pick($, data.pick)
    return next(e)
  }).catch(($, e, next) => next(e))
}
