export async function chooseSelectOption(trigger, value) {
  const page = trigger.page()
  await trigger.click()
  await page
    .getByRole('option')
    .and(page.locator(`[data-value=${JSON.stringify(value)}]`))
    .click()
}

export function readSelectValue(trigger) {
  return trigger.getAttribute('data-value')
}

export function waitForSelectValue(trigger, value) {
  return trigger.and(trigger.page().locator(`[data-value=${JSON.stringify(value)}]`)).waitFor()
}
