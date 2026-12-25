import { settingsRpc } from "@getpaseo/plugin";
import type { PluginClientContext, PluginCommandCapabilities } from "@getpaseo/plugin/client";
import {
  ALIAS_COMMAND,
  type Aliases,
  aliasSettings,
  aliasWatch,
  expandAlias,
  nameError,
  parseAliasInput,
  previewAlias,
} from "../shared/alias";

export const ALIASES_SCREEN_ID = "aliases";

const { write } = settingsRpc(aliasSettings.id);

/** Registers `/alias` and one slash command per stored alias, following the stored set live. */
export function contributeCommands(client: PluginClientContext): () => void {
  let stored: { revision: string; aliases: Aliases } | null = null;
  const registered = new Map<string, { text: string; remove: () => void | Promise<void> }>();

  // A function, not a loop body: Hermes runs plugin code without per-iteration `const` bindings,
  // so a closure made in the loop would see the last alias's name.
  const register = (name: string, text: string) => {
    const remove = client.addSlashCommand({
      name,
      description: `Alias: ${previewAlias(text)}`,
      argumentHint: "[args]",
      context: "agent",
      async onSubmit({ args, agent, paseo }) {
        const expansion = expandAlias(stored?.aliases ?? {}, name, args);
        if (expansion.kind === "error") throw new Error(expansion.text);
        await paseo.agents.ref(agent.id).send(expansion.text);
      },
    });
    registered.set(name, { text, remove });
  };

  const sync = (aliases: Aliases) => {
    for (const [name, entry] of registered) {
      if (aliases[name] === entry.text) continue;
      void entry.remove();
      registered.delete(name);
    }
    for (const [name, text] of Object.entries(aliases)) {
      // One name Paseo refuses would throw and leave every later alias unregistered.
      if (!registered.has(name) && nameError(name) === null) register(name, text);
    }
  };

  const save = async (rpc: PluginCommandCapabilities["rpc"], change: (aliases: Aliases) => void) => {
    if (!stored) throw new Error("Aliases are not loaded. Try again, or open the Aliases screen for details.");
    const aliases = { ...stored.aliases };
    change(aliases);
    const result = await rpc(write, { revision: stored.revision, values: { aliases } });
    if (result.status !== "saved") throw new Error(`Alias not saved: ${result.error}`);
  };

  const watch = client.subscribe(
    aliasWatch,
    {},
    (state) => {
      stored = state;
      sync(state.aliases);
    },
    {
      onClosed: ({ error }) => {
        if (error) console.error("Alias updates stopped:", error);
      },
    },
  );

  const removeAliasCommand = client.addSlashCommand({
    name: ALIAS_COMMAND,
    description: "Define slash-command aliases",
    argumentHint: "add <name> <text> | remove <name> | list",
    context: "workspace",
    async onSubmit({ args, rpc, openScreen }) {
      const parsed = parseAliasInput(args);
      if (parsed.kind === "error") throw new Error(parsed.text);
      if (parsed.kind === "list") return openScreen({ screenId: ALIASES_SCREEN_ID });
      if (parsed.kind === "add") {
        return save(rpc, (aliases) => {
          aliases[parsed.name] = parsed.text;
        });
      }
      return save(rpc, (aliases) => {
        if (!Object.hasOwn(aliases, parsed.name)) throw new Error(`Unknown alias "/${parsed.name}".`);
        delete aliases[parsed.name];
      });
    },
  });

  return () => {
    watch();
    void removeAliasCommand();
    for (const entry of registered.values()) void entry.remove();
    registered.clear();
  };
}
