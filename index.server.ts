import type { PluginServerContext } from "@getpaseo/plugin/server";
import { aliasSettings, aliasWatch } from "./shared/alias";

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(aliasSettings);
  server.handle(aliasWatch, async (_input, { push, signal }) => {
    const pushState = async (state: Awaited<ReturnType<typeof settings.read>>) => {
      if (state.status === "invalid") {
        console.error(`alias settings are invalid: ${state.error}`);
        return;
      }
      await push({ revision: state.revision, aliases: state.values.aliases });
    };
    signal.addEventListener("abort", settings.subscribe(pushState), { once: true });
    await pushState(await settings.read());
    // The subscription stays open until the subscriber releases it.
    if (!signal.aborted) {
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    }
  });
  return () => {};
}
