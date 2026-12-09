import { type PluginScreenProps, type SettingsState, useSettings } from "@getpaseo/plugin/client";
import { copyText, FlatList, Icon, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ALIAS_COMMAND, type Aliases, aliasSettings, nameError } from "../shared/alias";

const CONTENT_MAX_WIDTH = 880;
const EDITOR_MIN_HEIGHT = 240;
const ICON_SIZE = 16;

type Theme = PluginScreenProps["theme"];
type RowAction = { name: string; kind: "edit" } | { name: string; kind: "remove" };

function createStyles(theme: Theme, compact: boolean) {
  return {
    screen: { flex: 1, backgroundColor: theme.colors.surface0 },
    content: {
      width: "100%" as const,
      maxWidth: CONTENT_MAX_WIDTH,
      alignSelf: "center" as const,
      padding: compact ? 16 : 24,
    },
    header: { gap: 12, marginBottom: 12 },
    muted: { color: theme.colors.foregroundMuted },
    body: { color: theme.colors.foreground },
    error: { color: theme.colors.statusDanger },
    card: { borderRadius: 8, backgroundColor: theme.colors.surface1 },
    cardHeader: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, padding: 12 },
    cardBody: { paddingHorizontal: 12, paddingBottom: 12, gap: 12 },
    name: { color: theme.colors.foreground, fontWeight: "600" as const },
    preview: { flex: 1, color: theme.colors.foregroundMuted },
    actions: { flexDirection: "row" as const, flexWrap: "wrap" as const, alignItems: "center" as const, gap: 8 },
    label: { color: theme.colors.foregroundMuted, fontSize: 12 },
    input: {
      padding: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      color: theme.colors.foreground,
      backgroundColor: theme.colors.surface0,
    },
    editor: { minHeight: EDITOR_MIN_HEIGHT, textAlignVertical: "top" as const },
    button: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
    buttonDisabled: { opacity: 0.5 },
    primary: { backgroundColor: theme.colors.accent },
    primaryText: { color: theme.colors.accentForeground },
    secondary: { backgroundColor: theme.colors.surface2 },
    secondaryText: { color: theme.colors.foreground },
    danger: { backgroundColor: theme.colors.statusDanger },
    dangerText: { color: theme.colors.surface0 },
  };
}

type Styles = ReturnType<typeof createStyles>;

function Button(props: {
  styles: Styles;
  label: string;
  accessibilityLabel?: string;
  variant?: "primary" | "secondary" | "danger";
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
      style={[styles.button, styles[variant], props.disabled ? styles.buttonDisabled : null]}
      onPress={props.onPress}
    >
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
      style={[props.styles.input, props.styles.editor]}
    />
  );
}

