import { pagePath } from '../../../utils/pagePath.js';
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { getTranslations, LANGUAGES } from '../../../translations';
import { cardSrc } from '../../../utils/image';

const LANGS = LANGUAGES;

export function getStaticPaths() {
    return LANGS.map((lang) => ({ params: { lang } }));
}

export const GET: APIRoute = async ({ params }) => {
    const lang = params.lang as string;
    const t = await getTranslations(lang);
    const basePath = lang === 'en' ? '' : `/${lang}`;
    const results: object[] = [];

    // ─── 1. PRODUCTS ─────────────────────────────────────────────────────────────
    const allProducts = await getCollection('products');
    allProducts
        .filter((product) => {
            // IDs are like: yeto-lc001-metal-optical.en | yeto-lc001-metal-optical.ja
            // Use endsWith to robustly match the language suffix
            return product.id.endsWith(`.${lang}`);
        })
        .forEach((product) => {
            // Strip the language suffix to get the base slug
            const baseName = product.id.slice(0, -(`.${lang}`.length));
            const slug = product.data.slug || baseName;
            const productBase = lang === 'en' ? '/product/' : `/${lang}/product/`;
            results.push({
                type: 'product',
                title: product.data.title || '',
                itemNo: product.data.itemNo || '',
                slug: baseName,
                description: product.data.seoDescription || '',
                keywords: `${product.data.categories || ''} ${product.data.materials || ''} ${product.data.colors || ''} ${product.data.designStyle || ''}`.trim(),
                url: `${productBase}${slug}`,
                image: product.data.cover || '',
                image400: cardSrc(product.data.cover),
                featured: product.data.featured || false,
            });
        });


    // ─── 2. BLOG POSTS ────────────────────────────────────────────────────────────
    try {
        const allPosts = await getCollection('blog');
        allPosts
            .filter((post) => (post.data.lang || 'en') === lang)
            .forEach((post) => {
                const slug = post.data.slug || post.id;
                results.push({
                    type: 'blog',
                    title: post.data.title || '',
                    description: post.data.excerpt || post.data.seoDescription || '',
                    keywords: (post.data.tags || []).join(' '),
                    url: `${basePath}/blog/${slug}`,
                    image: post.data.image || '',
                    date: post.data.published ? String(post.data.published) : '',
                });
            });
    } catch (_) {
        // Blog collection may be empty; ignore
    }

    // ─── 3. COLLECTION PAGES ─────────────────────────────────────────────────────
    // Only assembled routes are destinations. Section IDs are content paths.
    const pages = await getCollection('collection', ({ data }) => data.lang === lang);
    for (const route of ['home', 'about-us', 'contact', 'quote', 'terms-privacy']) {
        const entries = pages.filter(page => page.id.startsWith(route + '/'));
        const main = entries.find(page => page.data.slug === route)
            ?? entries.find(page => page.id === `${route}/${route}.${lang}`);
        if (!main?.data.title) throw new Error(`Missing search metadata: ${route} (${lang})`);
        results.push({
            type: 'page',
            title: route === 'home' ? t.nav.home : main.data.title,
            description: main.data.seoDescription || '',
            keywords: entries.map(page => page.data.title).filter(Boolean).join(' '),
            url: route === 'home' ? `${basePath}/` : `${basePath}/${route}`,
            image: main.data.image || '',
        });
    }

    // ─── 4. STATIC SITE PAGES ────────────────────────────────────────────────────
    // No description/keywords — only the translated title should trigger a match.
    const staticPages = [
        {
            key: 'home',
            title: t.nav?.home || 'Home',
            description: '',
            keywords: '',
            url: `${basePath}/`,
            image: '',
        },
        {
            key: 'products',
            title: t.nav?.products || 'Products',
            description: '',
            keywords: '',
            url: `${basePath}/product`,
            image: '',
        },
        {
            key: 'quote',
            title: t.cta?.quote || 'Request Quote',
            description: '',
            keywords: '',
            url: `${basePath}/quote`,
            image: '',
        },
    ];

    staticPages.forEach((p) => {
        results.push({ type: 'page', ...p });
    });

    // Deduplicate by URL
    const seen = new Set<string>();
    const deduped = results.filter((r: any) => {
        r.url = pagePath(r.url);
        if (seen.has(r.url)) return false;
        seen.add(r.url);
        return true;
    });

    return new Response(JSON.stringify(deduped), {
        status: 200,
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
        },
    });
};
