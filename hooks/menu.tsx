// The category menu on the desktop, drawn as text rather than buttons so the pointer shows no
// box: a name brightens under the pointer, the selected one stays bold in Claude's orange.
// A click posts the category to the hooks module, which picks it.
import type { ClientModule } from 'claude-code'

export type MenuEntry = { category: string; name: string; count: number }
export type MenuProps = { entries: MenuEntry[]; current: string }

// The entry under the pointer: two to a row, left then right.
const at = (x: number, y: number, columns: number, entries: MenuEntry[]) => {
  const index = y * 2 + (x >= columns / 2 ? 1 : 0)
  return index >= 0 && index < entries.length ? index : -1
}

const Menu: ClientModule<MenuProps, number> = ({ entries, current }, surface) => {
  const { Box, Text } = surface.elements
  const hovered = surface.state ?? -1

  surface.onPointer(event => {
    const index = event.type === 'leave' ? -1 : at(event.x, event.y, surface.columns, entries)
    if (index !== hovered) surface.setState(index)
    const entry = entries[index]
    if (event.type === 'up' && event.button === 'left' && entry && entry.category !== current) surface.post({ pick: entry.category })
  })

  const rows = Math.ceil(entries.length / 2)

  return (
    <Box flexDirection="row" flexWrap="wrap">
      {entries.map(({ category, name, count }, index) => {
        const isCurrent = category === current
        const look = isCurrent ? { bold: true, color: 'claude' } : { dimColor: index !== hovered }
        return (
          <Box key={`menu-${category}`} flexDirection="row" alignItems="center" width="50%" height={1} paddingX="xs">
            <Text {...look}>{name}</Text>
            <Box flexGrow={1} />
            <Box width={3} flexShrink={0} justifyContent="flex-end">
              <Text size="caption" tabular {...(isCurrent ? { color: 'claude' } : { dimColor: true })}>
                {count}
              </Text>
            </Box>
          </Box>
        )
      })}
      {/* An empty layer over the names: the pointer rests on no text, so no I-beam shows. */}
      <Box position="absolute" top={0} left={0} width="100%" height={rows} />
    </Box>
  )
}

export default Menu
