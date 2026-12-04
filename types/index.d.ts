export type Skill = { name: string; description: string }

// Closed, open with names only, or open with a details row per skill.
export type View = 'closed' | 'list' | 'full'

// What slashpie.json in your Claude config folder adds to the built-in catalog.
export type Extras = {
  categories: Record<string, string[]>
  descriptions: Record<string, string>
  examples: Record<string, string>
  prefixes: string[]
}

declare module 'claude-code' {
  interface PluginState {
    slashpie: {
      skills: Skill[]
      counts: Record<string, number>
      used: string[]
      view: View
      cat: string
      extras: Extras
      help: boolean
      lens: string | null
    }
  }
}
