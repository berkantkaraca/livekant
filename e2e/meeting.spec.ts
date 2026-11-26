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
    await expect(host.getByLabel('Görünen adın')).toHaveAttribute('placeholder', 'Örneğin Tutku');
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

    await host.evaluate(() => {
      const media = navigator.mediaDevices;
      const capture = media.getUserMedia.bind(media);
      const requests: MediaStreamConstraints[] = [];
      Object.assign(window, { captureRequests: requests });
      media.getUserMedia = (constraints) => {
        if (constraints) requests.push(constraints);
        return capture(constraints);
      };
      const display = media.getDisplayMedia.bind(media);
      const screenCaptures: MediaStream[] = [];
      Object.assign(window, { screenCaptures, cancelNextShare: false });
      media.getDisplayMedia = async (constraints) => {
        const state = window as Window & { cancelNextShare: boolean };
        if (state.cancelNextShare) {
          state.cancelNextShare = false;
          throw new DOMException('Share selection cancelled', 'NotAllowedError');
        }
        const stream = await display(constraints);
        screenCaptures.push(stream);
        return stream;
      };
    });
    await host.getByRole('button', { name: 'Yayın ayarları' }).click();
    const camera = host.getByLabel('Kamera kaynağı');
    const microphone = host.getByLabel('Mikrofon kaynağı');
    const cameraId = await camera.locator('option').nth(1).getAttribute('value');
    const microphoneId = await microphone.locator('option').nth(1).getAttribute('value');
    await camera.selectOption(cameraId!);
    await microphone.selectOption(microphoneId!);
    await expect(host.getByRole('button', { name: 'Kamerayı aç' })).toBeEnabled();
    await expect(host.getByRole('button', { name: 'Mikrofonu aç' })).toBeEnabled();
    expect(await host.evaluate(() => (window as Window & { captureRequests: MediaStreamConstraints[] }).captureRequests)).toEqual([]);

    await host.getByRole('button', { name: 'Kamerayı aç' }).click();
    await expectVideo(guest.locator('.person-tile video'));
    const ownVideo = host.locator('.person-tile video');
    const receivedVideo = guest.locator('.person-tile video');
    const mirror = host.getByRole('checkbox', { name: 'Kendi kamera önizlememi aynala' });
    await expect(mirror).toBeChecked();
    await expect(ownVideo).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
    await mirror.uncheck();
    await expect(ownVideo).toHaveCSS('transform', 'none');
    await expect(receivedVideo).toHaveCSS('transform', 'none');
    await mirror.check();
    await expect(ownVideo).toHaveCSS('transform', 'matrix(-1, 0, 0, 1, 0, 0)');
    await expect(receivedVideo).toHaveCSS('transform', 'none');
    await host.getByRole('button', { name: 'Mikrofonu aç' }).click();
    await expect.poll(() => guest.locator('audio').evaluateAll((elements) =>
      elements.some((audio) => (audio as HTMLAudioElement).currentTime > 0),
    )).toBe(true);
    expect(await host.evaluate(() => (window as Window & { captureRequests: MediaStreamConstraints[] }).captureRequests))
      .toEqual(expect.arrayContaining([
        expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: cameraId } }) }),
        expect.objectContaining({ audio: expect.objectContaining({ deviceId: { exact: microphoneId } }) }),
      ]));
    await camera.selectOption('default');
    await microphone.selectOption('default');
    await expect(camera).toHaveValue('default');
    await expect(microphone).toHaveValue('default');
    await expect(host.getByRole('button', { name: 'Kamerayı kapat' })).toBeEnabled();
    await expect(host.getByRole('button', { name: 'Mikrofonu kapat' })).toBeEnabled();
    await expectVideo(guest.locator('.person-tile video'));
    await host.getByRole('button', { name: 'Paneli kapat' }).click();

    await host.getByRole('button', { name: 'Ekranı paylaş', exact: true }).click();
    await expectVideo(guest.locator('.stage video'));
    await expect(guest.locator('audio')).toHaveCount(2);
    await host.getByRole('button', { name: 'Yayın ayarları' }).click();
    const beforeRefresh = await guest.locator('audio').evaluateAll((elements) =>
      elements.map((element) => ((element as HTMLAudioElement).srcObject as MediaStream).getAudioTracks()[0].id).sort());
    await host.evaluate(() => Object.assign(window, { cancelNextShare: true }));
    await host.getByRole('button', { name: 'Paylaşımı yenile' }).click();
    await expect(host.getByRole('alert')).toContainText('seçim iptal edildi');
    await expectVideo(guest.locator('.stage video'));
    expect(await guest.locator('audio').evaluateAll((elements) =>
      elements.map((element) => ((element as HTMLAudioElement).srcObject as MediaStream).getAudioTracks()[0].id).sort()))
      .toEqual(beforeRefresh);
    await host.getByRole('button', { name: 'Paylaşımı yenile' }).click();
    await expect(host.getByText('Ekran paylaşımı yenilendi.', { exact: true })).toBeVisible();
    await expectVideo(guest.locator('.stage video'));
    await expect(guest.locator('audio')).toHaveCount(2);
    await expect.poll(() => guest.locator('audio').evaluateAll((elements, previous) =>
      elements.map((element) => ((element as HTMLAudioElement).srcObject as MediaStream).getAudioTracks()[0].id)
        .filter((id) => previous.includes(id)).length, beforeRefresh)).toBe(1);
    expect(await host.evaluate(() => {
      const streams = (window as Window & { screenCaptures: MediaStream[] }).screenCaptures;
      return streams.length === 2 && streams[0].getTracks().every((track) => track.readyState === 'ended') &&
        streams[1].getTracks().every((track) => track.readyState === 'live');
    })).toBe(true);
    await expect(host.getByRole('button', { name: 'Mikrofonu kapat' })).toBeEnabled();
    await expect(host.getByRole('button', { name: 'Kamerayı kapat' })).toBeEnabled();
    await host.getByRole('button', { name: 'Paneli kapat' }).click();
    await guest.getByRole('button', { name: 'Yayın ayarları' }).click();
    await expect(guest.getByText('Çözünürlük', { exact: true })).toBeVisible();
    await expect(guest.getByText(/Alım · (VP9|H264|VP8)/)).toBeVisible();
    const stage = guest.locator('.stage');
    const cameras = guest.locator('.people-strip');
    const layout = guest.getByLabel('Görüşme yerleşimi');
    await layout.selectOption('split');
    expect((await stage.boundingBox())!.width).toBeGreaterThan((await cameras.boundingBox())!.width);
    await layout.selectOption('cameras');
    expect((await cameras.boundingBox())!.width).toBeGreaterThan((await stage.boundingBox())!.width);
    await expectVideo(stage.locator('video'));
    await guest.setViewportSize({ width: 375, height: 800 });
    expect(await guest.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    expect((await cameras.boundingBox())!.y).toBeLessThan((await stage.boundingBox())!.y);
    await guest.setViewportSize({ width: 1440, height: 900 });
    await layout.selectOption('content');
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
