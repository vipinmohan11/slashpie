// Draws the band from a shelf. Closed: the skills run this session. Open: the category menu
// on the left and the current category's skills on the right, as names or as detail rows.
import type { ElementTable, RenderChildren } from 'claude-code'

import type { Shelf } from './shelf'
import type { View } from '../types'

// Menu names with a better short form; any other longer than 10 characters is cut to 8 and "..".
const SHORT: Record<string, string> = { 'Tokens & style': 'Tokens' }
const label = (category: string) => {
  const name = SHORT[category] ?? category
  return name.length > 10 ? `${name.slice(0, 8)}..` : name
}
// Cells of a menu column besides its longest name: the count and the space around it.
const BESIDE = 4
// Narrowest name column of the compact view, in cells.
const NAMES_COLUMN = 28
// Space between the detail columns, and the menu panel's tint.
const GAP = 'sm'
const TINT = '#8A85801C'
// Height of every menu row and detail cell, so separate columns stay in line.
const ROW = 1
// Widest skill name in the details, in cells; a longer one is cut short.
const NAME = 24
const HELP =
  'Click a skill to put its command at your cursor. Try adds an example. ● means it ran this session. Add your own categories in slashpie.json; /slashpie:slashpie-describe writes the descriptions.'
const HAIRLINE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="1" preserveAspectRatio="none"><rect width="4000" height="1" fill="#8A8580" fill-opacity="0.35"/></svg>'

type Actions = {
  fill: (name: string, after?: string) => unknown
  show: (view: View) => unknown
  pick: (category: string) => unknown
  help: () => unknown
}

// Where it is drawn (on the desktop app, under another mod's band, how many cells wide) and
// whether help is showing.
type Place = { isDesktop: boolean; isUnder: boolean; isHelp: boolean; columns: number }

