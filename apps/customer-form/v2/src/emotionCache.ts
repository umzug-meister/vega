import createCache, { type StylisPlugin } from "@emotion/cache";
import { prefixer } from "stylis";

export const emotionKey = "vcf";
const emotionClass = new RegExp(`\\.${emotionKey}-[\\w-]+`);

// The embedding WordPress theme styles buttons with selectors such as
// `[type="button"]:hover` (0,2,0). Doubling the Emotion class raises every
// form rule by (0,1,0), so scoped form styles win without !important.
export const raiseSpecificity: StylisPlugin = (element) => {
  if (element.type !== "rule" || !Array.isArray(element.props)) return;
  element.props = element.props.map((selector) =>
    selector.replace(emotionClass, (match, offset: number) =>
      selector.startsWith(match, offset + match.length) ? match : `${match}${match}`,
    ),
  );
};

export function createFormEmotionCache() {
  return createCache({ key: emotionKey, stylisPlugins: [raiseSpecificity, prefixer] });
}
