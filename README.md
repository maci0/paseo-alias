<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo-light.svg" alt="paseo-alias" width="360">
  </picture>
</h1>

A [Paseo](https://paseo.sh) plugin for defining your own slash commands. An alias stands for another command or for a prompt.

![The Aliases screen listing /gm, /rev and /standup, with /rev open to show its text and the Remove and Edit buttons](assets/screenshot-aliases.png)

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

## Hexu

Select the plugin interface for Alias in Settings. Hexu uses the same import-free
[alias.wasm](alias.wasm) for the screen, slash commands and server. The TypeScript
entries remain available to Paseo clients. Both hosts use version 1 of the
`aliases` setting and the `alias.watch` subscription.

To rebuild, use Clang, LLD and LLVM 18 on Ubuntu 24.04. Run `wasm/build.sh` from
the checkout. Run `wasm/test.sh` with Node 22 and the Clang sanitizer runtime
to replay the same requests through native C and Wasm. The checked-in Unicode
lowercase table comes from `node wasm/lower.mjs > wasm/lower.h`.

The Wasm host accepts 64 entries and 8,192 bytes of JSON for the map. Each
request and response must fit in 16,384 bytes, including escaping, controls
and previews. Shorten large templates before switching. The server checks
revisions on each write. A conflict leaves the editor open for review.


## Licence

MIT, see [LICENSE](LICENSE).
