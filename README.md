# slashpie

Your Claude Code skills in a band above the prompt. Click a skill and its slash command lands where your text cursor is. Nothing is sent until you press Enter.

![slashpie open above the prompt, with the Build category selected](docs/detailed.png)

## The band

### Closed

One line: the skills you ran this session, each with an orange dot.

![Closed band listing the skills run this session](docs/closed.png)

### Open

A category menu on the left shows how many skills each category holds. On the right is the selected category. Your three most used skills come first, then the rest from A to Z.

**Detailed** (shown above): each skill's name, times used, a **Try** button, a description of up to 80 characters, and a dot if it ran this session.

**Compact:** just the skill names, in two to four columns by the room available.

![Compact view: skill names in columns](docs/compact.png)

### Try and help

**Try** fills in the command with a ready example prompt. The **?** button explains the band. `/slashpie-describe` writes descriptions and examples for your own skills; `/slashpie-describe 60` keeps each description within 60 characters.

![Help text showing, and an example command filled into the prompt](docs/help.png)

It works in the terminal and the desktop app, and sits alongside other mods' bands.

## Install

```sh
claude plugin marketplace add vipinmohan11/slashpie
claude plugin install slashpie@slashpie
```

Then run `/reload-plugins` in Claude Code, or start a new session.

## Add your own categories

Skills slashpie doesn't know go into a category by their plugin, or into **Other**. To add your own categories, descriptions and examples, create `slashpie.json` in your Claude config folder. That is `~/.claude/`, or `$CLAUDE_CONFIG_DIR` if you set it.

```json
{
  "categories": { "Mine": ["my-notes", "my-deploy"] },
  "prefixes": ["my-"],
  "descriptions": { "my-notes": "Save a note to my notes folder" },
  "examples": { "my-notes": "about <topic>" }
}
```

- `categories`: your categories, shown first in the menu. A skill named here leaves its built-in category.
- `prefixes`: name starts left out of titles, so `my-notes` reads "Notes".
- `descriptions` and `examples`: these replace the built-in ones for the skills you name. An empty example hides **Try**.

Every field is optional. slashpie reads the file again whenever you open the band. If the file is broken, the status line says so and the band carries on without it. [`slashpie.example.json`](slashpie.example.json) has a copy of the example above.

## How it knows

- **Skills:** the commands Claude Code lists from your own skills and your plugins, plus the built-in `anthropic-skills`.
- **Times used:** Claude Code's own count in `.claude.json`.
- **Ran this session:** skills Claude ran, and slash commands you typed, in this conversation. These are also found when you resume a session.

The built-in categories, descriptions and examples live in [`hooks/catalog.ts`](hooks/catalog.ts). Pull requests for skills it doesn't cover are welcome.

## Develop

```sh
claude plugin validate .
claude plugin test .
```

`hooks/shelf.ts` works out what to show from plain data. `hooks/band.tsx` draws it, and `hooks/register.tsx` reads the files and keeps the band up to date.

## License

[MIT](LICENSE)
