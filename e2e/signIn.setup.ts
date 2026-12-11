import { expect, test as setup } from '@playwright/test';
import { PRESENTER_LOGIN } from './presenter.js';

setup('sign the presenter in', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('dev@example.com');
  await page.getByLabel('Password').fill('password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('link', { name: 'My Games' })).toBeVisible();
  await page.context().storageState({ path: PRESENTER_LOGIN });
});
