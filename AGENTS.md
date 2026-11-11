# Livekant

Livekant, tarayıcıdan ekran, kamera, mikrofon ve sohbet paylaşımı için geçici görüşme odaları sunar. Misafirler davet bağlantısı ve görünen adla katılır. Görüşmeler kaydedilmez ve sohbet geçmişi kalıcı olarak saklanmaz.

## Kod haritası

- `src/Home.tsx` oda oluşturma ve katılma ekranı. `src/Call.tsx` görüşme, katılımcılar ve sohbet. `src/media.ts` ekran yayını profilleri ve bağlantı istatistikleri.
- `server/app.js` Express oda API’si ve LiveKit katılım tokenları. `server/owner.js` oda sahibi yetkisini doğrular. `server/config.js` ortam yapılandırmasını okur. `shared/invite.js` davet kodunu istemci ve sunucuda ortak doğrular.
- Medya trafiğini LiveKit SFU taşır. React ve Vite arayüzü, üretimde Express üzerinden sunulur. Uygulama ayrı bir veritabanı kullanmaz.
- Oda sahibi anahtarı oluşturulan sekmede `sessionStorage` içinde tutulur. Aynı sekme yenilenince sahiplik korunur. Davet bağlantısıyla açılan yeni sekme misafir olarak katılır. Mikrofon kapatma ve katılımcı çıkarma yetkisi API’de doğrulanır. `server/owner.js` eski odaların sahiplik yöntemini de destekler.

## Yerel geliştirme ve doğrulama

- Node.js 24 ve Docker Compose kullan. İlk kurulumda `npm ci` çalıştır. Yerel LiveKit için `docker compose -f compose.dev.yml up -d` çalıştır.
- Arayüzü geliştirirken ayrı terminallerde `npm run api` ve `npm run dev` çalıştır. Vite `http://127.0.0.1:5173` adresini sunar. Üretim derlemesini yerelde görmek için `npm run build` ve `npm start` kullan. Express varsayılan olarak `http://127.0.0.1:3000` adresini sunar.
- `npm run build` TypeScript ve üretim derlemesini, `npm test` oda API’sini denetler. Medya, davet, sohbet veya moderasyon değişikliklerinde yerel LiveKit ile `npm run test:e2e` çalıştır. Playwright ve Edge seçenekleri `README.md` dosyasında.

## Canlı ortam

- Depo [berkantkaraca/livekant](https://github.com/berkantkaraca/livekant). Uygulama [livekant.berkantkaraca.com](https://livekant.berkantkaraca.com), WebSocket sinyalleşmesi `wss://rtc-livekant.berkantkaraca.com`.
- Canlı ortam Coolify’daki **Livekant** projesinde `compose.coolify.yml` ile çalışır. `compose.prod.yml` bağımsız Caddy kurulumu, `compose.dev.yml` yerel LiveKit içindir. Alan adı, ortam değişkeni ve port eşlemeleri `README.md` dosyasında.
- Yapılandırma örnekleri `.env.example` ve `.env.production.example` dosyalarında. Üretim anahtarları Coolify ortam değişkenlerinde tutulur. Anahtarları ve tokenları Git’e veya görev açıklamalarına ekleme.

## Plane görevleri

Bir Plane görev kodu veya bağlantısı verildiğinde ve Plane aracı kullanılabiliyorsa, değişiklikten önce görevin açıklamasını ve kabul ölçütlerini oku. Göreve uygulanan değişikliği, doğrulama sonucunu ve varsa commit bağlantısını yaz. Çalıştırma veya yayın yöntemi değiştiğinde ilgili depo dokümanını aynı değişiklikte güncelle.
