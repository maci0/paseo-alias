import { useState } from "react";
import { Platform, Text, View } from "react-native";
import { ARGS_PLACEHOLDER, type Aliases, nameError } from "../shared/alias";
import { AliasExample } from "./alias-example";
import { Button, Field, type ListReveal, type Styles, useReveal } from "./controls";
import type { StarterAlias } from "./starter-aliases";

const NAME_PLACEHOLDER = "rev";
const TEXT_PLACEHOLDER = `/review ${ARGS_PLACEHOLDER}`;

/** The field for an alias's text, with an example of what it sends. Its cursor starts at the end. */
function AliasTextEditor(props: {
  styles: Styles;
  aliases: Aliases;
  name: string;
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
  // The placeholders fill in for empty fields, which also keeps the form from growing on the first key.
  const name = props.name || NAME_PLACEHOLDER;
  const text = props.value.trim() || TEXT_PLACEHOLDER;
  return (
    <>
      <View style={styles.formField}>
        {props.label ? <Text style={styles.text}>{props.label}</Text> : null}
        <Field
          styles={styles}
          autoFocus={props.autoFocus}
          selection={selection}
          onSelectionChange={() => setSelection(undefined)}
          accessibilityLabel={props.accessibilityLabel}
          placeholder={TEXT_PLACEHOLDER}
          multiline
          invalid={error !== null}
          value={props.value}
          onChangeText={props.onChangeText}
          style={styles.editor}
        />
        <Text style={error ? styles.error : styles.hint}>
          {error ?? `/ starts a command. ${ARGS_PLACEHOLDER} marks where arguments go.`}
        </Text>
      </View>
      <AliasExample styles={styles} aliases={{ ...props.aliases, [name]: text }} name={name} />
    </>
  );
}

export function NewAlias(props: {
  styles: Styles;
  aliases: Aliases;
  initial?: StarterAlias;
  saving: boolean;
  saveError: string | null;
  save(next: Aliases): Promise<boolean>;
  close(): void;
}) {
  const { styles, aliases } = props;
  const [name, setName] = useState(props.initial?.name ?? "");
  const [text, setText] = useState(props.initial?.text ?? "");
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
            placeholder={NAME_PLACEHOLDER}
            autoCorrect={false}
            // A filled-in form is ready to add, and on a phone the keyboard would cover the button.
            autoFocus={!props.initial || Platform.OS === "web"}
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
        aliases={aliases}
        name={cleanName}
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

export function EditAlias(props: {
  styles: Styles;
  aliases: Aliases;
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
        aliases={props.aliases}
        name={name}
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
