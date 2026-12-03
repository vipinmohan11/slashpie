// Draws the band from a shelf. Closed: the skills run this session. Open: the category menu
// on the left and the current category's skills on the right, as names or as detail rows.
import type { ElementTable, RenderChildren } from 'claude-code'

import type { Shelf } from './shelf'
import type { View } from '../types'

// Cells of the two-column category menu.
const MENU = 30
// Menu names too wide for their column.
const SHORT: Record<string, string> = { 'Tokens & style': 'Tokens' }
// Space between the detail columns, and the menu panel's tint.
const GAP = 'sm'
const TINT = '#8A85801C'
// Height of every menu row and detail cell, so separate columns stay in line.
const ROW = 1
// A desktop button's inset before its label, in cells. The selected category is plain text and
// takes it too, so it doesn't move when picked (checked by eye: 1 moved left, 1.25 right).
const INSET = 1.125
// Widest skill name in the details, in cells; a longer one is cut short.
const NAME = 24
const HAIRLINE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="1" preserveAspectRatio="none"><rect width="4000" height="1" fill="#8A8580" fill-opacity="0.35"/></svg>'

type Actions = {
  fill: (name: string, after?: string) => unknown
  show: (view: View) => unknown
  pick: (category: string) => unknown
}

export function band(ui: ElementTable, shelf: Shelf, view: View, act: Actions) {
  const { Box, Text, Button } = ui
  const { title, uses, isActive } = shelf
  const isOpen = view !== 'closed'
  const isDesktop = 'Svg' in ui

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

  const header = (
    <Box flexDirection="row" alignItems="center" flexWrap="wrap" columnGap="md">
      <Button key="toggle" plain onPress={() => act.show(isOpen ? 'closed' : 'full')}>
        <Text dimColor>{isOpen ? '▾' : '▸'} </Text>
        <Text weight="semibold">Skills</Text>
      </Button>
      {!isOpen && shelf.active.map(s => skillButton(s.name, `quick-${s.name}`, true))}
      {isOpen && shelf.active.length > 0 && (
        <Text size="caption" dimColor tabular>
          <Text color="claude">●</Text> {shelf.active.length} active
        </Text>
      )}
      <Box flexGrow={1} />
      {isOpen && (
        <Box flexDirection="row" alignItems="center" columnGap="sm">
          <Button key="size" plain dimColor label={view === 'full' ? 'Names only' : 'Details'} onPress={() => act.show(view === 'full' ? 'list' : 'full')} />
          <Button key="close" role="dismiss" plain dimColor label="Close" onPress={() => act.show('closed')}>
            ✕
          </Button>
        </Box>
      )}
    </Box>
  )

  // The terminal has no Svg and goes without the rule.
  const rule = isDesktop && <ui.Svg alt="divider" height={1} source={HAIRLINE} />

  // The selected category is bold text in Claude's orange, which reads on light and dark themes;
  // a desktop button ignores colour inside it, so the others are dim buttons.
  const menu = (
    <Box flexDirection="column" width={MENU} flexShrink={0} paddingY="xs" backgroundColor={TINT}>
      <Box flexDirection="row" flexWrap="wrap">
        {shelf.categories.map(([category, list]) => {
          const isCurrent = category === shelf.current
          const name = SHORT[category] ?? category
          return (
            <Box key={`menu-${category}`} flexDirection="row" alignItems="center" width="50%" height={ROW} paddingX="xs">
              {isCurrent ? (
                <Box paddingLeft={isDesktop ? INSET : 0}>
                  <Text bold color="claude">
                    {name}
                  </Text>
                </Box>
              ) : (
                <Button key={`cat-${category}`} label={category} plain dimColor onPress={() => act.pick(category)}>
                  {name}
                </Button>
              )}
              <Box flexGrow={1} />
              <Box width={3} flexShrink={0} justifyContent="flex-end">
                <Text size="caption" tabular {...(isCurrent ? { color: 'claude' } : { dimColor: true })}>
                  {list.length}
                </Text>
              </Box>
            </Box>
          )
        })}
      </Box>
    </Box>
  )

  const names = (
    <Box flexDirection="row" flexWrap="wrap" rowGap="xs">
      {shelf.rows.map(s => (
        <Box key={`cell-${s.name}`} flexDirection="row" alignItems="center" width="50%">
          {skillButton(s.name, `skill-${s.name}`, true)}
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

  // No frame of its own: a hairline above parts it from any band over it, as the one under the
  // header parts the header from the list. A band taller than its room scrolls as a whole.
  return (
    <Box flexDirection="column" rowGap="xs">
      {rule}
      {header}
      {isOpen && rule}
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
