import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import {
  type FlatList,
  Keyboard,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  PixelRatio,
  Platform,
  Pressable,
  Text,
  type TextInputProps,
  type TextStyle,
  View,
} from "react-native";

/** Paseo's page column. */
const CONTENT_MAX_WIDTH = 720;
const LINE_HEIGHT_RATIO = 1.4;
export const ICON_SIZE = 14;
const EMPTY_ICON_SIZE = 20;
const PILL = 9999;
/** Between what was scrolled into sight and the edge of the list. */
const REVEAL_GAP = 16;
/** Android scrolls to the focused field for 250 ms after the keyboard opens and overrides any other scroll until then. */
const FOCUS_SCROLL_MS = 300;
// The plugin theme has a red for text only, pale in dark themes. Paseo fills its own confirm buttons with this one.
const DESTRUCTIVE = "#b04138";
const DESTRUCTIVE_LABEL = "#ffffff";

/** Paseo before 0.21 sends no `fontSize`; later ones scale it with the Interface size setting. */
export type Theme = PluginScreenProps["theme"] & { fontSize?: { sm: number; base: number } };

function textSize(fontSize: number) {
  return { fontSize, lineHeight: Math.round(fontSize * LINE_HEIGHT_RATIO) };
}

export function smallText(theme: Theme) {
  return textSize(theme.fontSize?.sm ?? 12);
}

