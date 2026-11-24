import type { PluginClientContext, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { AliasesScreen } from "./client/aliases-screen";
import { ALIASES_SCREEN_ID, contributeCommands } from "./client/commands";

function AliasesItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="ArrowLeftRight"
      active={currentScreen?.screenId === ALIASES_SCREEN_ID}
      onPress={() => openScreen({ screenId: ALIASES_SCREEN_ID })}
    />
  );
}

export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: ALIASES_SCREEN_ID, title: "Aliases", Component: AliasesScreen });
  client.addSidebarHeaderItem({ id: ALIASES_SCREEN_ID, title: "Aliases", Component: AliasesItem });
  return contributeCommands(client);
}
