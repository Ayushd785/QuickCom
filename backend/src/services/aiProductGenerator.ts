import { Product } from '../types/domain';

const CATEGORY_IMAGE_MAP: Record<string, string> = {
  milk: 'https://images.unsplash.com/photo-1563636619-e9143da7973b?w=400&auto=format&fit=crop&q=80',
  paneer: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?w=400&auto=format&fit=crop&q=80',
  bread: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=400&auto=format&fit=crop&q=80',
  butter: 'https://images.unsplash.com/photo-1589985270826-4b7bb135bc9d?w=400&auto=format&fit=crop&q=80',
  cheese: 'https://images.unsplash.com/photo-1486297678162-eb2a19b0a32d?w=400&auto=format&fit=crop&q=80',
  curd: 'https://images.unsplash.com/photo-1488477181946-6428a0291777?w=400&auto=format&fit=crop&q=80',
  eggs: 'https://images.unsplash.com/photo-1516448620398-c5f44bf9f441?w=400&auto=format&fit=crop&q=80',
  apple: 'https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?w=400&auto=format&fit=crop&q=80',
  banana: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=400&auto=format&fit=crop&q=80',
  mango: 'https://images.unsplash.com/photo-1553279768-865429fa0078?w=400&auto=format&fit=crop&q=80',
  avocado: 'https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?w=400&auto=format&fit=crop&q=80',
  chips: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=400&auto=format&fit=crop&q=80',
  noodles: 'https://images.unsplash.com/photo-1612927601601-6638404737ce?w=400&auto=format&fit=crop&q=80',
  rice: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=400&auto=format&fit=crop&q=80',
  oil: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=400&auto=format&fit=crop&q=80',
  default: '/ai-fallback.jpg',
};

function getImageForCategory(cat: string): string {
  const lower = cat.toLowerCase();
  for (const [key, url] of Object.entries(CATEGORY_IMAGE_MAP)) {
    if (lower.includes(key)) return url;
  }
  return CATEGORY_IMAGE_MAP.default;
}

/**
 * Generates realistic AI product options with Amazon links for categories or items
 * not available directly in the seeded database.
 */
export function generateAISuggestedProducts(category: string, intent = ''): Product[] {
  const catName = category.charAt(0).toUpperCase() + category.slice(1);
  const imageUrl = getImageForCategory(category);

  const items: Product[] = [
    {
      id: `ai-suggest-${category}-1`,
      name: `Fresh Premium ${catName} Pack (500g)`,
      mainCategory: 'grocery & gourmet foods',
      subCategory: category,
      category: category,
      image: imageUrl,
      link: `https://www.amazon.in/s?k=${encodeURIComponent(`${catName} ${intent}`.trim())}`,
      ratings: 4.5,
      noOfRatings: 840,
      discountPrice: 120,
      actualPrice: 150,
      availability: 'out-of-stock',
      brand: 'Fresh Choice (Amazon Suggestion)',
      component: category,
      price: 120,
      currency: 'INR',
      rank: 4.5,
      themes: [category],
    },
    {
      id: `ai-suggest-${category}-2`,
      name: `Organic ${catName} Value Pack (1kg)`,
      mainCategory: 'grocery & gourmet foods',
      subCategory: category,
      category: category,
      image: imageUrl,
      link: `https://www.amazon.in/s?k=${encodeURIComponent(`Organic ${catName}`)}`,
      ratings: 4.6,
      noOfRatings: 1250,
      discountPrice: 220,
      actualPrice: 260,
      availability: 'out-of-stock',
      brand: 'Organic Harvest',
      component: category,
      price: 220,
      currency: 'INR',
      rank: 4.6,
      themes: [category],
    },
  ];

  return items;
}
