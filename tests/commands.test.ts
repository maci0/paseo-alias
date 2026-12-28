import { expect, mock, test } from "bun:test";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { contributeCommands } from "../client/commands";
import type { Aliases } from "../shared/alias";

type Command = { name: string; description: string; onSubmit(context: object): Promise<void> };

/** A client that enforces the host's command name and description rules. */
function setup() {
  const commands = new Map<string, Command>();
  let push!: (state: { revision: string; aliases: Aliases }) => void;
  const cleanup = contributeCommands({
    addSlashCommand(command: Command) {
      if (!/^[a-z][a-z0-9-]*$/.test(command.name))
        throw new Error(`Invalid client slash command name: ${command.name}`);
      if (command.description.trim() === "") throw new Error(`Client slash command ${command.name} has no description`);
      if (commands.has(command.name)) throw new Error(`Duplicate client slash command: ${command.name}`);
      commands.set(command.name, command);
      return () => commands.delete(command.name);
    },
    subscribe(_contract: unknown, _input: unknown, onEvent: typeof push) {
      push = onEvent;
      return () => {};
    },
  } as unknown as PluginClientContext);
  return { commands, cleanup, push: (aliases: Aliases) => push({ revision: "r1", aliases }) };
}

test("stored names the host refuses do not stop the other aliases", () => {
  const { commands, push } = setup();
  push({ my_alias: "one", alias: "two", gm: "good morning" });
  expect([...commands.keys()]).toEqual(["alias", "gm"]);
});

test("aliases stay in name order after an edit, each described by its text", () => {
  const { commands, push } = setup();
  push({ rev: "/review", gm: "good  morning", ask: " " });
  push({ rev: "/review", gm: "good evening", ask: " " });
  expect([...commands.values()].map(({ name, description }) => [name, description]).slice(1)).toEqual([
    ["ask", "Empty alias"],
    ["gm", "good evening"],
    ["rev", "/review"],
  ]);
});

test("commands follow the stored aliases and are removed on cleanup", async () => {
  const { commands, cleanup, push } = setup();
  push({ gm: "good morning", rev: "/review" });
  push({ gm: "good evening" });
  expect([...commands.keys()]).toEqual(["alias", "gm"]);

  const send = mock(async () => {});
  await commands
    .get("gm")
    ?.onSubmit({ args: "all", agent: { id: "a1" }, paseo: { agents: { ref: () => ({ send }) } } });
  expect(send).toHaveBeenCalledWith("good evening all");

  cleanup();
  expect(commands.size).toBe(0);
});

test("/alias writes the whole set and reports failures", async () => {
  const { commands, push } = setup();
  const rpc = mock(async (_contract: unknown, _input: unknown): Promise<object> => ({ status: "saved" }));
  const run = async (args: string) => commands.get("alias")?.onSubmit({ args, rpc });

  await expect(run("remove gm")).rejects.toThrow("not loaded");
  await expect(run("add gm hi")).rejects.toThrow("not loaded");

  push({ gm: "good morning" });
  await run("add rev /review {args}");
  expect(rpc.mock.calls[0]?.[1]).toEqual({
    revision: "r1",
    values: { aliases: { gm: "good morning", rev: "/review {args}" } },
  });
  await run("remove gm");
  expect(rpc.mock.calls[1]?.[1]).toEqual({ revision: "r1", values: { aliases: {} } });
  await expect(run("remove nope")).rejects.toThrow('Unknown alias "/nope"');

  rpc.mockResolvedValueOnce({ status: "conflict", error: "changed" });
  await expect(run("remove gm")).rejects.toThrow("Alias not saved: changed");
});
