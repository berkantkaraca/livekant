import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

async function join(page: Page, name: string) {
  await page.getByLabel('Görünen adın').fill(name);
  await page.getByRole('button', { name: 'Görüşmeye katıl' }).click();
  await expect(page.getByRole('heading', { name: 'Görüşme odası' })).toBeVisible();
}

async function expectVideo(video: Locator) {
  await expect(video).toBeVisible();
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) =>
    element.videoWidth > 0 && element.currentTime > 0,
  )).toBe(true);
}

test('two isolated users exchange screen, audio, camera and chat in a real room', async ({ browser, baseURL }) => {
  const hostContext = await browser.newContext({ baseURL, permissions: ['camera', 'microphone', 'clipboard-read', 'clipboard-write'] });
  const guestContext = await browser.newContext({ baseURL });
  try {
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    await host.goto('/');
    await host.getByRole('button', { name: 'Oda oluştur' }).click();
    await expect(host).toHaveURL(/\/oda\/[A-Za-z0-9_-]{22}$/);
    await host.getByRole('button', { name: 'Davet bağlantısı' }).click();
    await expect(host.getByRole('button', { name: 'Kopyalandı' })).toBeVisible();
    const invite = await host.evaluate(() => navigator.clipboard.readText());
    expect(invite).toBe(host.url());
    await join(host, 'Deniz');

    await guest.goto('/');
    await guest.getByLabel('Davetin var mı?').fill(invite);
    await guest.getByRole('button', { name: 'Katıl', exact: true }).click();
    await expect(guest).toHaveURL(invite);
    await join(guest, 'Ece');
    for (const page of [host, guest]) await expect(page.getByText('Bağlı · 2 kişi', { exact: true })).toBeVisible();

    await host.getByRole('button', { name: 'Kamerayı aç' }).click();
    await expectVideo(guest.locator('.person-tile video'));
    await host.getByRole('button', { name: 'Mikrofonu aç' }).click();
    await expect.poll(() => guest.locator('audio').evaluateAll((elements) =>
      elements.some((audio) => (audio as HTMLAudioElement).currentTime > 0),
    )).toBe(true);

    await host.getByRole('button', { name: 'Ekranı paylaş', exact: true }).click();
    await expectVideo(guest.locator('.stage video'));
    await expect(guest.locator('audio')).toHaveCount(2);
    await guest.getByRole('button', { name: 'Yayın ayarları' }).click();
    await expect(guest.getByText('Çözünürlük', { exact: true })).toBeVisible();
    await expect(guest.getByText(/Alım · (VP9|H264|VP8)/)).toBeVisible();
    await guest.getByLabel('Ekran paylaşımı profili').selectOption('motion');
    await guest.getByLabel('Kaynak destekliyorsa ekran sesini paylaş').uncheck();
    await guest.getByRole('button', { name: 'Ekranı paylaş', exact: true }).click();
    await expect(host.getByRole('button', { name: 'Ece', exact: true })).toBeVisible();
    await host.getByRole('button', { name: 'Ece', exact: true }).click();
    await expect(host.getByText('Ece · Ekran')).toBeVisible();
    await expectVideo(host.locator('.stage video'));
    await guest.getByRole('button', { name: 'Paylaşımı durdur' }).click();
    await host.getByRole('button', { name: 'Paylaşımı durdur' }).click();
    await expect(guest.getByRole('heading', { name: 'Paylaşım alanı hazır' })).toBeVisible();

    await host.getByRole('button', { name: 'Sohbet', exact: true }).click();
    await host.getByRole('textbox', { name: 'Mesaj' }).fill('Görüntü ve ses geliyor mu?');
    await host.getByRole('button', { name: 'Mesaj gönder' }).click();
    await guest.getByRole('button', { name: /Sohbet · 1 yeni mesaj/ }).click();
    await expect(guest.getByRole('log')).toContainText('Görüntü ve ses geliyor mu?');
    await guest.getByRole('textbox', { name: 'Mesaj' }).fill('Evet, geliyor.');
    await guest.getByRole('button', { name: 'Mesaj gönder' }).click();
    await expect(host.getByRole('log')).toContainText('Evet, geliyor.');

    await guest.getByRole('button', { name: 'Odadan ayrıl' }).click();
    await expect(guest.getByRole('heading', { name: 'Odaya katıl' })).toBeVisible();
    await expect(host.getByText('Bağlı · 1 kişi', { exact: true })).toBeVisible();
  } finally {
    await guestContext.close();
    await hostContext.close();
  }
});

