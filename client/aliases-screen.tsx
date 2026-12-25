import { type PluginScreenProps, type SettingsState, useSettings } from "@getpaseo/plugin/client";
import { copyText, FlatList, Icon, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ARGS_PLACEHOLDER, type Aliases, aliasSettings, filterAliases, nameError } from "../shared/alias";

const CONTENT_MAX_WIDTH = 880;
const EDITOR_MIN_HEIGHT = 240;
const ICON_SIZE = 16;

type Theme = PluginScreenProps["theme"];
type AliasAction =
  { name: string; kind: "edit"; original: string } | { name: string; kind: "remove" } | { kind: "new"; name?: never };

function createStyles(theme: Theme, compact: boolean) {
  const controlHeight = compact ? 44 : 40;
  return {
    screen: { flex: 1, backgroundColor: theme.colors.surface0 },
    content: {
      width: "100%" as const,
      maxWidth: CONTENT_MAX_WIDTH,
      alignSelf: "center" as const,
      padding: compact ? 16 : 24,
    },
    header: { gap: 16, marginBottom: 16 },
    toolbar: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10 },
    search: {
      flex: 1,
      minHeight: controlHeight,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      paddingLeft: 12,
    },
    searchInput: { flex: 1, minWidth: 0, padding: 10, color: theme.colors.foreground },
    iconButton: { width: 44, height: 44, alignItems: "center" as const, justifyContent: "center" as const },
    clear: { height: controlHeight - 2 },
    muted: { color: theme.colors.foregroundMuted, lineHeight: 20 },
    body: { color: theme.colors.foreground, lineHeight: 22 },
    error: { color: theme.colors.statusDanger },
    card: {
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface1,
    },
    cardHeader: { flexDirection: "row" as const, alignItems: "center" as const, paddingRight: 6 },
    summary: { flex: 1, flexDirection: "row" as const, alignItems: "center" as const, gap: 10, padding: 14 },
    details: { flex: 1, gap: 4 },
    cardBody: { paddingHorizontal: 16, paddingBottom: 16, gap: 12 },
    name: { color: theme.colors.foreground, fontSize: 16, fontWeight: "600" as const },
    actions: { flexDirection: "row" as const, flexWrap: "wrap" as const, alignItems: "center" as const, gap: 8 },
    empty: { alignItems: "center" as const, gap: 8, paddingVertical: 32 },
    label: { color: theme.colors.foregroundMuted, fontSize: 12 },
    field: {
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface0,
    },
    input: { padding: 10, color: theme.colors.foreground },
    editor: { minHeight: EDITOR_MIN_HEIGHT, textAlignVertical: "top" as const },
    button: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      justifyContent: "center" as const,
      gap: 6,
      minHeight: controlHeight,
      paddingHorizontal: 12,
      borderRadius: 8,
    },
    buttonDisabled: { opacity: 0.5 },
    primary: { backgroundColor: theme.colors.accent },
    primaryText: { color: theme.colors.accentForeground },
    secondary: { backgroundColor: theme.colors.surface2 },
    secondaryText: { color: theme.colors.foreground },
    remove: { marginLeft: "auto" as const },
    removeText: { color: theme.colors.statusDanger },
    danger: { backgroundColor: theme.colors.statusDanger },
    dangerText: { color: theme.colors.surface0 },
  };
}

type Styles = ReturnType<typeof createStyles>;

function Button(props: {
  styles: Styles;
  label: string;
  accessibilityLabel?: string;
  icon?: string;
  variant?: "primary" | "secondary" | "danger" | "remove";
  disabled?: boolean;
  onPress(): void;
}) {
  const { styles, variant = "secondary" } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      accessibilityState={{ disabled: props.disabled }}
      disabled={props.disabled}
      style={({ pressed }) => [styles.button, styles[variant], (pressed || props.disabled) && styles.buttonDisabled]}
      onPress={props.onPress}
    >
      {props.icon ? <Icon name={props.icon} size={ICON_SIZE} color={styles[`${variant}Text`].color} /> : null}
      <Text style={styles[`${variant}Text`]}>{props.label}</Text>
    </Pressable>
  );
}

