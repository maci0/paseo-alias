import { type PluginScreenProps, type SettingsState, useSettings } from "@getpaseo/plugin/client";
import { copyText, FlatList, Icon, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { ARGS_PLACEHOLDER, type Aliases, aliasSettings, filterAliases, nameError } from "../shared/alias";
import {
  Button,
  createStyles,
  Field,
  ICON_SIZE,
  IconButton,
  type ListReveal,
  Message,
  type Styles,
  useReveal,
  useRevealingList,
} from "./controls";

const ALIASES_ICON = "SquareSlash";

type AliasAction =
  { name: string; kind: "edit"; original: string } | { name: string; kind: "remove" } | { kind: "new"; name?: never };

/** The field for an alias's text. Its cursor starts at the end. */
function AliasTextEditor(props: {
  styles: Styles;
  label?: string;
  accessibilityLabel: string;
  value: string;
  autoFocus: boolean;
  error?: string | null;
  onChangeText(text: string): void;
}) {
  const { styles, error = null } = props;
  // Controlled only until the input reports its first selection, then the user owns the cursor.
  const [selection, setSelection] = useState<{ start: number; end: number } | undefined>({
    start: props.value.length,
    end: props.value.length,
  });
  return (
    <View style={styles.formField}>
      {props.label ? <Text style={styles.text}>{props.label}</Text> : null}
      <Field
        styles={styles}
        autoFocus={props.autoFocus}
        selection={selection}
        onSelectionChange={() => setSelection(undefined)}
        accessibilityLabel={props.accessibilityLabel}
        placeholder={`/review ${ARGS_PLACEHOLDER}`}
        multiline
        invalid={error !== null}
        value={props.value}
        onChangeText={props.onChangeText}
        style={styles.editor}
      />
      <Text style={error ? styles.error : styles.hint}>
        {error ??
          `Start with / to run a command. ${ARGS_PLACEHOLDER} marks where the arguments go; without it they go at the end.`}
      </Text>
    </View>
  );
}

function NewAlias(props: {
  styles: Styles;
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

  const cleanName = name.trim();
  const invalidName =
    cleanName === ""
      ? "Enter a name"
      : (nameError(cleanName) ??
        (Object.hasOwn(aliases, cleanName) ? `/${cleanName} already exists. Edit it in the list below.` : null));
  const invalidText = text.trim() === "" ? "Enter a command or prompt" : null;
  // While saving, the new alias can arrive in `aliases` before the form closes.
  const showErrors = submitted && !props.saving;
  const shownNameError = showErrors ? invalidName : null;
  const add = async () => {
    setSubmitted(true);
    if (invalidName || invalidText) return;
    if (await props.save({ ...aliases, [cleanName]: text.trim() })) props.close();
  };

  return (
    <View style={styles.form}>
      <Text style={styles.formTitle}>New alias</Text>
      <View style={styles.formField}>
        <Text style={styles.text}>Name</Text>
        <View>
          <Field
            styles={styles}
            accessibilityLabel="Alias name"
            placeholder="rev"
            autoCorrect={false}
            autoFocus
            invalid={shownNameError !== null}
            value={name}
            onChangeText={(next) => setName(next.toLowerCase().replace(/^\s*\/+/, ""))}
            style={styles.withSlash}
          />
          <View pointerEvents="none" style={styles.fieldLeading}>
            <Text style={styles.text}>/</Text>
          </View>
        </View>
        <Text style={shownNameError ? styles.error : styles.hint}>
          {shownNameError ?? "Lowercase letters, digits or -, starting with a letter"}
        </Text>
      </View>
      <AliasTextEditor
        styles={styles}
        label="Command or prompt"
        accessibilityLabel="Alias text"
        value={text}
        autoFocus={false}
        error={showErrors ? invalidText : null}
        onChangeText={setText}
      />
      {props.saveError ? <Text style={styles.error}>{props.saveError}</Text> : null}
      <View style={styles.actions}>
        <Button
          styles={styles}
          label="Cancel"
          disabled={props.saving}
          accessibilityLabel="Cancel new alias"
          onPress={props.close}
        />
        <Button
          styles={styles}
          label={props.saving ? "Adding..." : "Add alias"}
          variant="primary"
          disabled={props.saving}
          onPress={() => void add()}
        />
      </View>
    </View>
  );
}

function EditAlias(props: {
  styles: Styles;
  name: string;
  initialText: string;
  savedText: string;
  changedElsewhere: boolean;
  retainDraft(text: string): void;
  saving: boolean;
  saveError: string | null;
  listReveal: ListReveal;
  save(text: string): Promise<void>;
  cancel(): void;
}) {
  const { styles, name } = props;
  const [text, setText] = useState(props.initialText);
  const trimmed = text.trim();
  const form = useReveal(true, props.listReveal);
  return (
    <View ref={form} style={styles.body}>
      <AliasTextEditor
        styles={styles}
        accessibilityLabel={`Text of alias ${name}`}
        value={text}
        autoFocus
        onChangeText={(next) => {
          setText(next);
          props.retainDraft(next);
        }}
      />
      {props.changedElsewhere && !props.saving ? (
        <Text style={styles.warning}>/{name} changed on another client. Saving replaces that version.</Text>
      ) : null}
      {props.saveError ? <Text style={styles.error}>{props.saveError}</Text> : null}
      <View style={styles.actions}>
        <Button
          styles={styles}
          label="Cancel"
          disabled={props.saving}
          accessibilityLabel={`Cancel editing alias ${name}`}
          onPress={props.cancel}
        />
        <Button
          styles={styles}
          label={props.saving ? "Saving..." : "Save"}
          accessibilityLabel={`Save alias ${name}`}
          variant="primary"
          disabled={props.saving || trimmed === "" || trimmed === props.savedText}
          onPress={() => void props.save(trimmed)}
        />
      </View>
    </View>
  );
}

/** The full text of an open alias, and what can be done with it. */
function AliasDetails(props: {
  styles: Styles;
  name: string;
  text: string;
  confirming: boolean;
  disabled: boolean;
  saving: boolean;
  saveError: string | null;
  listReveal: ListReveal;
  edit(): void;
  askRemove(): void;
  keep(): void;
  remove(): void;
}) {
  const { styles, name, saving } = props;
  const details = useReveal(props.confirming, props.listReveal);
  return (
    <View ref={details} style={styles.body}>
      <Text style={[styles.field, styles.block]} selectable>
        {props.text}
      </Text>
      {props.saveError ? <Text style={styles.error}>{props.saveError}</Text> : null}
      {props.confirming ? (
        <View style={styles.confirm}>
          <Text style={styles.question}>Remove alias?</Text>
          <View style={styles.actions}>
            <Button
              styles={styles}
              label="Cancel"
              accessibilityLabel={`Keep alias ${name}`}
              disabled={saving}
              onPress={props.keep}
            />
            <Button
              styles={styles}
              label={saving ? "Removing..." : "Remove"}
              accessibilityLabel={`Confirm removing alias ${name}`}
              variant="danger"
              disabled={saving}
              onPress={props.remove}
            />
          </View>
        </View>
      ) : (
        // Edit is outermost so that a double click on Remove does not land on the confirmation.
        <View style={styles.actions}>
          <Button
            styles={styles}
            icon="Trash2"
            label="Remove"
            accessibilityLabel={`Remove alias ${name}`}
            disabled={props.disabled}
            onPress={props.askRemove}
          />
          <Button
            styles={styles}
            icon="Pencil"
            label="Edit"
            accessibilityLabel={`Edit alias ${name}`}
            disabled={props.disabled}
            onPress={props.edit}
          />
        </View>
      )}
    </View>
  );
}

/** The part of a row that stays put: its name, one line about it, copy and the chevron. */
function AliasSummary(props: {
  styles: Styles;
  name: string;
  text: string;
  open: boolean;
  disabled: boolean;
  toggle(): void;
  copy(): void;
}) {
  const { styles, name, text, open } = props;
  const [hovered, setHovered] = useState(false);
  const kind = text.trimStart().startsWith("/") ? "Command" : "Prompt";
  const invalidName = nameError(name);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${open ? "Collapse" : "Expand"} alias ${name}`}
        aria-expanded={open}
        disabled={props.disabled}
        // An open row keeps its background: highlighted, it would merge with the text block below, which has that color.
        style={({ pressed }) => [
          styles.summary,
          (hovered || pressed) && !open && !props.disabled && styles.summaryActive,
          pressed && open && styles.pressed,
        ]}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onPress={props.toggle}
      >
        <View style={styles.summaryText}>
          <Text style={styles.title} numberOfLines={open ? undefined : 1}>
            /{name}
          </Text>
          {invalidName ? (
            <Text style={styles.error}>{open ? invalidName : "Name not allowed"}</Text>
          ) : (
            <Text style={styles.hint} numberOfLines={1}>
              {open ? kind : text.replace(/\s+/g, " ")}
            </Text>
          )}
        </View>
        <View style={styles.copySlot} />
        <View style={props.disabled && styles.disabled}>
          <Icon
            name={open ? "ChevronDown" : "ChevronRight"}
            size={ICON_SIZE}
            color={(hovered && !props.disabled ? styles.iconHovered : styles.iconMuted).color}
          />
        </View>
      </Pressable>
      <View pointerEvents="box-none" style={styles.copyOverlay}>
        <IconButton
          styles={styles}
          icon="Copy"
          size={styles.copyIcon.width}
          accessibilityLabel={`Copy text of alias ${name}`}
          onHover={setHovered}
          onPress={props.copy}
        />
      </View>
    </View>
  );
}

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
