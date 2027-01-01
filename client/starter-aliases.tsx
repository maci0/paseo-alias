import { Icon } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { AliasText } from "./alias-example";
import { ICON_SIZE, type Styles } from "./controls";

export interface StarterAlias {
  name: string;
  text: string;
}

/** Prompts, not commands, so that they work with every agent. */
const STARTERS: StarterAlias[] = [
  { name: "recap", text: "Summarize what changed in this repository in the last week, grouped by topic." },
  { name: "explain", text: "Explain how {args} works and which files to read first." },
  { name: "bugs", text: "Look for bugs in {args}. List what you find, worst first, before you change anything." },
];

/** Aliases to start from. Choosing one opens it as a new alias, so nothing is saved yet. */
export function StarterAliases(props: { styles: Styles; choose(starter: StarterAlias): void }) {
  const { styles } = props;
  return (
    <View style={styles.starters}>
      <Text style={styles.text}>Or start from an example</Text>
      <View>
        {STARTERS.map((starter, index) => (
          <Starter
            key={starter.name}
            styles={styles}
            starter={starter}
            first={index === 0}
            last={index === STARTERS.length - 1}
            onPress={() => props.choose(starter)}
          />
        ))}
      </View>
    </View>
  );
}

function Starter(props: { styles: Styles; starter: StarterAlias; first: boolean; last: boolean; onPress(): void }) {
  const { styles, starter } = props;
  const [hovered, setHovered] = useState(false);
  const ends = [props.first && styles.cardTop, props.last && styles.cardBottom];
  return (
    <View style={[styles.card, !props.first && styles.cardNext, ends]}>
      <View style={[styles.cardOutline, ends]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Start from /${starter.name}`}
          style={({ pressed }) => [styles.starter, (hovered || pressed) && styles.summaryActive]}
          onHoverIn={() => setHovered(true)}
          onHoverOut={() => setHovered(false)}
          onPress={props.onPress}
        >
          <View style={styles.summaryText}>
            <Text style={styles.title}>/{starter.name}</Text>
            <AliasText styles={styles} style={styles.hint} text={starter.text} />
          </View>
          <Icon name="Plus" size={ICON_SIZE} color={(hovered ? styles.iconHovered : styles.iconMuted).color} />
        </Pressable>
      </View>
    </View>
  );
}
