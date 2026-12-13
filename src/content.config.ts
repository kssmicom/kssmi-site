import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

// ─────────────────────────────────────────────────────────────────────────────
// REUSABLE ZOD BUILDING BLOCKS
// Use these to compose page-specific schemas without repeating yourself.
// ─────────────────────────────────────────────────────────────────────────────

export const LangEnum = z.enum([
  'en', 'it', 'es', 'fr', 'de', 'pt', 'ru', 'ja',
  'tr', 'ar', 'ko', 'zh', 'hi', 'vi', 'jv', 'ms', 'tg'
]);

/** Short hero-style block: headline + supporting text + optional CTA */
export const HeroBlock = z.object({
  headline: z.string(),
  subtext: z.string(),
  badge: z.string().optional(),
  cta: z.string().optional(),
  ctaLink: z.string().optional(),
  image: z.string().optional(),
  imageAlt: z.string().optional(),
});

/** A numbered step list with a section title */
export const StepsBlock = z.object({
  badge: z.string().optional(),
  title: z.string(),
  description: z.string().optional(),
  steps: z.array(z.object({
    number: z.string(),
    title: z.string(),
    desc: z.string(),
  })),
});

/** Key–value stat counters (e.g. "300,000+ / Monthly Frames") */
export const StatsBlock = z.array(z.object({
  value: z.string(),
  label: z.string(),
}));

/** Standard FAQ list */
export const FAQBlock = z.object({
  badge: z.string().optional(),
  title: z.string().optional(),
  items: z.array(z.object({
    question: z.string(),
    answer: z.string(),
    topic: z.string().optional(),
    image: z.string().optional(),
    imageAlt: z.string().optional(),
  })),
});

/** Feature/benefit card grid */
export const FeaturesBlock = z.object({
  badge: z.string().optional(),
  title: z.string(),
  description: z.string().optional(),
  items: z.array(z.object({
    title: z.string(),
    description: z.string(),
    icon: z.string().optional(),
    image: z.string().optional(),
  })),
});

/** Simple CTA banner */
export const CTABlock = z.object({
  headline: z.string(),
  subtext: z.string().optional(),
  buttonText: z.string(),
  buttonLink: z.string().optional(),
});

/** SEO + routing metadata — used in every meta.{lang}.md file */
export const MetaSchema = z.object({
  lang: LangEnum,
  slug: z.string(),
  title: z.string(),
  seoTitle: z.string(),
  seoDescription: z.string(),
  seoKeywords: z.string().optional(),
  ogImage: z.string().optional(),
  fileType: z.literal('meta'),
});

// ─────────────────────────────────────────────────────────────────────────────
// CONTENT COLLECTIONS
// generateId uses the FULL relative path to prevent collisions between pages.
// e.g. "acetate-sunglass-manufacturer/meta.en" not just "meta.en"
// ─────────────────────────────────────────────────────────────────────────────

// ── localizableString: 17-lang nested object, all required ────────────────────
// Used by category SEO schema so missing any language fails the build.
const localizableString = z.object(
  Object.fromEntries(
    LangEnum.options.map((l) => [l, z.string().min(1)])
  )
);

const generateFullPathId = ({ entry }: { entry: string }) =>
  entry.replace(/\\/g, '/').replace(/\.md$/, '');

// ── Products ──────────────────────────────────────────────────────────────────
const products = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/products',
    generateId: generateFullPathId,
  }),
  schema: z.object({
    title: z.string(),
    slug: z.string().optional(),
    cover: z.string().optional(),
    gallery: z.array(z.string()).optional(),
    videoUrl: z.string().url().startsWith('https://').optional(),
    videoPoster: z.string().startsWith('/media/').optional(),
    itemNo: z.string().optional(),
    colors: z.string().optional(),
    serviceMode: z.string().default('OEM, ODM'),
    price: z.string().optional(),
    customizable: z.boolean().default(true),
    materials: z.string().optional(),
    featured: z.boolean().default(true),
    moq: z.string().default('100 Pair/Model'),
    categories: z.string().optional(),
    date: z.string().optional(),
    size: z.string().optional(),
    frameMaterial: z.string().optional(),
    lensMaterial: z.string().optional(),
    designStyle: z.string().optional(),
    nosePads: z.string().optional(),
    hinge: z.string().optional(),
    electroplating: z.string().optional(),
    logo: z.string().optional(),
    specService: z.string().optional(),
    seoTitle: z.string().optional(),
    seoDescription: z.string().optional(),
    seoKeywords: z.string().optional(),
    series: z.string().optional(),
    carbonFiberFeature: z.string().optional(),
  }),
});

// ── Collection (Landing Pages + About/Contact/etc.) ───────────────────────────
// NOTE: .catchall(z.any()) is kept intentionally during migration.
// New pages using the meta/top/bottom split will have strict schemas added later.
const collection = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/collection',
    generateId: generateFullPathId,
  }),
  schema: z.object({
    lang: LangEnum.default('en'),
    title: z.string().optional(),
    slug: z.string().optional(),
    image: z.string().optional(),
    layout: z.enum(['full-width', 'with-sidebar']).default('full-width'),
    category: z.enum([
      'Acetate Series',
      'Titanium Series',
      'Metal Alloy Series',
      'Carbon Fiber Series',
      'TR90 & Injection Series',
      'Sustainable Series',
      'OEM & Private Label Services',
      'ODM & Custom Manufacturing',
      'Performance Series',
      'Protective & Specialty Series',
      'Wholesale Collections',
    ]).optional(),
    cta: z.string().optional(),
    ctaLink: z.string().optional(),
    seoTitle: z.string().optional(),
    seoDescription: z.string().optional(),
    seoKeywords: z.string().optional(),
    // New architecture fields
    fileType: z.enum(['meta', 'top', 'bottom', 'page']).optional(),
    items: FAQBlock.shape.items.optional(),
  }).catchall(z.any()),
});