function NewAlias(props: {
  styles: Styles;
  theme: Theme;
  aliases: Aliases;
  saving: boolean;
  saveError: string | null;
  save(next: Aliases): Promise<boolean>;
}) {
  const { styles, aliases } = props;
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [submitted, setSubmitted] = useState(false);

  if (!open) {
    return (
      <View style={styles.actions}>
        <Button styles={styles} label="New alias" variant="primary" onPress={() => setOpen(true)} />
      </View>
    );
  }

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
  const close = () => {
    setOpen(false);
    setName("");
    setText("");
    setSubmitted(false);
  };
  const add = async () => {
    setSubmitted(true);
    if (invalid === null && (await props.save({ ...aliases, [cleanName]: text.trim() }))) close();
  };

  return (
    <View style={[styles.card, styles.cardBody, { paddingTop: 12 }]}>
      <Text style={styles.label}>Name, typed as /{cleanName || "name"}</Text>
      <TextInput
        accessibilityLabel="Alias name"
        placeholder="name"
        placeholderTextColor={props.theme.colors.foregroundMuted}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        value={name}
        onChangeText={setName}
        style={styles.input}
      />
      <Text style={styles.label}>Command or prompt</Text>
      <AliasTextEditor
        styles={styles}
        theme={props.theme}
        accessibilityLabel="Alias text"
        value={text}
        autoFocus={false}
        onChangeText={setText}
      />
      {submitted && invalid ? <Text style={styles.error}>{invalid}</Text> : null}
      {props.saveError ? <Text style={styles.error}>{props.saveError}</Text> : null}
      <View style={styles.actions}>
        <Button
          styles={styles}
          label="Add alias"
          variant="primary"
          disabled={props.saving}
          onPress={() => void add()}
        />
        <Button styles={styles} label="Cancel" accessibilityLabel="Cancel new alias" onPress={close} />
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
  const [action, setAction] = useState<RowAction | null>(null);
  const [copied, setCopied] = useState<{ name: string; error: string | null } | null>(null);
  const draft = useRef("");
  const names = useMemo(() => Object.keys(aliases).sort(), [aliases]);
  const save = (next: Aliases) => settings.save({ aliases: next }, settings.revision);

  const toggle = (aliasName: string) => {
    // An open editor keeps its row open, so a stray tap cannot discard the draft.
    if (action?.name === aliasName && action.kind === "edit") return;
    const next = new Set(expanded);
    if (!next.delete(aliasName)) next.add(aliasName);
    setExpanded(next);
    if (action?.name === aliasName) setAction(null);
  };
  const copy = (aliasName: string, text: string) =>
    copyText(text).then(
      () => setCopied({ name: aliasName, error: null }),
      (error: unknown) => setCopied({ name: aliasName, error: `Copy failed: ${String(error)}` }),
    );
  const closeEditor = () => {
    draft.current = "";
    setAction(null);
  };
  const saveEdit = async (name: string, text: string) => {
    if (await save({ ...aliases, [name]: text })) closeEditor();
  };
  const remove = async (aliasName: string) => {
    const { [aliasName]: _removed, ...rest } = aliases;
    if (await save(rest)) setAction(null);
  };

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      data={names}
      keyExtractor={(name) => name}
      initialNumToRender={12}
      ItemSeparatorComponent={AliasSeparator}
      ListHeaderComponent={
        <View style={styles.header}>
          <AliasHelp styles={styles} />
          <NewAlias
            styles={styles}
            theme={theme}
            aliases={aliases}
            saving={settings.saving}
            saveError={action === null ? settings.saveError : null}
            save={save}
          />
          {names.length === 0 ? (
            <Text style={styles.muted}>
              No aliases yet. Add one here, or type /{ALIAS_COMMAND} add name text in a composer.
            </Text>
          ) : null}
        </View>
      }
      renderItem={({ item: aliasName }) => {
        const aliasText = aliases[aliasName] ?? "";
        const open = expanded.has(aliasName);
        const current = action?.name === aliasName ? action : null;
        return (
          <View style={styles.card}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${open ? "Collapse" : "Expand"} alias ${aliasName}`}
              accessibilityState={{ expanded: open }}
              style={styles.cardHeader}
              onPress={() => toggle(aliasName)}
            >
              <Icon
                name={open ? "ChevronDown" : "ChevronRight"}
                size={ICON_SIZE}
                color={theme.colors.foregroundMuted}
              />
              <Text style={styles.name}>/{aliasName}</Text>
              {open ? null : (
                <Text style={styles.preview} numberOfLines={1}>
                  {aliasText.replace(/\s+/g, " ")}
                </Text>
              )}
            </Pressable>
            {open ? (
              <View style={styles.cardBody}>
                {current?.kind === "edit" ? (
                  <EditAlias
                    styles={styles}
                    theme={theme}
                    name={aliasName}
                    initialText={draft.current}
                    savedText={aliasText}
                    retainDraft={(text) => {
                      draft.current = text;
                    }}
                    saving={settings.saving}
                    saveError={settings.saveError}
                    save={(text) => saveEdit(aliasName, text)}
                    cancel={closeEditor}
                  />
                ) : (
                  <>
                    <Text style={styles.body} selectable>
                      {aliasText}
                    </Text>
                    {current && settings.saveError ? (
                      <Text style={styles.error}>{settings.saveError}</Text>
                    ) : null}
                    {copied?.name === aliasName && copied.error ? (
                      <Text style={styles.error}>{copied.error}</Text>
                    ) : null}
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
                          accessibilityLabel={`Keep alias ${aliasName}`}
                          onPress={() => setAction(null)}
                        />
                      </View>
                    ) : (
                      <View style={styles.actions}>
                        <Button
                          styles={styles}
                          label={copied?.name === aliasName && copied.error === null ? "Copied" : "Copy"}
                          accessibilityLabel={`Copy text of alias ${aliasName}`}
                          onPress={() => void copy(aliasName, aliasText)}
                        />
                        <Button
                          styles={styles}
                          label="Edit"
                          accessibilityLabel={`Edit alias ${aliasName}`}
                          onPress={() => {
                            draft.current = aliasText;
                            setAction({ name: aliasName, kind: "edit" });
                          }}
                        />
                        <Button
                          styles={styles}
                          label="Remove"
                          accessibilityLabel={`Remove alias ${aliasName}`}
                          onPress={() => {
                            draft.current = "";
                            setAction({ name: aliasName, kind: "remove" });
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
  return <View style={{ height: 12 }} />;
}

function AliasHelp({ styles }: { styles: Styles }) {
  return (
    <Text style={styles.muted}>
      Text starting with / runs that command; anything else is sent to the agent as a prompt.{" "}
      {"{args}"} stands for what you type after the alias; without it, the arguments are appended.
    </Text>
  );
}

export function AliasesScreen({ theme, layout }: PluginScreenProps) {
  const settings = useSettings(aliasSettings);
  const styles = useMemo(() => createStyles(theme, layout.compact), [theme, layout.compact]);
  if (settings.status === "ready") {
    return <AliasList styles={styles} theme={theme} settings={settings} />;
  }
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <AliasHelp styles={styles} />
      {settings.status === "loading" ? <Text style={styles.muted}>Loading aliases…</Text> : null}
      {settings.status === "error" || settings.status === "invalid" ? (
        <Text style={styles.error}>Aliases could not be read: {settings.error}</Text>
      ) : null}
    </ScrollView>
  );
}
