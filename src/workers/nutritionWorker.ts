import type { MenuItem, PriceComparisonItem } from '../types/index.ts';

interface WorkerPayload {
  items: MenuItem[];
  category?: string;
  maxCalories?: number;
  minProtein?: number;
}

function computeComparisons(payload: WorkerPayload): PriceComparisonItem[] {
  const { items, category, maxCalories, minProtein } = payload;
  let filtered = items.filter((i) => i.isAvailable);
  if (category && category !== 'All') {
    filtered = filtered.filter((i) => i.category === category);
  }
  if (maxCalories && maxCalories > 0) {
    filtered = filtered.filter((i) => i.calories <= maxCalories);
  }
  if (minProtein && minProtein > 0) {
    filtered = filtered.filter((i) => i.proteinG >= minProtein);
  }

  return filtered
    .map((item) => {
      const proteinPer100Rs = Number(((item.proteinG / Math.max(1, item.price)) * 100).toFixed(1));
      const kcalPer100Rs = Math.round((item.calories / Math.max(1, item.price)) * 100);
      const valueScore = Math.min(
        100,
        Math.round(
          item.rating * 12 +
            proteinPer100Rs * 2.1 +
            (item.price <= 220 ? 18 : item.price <= 300 ? 10 : 4) -
            item.prepTimeMins * 0.4
        )
      );
      return {
        menuItemId: item.id,
        name: item.name,
        restaurantName: item.restaurantName || '',
        category: item.category,
        price: item.price,
        calories: item.calories,
        proteinG: item.proteinG,
        proteinPer100Rs,
        kcalPer100Rs,
        prepTimeMins: item.prepTimeMins,
        rating: item.rating,
        valueScore: Math.max(25, valueScore),
        isVeg: item.isVeg,
        nutritionVerified: item.nutritionVerified,
      };
    })
    .sort((a, b) => b.valueScore - a.valueScore);
}

self.onmessage = (event: MessageEvent<WorkerPayload>) => {
  const result = computeComparisons(event.data);
  self.postMessage(result);
};