/** A tall multiline editor that takes focus with the cursor at the end of the text. */
function AliasTextEditor(props: {
  styles: Styles;
  theme: Theme;
  accessibilityLabel: string;
  value: string;
  autoFocus: boolean;
  onChangeText(text: string): void;
}) {
  // Controlled only until the input reports its first selection, then the user owns the cursor.
  const [selection, setSelection] = useState<{ start: number; end: number } | undefined>({
    start: props.value.length,
    end: props.value.length,
  });
  return (
    <>
      <Text style={props.styles.label}>Command or prompt</Text>
      <TextInput
        autoFocus={props.autoFocus}
        selection={selection}
        onSelectionChange={() => setSelection(undefined)}
        accessibilityLabel={props.accessibilityLabel}
        placeholder="/command {args} or a prompt"
        placeholderTextColor={props.theme.colors.foregroundMuted}
        autoCapitalize="none"
        multiline
        value={props.value}
        onChangeText={props.onChangeText}
        style={[props.styles.field, props.styles.input, props.styles.editor]}
      />
      <Text style={props.styles.muted}>
        Start with / to run a command. Use {ARGS_PLACEHOLDER} where you want the arguments, or leave it out to append
        them.
      </Text>
    </>
  );
}

function NewAlias(props: {
  styles: Styles;
  theme: Theme;
  aliases: Aliases;
  saving: boolean;
  saveError: string | null;
  save(next: Aliases): Promise<boolean>;
  close(): void;
}) {
  const { styles, aliases } = props;
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const cleanName = name.trim().toLowerCase().replace(/^\//, "");
  const invalid =
    cleanName === ""
      ? "Enter a name."
      : (nameError(cleanName) ??
        (Object.hasOwn(aliases, cleanName)
          ? `/${cleanName} already exists. Edit it in the list.`
          : text.trim() === ""
            ? "Enter the text the alias stands for."
            : null));
  const add = async () => {
    setSubmitted(true);
    if (invalid === null && (await props.save({ ...aliases, [cleanName]: text.trim() }))) props.close();
  };

  return (
    <View style={[styles.card, styles.cardBody, { paddingTop: 12 }]}>
      <Text style={styles.label}>Alias name · /{cleanName || "name"}</Text>
      <TextInput
        accessibilityLabel="Alias name"
        placeholder="name"
        placeholderTextColor={props.theme.colors.foregroundMuted}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        value={name}
        onChangeText={setName}
        style={[styles.field, styles.input]}
      />
      <AliasTextEditor
        styles={styles}
        theme={props.theme}
        accessibilityLabel="Alias text"
        value={text}
        autoFocus={false}
        onChangeText={setText}
      />
      {submitted && invalid && !props.saving ? <Text style={styles.error}>{invalid}</Text> : null}
      {props.saveError ? <Text style={styles.error}>{props.saveError}</Text> : null}
      <View style={styles.actions}>
        <Button
          styles={styles}
          label="Add alias"
          variant="primary"
          disabled={props.saving}
          onPress={() => void add()}
        />
        <Button
          styles={styles}
          label="Cancel"
          disabled={props.saving}
          accessibilityLabel="Cancel new alias"
          onPress={props.close}
        />
      </View>
    </View>
  );
}

function EditAlias(props: {
  styles: Styles;
  theme: Theme;
  name: string;
  initialText: string;
  savedText: string;
  changedElsewhere: boolean;
  retainDraft(text: string): void;
  saving: boolean;
  saveError: string | null;
  save(text: string): Promise<void>;
  cancel(): void;
}) {
  const { styles, theme, name, initialText } = props;
  const [text, setText] = useState(initialText);
  const trimmed = text.trim();
  return (
    <>
      <AliasTextEditor
        styles={styles}
        theme={theme}
        accessibilityLabel={`Text of alias ${name}`}
        value={text}
        autoFocus
        onChangeText={(next) => {
          setText(next);
          props.retainDraft(next);
        }}
      />
      {props.changedElsewhere && !props.saving ? (
        <Text style={styles.error}>/{name} changed on another client. Saving replaces that version.</Text>
      ) : null}
      {props.saveError ? <Text style={styles.error}>{props.saveError}</Text> : null}
      <View style={styles.actions}>
        <Button
          styles={styles}
          label="Save"
          accessibilityLabel={`Save alias ${name}`}
          variant="primary"
          disabled={props.saving || trimmed === "" || trimmed === props.savedText}
          onPress={() => void props.save(trimmed)}
        />
        <Button
          styles={styles}
          label="Cancel"
          disabled={props.saving}
          accessibilityLabel={`Cancel editing alias ${name}`}
          onPress={props.cancel}
        />
      </View>
    </>
  );
}

function AliasList(props: {
  styles: Styles;
  theme: Theme;
  settings: Extract<SettingsState<typeof aliasSettings.schema>, { status: "ready" }>;
}) {
  const { styles, theme, settings } = props;
  const { aliases } = settings.values;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [action, setAction] = useState<AliasAction | null>(null);
  const toast = useToast();
  const [query, setQuery] = useState("");
  const draft = useRef("");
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

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      data={visible}
      keyExtractor={(name) => name}
      initialNumToRender={12}
      ItemSeparatorComponent={AliasSeparator}
      ListHeaderComponent={
        <View style={styles.header}>
          {action?.kind === "new" ? (
            <NewAlias
              styles={styles}
              theme={theme}
              aliases={aliases}
              saving={settings.saving}
              saveError={saveError}
              save={save}
              close={closeEditor}
            />
          ) : (
            <View style={styles.toolbar}>
              {names.length > 0 ? (
                <View style={[styles.field, styles.search]}>
                  <Icon name="Search" size={ICON_SIZE} color={theme.colors.foregroundMuted} />
                  <TextInput
                    accessibilityLabel="Search aliases by name or text"
                    placeholder="Search aliases"
                    placeholderTextColor={theme.colors.foregroundMuted}
                    value={query}
                    autoCorrect={false}
                    autoCapitalize="none"
                    editable={!action}
                    onChangeText={setQuery}
                    style={styles.searchInput}
                  />
                  {query && !action ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Clear search"
                      style={[styles.iconButton, styles.clear]}
                      onPress={() => setQuery("")}
                    >
                      <Icon name="X" size={ICON_SIZE} color={theme.colors.foregroundMuted} />
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
              <Button
                styles={styles}
                icon="Plus"
                label="New alias"
                variant="primary"
                disabled={!!action}
                onPress={() => {
                  setQuery("");
                  changeAction({ kind: "new" });
                }}
              />
            </View>
          )}
          {visible.length === 0 && !action ? (
            <View style={styles.empty}>
              <Text style={styles.name}>{names.length ? "No matching aliases" : "No aliases yet"}</Text>
              <Text style={styles.muted}>
                {names.length
                  ? "Try a different name or prompt."
                  : "Create a shortcut like /gm for a prompt or command."}
              </Text>
            </View>
          ) : null}
        </View>
      }
      renderItem={({ item: aliasName }) => {
        const aliasText = aliases[aliasName] ?? "";
        const open = expanded.has(aliasName);
        const invalidName = nameError(aliasName);
        const current = action?.name === aliasName ? action : null;
        return (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${open ? "Collapse" : "Expand"} alias ${aliasName}`}
                accessibilityState={{ expanded: open }}
                disabled={current?.kind === "edit" || (!!current && settings.saving)}
                style={styles.summary}
                onPress={() => toggle(aliasName)}
              >
                <Icon
                  name={open ? "ChevronDown" : "ChevronRight"}
                  size={ICON_SIZE}
                  color={theme.colors.foregroundMuted}
                />
                <View style={styles.details}>
                  <Text style={styles.name} numberOfLines={open ? undefined : 1}>
                    /{aliasName}
                  </Text>
                  {open ? null : (
                    <Text style={styles.muted} numberOfLines={1}>
                      {aliasText.replace(/\s+/g, " ")}
                    </Text>
                  )}
                </View>
              </Pressable>
              {!current ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Copy text of alias ${aliasName}`}
                  style={({ pressed }) => [styles.iconButton, pressed && styles.secondary]}
                  onPress={() => void copy(aliasName, aliasText)}
                >
                  <Icon name="Copy" size={18} color={theme.colors.foregroundMuted} />
                </Pressable>
              ) : null}
            </View>
            {open ? (
              <View style={styles.cardBody}>
                {current?.kind === "edit" ? (
                  <EditAlias
                    styles={styles}
                    theme={theme}
                    name={aliasName}
                    initialText={draft.current}
                    savedText={aliasText}
                    changedElsewhere={aliasText !== current.original}
                    retainDraft={(text) => {
                      draft.current = text;
                    }}
                    saving={settings.saving}
                    saveError={saveError}
                    save={(text) => saveEdit(aliasName, text)}
                    cancel={closeEditor}
                  />
                ) : (
                  <>
                    <Text style={[styles.body, { marginLeft: 24 }]} selectable>
                      {aliasText}
                    </Text>
                    {invalidName ? <Text style={styles.error}>{invalidName}</Text> : null}
                    {current && saveError ? <Text style={styles.error}>{saveError}</Text> : null}
                    {current?.kind === "remove" ? (
                      <View style={styles.actions}>
                        <Text style={styles.body}>Remove /{aliasName}?</Text>
                        <Button
                          styles={styles}
                          label="Remove"
                          accessibilityLabel={`Confirm removing alias ${aliasName}`}
                          variant="danger"
                          disabled={settings.saving}
                          onPress={() => void remove(aliasName)}
                        />
                        <Button
                          styles={styles}
                          label="Keep"
                          disabled={settings.saving}
                          accessibilityLabel={`Keep alias ${aliasName}`}
                          onPress={() => changeAction(null)}
                        />
                      </View>
                    ) : (
                      <View style={styles.actions}>
                        <Button
                          styles={styles}
                          icon="Pencil"
                          disabled={!!action}
                          label="Edit"
                          accessibilityLabel={`Edit alias ${aliasName}`}
                          onPress={() => {
                            draft.current = aliasText;
                            changeAction({ name: aliasName, kind: "edit", original: aliasText });
                          }}
                        />
                        <Button
                          styles={styles}
                          label="Remove"
                          variant="remove"
                          icon="Trash2"
                          disabled={!!action}
                          accessibilityLabel={`Remove alias ${aliasName}`}
                          onPress={() => {
                            changeAction({ name: aliasName, kind: "remove" });
                          }}
                        />
                      </View>
                    )}
                  </>
                )}
              </View>
            ) : null}
          </View>
        );
      }}
    />
  );
}

function AliasSeparator() {
  return <View style={{ height: 8 }} />;
}

export function AliasesScreen({ theme, layout }: PluginScreenProps) {
  const settings = useSettings(aliasSettings);
  const styles = useMemo(() => createStyles(theme, layout.compact), [theme, layout.compact]);
  if (settings.status === "ready") {
    return <AliasList styles={styles} theme={theme} settings={settings} />;
  }
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {settings.status === "loading" ? <Text style={styles.muted}>Loading aliases…</Text> : null}
      {settings.status === "error" || settings.status === "invalid" ? (
        <View style={styles.header}>
          <Text style={styles.error}>Aliases could not be read: {settings.error}</Text>
          <View style={styles.actions}>
            <Button styles={styles} label="Try again" onPress={() => void settings.reload()} />
          </View>
        </View>
      ) : null}
    </ScrollView>
  );
}
