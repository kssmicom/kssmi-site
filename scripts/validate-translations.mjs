import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import yaml from 'js-yaml';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => readFileSync(path.join(root, relativePath), 'utf8');
const failures = [];

function assert(condition, message) {
  if (!condition) failures.push(message);
}

function unwrapExpression(expression) {
  let current = expression;

  while (
    current
    && (
      ts.isAsExpression(current)
      || ts.isParenthesizedExpression(current)
      || ts.isSatisfiesExpression(current)
      || ts.isTypeAssertionExpression(current)
    )
  ) {
    current = current.expression;
  }

  return current;
}

function getVariable(sourceFile, name) {
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue;

    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === name) {
        return { declaration, statement };
      }
    }
  }

  return null;
}

function getPropertyName(property) {
  const name = property.name;
  if (!name) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return null;
}

function hasRuntimeBinding(importDeclaration) {
  const clause = importDeclaration.importClause;
  if (!clause) return true;
  if (clause.isTypeOnly) return false;
  if (clause.name) return true;

  const bindings = clause.namedBindings;
  if (!bindings) return false;
  if (ts.isNamespaceImport(bindings)) return true;
  return bindings.elements.some((element) => !element.isTypeOnly);
}

const indexPath = 'src/translations/index.ts';
const paginationPath = 'src/components/Pagination.astro';
const indexSource = read(indexPath);
const pagination = read(paginationPath);
const sourceFile = ts.createSourceFile(indexPath, indexSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const paginationCallers = [
  'src/components/pages/ProductListingPage.astro',
  'src/components/pages/ProductCategoryPage.astro',
];

const translationsVariable = getVariable(sourceFile, 'translations');
const translationsIsExported = translationsVariable?.statement.modifiers?.some(
  (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
) ?? false;
assert(!translationsIsExported, `${indexPath} must not export a runtime translations compatibility table.`);

assert(
  /await\s+getTranslations\(\s*lang\s*\)/.test(pagination),
  `${paginationPath} must load labels with await getTranslations(lang).`,
);
assert(!/\btranslations\s*\[/.test(pagination), `${paginationPath} must not read a translations compatibility table.`);
assert(
  !/getTranslations\(\s*['"]en['"]\s*\)/.test(pagination),
  `${paginationPath} must not hard-code English as the pagination language.`,
);

for (const callerPath of paginationCallers) {
  const caller = read(callerPath);
  const paginationTags = caller.match(/<Pagination\b[\s\S]*?\/>/g) ?? [];

  assert(paginationTags.length > 0, `${callerPath} must render the shared Pagination component.`);
  paginationTags.forEach((tag, index) => {
    const location = paginationTags.length > 1 ? ` call ${index + 1}` : '';
    assert(/\blang=\{lang\}/.test(tag), `${callerPath}${location} must pass lang={lang} to Pagination.`);
    assert(
      /\bdir=\{isRTL\s*\?\s*['"]rtl['"]\s*:\s*['"]ltr['"]\}/.test(tag),
      `${callerPath}${location} must pass the current text direction to Pagination.`,
    );
  });
}

const runtimeEnglishImports = sourceFile.statements.filter(
  (statement) => ts.isImportDeclaration(statement)
    && ts.isStringLiteral(statement.moduleSpecifier)
    && statement.moduleSpecifier.text === './en'
    && hasRuntimeBinding(statement),
);
assert(
  runtimeEnglishImports.length === 0,
  `${indexPath} must not statically import the English translation at runtime.`,
);

const languagesVariable = getVariable(sourceFile, 'LANGUAGES');
const languagesInitializer = unwrapExpression(languagesVariable?.declaration.initializer);
const languages = languagesInitializer && ts.isArrayLiteralExpression(languagesInitializer)
  ? languagesInitializer.elements
    .filter((element) => ts.isStringLiteral(element))
    .map((element) => element.text)
  : [];
assert(languages.length > 0, `${indexPath} must declare LANGUAGES as a string array.`);
assert(new Set(languages).size === languages.length, `${indexPath} LANGUAGES must not contain duplicates.`);

const loadersVariable = getVariable(sourceFile, 'langLoaders');
const loadersInitializer = unwrapExpression(loadersVariable?.declaration.initializer);
const loaderNames = loadersInitializer && ts.isObjectLiteralExpression(loadersInitializer)
  ? loadersInitializer.properties.map(getPropertyName).filter(Boolean)
  : [];
assert(loaderNames.length > 0, `${indexPath} must declare langLoaders as an object.`);

const loaderSet = new Set(loaderNames);
const missingLoaders = languages.filter((language) => !loaderSet.has(language));
assert(
  missingLoaders.length === 0,
  `${indexPath} is missing loaders for: ${missingLoaders.join(', ')}.`,
);

// FAQ hub (/faq/) lives under src/content/faq/index/; FAQ articles live in sibling folders (src/content/faq/<slug>/).
const faqDirectory = 'src/content/faq/index';
const expectedFaqFiles = languages.map((lang) => `faq.${lang}.md`).sort();
const faqFiles = readdirSync(path.join(root, faqDirectory))
  .filter((name) => name !== '.DS_Store')
  .sort();
assert(
  JSON.stringify(faqFiles) === JSON.stringify(expectedFaqFiles),
  `${faqDirectory} must contain exactly one faq.<lang>.md file for every declared language.`,
);
for (const lang of languages) {
  const file = `${faqDirectory}/faq.${lang}.md`;
  try {
    const source = read(file);
    const match = source.match(/^---\n([\s\S]*?)\n---\s*$/);
    assert(Boolean(match), `${file} must have frontmatter and an empty Markdown body.`);
    if (!match) continue;
    const data = yaml.load(match[1]);
    assert(data?.lang === lang && data?.slug === 'faq', `${file} must match its language and FAQ slug.`);
    for (const field of ['seoTitle', 'seoDescription', 'heading', 'subtitle']) {
      assert(typeof data?.[field] === 'string' && data[field].trim().length > 0, `${file} requires ${field}.`);
    }
    for (const field of ['searchPlaceholder', 'topicsTitle', 'questionsTitle', 'noResults', 'backToFaq', 'otherTopics']) {
      assert(typeof data?.ui?.[field] === 'string' && data.ui[field].trim().length > 0, `${file} requires ui.${field}.`);
    }
    const topicKeys = Array.isArray(data?.topics) ? data.topics.map((topic) => topic?.key) : [];
    assert(topicKeys.length > 0 && topicKeys.every((key) => /^[a-z0-9-]+$/.test(key ?? '')), `${file} requires topics with URL-safe keys.`);
    const text = JSON.stringify(data);
    assert(lang === 'zh' ? !/Kssmi|KSSMI|柯视觅/.test(text) && text.includes('可米') : text.includes('Kssmi'), `${file} must preserve the localized brand.`);
  } catch (error) {
    failures.push(`${file}: ${error.message}`);
  }
}

const faqArticleSlug = 'eyewear-factory-faq';
const faqArticleDir = `src/content/faq/${faqArticleSlug}`;
const expectedArticleFiles = languages.map((lang) => `${faqArticleSlug}.${lang}.md`).sort();
const articleFiles = readdirSync(path.join(root, faqArticleDir))
  .filter((name) => name !== '.DS_Store')
  .sort();
assert(
  JSON.stringify(articleFiles) === JSON.stringify(expectedArticleFiles),
  `${faqArticleDir} must contain exactly one ${faqArticleSlug}.<lang>.md file for every declared language.`,
);
const faqByLanguage = new Map();
for (const lang of languages) {
  const file = `${faqArticleDir}/${faqArticleSlug}.${lang}.md`;
  try {
    const source = read(file);
    const match = source.match(/^---\n([\s\S]*?)\n---\s*$/);
    assert(Boolean(match), `${file} must have frontmatter and an empty Markdown body.`);
    if (!match) continue;
    const data = yaml.load(match[1]);
    assert(data?.lang === lang && data?.slug === faqArticleSlug, `${file} must match its language and article slug.`);
    assert(typeof data?.faqTopic === 'string' && data.faqTopic.trim().length > 0, `${file} requires faqTopic.`);
    for (const field of ['seoTitle', 'seoDescription', 'heading', 'subtitle']) {
      assert(typeof data?.[field] === 'string' && data[field].trim().length > 0, `${file} requires ${field}.`);
    }
    assert(Array.isArray(data?.items) && data.items.length === 12, `${file} must contain 12 FAQ items.`);
    if (!Array.isArray(data?.items)) continue;
    for (const [index, item] of data.items.entries()) {
      for (const field of ['question', 'answer']) {
        assert(typeof item?.[field] === 'string' && item[field].trim().length > 0, `${file} item ${index + 1} requires ${field}.`);
      }
    }
    const text = JSON.stringify(data);
    assert(lang === 'zh' ? !/Kssmi|KSSMI|柯视觅/.test(text) && text.includes('可米') : text.includes('Kssmi'), `${file} must preserve the localized brand.`);
    const quotePath = lang === 'en' ? '/quote/' : `/${lang}/quote/`;
    assert(data.items[9]?.answer?.includes(quotePath), `${file} must use its localized quote path.`);
    faqByLanguage.set(lang, data.items);
  } catch (error) {
    failures.push(`${file}: ${error.message}`);
  }
}
const englishFaq = faqByLanguage.get('en');
for (const [lang, items] of faqByLanguage) {
  if (lang === 'en' || !englishFaq) continue;
  for (const [index, item] of items.entries()) {
    const english = englishFaq[index];
    assert(item.question !== english?.question && item.answer !== english?.answer, `${lang} FAQ item ${index + 1} must be translated.`);
    // Natural translations can reorder quantities and periods. Compare the
    // full numeric multiset (including repeated values), retaining ranges.
    const numbers = (text) => JSON.stringify(typeof text === 'string'
      ? (text.match(/\d+(?:[-–]\d+)?/g) ?? []).map((value) => value.replace('–', '-')).sort()
      : null);
    assert(numbers(item.answer) === numbers(english?.answer), `${lang} FAQ item ${index + 1} must preserve numeric facts.`);
  }
}

// ── All FAQ articles: translation states, required fields, keywords, internal links ──
// The legacy block above pins eyewear-factory-faq to 17 languages. Newer articles
// ship language-by-language (EN first), so this block checks whatever really exists.
const allFaqRoot = path.join(root, 'src', 'content', 'faq');
const faqArticleDirs = readdirSync(allFaqRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'index')
  .map((entry) => entry.name)
  .sort();
const knownArticleSlugs = new Set(faqArticleDirs);

for (const slug of faqArticleDirs) {
  const dirPath = path.join(allFaqRoot, slug);
  const files = readdirSync(dirPath).filter((name) => name !== '.DS_Store').sort();
  const enFileName = `${slug}.en.md`;
  if (!files.includes(enFileName)) {
    failures.push(`src/content/faq/${slug}: missing ${enFileName} (the EN master is required).`);
    continue;
  }
  const parseFaqArticle = (file) => {
    // read() resolves paths against the project root, so pass a root-relative path.
    const source = read(path.join('src', 'content', 'faq', slug, file));
    const match = source.match(/^---\n([\s\S]*?)\n---\s*$/);
    if (!match) throw new Error('must have frontmatter and an empty Markdown body.');
    const data = yaml.load(match[1]);
    const fileLang = file.match(/\.([a-z]{2})\.md$/)?.[1];
    if (data?.lang !== fileLang || data?.slug !== slug) throw new Error('lang/slug must match the file name.');
    if (!Array.isArray(data?.items) || data.items.length === 0) throw new Error('requires a non-empty items array.');
    for (const [index, item] of data.items.entries()) {
      for (const field of ['question', 'answer']) {
        if (typeof item?.[field] !== 'string' || !item[field].trim()) throw new Error(`item ${index + 1} requires a non-empty ${field}.`);
      }
    }
    const serialized = JSON.stringify(data);
    if (data.lang === 'zh') {
      // The legal entity names must stay verbatim so buyers can verify contracts
      // and payment beneficiaries; every other brand mention must use 可米.
      const brandText = serialized.replace(/Kssmi Technology Co\., (Limited|Ltd\.?)/g, '');
      if (/Kssmi|KSSMI|柯视觅/.test(brandText) || !brandText.includes('可米')) {
        throw new Error('must preserve the localized brand (可米); only the legal entity names may appear in English.');
      }
    }
    return data;
  };
  try {
    const enData = parseFaqArticle(enFileName);
    const keywordCount = typeof enData?.seoKeywords === 'string'
      ? enData.seoKeywords.split(',').filter((phrase) => phrase.trim()).length
      : 0;
    if (keywordCount < 6 || keywordCount > 8) {
      failures.push(`src/content/faq/${slug}/${enFileName}: seoKeywords must list 6-8 comma-separated phrases (got ${keywordCount}).`);
    }
    const checkAnswerLinks = (fileName, lang, items) => {
      // Non-EN answers must link to their own language tree; every link target must
      // exist *in that language* — a link to an untranslated article would 404.
      const expectedPrefix = lang === 'en' ? '/faq/' : `/${lang}/faq/`;
      for (const [index, item] of items.entries()) {
        for (const linkMatch of item.answer.matchAll(/\]\((\/(?:[a-z]{2}\/)?faq\/)([a-z0-9-]+)\//g)) {
          const [linkPath, targetSlug] = [linkMatch[1], linkMatch[2]];
          if (linkPath !== expectedPrefix) {
            failures.push(`src/content/faq/${slug}/${fileName}: item ${index + 1} link "${linkPath}${targetSlug}/" must use the "${expectedPrefix}" prefix for language ${lang}.`);
          } else if (!knownArticleSlugs.has(targetSlug)) {
            failures.push(`src/content/faq/${slug}/${fileName}: item ${index + 1} links to unknown FAQ article "${expectedPrefix}${targetSlug}/".`);
          } else if (!existsSync(path.join(allFaqRoot, targetSlug, `${targetSlug}.${lang}.md`))) {
            failures.push(`src/content/faq/${slug}/${fileName}: item ${index + 1} links to ${expectedPrefix}${targetSlug}/ but ${targetSlug}.${lang}.md does not exist yet.`);
          }
        }
      }
    };
    checkAnswerLinks(enFileName, 'en', enData.items);
    for (const name of files.filter((file) => file !== enFileName)) {
      try {
        const data = parseFaqArticle(name);
        checkAnswerLinks(name, data.lang, data.items);
        if (data.items.length !== enData.items.length) {
          failures.push(`src/content/faq/${slug}/${name}: item count (${data.items.length}) must match the EN master (${enData.items.length}).`);
        }
        const numericSignature = (text) => JSON.stringify(((text || '').match(/\d+(?:[-–]\d+)?/g) || []).map((v) => v.replace('–', '-')).sort());
        data.items.forEach((item, index) => {
          if (numericSignature(item.answer) !== numericSignature(enData.items[index]?.answer)) {
            failures.push(`src/content/faq/${slug}/${name}: item ${index + 1} numeric tokens differ from the EN master.`);
          }
        });
      } catch (error) {
        failures.push(`src/content/faq/${slug}/${name}: ${error.message}`);
      }
    }
  } catch (error) {
    failures.push(`src/content/faq/${slug}/${enFileName}: ${error.message}`);
  }
}

if (failures.length) {
  console.error('Translation regression validation failed:');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log(`Translation regression validation passed for ${languages.length} languages.`);
console.log('- No runtime translations compatibility table is exported.');
console.log('- Pagination loads labels for the requested language.');
console.log('- Shared pagination callers forward language and text direction.');
console.log('- English remains a type-only/dynamic dependency.');
console.log('- Every declared language has a dynamic loader.');
console.log(`- All ${faqByLanguage.size} FAQ Markdown files have localized metadata, 12 translated items, unchanged numeric facts and an empty body.`);
