/**
 * Playwright End-to-End Test Specification for SmartBite AI
 * Run with: npx playwright test tests/playwright.spec.ts
 * Requires Playwright browser binaries installed in CI/local environment.
 */
interface PlaywrightLocator {
  fill(value: string): Promise<void>;
  click(): Promise<void>;
  selectOption(value: string): Promise<void>;
}

interface PlaywrightPage {
  setViewportSize(size: { width: number; height: number }): Promise<void>;
  goto(url: string): Promise<void>;
  getByTestId(id: string): PlaywrightLocator;
}

export const PLAYWRIGHT_SCENARIOS = [
  {
    id: 'TC-USAB-01',
    name: 'Responsive storefront search, filter, and cart checkout flow',
    steps: async (page: PlaywrightPage, baseUrl: string) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(baseUrl);
      await page.getByTestId('search-input').fill('Dosa');
      await page.getByTestId('veg-filter-btn').click();
      await page.getByTestId('add-to-cart-item_masala_dosa').click();
      await page.getByTestId('cart-trigger-btn').click();
    },
  },
  {
    id: 'TC-USAB-02',
    name: 'Multilingual switch (EN / KN / HI) and BiteBot text fallback',
    steps: async (page: PlaywrightPage, baseUrl: string) => {
      await page.goto(baseUrl);
      await page.getByTestId('lang-select').selectOption('kn');
      await page.getByTestId('bitebot-fab').click();
      await page.getByTestId('bitebot-input').fill('I want vegetarian food under 200');
      await page.getByTestId('bitebot-send').click();
    },
  },
];