// ── FAQ (Hub + Topic Pages) ───────────────────────────────────────────────────
const faq = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/faq',
    generateId: generateFullPathId,
  }),
  schema: z.object({
    lang: LangEnum.default('en'),
    slug: z.string().optional(),
    cover: z.string().optional(),
    faqTopic: z.string().optional(),
    faqSubtopic: z.string().optional(),
    seoTitle: z.string().optional(),
    seoDescription: z.string().optional(),
    seoKeywords: z.string().optional(),
    heading: z.string().optional(),
    subtitle: z.string().optional(),
    ui: z.object({
      searchPlaceholder: z.string(),
      topicsTitle: z.string(),
      questionsTitle: z.string(),
      noResults: z.string(),
      backToFaq: z.string(),
      otherTopics: z.string(),
    }).optional(),
    topics: z.array(z.object({
      key: z.string(),
      title: z.string(),
      subtopics: z.array(z.object({
        key: z.string(),
        title: z.string(),
        anchor: z.string().optional(),
      })).optional(),
    })).optional(),
    items: FAQBlock.shape.items.optional(),
  }).catchall(z.any()),
});

// ── Feature (Eyewear Landing Pages) ────────────────────────────────────────────
const featureFiles = glob({
  pattern: '**/*.md',
  base: './src/content/feature',
  generateId: generateFullPathId,
});

// Empty is a supported state for this optional collection. Keep Astro's
// watcher active and forward every other loader warning unchanged.
const feature = defineCollection({
  loader: {
    ...featureFiles,
    async load(context: Parameters<typeof featureFiles.load>[0]) {
      const logger = context.logger.fork('feature');
      logger.warn = (message) => {
        if (message === 'No files found matching "**/*.md" in directory "src/content/feature"') {
          logger.debug(message);
        } else {
          context.logger.warn(message);
        }
      };
      await featureFiles.load({ ...context, logger });
    },
  },
  schema: z.object({
    lang: LangEnum.default('en'),
    title: z.string().optional(),
    slug: z.string().optional(),
    image: z.string().optional(),
    category: z.enum([
      'Acetate Series',
      'Titanium Series',
      'Metal Alloy Series',
      'Carbon Fiber Series',
      'TR90 & Injection Series',
      'Sustainable Series',
      'OEM & Private Label Services',
      'ODM & Custom Manufacturing',
      'Performance Series',
      'Protective & Specialty Series',
      'Wholesale Collections',
    ]).optional(),
    excerpt: z.string().optional(),
    date: z.string().optional(),
    seoTitle: z.string().optional(),
    seoDescription: z.string().optional(),
    seoKeywords: z.string().optional(),
    fileType: z.enum(['meta', 'top', 'bottom', 'page']).optional(),
  }).catchall(z.any()),
});

// ── Blog ──────────────────────────────────────────────────────────────────────
const blog = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './src/content/blog',
    generateId: generateFullPathId,
  }),
  schema: z.object({
    lang: LangEnum.default('en'),
    title: z.string(),
    slug: z.string().optional(),
    cover: z.string().optional(),
    image: z.string().optional(),
    blogTopic: z.string().optional(),
    blogSubtopic: z.string().optional(),
    category: z.enum([
      'Material Science',
      'Manufacturing Engineering',
      'Quality & Compliance',
      'Supply Chain & Sourcing',
      'Market & Design Trends',
    ]).optional(),
    excerpt: z.string().optional(),
    author: z.string().default('Kssmi Eyewear'),
    published: z.coerce.date().optional(),
    date: z.string().optional(),
    tags: z.array(z.string()).optional(),
    seoTitle: z.string().optional(),
    seoDescription: z.string().optional(),
    seoKeywords: z.string().optional(),
    // New architecture fields
    fileType: z.enum(['meta', 'top', 'bottom', 'page']).optional(),
  }).catchall(z.any()),
});

// ── Category SEO (per-category, per-language SEO metadata) ────────────────────
// Drives /product/[category]/ pages. One file per category (e.g. sunglasses.md)
// with 17 languages nested in frontmatter — NOT 17 files per category.
const categoryProduct = defineCollection({
  loader: glob({
    pattern: '*.md',
    base: './src/content/category-product',
    generateId: generateFullPathId,
  }),
  schema: z.object({
    slug: z.string(),
    baseSegment: z.literal('product'),
    displayName: localizableString,
    seoTitle: localizableString,
    seoDescription: localizableString,
    seoKeywords: z.record(z.string(), z.array(z.string().min(1))),
    relatedCategories: z.array(z.string()).default([]),
    displayOrder: z.number().default(0),
  }),
});

export const collections = { products, collection, faq, feature, blog, 'category-product': categoryProduct };
