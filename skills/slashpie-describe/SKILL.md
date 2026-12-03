---
name: slashpie-describe
description: Write short descriptions, Try examples and categories for the skills shown in the slashpie band, and save them to slashpie.json. Use when the user runs /slashpie:slashpie-describe, optionally with a length such as /slashpie:slashpie-describe 60.
argument-hint: "[max characters, default 80]"
disable-model-invocation: true
---

# Describe skills for slashpie

The slashpie band shows each skill with a one-line description, a **Try** example and a category. Skills the built-in catalog doesn't cover show their own long description, cut short. Your job is to fill these in for the user's own installed skills and save them in their `slashpie.json`.

## Length

The argument is the longest a description may be, in characters: `$ARGUMENTS`. If it's empty or not a number, use 80. If it's above 80, use 80, because the band never shows more.

## Steps

1. **Find the file.** Use `$CLAUDE_CONFIG_DIR/slashpie.json` if that variable is set, otherwise `~/.claude/slashpie.json`. Read it if it exists. Its shape:
   ```json
   { "categories": { "Name": ["skill-name"] }, "prefixes": [], "descriptions": { "skill-name": "..." }, "examples": { "skill-name": "..." } }
   ```
   Keys are the skill's short name, without any `plugin:` part.
2. **List the skills.** Use the skills available in this session: the user's own skills and their plugins' skills. Leave out Claude Code's built-in commands.
3. **Pick what to write.** Skip any skill that already has a description in the file, unless the user asked to redo them all. A skill whose description is longer than the length limit counts as missing.
4. **For each remaining skill, write:**
   - **description:** what the skill does, in plain words, at most the length limit. Start with a verb ("Turn notes into a Word document"). No marketing words, no trailing period.
   - **example:** the text a person types after the command, often with an `<angle bracket>` placeholder ("summarize this PDF: <path>"). Use `""` when the skill needs nothing after its name.
   - **category** (only for skills with no obvious one): one of the categories already in the file or the band (Build, Claude, Design, Files, Plan, Research, Review, Tokens & style, Video, Writing, YouTube), or a short new one when none fits. Add the skill under `categories` only when it would otherwise land in Other.
5. **Count before saving.** Check that every description is within the limit and shorten any that isn't.
6. **Save.** Merge into the existing file: keep every entry the user already has, and never delete or rename their categories. Write valid JSON with two-space indentation.
7. **Report.** Say how many skills you described and the file's path. Tell the user the band picks up the change the next time it opens.
