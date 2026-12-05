# slashpie

Your Claude Code skills in a band above the prompt. Click a skill and its slash command lands where your text cursor is. Nothing is sent until you press Enter.

slashpie is a Claude Code mod, so it needs a version of Claude Code that runs plugin hooks modules. It does not work in regular Claude chat. This is an early release:

- Checked by eye in the Claude desktop app's Code tab on Windows, with Claude Code 2.1.334.
- The terminal view passes the automated tests but has not been checked by eye.
- Not tested on macOS or Linux.

![slashpie open above the prompt, with the Plan category selected](docs/02-detailed-view.png)

## The band

### Closed

Closed, the band lists the skills you ran this session, each with an orange dot.

![Closed band listing the skill run this session](docs/01-collapsed-band.png)

### Open

Open the band and a menu on the left shows each category with its number of skills. The selected category's skills are on the right, your three most used first and the rest from A to Z.

The detailed view, shown at the top of this page, gives each skill's name, times used, a Try button, a description of up to 80 characters, and a dot if it ran this session. The compact view shows only the names, in two to four columns depending on the width.

![Compact view: skill names in columns](docs/03-compact-view.png)

![Clicking Grilling puts its command in the prompt](docs/04-command-inserted.png)

### Search

The ⌕ lens at the top right searches every installed skill, in any view. Type a word such as `strategy` and the band lists the skills whose name, category or description covers it, best match first. It finds other forms of the word (strategic, strategies), half-typed words and one typo. If no skill covers the word, the band says so.

![Search for youtu, with the matching skills listed](docs/05-search-results.png)

### Try and help

Try fills in the command with an example prompt, and the ? button explains the band. To get descriptions and examples for your own skills, run `/slashpie:slashpie-describe`. Add a number, as in `/slashpie:slashpie-describe 60`, to cap each description at that many characters. Claude does not run it on its own.

![Try filled an example prompt into the prompt](docs/06-try-example.png)

![Help text showing above the search field](docs/07-inline-help.png)

## Install

```sh
claude plugin marketplace add vipinmohan11/slashpie
claude plugin install slashpie@slashpie
```

Then run `/reload-plugins` in Claude Code, or start a new session.

## Add your own categories

Skills slashpie doesn't know go into a category by their plugin, or into Other. To add your own categories, descriptions and examples, create `slashpie.json` in your Claude config folder. That is `~/.claude/`, or `$CLAUDE_CONFIG_DIR` if you set it.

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
- `descriptions` and `examples`: these replace the built-in ones for the skills you name. An empty example hides Try.

Every field is optional. slashpie reads the file again whenever you open the band. If the file is broken, the status line says so and the band carries on without it. [`slashpie.example.json`](slashpie.example.json) has a copy of the example above.

## Where the information comes from

The skill list is the commands Claude Code lists from your own skills and your plugins, plus the built-in `anthropic-skills`. Times used is Claude Code's own count in `.claude.json`. A skill ran this session if Claude ran it, or you typed its slash command, in this conversation. slashpie also finds these when you resume a session.

The built-in categories, descriptions and examples live in [`hooks/catalog.ts`](hooks/catalog.ts). Pull requests for skills it doesn't cover are welcome.

## Privacy

slashpie makes no network calls and sends no telemetry. On your computer it reads:

- `.claude.json`, using only the skill usage counts in it
- the current session's messages, to see which skills ran
- your `slashpie.json`
- the list of installed commands
- the text in the prompt box when you click a skill, to space the command correctly
- the `CLAUDE_CONFIG_DIR`, `USERPROFILE` and `HOME` environment variables, to find those files

It saves only the band's view and selected category. `/slashpie:slashpie-describe` is separate: when you run it, Claude reads your skill list and writes `slashpie.json`, like any other request you send.

## Develop

```sh
claude plugin validate .
claude plugin test .
```

`hooks/shelf.ts` works out what to show from plain data. `hooks/band.tsx` draws it, and `hooks/register.tsx` reads the files and keeps the band up to date.

## License

[MIT](LICENSE)
