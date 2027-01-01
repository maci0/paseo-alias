# Alias

Define your own slash commands, from the composer or from the Aliases screen in the sidebar.

```
/alias add gm summarize the repository in five bullets
/alias add rev /review {args}
/alias list
/alias remove gm
```

After that, `/gm` and `/rev src/app.ts` appear in the composer's command list on a running agent.

## What an alias does

- Text starting with `/` runs that command. `/alias add rev /review` makes `/rev --staged` send `/review --staged` to the agent, so it reaches the provider's own commands and skills. An alias may name another alias; a chain stops after four levels and is reported as a cycle.
- Any other text is sent to the agent as a prompt. `/alias add gm good morning` turns `/gm now what` into the prompt `good morning now what`.

`{args}` in the text is replaced with what you type after the alias name. Without a placeholder, the arguments are appended. An alias whose text comes out empty is reported as an error, not sent.

A name is lowercase letters, digits or `-`, starts with a letter, and may not be `alias`. `/alias` with no verb opens the Aliases screen, as does `/alias list`. `set` is a synonym for `add`; `rm` and `delete` are synonyms for `remove`.

## The Aliases screen

An open alias and the forms for a new or changed one show an example: what you type and what the agent gets for it, with other aliases expanded. The example follows your typing. `{args}` and the argument that takes its place are highlighted.

An alias that no arguments can run, such as one that runs itself, is marked **Cannot run**. With no aliases yet, the screen offers three to start from; choosing one fills in the form and saves nothing until you add it.

## Storage

Aliases are stored on the host as plugin settings, so every client connected to that host gets the same set, and a change made on one client reaches the others without a reload.

## Limits

- An alias runs only on a running agent. In a new agent draft or on the New workspace screen, type the alias and its arguments, then choose **Expand alias** before sending; on a phone it is under the model button, in Agent settings. `/alias` itself needs a workspace, but no running agent.
- Paseo's built-in commands take precedence over an alias with the same name, and an alias takes precedence over a provider command with the same name.
- An alias can reach provider commands and other aliases, not the commands of other plugins or Paseo's built-in commands.
- `/alias add` and `/alias remove` give no confirmation on success; a failure shows as an error toast.
- Paseo does not run a slash command while the composer has attachments.
