import { catalogRepository } from '../repositories/catalogRepository';
import { homepageCache } from '../repositories/homepageCache';
import { crossSellEngine } from './crossSellEngine';
import { generateCategoriesForIntent, sanitizeCategories } from './geminiClient';
import { rankAndBundle, RankedShop } from './relevanceRanker';
// import { generateAISuggestedProducts } from './aiProductGenerator'; // Commented out: Database dataset expanded
import {
  BasketTier,
  Bundle,
  CategoryRow,
  Product,
  RequiredComponent,
  StructuredIntent,
  TierName,
} from '../types/domain';

/** Candidates fetched per category to send to the relevance ranker. */
const CANDIDATES_PER_CATEGORY = 20;
/** Max ranked alternatives shown per category row in Quick mode. */
const QUICK_MAX = 10;

export interface SmartShopResult {
  categories: string[];
  rows: CategoryRow[];
  tiers: Record<TierName, BasketTier>;
  crossSell: Product[];
  unfulfilledComponents: string[];
  cached: boolean;
}

function tierTotal(items: Product[]): number {
  return items.reduce((acc, p) => acc + p.price, 0);
}

/** Calculates keyword relevance score based on query tokens, product name, and brand. */
function queryMatchScore(p: Product, intent: string): number {
  if (!intent) return 0;
  const intentLower = intent.toLowerCase().trim();
  const nameLower = p.name.toLowerCase();
  const brandLower = p.brand ? p.brand.toLowerCase() : '';
  const catLower = p.category ? p.category.toLowerCase() : '';

  let score = 0;
  if (intentLower.length > 2) {
    if (nameLower.includes(intentLower)) score += 10000;
    if (brandLower && intentLower.includes(brandLower)) score += 5000;
  }

  const tokens = intentLower.split(/\s+/).filter((t) => t.length > 2);
  for (const token of tokens) {
    if (nameLower.includes(token)) score += 1000;
    if (brandLower && brandLower.includes(token)) score += 2000;
    if (catLower.includes(token)) score += 500;
  }

  return score;
}

/** Per-category ranking aware of query relevance, ratings, and popularity. */
function deterministicRanked(products: Product[], intent = ''): Product[] {
  return products.slice().sort((a, b) => {
    const scoreA = queryMatchScore(a, intent);
    const scoreB = queryMatchScore(b, intent);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return b.ratings - a.ratings || b.noOfRatings - a.noOfRatings || a.price - b.price;
  });
}

/** Builds Quick rows from LLM relevance output (or deterministic fallback). */
function buildRows(
  categories: string[],
  candidatesByCat: Record<string, Product[]>,
  byId: Map<string, Product>,
  ranked: RankedShop | null,
  intent = '',
): { rows: CategoryRow[]; unfulfilled: string[] } {
  const rows: CategoryRow[] = [];
  const unfulfilled: string[] = [];

  categories.forEach((category, i) => {
    const candidates = candidatesByCat[category] ?? [];
    let ordered: Product[];

    const llmRow = ranked?.quick.find((r) => r.category === category);
    if (ranked && llmRow) {
      // Trust LLM relevance filtering, then sort with query token match scoring
      const kept = llmRow.productIds.map((id) => byId.get(id)).filter((p): p is Product => !!p);
      ordered = deterministicRanked(kept, intent);
    } else {
      // No LLM result for this category → relevance-aware deterministic ranking.
      ordered = deterministicRanked(candidates, intent);
    }

    const alternatives = ordered.slice(0, QUICK_MAX);
    const component: RequiredComponent = { name: category, sequence: i, themes: [category] };

    if (alternatives.length === 0) {
      unfulfilled.push(category);
      /*
      const aiSuggested = generateAISuggestedProducts(category, intent);
      rows.push({
        component,
        alternatives: aiSuggested,
        selectedItemId: aiSuggested[0]?.id ?? null,
        state: 'empty',
      });
      */
      rows.push({
        component,
        alternatives: [],
        selectedItemId: null,
        state: 'empty',
      });
    } else {
      rows.push({
        component,
        alternatives,
        selectedItemId: alternatives[0].id,
        state: 'normal',
      });
    }
  });

  return { rows, unfulfilled };
}

/** Cheapest acceptable product per category (lowest positive price). */
function pickBudget(products: Product[]): Product {
  const priced = products.filter((p) => p.price > 0);
  const pool = priced.length > 0 ? priced : products;
  return pool.slice().sort((a, b) => a.price - b.price)[0];
}

/** Highest quality product per category (best rating, then most reviews). */
function pickPremium(products: Product[]): Product {
  return products
    .slice()
    .sort((a, b) => b.ratings - a.ratings || b.noOfRatings - a.noOfRatings || b.price - a.price)[0];
}