/** Sizes, spacing and colors follow Paseo's own settings rows, buttons and form fields. */
export function createStyles(theme: Theme, layout: PluginScreenProps["layout"]) {
  const { colors } = theme;
  const touch = layout.compact || layout.platform !== "web";
  const controlHeight = touch ? 44 : 32;
  const base = theme.fontSize?.base ?? 14;
  // As drawn: phones scale text, but not sizes and spacing, with the system's text size.
  const scaledBase = base * PixelRatio.getFontScale();
  const baseText = textSize(base);
  // No line height on native: Android applies it to typed text only, so the lines would move on the first key.
  // Android's font padding would set the text below the icon and label beside it.
  const fieldText = layout.platform === "web" ? baseText : { fontSize: base, includeFontPadding: false };
  // Short on a phone, where the keyboard leaves room for the form with its buttons.
  const editorMinLines = layout.compact ? 3 : 6;
  const small = smallText(theme);
  const row = { flexDirection: "row", alignItems: "center" } as const;
  const overlay = { position: "absolute", top: 0, bottom: 0, justifyContent: "center" } as const;
  const fieldInset = 12;
  const rowInset = 16;
  // Optical: the chevron's ink sits about 4 inside its box, so the box hangs into the row's inset.
  const chevronRight = rowInset - 4;
  const line = layout.platform === "web" ? 1 : PixelRatio.roundToNearestPixel(1);
  return {
    screen: { flex: 1, backgroundColor: colors.surface0 },
    content: {
      flexGrow: 1,
      width: "100%",
      maxWidth: CONTENT_MAX_WIDTH + (layout.compact ? 32 : 48),
      alignSelf: "center",
      padding: layout.compact ? 16 : 24,
    },
    centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingVertical: 32 },
    centeredText: { alignItems: "center", gap: 8 },
    header: { marginBottom: 16 },
    // Wide enough for the placeholder at any text size, or the button moves below. Yoga never wraps a view that shrinks.
    toolbar: { ...row, flexWrap: "wrap", justifyContent: "flex-end", gap: 8 },
    search: { flexGrow: 1, flexBasis: 48 + (layout.compact ? 3.4 : 7) * scaledBase },
    noMatch: { ...baseText, color: colors.foregroundMuted, textAlign: "center", paddingVertical: 32 },

    title: { ...baseText, color: colors.foreground },
    formTitle: { ...baseText, color: colors.foreground, fontWeight: "500" },
    text: { ...baseText, color: colors.foregroundMuted },
    hint: { ...small, color: colors.foregroundMuted },
    warning: { ...small, color: colors.statusWarning },
    error: { ...small, color: colors.statusDanger },
    textCentered: { textAlign: "center" },

    // Where the arguments go, in an alias's text and in the example of what it sends.
    mark: {
      backgroundColor: colors.accent,
      color: colors.accentForeground,
      borderRadius: 4,
      paddingHorizontal: 4,
    },
    example: { gap: 4 },
    exampleLine: { flexDirection: "row", gap: 12 },
    // The same width in both lines, at any text size.
    exampleLabel: { ...baseText, color: colors.foregroundMuted, width: 5.2 * scaledBase },
    exampleText: { ...baseText, color: colors.foreground, flex: 1, minWidth: 0 },

    starters: { alignSelf: "center", width: "100%", maxWidth: 480, gap: 12, marginTop: 16 },
    starter: { ...row, gap: 16, padding: rowInset, outlineOffset: -2 },

    form: {
      padding: rowInset,
      gap: 16,
      borderRadius: 8,
      borderWidth: line,
      borderColor: colors.border,
      backgroundColor: colors.surface1,
    },
    formField: { gap: 8 },

    // The list is one card. Every row has a whole outline over an opaque background that hides the line above it.
    // Android needs the two apart, the outline even and its width in whole pixels, or lines differ from row to row.
    card: { backgroundColor: colors.surface1 },
    cardNext: { marginTop: -line },
    cardOutline: { overflow: "hidden", borderWidth: line, borderColor: colors.border },
    cardTop: { borderTopLeftRadius: 8, borderTopRightRadius: 8 },
    cardBottom: { borderBottomLeftRadius: 8, borderBottomRightRadius: 8 },
    // The card clips what lies outside it, so the browser's focus ring is drawn inside the row.
    summary: { ...row, padding: rowInset, paddingRight: chevronRight, outlineOffset: -2 },
    summaryActive: { backgroundColor: colors.surface2 },
    summaryText: { flex: 1, minWidth: 0, gap: 4 },
    // Room for the copy button, which lies over the row so that it is not nested in its pressable.
    copySlot: { width: controlHeight },
    copyOverlay: { ...overlay, right: chevronRight + ICON_SIZE },
    iconButton: {
      width: controlHeight,
      height: controlHeight,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 8,
      outlineOffset: -2,
    },
    copyIcon: { width: touch ? 16 : 14 },
    // `scrollMarginBottom` is for `useReveal`.
    body: { paddingHorizontal: rowInset, paddingBottom: rowInset, gap: 16, scrollMarginBottom: 24 },
    actions: { ...row, justifyContent: "flex-end", gap: 8 },
    // On a phone the buttons move below a question that does not fit beside them.
    confirm: { ...row, flexWrap: "wrap", justifyContent: "flex-end", gap: 16 },
    question: { ...baseText, color: colors.foreground, flexGrow: 1 },

    field: {
      minHeight: controlHeight,
      paddingHorizontal: fieldInset,
      paddingVertical: Math.max(0, (controlHeight - baseText.lineHeight - 2) / 2),
      borderRadius: 8,
      borderWidth: 1,
      borderColor: "transparent",
      outlineWidth: 0,
      backgroundColor: colors.surface2,
      color: colors.foreground,
      ...fieldText,
    },
    // Around the input, because Android draws no outline on one. It rounds the outline only over a background.
    fieldRing: { borderRadius: 8, backgroundColor: colors.surface2 },
    fieldFocused: { outlineColor: colors.accent, outlineOffset: 1, outlineStyle: "solid", outlineWidth: 2 },
    fieldInvalid: { borderColor: colors.statusDanger },
    ringInvalid: { outlineColor: colors.statusDanger },
    // The same box as an editor, so switching between the two leaves the text where it is.
    block: { paddingVertical: 12 },
    editor: {
      paddingVertical: 12,
      minHeight: baseText.lineHeight * editorMinLines + 26,
      textAlignVertical: "top",
      // Web only: grow with the text, as a native multiline input does.
      fieldSizing: "content",
    },
    fieldLeading: { ...overlay, left: fieldInset + 1 },
    withSearchIcon: { paddingLeft: fieldInset + ICON_SIZE + 8 },
    withClear: { paddingRight: controlHeight },
    withSlash: { paddingLeft: fieldInset + Math.round(scaledBase * 0.4) },
    clearOverlay: { ...overlay, right: 0 },

    button: {
      ...row,
      justifyContent: "center",
      gap: 8,
      minHeight: controlHeight,
      paddingHorizontal: touch ? 24 : 16,
      borderRadius: PILL,
      borderWidth: line,
    },
    buttonLabel: { ...baseText, fontWeight: "500" },
    pressed: { opacity: 0.85 },
    disabled: { opacity: 0.5 },
    primary: { backgroundColor: colors.accent, borderColor: colors.accent },
    primaryLabel: { color: colors.accentForeground },
    outline: { backgroundColor: "transparent", borderColor: colors.border },
    outlineLabel: { color: colors.foreground },
    danger: { backgroundColor: DESTRUCTIVE, borderColor: DESTRUCTIVE },
    dangerLabel: { color: DESTRUCTIVE_LABEL },
    iconMuted: { color: colors.foregroundMuted },
    iconHovered: { color: colors.foreground },
  } as const;
}

export type Styles = ReturnType<typeof createStyles>;