test('mobile layout and invalid invitations are handled', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await page.getByLabel('Davetin var mı?').fill('geçersiz');
  await page.getByRole('button', { name: 'Katıl', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Geçerli bir Livekant bağlantısı veya oda kodu gir.');
  await page.goto('/oda/AAAAAAAAAAAAAAAAAAAAAA');
  await page.getByLabel('Görünen adın').fill('Misafir');
  await page.getByRole('button', { name: 'Görüşmeye katıl' }).click();
  await expect(page.getByRole('alert')).toContainText('Oda bulunamadı.');
});

test('the room creator can mute and remove a guest after reloading the invite', async ({ browser, baseURL }) => {
  const hostContext = await browser.newContext({ baseURL });
  const guestContext = await browser.newContext({ baseURL, permissions: ['microphone'] });
  try {
    const host = await hostContext.newPage();
    const guest = await guestContext.newPage();
    await host.goto('/');
    await host.getByRole('button', { name: 'Oda oluştur' }).click();
    await expect(host).toHaveURL(/\/oda\/[A-Za-z0-9_-]{22}$/);
    await host.reload();
    await join(host, 'Deniz');
    await guest.goto(host.url());
    await join(guest, 'Ece');

    await guest.getByRole('button', { name: 'Mikrofonu aç' }).click();
    await expect(guest.getByRole('button', { name: 'Mikrofonu kapat', exact: true })).toBeVisible();
    await guest.getByRole('button', { name: 'Katılımcılar' }).click();
    await expect(guest.getByRole('button', { name: /Odadan çıkar/ })).toHaveCount(0);

    await host.getByRole('button', { name: 'Katılımcılar' }).click();
    await expect(host.getByText('Deniz (Oda sahibi)')).toBeVisible();
    await host.getByRole('button', { name: 'Ece: Mikrofonu kapat' }).click();
    await expect(guest.getByRole('button', { name: 'Mikrofonu aç', exact: true })).toBeEnabled();
    await expect(host.getByRole('button', { name: 'Ece: Mikrofon kapalı' })).toBeDisabled();

    await host.getByRole('button', { name: 'Ece: Odadan çıkar' }).click();
    await host.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(guest.getByText('Bağlı · 2 kişi', { exact: true })).toBeVisible();
    await host.getByRole('button', { name: 'Ece: Odadan çıkar' }).click();
    await host.getByRole('button', { name: 'Katılımcıyı çıkar' }).click();
    await expect(guest.getByRole('heading', { name: 'Odadan çıkarıldın.' })).toBeVisible();
    await expect(host.getByText('Bağlı · 1 kişi', { exact: true })).toBeVisible();
  } finally {
    await guestContext.close();
    await hostContext.close();
  }
});

test('opening the invitation in a fresh tab keeps the host and guest separate', async ({ context, page: host }) => {
  await host.goto('/');
  await host.getByRole('button', { name: 'Oda oluştur' }).click();
  await expect(host).toHaveURL(/\/oda\/[A-Za-z0-9_-]{22}$/);
  await join(host, 'Deniz');

  const guest = await context.newPage();
  await guest.goto(host.url());
  await join(guest, 'Ece');
  await expect(host.getByText('Bağlı · 2 kişi', { exact: true })).toBeVisible();
  await guest.getByRole('button', { name: 'Katılımcılar' }).click();
  await expect(guest.getByRole('button', { name: /Odadan çıkar/ })).toHaveCount(0);
  await host.getByRole('button', { name: 'Katılımcılar' }).click();
  await host.getByRole('button', { name: 'Ece: Odadan çıkar' }).click();
  await host.getByRole('button', { name: 'Katılımcıyı çıkar' }).click();
  await expect(guest.getByRole('heading', { name: 'Odadan çıkarıldın.' })).toBeVisible();
  await expect(host.getByText('Bağlı · 1 kişi', { exact: true })).toBeVisible();
});
