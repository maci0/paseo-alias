import { type PluginScreenProps, type SettingsState, useSettings } from "@getpaseo/plugin/client";
import { copyText, FlatList, Icon, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { type Aliases, aliasSettings, filterAliases } from "../shared/alias";
import { Button, createStyles, Field, ICON_SIZE, IconButton, Message, type Styles, useRevealingList } from "./controls";
import { NewAlias, EditAlias } from "./alias-editors";
import { AliasDetails, AliasSummary } from "./alias-row";
import { type StarterAlias, StarterAliases } from "./starter-aliases";

const ALIASES_ICON = "SquareSlash";

type AliasAction =
  | { name: string; kind: "edit"; original: string }
  | { name: string; kind: "remove" }
  | { kind: "new"; name?: never; initial?: StarterAlias };

function AliasList(props: {
  styles: Styles;
  compact: boolean;
  settings: Extract<SettingsState<typeof aliasSettings.schema>, { status: "ready" }>;
}) {
  const { styles, settings } = props;
  const { aliases } = settings.values;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [action, setAction] = useState<AliasAction | null>(null);
  const toast = useToast();
  const [query, setQuery] = useState("");
  const draft = useRef("");
  const { listProps, keyboardHeight, listReveal } = useRevealingList<string>();
  const names = useMemo(() => Object.keys(aliases).sort(), [aliases]);
  const visible = useMemo(() => filterAliases(names, aliases, query), [names, aliases, query]);
  // The host keeps the last save error until the next save, so a new action must not show it.
  const [saveFailed, setSaveFailed] = useState(false);
  const saveError = saveFailed ? settings.saveError : null;
  const save = async (next: Aliases) => {
    const saved = await settings.save({ aliases: next }, settings.revision);
    setSaveFailed(!saved);
    return saved;
  };
  const changeAction = (next: AliasAction | null) => {
    setSaveFailed(false);
    setAction(next);
  };

  // Another client can delete the active alias or edit it out of the search results.
  if (action?.name !== undefined && !visible.includes(action.name)) {
    if (Object.hasOwn(aliases, action.name)) setQuery("");
    else setAction(null);
  }

  const toggle = (aliasName: string) => {
    const next = new Set(expanded);
    if (!next.delete(aliasName)) next.add(aliasName);
    setExpanded(next);
    if (action?.name === aliasName) changeAction(null);
  };
  const copy = (aliasName: string, text: string) =>
    copyText(text).then(
      () => toast.show(`Copied /${aliasName}`, { variant: "success" }),
      (error: unknown) => toast.error(`Copy failed: ${String(error)}`),
    );
  const closeEditor = () => {
    draft.current = "";
    changeAction(null);
  };
  const saveEdit = async (name: string, text: string) => {
    if (await save({ ...aliases, [name]: text })) closeEditor();
  };
  const remove = async (aliasName: string) => {
    const { [aliasName]: _removed, ...rest } = aliases;
    if (await save(rest)) changeAction(null);
  };
  const newAliasButton = (
    <Button
      styles={styles}
      icon="Plus"
      label="New alias"
      disabled={!!action}
      onPress={() => {
        setQuery("");
        changeAction({ kind: "new" });
      }}
    />
  );

  if (names.length === 0 && !action) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Message
          styles={styles}
          icon={ALIASES_ICON}
          title="No aliases yet"
          detail="An alias is your own slash command for a prompt or another command."
        >
          {newAliasButton}
          <StarterAliases styles={styles} choose={(initial) => changeAction({ kind: "new", initial })} />
        </Message>
      </ScrollView>
    );
  }

  return (
    <FlatList
      {...listProps}
      style={[styles.screen, { marginBottom: keyboardHeight }]}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      data={visible}
      keyExtractor={(name) => name}
      initialNumToRender={12}
      ListHeaderComponentStyle={styles.header}
      ListHeaderComponent={
        action?.kind === "new" ? (
          <NewAlias
            styles={styles}
            aliases={aliases}
            initial={action.initial}
            saving={settings.saving}
            saveError={saveError}
            save={save}
            close={closeEditor}
          />
        ) : (
          <View style={styles.toolbar}>
            <View style={[styles.search, action && styles.disabled]}>
              <Field
                styles={styles}
                accessibilityLabel="Search aliases by name or text"
                placeholder={props.compact ? "Search" : "Search aliases"}
                value={query}
                autoCorrect={false}
                editable={!action}
                onChangeText={setQuery}
                style={query ? [styles.withSearchIcon, styles.withClear] : styles.withSearchIcon}
              />
              <View pointerEvents="none" style={styles.fieldLeading}>
                <Icon name="Search" size={ICON_SIZE} color={styles.iconMuted.color} />
              </View>
              {query && !action ? (
                <View pointerEvents="box-none" style={styles.clearOverlay}>
                  <IconButton styles={styles} icon="X" accessibilityLabel="Clear search" onPress={() => setQuery("")} />
                </View>
              ) : null}
            </View>
            {newAliasButton}
          </View>
        )
      }
      ListEmptyComponent={query ? <Text style={styles.noMatch}>No matching aliases</Text> : null}
      renderItem={({ item: aliasName, index }) => {
        const aliasText = aliases[aliasName] ?? "";
        const open = expanded.has(aliasName);
        const current = action?.name === aliasName ? action : null;
        const ends = [index === 0 && styles.cardTop, index === visible.length - 1 && styles.cardBottom];
        return (
          <View style={[styles.card, index > 0 && styles.cardNext, ends]}>
            <View style={[styles.cardOutline, ends]}>
              <AliasSummary
                styles={styles}
                aliases={aliases}
                name={aliasName}
                text={aliasText}
                open={open}
                disabled={current?.kind === "edit" || (!!current && settings.saving)}
                toggle={() => toggle(aliasName)}
                copy={() => void copy(aliasName, aliasText)}
              />
              {open && current?.kind === "edit" ? (
                <EditAlias
                  styles={styles}
                  aliases={aliases}
                  name={aliasName}
                  initialText={draft.current}
                  savedText={aliasText}
                  changedElsewhere={aliasText !== current.original}
                  retainDraft={(text) => {
                    draft.current = text;
                  }}
                  saving={settings.saving}
                  saveError={saveError}
                  listReveal={listReveal}
                  save={(text) => saveEdit(aliasName, text)}
                  cancel={closeEditor}
                />
              ) : null}
              {open && current?.kind !== "edit" ? (
                <AliasDetails
                  styles={styles}
                  aliases={aliases}
                  name={aliasName}
                  text={aliasText}
                  confirming={current?.kind === "remove"}
                  disabled={!!action}
                  saving={settings.saving}
                  saveError={current ? saveError : null}
                  listReveal={listReveal}
                  edit={() => {
                    draft.current = aliasText;
                    changeAction({ name: aliasName, kind: "edit", original: aliasText });
                  }}
                  askRemove={() => changeAction({ name: aliasName, kind: "remove" })}
                  keep={() => changeAction(null)}
                  remove={() => void remove(aliasName)}
                />
              ) : null}
            </View>
          </View>
        );
      }}
    />
  );
}

export function AliasesScreen({ theme, layout }: PluginScreenProps) {
  const settings = useSettings(aliasSettings);
  const { compact, platform } = layout;
  const styles = useMemo(() => createStyles(theme, { compact, platform }), [theme, compact, platform]);
  if (settings.status === "ready") return <AliasList styles={styles} compact={compact} settings={settings} />;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {settings.status === "loading" ? (
        <View style={styles.centered}>
          <ActivityIndicator accessibilityLabel="Loading aliases" size="large" color={styles.iconMuted.color} />
        </View>
      ) : (
        <Message styles={styles} icon="TriangleAlert" title="Unable to load aliases" detail={settings.error}>
          <Button styles={styles} label="Try again" onPress={() => void settings.reload()} />
        </Message>
      )}
    </ScrollView>
  );
}