export function Button(props: {
  styles: Styles;
  label: string;
  accessibilityLabel?: string;
  icon?: string;
  variant?: "primary" | "outline" | "danger";
  disabled?: boolean;
  onPress(): void;
}) {
  const { styles, variant = "outline" } = props;
  const label = styles[`${variant}Label`];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      disabled={props.disabled}
      // Without this Android fades fill and border separately, and the border shows as a darker rim.
      needsOffscreenAlphaCompositing
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        pressed && styles.pressed,
        props.disabled && styles.disabled,
      ]}
      onPress={props.onPress}
    >
      {props.icon ? <Icon name={props.icon} size={ICON_SIZE} color={label.color} /> : null}
      <Text numberOfLines={1} style={[styles.buttonLabel, label]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

/** A square icon button that brightens under the pointer. */
export function IconButton(props: {
  styles: Styles;
  icon: string;
  accessibilityLabel: string;
  size?: number;
  onHover?(hovered: boolean): void;
  onPress(): void;
}) {
  const { styles } = props;
  const [hovered, setHovered] = useState(false);
  const hover = (next: boolean) => {
    setHovered(next);
    props.onHover?.(next);
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.accessibilityLabel}
      style={({ pressed }) => [styles.iconButton, pressed && styles.disabled]}
      onHoverIn={() => hover(true)}
      onHoverOut={() => hover(false)}
      onPress={props.onPress}
    >
      <Icon
        name={props.icon}
        size={props.size ?? ICON_SIZE}
        color={(hovered ? styles.iconHovered : styles.iconMuted).color}
      />
    </Pressable>
  );
}

/** The height of Android's keyboard, which covers the screen instead of resizing it. 0 on other platforms. */
function useKeyboardHeight(): number {
  const covered = Platform.OS === "android";
  const [height, setHeight] = useState(() => (covered && Keyboard.metrics()?.height) || 0);
  useEffect(() => {
    if (!covered) return;
    const shown = Keyboard.addListener("keyboardDidShow", (event) => setHeight(event.endCoordinates.height));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [covered]);
  return height;
}

export interface ListReveal {
  keyboardOpen: boolean;
  /** Scrolls the list just far enough to show the end of the view. */
  reveal(view: View): void;
}

/** Props that keep a list clear of the keyboard, and what `useReveal` needs to scroll it. */
export function useRevealingList<Item>() {
  const ref = useRef<FlatList<Item>>(null);
  const offset = useRef(0);
  const keyboardHeight = useKeyboardHeight();
  const reveal = useCallback((view: View) => {
    const frame = ref.current?.getNativeScrollRef() as View | null | undefined;
    frame?.measureInWindow((_frameX, frameY, _frameWidth, frameHeight) => {
      view.measureInWindow((_x, y, _width, height) => {
        const hidden = y + height + REVEAL_GAP - (frameY + frameHeight);
        if (hidden > 0) ref.current?.scrollToOffset({ offset: offset.current + hidden });
      });
    });
  }, []);
  const listProps = {
    ref,
    // iOS only.
    automaticallyAdjustKeyboardInsets: true,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = event.nativeEvent.contentOffset.y;
    },
  };
  return { listProps, keyboardHeight, listReveal: { keyboardOpen: keyboardHeight > 0, reveal } };
}

/**
 * Scrolls a view into sight when `active` turns true, because focus stops at the text, short of the buttons. Repeats
 * once, when the keyboard first opens: after that the user may be anywhere in a long text.
 */
export function useReveal(active: boolean, { keyboardOpen, reveal }: ListReveal): RefObject<View | null> {
  const ref = useRef<View>(null);
  const settled = useRef(false);
  useEffect(() => {
    const view = ref.current as (View & { scrollIntoView?(options: { block: "nearest" }): void }) | null;
    if (!active || !view || settled.current) return;
    if (view.scrollIntoView) {
      view.scrollIntoView({ block: "nearest" });
      return;
    }
    const timer = setTimeout(
      () => {
        settled.current = keyboardOpen;
        reveal(view);
      },
      keyboardOpen ? FOCUS_SCROLL_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [active, keyboardOpen, reveal]);
  return ref;
}

/** A filled text field with Paseo's focus ring. */
export function Field({
  styles,
  invalid,
  style,
  ...input
}: Omit<TextInputProps, "style"> & { styles: Styles; invalid?: boolean; style?: TextStyle | readonly TextStyle[] }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.fieldRing, focused && styles.fieldFocused, invalid && styles.ringInvalid]}>
      <TextInput
        {...input}
        placeholderTextColor={styles.iconMuted.color}
        cursorColor={styles.fieldFocused.outlineColor}
        autoCapitalize="none"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.field, style, invalid && styles.fieldInvalid]}
      />
    </View>
  );
}

/** A centered state that stands in for the list. */
export function Message(props: { styles: Styles; icon: string; title: string; detail: string; children?: ReactNode }) {
  const { styles } = props;
  return (
    <View style={styles.centered}>
      <Icon name={props.icon} size={EMPTY_ICON_SIZE} color={styles.iconMuted.color} />
      <View style={styles.centeredText}>
        <Text style={[styles.title, styles.textCentered]}>{props.title}</Text>
        <Text style={[styles.text, styles.textCentered]}>{props.detail}</Text>
      </View>
      {props.children}
    </View>
  );
}
