/**
 * Minimal, safe formatting for FAQ answers stored in Markdown content files.
 *
 * Supported constructs (anything else renders as plain text):
 * - `**bold**` → <strong>
 * - `[label](/internal/path/)` → site-internal <a> (no external/absolute URLs)
 * - lines starting with `- ` → bullet list
 * - lines starting with `1.` / `1)` → ordered list
 * - blank lines → paragraph breaks
 *
 * `faqAnswerToHtml` escapes all HTML first, so only these tags can appear in
 * the output. `faqAnswerPlainText` strips the same constructs for plain-text
 * consumers (FAQPage JSON-LD, hub card excerpts).
 */

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderInline(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // Site-internal links only: the href character class excludes quotes and
    // schemes, so escaped content can never break out of the attribute.
    .replace(/\[([^\]]+)\]\((\/[A-Za-z0-9\-/]+)\)/g, '<a href="$2">$1</a>');
}

const bulletPattern = /^-\s+/;
const orderedPattern = /^\d+[.)]\s+/;

export function faqAnswerToHtml(answer: string): string {
  const lines = escapeHtml(answer).split(/\r?\n/).map((line) => line.trim());
  const blocks: string[] = [];
  let para: string[] = [];
  let list: { type: 'ul' | 'ol'; items: string[] } | null = null;

  const flushParagraph = () => {
    if (para.length > 0) {
      blocks.push(`<p>${renderInline(para.join(' '))}</p>`);
      para = [];
    }
  };

  const flushList = () => {
    if (list) {
      blocks.push(
        `<${list.type}>${list.items.map((li) => `<li>${renderInline(li)}</li>`).join('')}</${list.type}>`,
      );
      list = null;
    }
  };

  for (const line of lines) {
    if (line.length === 0) {
      flushParagraph();
      flushList();
    } else if (bulletPattern.test(line)) {
      flushParagraph();
      if (!list || list.type !== 'ul') {
        flushList();
        list = { type: 'ul', items: [] };
      }
      list.items.push(line.replace(bulletPattern, ''));
    } else if (orderedPattern.test(line)) {
      flushParagraph();
      if (!list || list.type !== 'ol') {
        flushList();
        list = { type: 'ol', items: [] };
      }
      list.items.push(line.replace(orderedPattern, ''));
    } else {
      flushList();
      para.push(line);
    }
  }
  flushParagraph();
  flushList();

  return blocks.join('\n');
}

export function faqAnswerPlainText(answer: string): string {
  return answer
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const isListItem = bulletPattern.test(line) || orderedPattern.test(line);
      const text = line
        .replace(bulletPattern, '')
        .replace(orderedPattern, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/\*\*(.+?)\*\*/g, '$1');
      return isListItem ? `• ${text}` : text;
    })
    .join(' ');
}