/** Best-value score: quality per rupee. */
function valueScore(p: Product): number {
  const price = p.price > 0 ? p.price : 1;
  return (p.ratings * Math.log10(p.noOfRatings + 10)) / price;
}

/** Best value product per category. */
function pickBalanced(products: Product[]): Product {
  return products.slice().sort((a, b) => valueScore(b) - valueScore(a) || b.ratings - a.ratings)[0];
}

/** Builds Flash tiers (Budget / Balanced / Premium). */
function buildTiers(rows: CategoryRow[]): Record<TierName, BasketTier> {
  const budget: Product[] = [];
  const balanced: Product[] = [];
  const premium: Product[] = [];

  for (const row of rows) {
    const pool = row.alternatives;
    if (pool.length === 0) continue;
    budget.push(pickBudget(pool));
    balanced.push(pickBalanced(pool));
    premium.push(pickPremium(pool));
  }

  return {
    Budget: { tier: 'Budget', items: budget, total: tierTotal(budget) },
    Balanced: { tier: 'Balanced', items: balanced, total: tierTotal(balanced) },
    Premium: { tier: 'Premium', items: premium, total: tierTotal(premium) },
  };
}

async function compute(intent: string, categories: string[]): Promise<SmartShopResult> {
  // Fetch candidate products per category (indexed query, best-by-rating first).
  const catalog = await catalogRepository.getProductsByCategories(categories, CANDIDATES_PER_CATEGORY);

  const candidatesByCat: Record<string, Product[]> = {};
  const byId = new Map<string, Product>();
  for (const cat of categories) candidatesByCat[cat] = [];

  for (const p of catalog.products) {
    byId.set(p.id, p);
    const pCat = p.component.trim().toLowerCase();
    const matchedCat =
      categories.find(
        (c) =>
          c.toLowerCase() === pCat ||
          c.toLowerCase().replace(/s$/, '') === pCat.replace(/s$/, ''),
      ) ?? pCat;
    (candidatesByCat[matchedCat] ??= []).push(p);
  }

  // Second Gemini pass: strict relevance filter + semantic ranking only.
  const ranked = await rankAndBundle(intent, candidatesByCat);

  const { rows, unfulfilled } = buildRows(categories, candidatesByCat, byId, ranked, intent);
  // Flash tiers built deterministically in backend.
  const tiers = buildTiers(rows);

  // Cross-sell from the candidate pool, excluding selected items.
  const structured: StructuredIntent = {
    rawText: intent || categories.join(', '),
    components: rows.map((r) => r.component),
  };
  const fulfilled = rows.filter((r) => r.selectedItemId).length;
  const bundle: Bundle = {
    intent: structured,
    rows,
    tiers,
    confidence: categories.length ? Math.round((fulfilled / categories.length) * 100) : 0,
    unfulfilledComponents: unfulfilled,
    explanation: null,
    lowConfidence: false,
  };
  const crossSell = crossSellEngine.select(bundle, { products: catalog.products });

  return { categories, rows, tiers, crossSell, unfulfilledComponents: unfulfilled, cached: false };
}

export const smartShopService = {
  async shop(params: { intent?: string; categories?: string[] }): Promise<SmartShopResult> {
    let categories =
      params.categories && params.categories.length > 0
        ? sanitizeCategories(params.categories)
        : await generateCategoriesForIntent(params.intent ?? '');

    // Fallback: Direct product/brand search if category matching yielded no categories
    if (categories.length === 0 && params.intent && params.intent.trim().length > 0) {
      const searchResults = await catalogRepository.searchProducts(params.intent, 20);
      if (searchResults.length > 0) {
        // Use primary categories present in search results
        const catsFromSearch = Array.from(
          new Set(searchResults.map((p) => p.category.toLowerCase()).filter(Boolean)),
        ).slice(0, 3);
        categories = catsFromSearch.length > 0 ? catsFromSearch : [params.intent.trim().toLowerCase()];
      } else {
        categories = [params.intent.trim().toLowerCase()];
      }
    }

    if (categories.length === 0) {
      return {
        categories: [],
        rows: [],
        tiers: {
          Budget: { tier: 'Budget', items: [], total: 0 },
          Balanced: { tier: 'Balanced', items: [], total: 0 },
          Premium: { tier: 'Premium', items: [], total: 0 },
        },
        crossSell: [],
        unfulfilledComponents: [],
        cached: false,
      };
    }

    const cacheKey = `shop:${(params.intent ?? categories.join(',')).trim().toLowerCase()}`;
    const cached = await homepageCache.get<SmartShopResult>(cacheKey);
    if (cached) return { ...cached, cached: true };

    const result = await compute(params.intent ?? categories.join(', '), categories);
    await homepageCache.set(cacheKey, result, 60 * 60);
    return result;
  },
};
