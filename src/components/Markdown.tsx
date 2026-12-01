import type { ReactNode } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { T, colors } from '../ui';

/**
 * Small Markdown renderer for help articles and support replies: headings, paragraphs, lists, **bold**,
 * *italic*, `code` and [links](url). Renders native text only — no HTML or web views.
 */
export function Markdown({ text, color = colors.ink, size = 15 }: { text: string; color?: string; size?: number }) {
  const out: ReactNode[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      out.push(<T key={i} weight="bold" size={h[1]!.length === 1 ? size + 5 : h[1]!.length === 2 ? size + 3 : size + 1} color={color} style={{ marginTop: 14, marginBottom: 4 }}>{inline(h[2]!, color, size)}</T>);
      i++;
      continue;
    }
    if (/^\s*(\d+\.|[-*])\s+/.test(line)) {
      let n = 0;
      while (i < lines.length && /^\s*(\d+\.|[-*])\s+/.test(lines[i]!)) {
        const ordered = /^\s*\d+\./.test(lines[i]!);
        const body = lines[i]!.replace(/^\s*(\d+\.|[-*])\s+/, '');
        n++;
        out.push(
          <View key={i} style={{ flexDirection: 'row', gap: 6, marginVertical: 2, paddingLeft: 4 }}>
            <T size={size} color={color}>{ordered ? `${n}.` : '•'}</T>
            <T size={size} color={color} style={{ flex: 1 }}>{inline(body, color, size)}</T>
          </View>,
        );
        i++;
      }
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !/^(#{1,3})\s+/.test(lines[i]!) && !/^\s*(\d+\.|[-*])\s+/.test(lines[i]!)) para.push(lines[i++]!.trim());
    out.push(<T key={i} size={size} color={color} style={{ marginVertical: 5 }}>{inline(para.join(' '), color, size)}</T>);
  }
  return <View>{out}</View>;
}

const TOKEN = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

function inline(text: string, color: string, size: number): ReactNode[] {
  return text.split(TOKEN).filter(Boolean).map((part, k) => {
    if (part.startsWith('**') && part.endsWith('**')) return <T key={k} weight="bold" size={size} color={color}>{part.slice(2, -2)}</T>;
    if (part.startsWith('`') && part.endsWith('`')) return <T key={k} size={size - 1} color={color} style={{ backgroundColor: colors.surface }}>{part.slice(1, -1)}</T>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const label = link[1]!;
      const href = link[2]!;
      const go = href.startsWith('/help/') ? () => router.push(href as never) : /^(https?:|mailto:|tel:)/.test(href) ? () => void Linking.openURL(href) : undefined;
      return <T key={k} size={size} color={color} style={go ? { textDecorationLine: 'underline' } : undefined} {...(go ? { onPress: go } : {})}>{label}</T>;
    }
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <T key={k} size={size} color={color} style={{ fontStyle: 'italic' }}>{part.slice(1, -1)}</T>;
    return part;
  });
}
