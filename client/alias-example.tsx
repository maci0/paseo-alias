import { Platform, Text, type TextProps, View } from "react-native";
import { ARGS_PLACEHOLDER, type Aliases, expandExample } from "../shared/alias";
import type { Styles } from "./controls";

// Without a slash, after which a line can break and split the highlight.
const SAMPLE_ARGS = "app.ts";
const NARROW_NO_BREAK_SPACE = "\u202F";

/** Text with `mark` highlighted between its parts. */
function MarkedText({ styles, parts, mark, ...text }: TextProps & { styles: Styles; parts: string[]; mark: string }) {
  const [first, ...rest] = parts;
  // Native ignores the padding of a text within a text. Text to select stays as it is, or the spaces would be copied.
  const pad = Platform.OS === "web" || text.selectable ? "" : NARROW_NO_BREAK_SPACE;
  return (
    <Text {...text}>
      {first}
      {rest.map((part, index) => (
        <Text key={index}>
          <Text style={styles.mark}>{pad + mark + pad}</Text>
          {part}
        </Text>
      ))}
    </Text>
  );
}

/** An alias's own text with every `{args}` highlighted. */
export function AliasText({ text, ...rest }: TextProps & { styles: Styles; text: string }) {
  return <MarkedText {...rest} parts={text.split(ARGS_PLACEHOLDER)} mark={ARGS_PLACEHOLDER} />;
}

/** What to type and what the agent gets for it, or why the alias cannot run. */
export function AliasExample(props: { styles: Styles; aliases: Aliases; name: string }) {
  const { styles, name } = props;
  const example = expandExample(props.aliases, name);
  if (example.kind === "error") return <Text style={styles.error}>{example.text}</Text>;
  return (
    <View style={styles.example}>
      <View style={styles.exampleLine}>
        <Text style={styles.exampleLabel}>You type</Text>
        <MarkedText styles={styles} style={styles.exampleText} parts={[`/${name} `, ""]} mark={SAMPLE_ARGS} />
      </View>
      <View style={styles.exampleLine}>
        <Text style={styles.exampleLabel}>Agent gets</Text>
        <MarkedText styles={styles} style={styles.exampleText} parts={example.parts} mark={SAMPLE_ARGS} />
      </View>
    </View>
  );
}
