<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="paseo-alias" width="360">
  </picture>
</h1>

A [Paseo](https://paseo.sh) plugin for defining your own slash commands. An alias stands for another command or for a prompt.

![The Aliases screen listing /gm, /rev and /standup, with /rev open to show its text, an example of what it sends, and the Remove and Edit buttons](assets/screenshot-aliases.png)

```
/alias add gm summarize the repository in five bullets
/alias add rev /review {args}
```

`/gm` then sends that prompt to the agent, and `/rev src/app.ts` sends `/review src/app.ts`. [OVERVIEW.md](OVERVIEW.md) describes expansion, storage and limits.

In a new agent draft or on the New workspace screen, type the alias and its arguments, then choose **Expand alias** before sending.

## Install

Requires Paseo 0.16.1 or later on the daemon and on each client.

```sh
paseo plugin install github:maci0/paseo-alias
```

## Development

```sh
bun install
bun run lint
bun run typecheck
bun test
paseo plugin install "$PWD"
paseo plugin reload paseo-alias
```

Tests cover parsing, expansion and search in `shared/alias.ts`, command registration in `client/commands.ts`, and the subscription in `index.server.ts`.

## Licence

MIT, see [LICENSE](LICENSE).
