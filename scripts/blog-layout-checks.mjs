/** Check the rendered table/image contract, including production HTML. */
export function blogTableLayoutErrors(html) {
  const errors = [];
  // A table followed immediately by an image must have been paired by
  // BlogProseZPattern. A standalone figure here is the old renderer's fallback.
  const adjacentMedia = /<\/table>\s*(?:<!--[\s\S]*?-->\s*)*<(figure|p)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  for (const match of html.matchAll(adjacentMedia)) {
    const [, tag, attrs, content] = match;
    const classValue = attrs.match(/\bclass\s*=\s*(["'])(.*?)\1/i)?.[2] || '';
    const standalone = classValue.split(/\s+/).includes('blog-z-standalone');
    const imageOnly = /^\s*<img\b[^>]*>\s*$/i.test(content);
    if (imageOnly && (standalone || tag.toLowerCase() === 'p')) {
      const src = content.match(/\bsrc\s*=\s*(["'])(.*?)\1/i)?.[2] || '(unknown image)';
      errors.push(`Table/image pair was rendered as stacked standalone content: ${src}`);
    }
  }
  return errors;
}
