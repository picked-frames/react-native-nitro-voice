/**
 * Lexicons spell contractions with a straight apostrophe ("you'll"), but
 * language models and phone keyboards often write a curly one ("you’ll"), and
 * sherpa-onnx skips a word it can't find. Only apostrophes between letters are
 * changed, so curly quotation marks around a word stay as they are.
 */
export function straightenApostrophes(text: string): string {
  return text.replace(/(\p{L})[’ʼ](?=\p{L})/gu, "$1'")
}
