import { type PluginComposerItemProps, useComposer, useSettings } from "@getpaseo/plugin/client";
import { Action } from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { aliasSettings, expandDraftAlias } from "../shared/alias";
import { smallText, type Theme } from "./controls";

export function DraftAlias({ theme }: PluginComposerItemProps) {
  const composer = useComposer();
  if (composer.context === "agent") return null;
  return <DraftAliasAction theme={theme} composer={composer} />;
}

function DraftAliasAction({ theme, composer }: { theme: Theme; composer: ReturnType<typeof useComposer> }) {
  const settings = useSettings(aliasSettings);
  if (settings.status !== "ready") return null;
  const expansion = expandDraftAlias(settings.values.aliases, composer.prompt);
  if (!expansion) return null;
  if (expansion.kind === "error") {
    return (
      <Text
        numberOfLines={2}
        style={[smallText(theme), { flexShrink: 1, paddingHorizontal: 8, color: theme.colors.statusDanger }]}
      >
        {expansion.text}
      </Text>
    );
  }
  return <Action title="Expand alias" icon="SquareSlash" onPress={() => composer.setPrompt(expansion.text)} />;
}
