// The search lens: ranks skills for a few typed words, from their names, categories and
// descriptions. Plain data in, a ranked list out, fast enough to run on every key.
//
// Each word of the query is matched against each part of a skill, and the best match counts:
// the same word, then the same root ("strategy" finds "strategic"), then the start of a word
// (for half-typed words), then a word inside a longer one, then one typo. Matches in the name
// count most and in the long description least. Every word must match somewhere.

// What a skill is searched by, each part with its weight.
export type Searchable = { name: string; title: string; category: string; about: string; description: string }

const WEIGHTS = { name: 5, category: 3, about: 3, description: 2 } as const
type Field = keyof typeof WEIGHTS

// How good each kind of match is.
const SAME = 1
const SAME_ROOT = 0.9
const WORD_START = 0.8
const INSIDE = 0.5
const TYPO = 0.4
// Extra score when the whole query is in the name.
const WHOLE_IN_NAME = 3

const IGNORED = new Set(['a', 'an', 'and', 'the', 'for', 'to', 'of', 'in', 'on', 'with', 'my', 'me', 'i', 'it', 'is', 'or', 'skill', 'skills'])

// Lower case, accents dropped, split into words.
export const words = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

// A rough root of an English word, so that strategy, strategies and strategic meet.
const ENDINGS = ['ization', 'ations', 'ation', 'ments', 'ment', 'ness', 'ings', 'ing', 'ies', 'ied', 'ers', 'er', 'ed', 'es', 'ic', 'al', 'ly', 'y', 's', 'e']
export function root(word: string) {
  let base = word
  for (const ending of ENDINGS) {
    if (base.endsWith(ending) && base.length - ending.length >= 3) {
      base = base.slice(0, -ending.length)
      break
    }
  }
  // planning to plann to plan
  return base.length > 3 && base.at(-1) === base.at(-2) ? base.slice(0, -1) : base
}

// Whether two words are at most one edit apart: one letter changed, added, dropped or two swapped.
function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  const rest = (x: string, from: number) => x.slice(from)
  if (a.length === b.length) return rest(a, i + 1) === rest(b, i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a, i + 2) === rest(b, i + 2))
  return a.length > b.length ? rest(a, i + 1) === rest(b, i) : rest(a, i) === rest(b, i + 1)
}

type Indexed = { words: string[]; roots: Set<string> }
const index = (text: string): Indexed => {
  const list = [...new Set(words(text))]
  return { words: list, roots: new Set(list.map(root)) }
}

// How well one query word matches one part: 0 for not at all.
function quality(term: string, termRoot: string, part: Indexed) {
  if (part.words.includes(term)) return SAME
  if (part.roots.has(termRoot)) return SAME_ROOT
  let best = 0
  for (const word of part.words) {
    if (word.startsWith(term)) return WORD_START
    if (term.length >= 4 && word.includes(term)) best = INSIDE
    else if (!best && term.length >= 5 && word[0] === term[0] && oneEdit(word, term)) best = TYPO
  }
  return best
}

// Parts of each skill, split into words once per list of skills.
const cache = new WeakMap<Searchable[], Record<Field, Indexed>[]>()

// The skills that match every word of the query, best first. Ties go to the more used.
export function search<T extends Searchable>(query: string, skills: T[], uses: (name: string) => number = () => 0): T[] {
  const terms = words(query).filter(t => !IGNORED.has(t))
  if (terms.length === 0) return []
  const parts =
    cache.get(skills) ??
    skills.map(s => ({
      name: index(`${s.name} ${s.title}`),
      category: index(s.category),
      about: index(s.about),
      description: index(s.description),
    }))
  cache.set(skills, parts)
  const whole = terms.join(' ')
  const scored: { skill: T; score: number }[] = []
  skills.forEach((skill, i) => {
    const part = parts[i]
    if (!part) return
    let score = 0
    for (const term of terms) {
      const termRoot = root(term)
      let best = 0
      for (const field of Object.keys(WEIGHTS) as Field[]) best = Math.max(best, WEIGHTS[field] * quality(term, termRoot, part[field]))
      if (best === 0) return
      score += best
    }
    if (words(skill.title).join(' ').includes(whole)) score += WHOLE_IN_NAME
    scored.push({ skill, score })
  })
  return scored
    .sort((a, b) => b.score - a.score || uses(b.skill.name) - uses(a.skill.name) || a.skill.title.localeCompare(b.skill.title))
    .map(entry => entry.skill)
}