export function band(ui: ElementTable, shelf: Shelf, view: View, act: Actions, { isDesktop, isUnder, isHelp, columns }: Place) {
  const { Box, Text, Button } = ui
  const { title, uses, isActive } = shelf
  const isOpen = view !== 'closed'

  const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text)
  const skillButton = (name: string, key: string, dotted: boolean, max = Infinity) => (
    <Button key={key} label={title(name)} plain onPress={() => act.fill(name)}>
      {dotted && isActive(name) ? <Text color="claude">● </Text> : ''}
      {cut(title(name), max)}
    </Button>
  )
  // Times used, in brackets after a name; nothing for one never used.
  const times = (name: string) =>
    uses(name) > 0 && (
      <Text size="caption" dimColor tabular>
        {' '}({uses(name)}×)
      </Text>
    )
  const timesWidth = (name: string) => (uses(name) > 0 ? ` (${uses(name)}×)`.length : 0)

  // Two columns: the toggle stays on the left, and everything else wraps beside it, so a second
  // row of skill tags lines up under the first and never under the toggle.
  const header = (
    <Box flexDirection="row" alignItems="flex-start" columnGap="md">
      <Box flexShrink={0}>
        <Button key="toggle" plain onPress={() => act.show(isOpen ? 'closed' : 'full')}>
          <Text dimColor>{isOpen ? '▾' : '▸'} </Text>
          <Text weight="semibold">Skills</Text>
        </Button>
      </Box>
      <Box key="beside" flexDirection="row" alignItems="center" flexWrap="wrap" columnGap="md" flexGrow={1} flexShrink={1} minWidth={0}>
        {!isOpen && shelf.active.map(s => skillButton(s.name, `quick-${s.name}`, true))}
        {isOpen && shelf.active.length > 0 && (
          <Text size="caption" dimColor tabular>
            <Text color="claude">●</Text> {shelf.active.length} active
          </Text>
        )}
        <Box flexGrow={1} />
        {isOpen && (
          <Box flexDirection="row" alignItems="center" columnGap="sm">
            <Button key="size" plain label={view === 'full' ? 'Compact' : 'Detailed'} onPress={() => act.show(view === 'full' ? 'list' : 'full')} />
            <Button key="help" plain dimColor label="Help" onPress={() => act.help()}>
              ?
            </Button>
            <Button key="close" role="dismiss" plain dimColor label="Close" onPress={() => act.show('closed')}>
              ✕
            </Button>
          </Box>
        )}
      </Box>
    </Box>
  )

  // The terminal goes without the rule.
  const rule = isDesktop && 'Svg' in ui && <ui.Svg alt="divider" height={1} source={HAIRLINE} />

  // The selected category is bold text in Claude's orange, which reads on light and dark themes.
  // The desktop draws the menu itself (menu.tsx), as text that brightens under the pointer with
  // no button box; the terminal's are dim buttons.
  const entries = shelf.categories.map(([category, list]) => ({ category, name: label(category), count: list.length }))
  // Two menu columns, only as wide as the longest name needs.
  const menuWidth = 2 * (Math.max(0, ...entries.map(entry => entry.name.length)) + BESIDE)
  const buttonMenu = (
    <Box flexDirection="row" flexWrap="wrap">
      {entries.map(({ category, name, count }) => {
        const isCurrent = category === shelf.current
        return (
          <Box key={`menu-${category}`} flexDirection="row" alignItems="center" width="50%" height={ROW} paddingX="xs">
            {isCurrent ? (
              <Text bold color="claude">
                {name}
              </Text>
            ) : (
              <Button key={`cat-${category}`} label={category} plain dimColor onPress={() => act.pick(category)}>
                {name}
              </Button>
            )}
            <Box flexGrow={1} />
            <Box width={3} flexShrink={0} justifyContent="flex-end">
              <Text size="caption" tabular {...(isCurrent ? { color: 'claude' } : { dimColor: true })}>
                {count}
              </Text>
            </Box>
          </Box>
        )
      })}
    </Box>
  )
  const menu = (
    <Box flexDirection="column" width={menuWidth} flexShrink={0} paddingY="xs" backgroundColor={TINT}>
      {isDesktop && 'Client' in ui ? (
        <ui.Client
          key="menu"
          module="./menu.tsx"
          width="100%"
          height={Math.ceil(entries.length / 2) * ROW}
          props={{ entries, current: shelf.current ?? '' }}
        />
      ) : (
        buttonMenu
      )}
    </Box>
  )

  // More name columns on a wide screen: two to four, by the room beside the menu.
  const perRow = Math.min(4, Math.max(2, Math.floor((columns - menuWidth) / NAMES_COLUMN)))
  // Every name has a slot for its dot, used or not, so names line up. A name is cut to what its
  // cell holds beside the slot, the times used and a gap, so it can't run into the next column.
  // A desktop button brings its own inset, so its slot is narrower.
  const share = Math.floor(100 / perRow)
  const cellWidth = Math.floor(((columns - menuWidth - 2) * share) / 100)
  const slot = isDesktop ? 1 : 2
  const names = (
    <Box flexDirection="row" flexWrap="wrap" rowGap="xs">
      {shelf.rows.map(s => (
        <Box key={`cell-${s.name}`} flexDirection="row" alignItems="center" width={`${share}%`} paddingRight={2} minWidth={0}>
          <Box key={`mark-${s.name}`} width={slot} flexShrink={0}>
            {isActive(s.name) && <Text color="claude">●</Text>}
          </Box>
          {skillButton(s.name, `skill-${s.name}`, false, Math.max(8, cellWidth - 4 - timesWidth(s.name)))}
          {times(s.name)}
        </Box>
      ))}
    </Box>
  )

  // Four columns side by side, each as wide as its widest cell, so every gap is GAP:
  // name and times used, Try, description, the dot of a skill run this session.
  const cell = (key: string, child: RenderChildren, isText = false) => (
    <Box key={key} height={ROW} flexDirection="column" justifyContent="center" alignItems={isText ? 'stretch' : 'flex-start'} minWidth={0}>
      {child}
    </Box>
  )
  const column = (key: string, cells: RenderChildren[], isText = false) => (
    <Box key={key} flexDirection="column" rowGap="xs" flexShrink={isText ? 1 : 0} minWidth={0}>
      {cells}
    </Box>
  )
  const details = (
    <Box flexDirection="row" columnGap={GAP}>
      {column(
        'col-names',
        shelf.rows.map(s =>
          cell(
            `row-${s.name}`,
            <Box flexDirection="row" alignItems="center">
              {skillButton(s.name, `skill-${s.name}`, false, NAME - timesWidth(s.name))}
              {times(s.name)}
            </Box>,
          ),
        ),
      )}
      {column(
        'col-try',
        shelf.rows.map(s =>
          cell(
            `try-${s.name}`,
            shelf.example(s) && (
              <Button key={`ex-${s.name}`} plain dimColor label={`Try ${title(s.name)}`} onPress={() => act.fill(s.name, shelf.example(s))}>
                Try
              </Button>
            ),
          ),
        ),
      )}
      {column(
        'col-about',
        shelf.rows.map(s =>
          cell(
            `about-${s.name}`,
            <Text size="caption" dimColor wrap="truncate-end">
              {shelf.about(s)}
            </Text>,
            true,
          ),
        ),
        true,
      )}
      {column(
        'col-dots',
        shelf.rows.map(s => cell(`dot-${s.name}`, isActive(s.name) && <Text color="claude">●</Text>)),
      )}
    </Box>
  )

  // No frame of its own: a hairline above parts it from another band over it, and none shows
  // when it is the top band. A band taller than its room scrolls as a whole.
  return (
    <Box flexDirection="column" rowGap="xs">
      {isUnder && rule}
      {header}
      {isOpen && isHelp && (
        <Text size="caption" dimColor>
          {HELP}
        </Text>
      )}
      {isOpen && shelf.skills.length === 0 && <Text dimColor>No skills yet. Send a message to load them.</Text>}
      {isOpen && shelf.skills.length > 0 && (
        <Box flexDirection="row" alignItems="stretch" columnGap="md">
          {menu}
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} rowGap="xs">
            {view === 'full' ? details : names}
          </Box>
        </Box>
      )}
    </Box>
  )
}
