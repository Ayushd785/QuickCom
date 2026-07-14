import { Request, Response } from 'express';
import { smartShopService } from '../services/smartShopService';

/** Max product alternatives per category row in Quick mode. */
const QUICK_MAX_PER_CATEGORY = 5;

interface ModeBody {
  intent?: string;
  categories?: string[];
}

/**
 * POST /api/quick — Quick mode: Goal-Oriented Category Grid.
 * Returns one row per required category with up to 5 best products each and a
 * default Selected_Item per row (a pre-made, editable basket).
 */
export async function quickMode(req: Request, res: Response): Promise<void> {
  const body = req.body as ModeBody;
  const result = await smartShopService.shop(body);

  const rows = result.rows.map((row) => ({
    ...row,
    alternatives: row.alternatives.slice(0, QUICK_MAX_PER_CATEGORY),
  }));

  res.json({
    categories: result.categories,
    rows,
    crossSell: result.crossSell,
    unfulfilledComponents: result.unfulfilledComponents,
  });
}

/**
 * POST /api/flash — Flash mode: Super Quick 3-tier baskets.
 * Returns Budget/Balanced/Premium pre-assembled baskets for 1-click checkout.
 */
export async function flashMode(req: Request, res: Response): Promise<void> {
  const body = req.body as ModeBody;
  const result = await smartShopService.shop(body);

  res.json({
    categories: result.categories,
    tiers: result.tiers,
    crossSell: result.crossSell,
    unfulfilledComponents: result.unfulfilledComponents,
  });
}

/**
 * POST /api/shop — Smart relevance-ranked shopping (single AI relevance pass).
 *
 * intent → categories (Gemini) → candidate products → relevance filter + rank
 * + smart bundles (Gemini) → returns BOTH Quick rows and Flash tiers in one
 * response.
 */
export async function smartShop(req: Request, res: Response): Promise<void> {
  const body = req.body as ModeBody;
  const result = await smartShopService.shop(body);
  res.json(result);
}
