import { expect, type Page } from "@playwright/test";

export async function signup(
  page: Page,
  username = crypto.randomUUID().slice(0, 16)
) {
  await page.getByLabel("Username", { exact: true }).fill(username);
  await page.getByRole("button", { exact: true, name: "Continue" }).click();
  await page.getByRole("button", { name: "Create passkey" }).click();
  await expect(page.getByLabel("Recovery codes")).toBeVisible();
  return username;
}
