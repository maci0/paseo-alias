import { type PluginComposerItemProps, useComposer, useSettings } from "@getpaseo/plugin/client";
import { Action } from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { aliasSettings, expandDraftAlias } from "../shared/alias";

export function DraftAlias({ theme }: PluginComposerItemProps) {
  const composer = useComposer();
  if (composer.context !== "draft") return null;
  return <DraftAliasAction theme={theme} composer={composer} />;
}

function DraftAliasAction({
  theme,
  composer,
}: { theme: PluginComposerItemProps["theme"]; composer: ReturnType<typeof useComposer> }) {
  const settings = useSettings(aliasSettings);
  if (settings.status !== "ready") return null;
  const expansion = expandDraftAlias(settings.values.aliases, composer.prompt);
  if (!expansion) return null;
  if (expansion.kind === "error") {
    return <Text style={{ color: theme.colors.statusDanger }}>{expansion.text}</Text>;
  }
  return (
    <Action title="Expand alias" icon="ArrowLeftRight" onPress={() => composer.setPrompt(expansion.text)} />
  );
}
