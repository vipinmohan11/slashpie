// Everything the band shows about your skills, worked out from plain data: each skill's category,
// the order, titles, times used and what ran this session. No reading or drawing here.
import { CATEGORIES, DESCRIPTIONS, EXAMPLES, PLUGIN_CATEGORIES, PREFIXES } from './catalog'
import { search, type Searchable } from './search'
import type { Extras, Skill } from '../types'

export const NO_EXTRAS: Extras = { categories: {}, descriptions: {}, examples: {}, prefixes: [] }

const LEFTOVERS = 'Other'
const LONGEST = 80
const TOP = 3

// "plugin:skill" without its plugin.
const shortName = (name: string) => name.slice(name.lastIndexOf(':') + 1)
const pluginOf = (name: string) => (name.includes(':') ? name.slice(0, name.indexOf(':')) : '')

// A map's own entry only, so a skill named "constructor" or "toString" gets no built-in function.
const ownEntry = (map: Record<string, string>, key: string) => (Object.hasOwn(map, key) ? map[key] : undefined)

const tally = (keys: string[]) => {
  const seen = new Map<string, number>()
  for (const key of keys) seen.set(key, (seen.get(key) ?? 0) + 1)
  return (key: string) => seen.get(key) ?? 0
}

type ShelfInput = {
  skills: Skill[]
  counts: Record<string, number>
  used: string[]
  cat: string
  extras: Extras
  // What is typed in the search lens, if anything.
  query?: string
}

export type Shelf = {
  skills: Skill[]
  // Categories with skills, yours first, then A to Z, Other last; skills A to Z inside.
  categories: [string, Skill[]][]
  current: string | undefined
  // The current category's skills: your three most used first, then the rest A to Z.
  rows: Skill[]
  // Skills run this session.
  active: Skill[]
  title: (name: string) => string
  uses: (name: string) => number
  isActive: (name: string) => boolean
  about: (skill: Skill) => string
  example: (skill: Skill) => string
  // The skills that match the search, best first; undefined when nothing is typed.
  hits: Skill[] | undefined
}

// The searchable skills of the last list, kept while the list and slashpie.json stay the same.
let searched: { skills: Skill[]; extras: Extras; list: (Searchable & { skill: Skill })[] } | undefined

export function shelf({ skills, counts, used, cat, extras, query = '' }: ShelfInput): Shelf {
  const descriptions = { ...DESCRIPTIONS, ...extras.descriptions }
  const examples = { ...EXAMPLES, ...extras.examples }
  const prefixes = [...PREFIXES, ...extras.prefixes]

  // Your own categories claim a skill before the built-in ones.
  const home = new Map<string, string>()
  for (const map of [extras.categories, CATEGORIES]) {
    for (const [category, names] of Object.entries(map)) for (const name of names) if (!home.has(name)) home.set(name, category)
  }
  const categoryOf = (name: string) => home.get(shortName(name)) ?? PLUGIN_CATEGORIES[pluginOf(name)] ?? LEFTOVERS

  const own = Object.keys(extras.categories)
  const builtIn = [...new Set([...Object.keys(CATEGORIES), ...Object.values(PLUGIN_CATEGORIES)])].filter(c => !own.includes(c))
  const order = [...new Set([...own, ...builtIn.sort((a, b) => a.localeCompare(b)), LEFTOVERS])]
  const byShortName = (a: Skill, b: Skill) => shortName(a.name).localeCompare(shortName(b.name))
  const categories = order
    .map((category): [string, Skill[]] => [category, skills.filter(s => categoryOf(s.name) === category).sort(byShortName)])
    .filter(([, list]) => list.length > 0)

  const plainTitle = (name: string) => {
    const short = shortName(name)
    const prefix = prefixes.find(p => short.startsWith(p)) ?? ''
    const words = short.slice(prefix.length).replace(/-/g, ' ')
    return words.charAt(0).toUpperCase() + words.slice(1)
  }
  const sameTitle = tally(skills.map(s => plainTitle(s.name)))
  // Two skills with one title keep their full names.
  const title = (name: string) => (sameTitle(plainTitle(name)) > 1 ? name : plainTitle(name))

  // Claude Code may record "plugin:skill" by its short name too; that counts only when no other skill has it.
  const sameShort = tally(skills.map(s => shortName(s.name)))
  const namesOf = (name: string) => (shortName(name) !== name && sameShort(shortName(name)) === 1 ? [name, shortName(name)] : [name])
  const ran = new Set(used)
  const uses = (name: string) => namesOf(name).reduce((sum, n) => sum + (counts[n] ?? 0), 0)
  const isActive = (name: string) => namesOf(name).some(n => ran.has(n))

  const about = (skill: Skill) => {
    const text = ownEntry(descriptions, shortName(skill.name)) ?? skill.description.replace(/\s+/g, ' ').trim()
    // Too long: cut at the last whole word that fits, then the ellipsis.
    return text.length <= LONGEST ? text : `${text.slice(0, LONGEST - 1).replace(/[\s,;:.]+\S*$/, '')}…`
  }
  const example = (skill: Skill) => ownEntry(examples, shortName(skill.name)) ?? ''

  let hits: Skill[] | undefined
  if (query.trim()) {
    if (searched?.skills !== skills || searched.extras !== extras) {
      const list = skills.map(skill => ({
        skill,
        name: skill.name,
        title: title(skill.name),
        category: categoryOf(skill.name),
        about: ownEntry(descriptions, shortName(skill.name)) ?? '',
        description: skill.description,
      }))
      searched = { skills, extras, list }
    }
    hits = search(query, searched.list, uses).map(entry => entry.skill)
  }

  const shown = categories.find(([category]) => category === cat) ?? categories[0]
  const list = shown?.[1] ?? []
  const favourites = list.filter(s => uses(s.name) > 0).sort((a, b) => uses(b.name) - uses(a.name)).slice(0, TOP)
  return {
    skills,
    categories,
    current: shown?.[0],
    rows: [...favourites, ...list.filter(s => !favourites.includes(s))],
    active: skills.filter(s => isActive(s.name)),
    title,
    uses,
    isActive,
    about,
    example,
    hits,
  }
}
