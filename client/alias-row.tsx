import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { type Aliases, expandAlias, expandExample, nameError } from "../shared/alias";
import { AliasExample, AliasText } from "./alias-example";
import { Button, ICON_SIZE, IconButton, type ListReveal, type Styles, useReveal } from "./controls";

/** The full text of an open alias, and what can be done with it. */
export function AliasDetails(props: {
  styles: Styles;
  aliases: Aliases;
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
  const { styles, aliases, name, text, saving } = props;
  const details = useReveal(props.confirming, props.listReveal);
  return (
    <View ref={details} style={styles.body}>
      <AliasText styles={styles} style={[styles.field, styles.block]} selectable text={text} />
      {/* Without a placeholder or another alias in it, the text is what the agent gets. */}
      {nameError(name) === null && expandAlias(aliases, name, "").text !== text ? (
        <AliasExample styles={styles} aliases={aliases} name={name} />
      ) : null}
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
export function AliasSummary(props: {
  styles: Styles;
  aliases: Aliases;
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
  const problem = invalidName
    ? "Name not allowed"
    : expandExample(props.aliases, name).kind === "error"
      ? "Cannot run"
      : null;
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
          {open ? (
            <Text style={invalidName ? styles.error : styles.hint}>{invalidName ?? kind}</Text>
          ) : problem ? (
            <Text style={styles.error}>{problem}</Text>
          ) : (
            <AliasText styles={styles} style={styles.hint} numberOfLines={1} text={text.replace(/\s+/g, " ")} />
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
