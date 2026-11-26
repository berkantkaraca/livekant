# Livekant

Tarayıcıdan ekran, kamera ve mikrofon paylaşımı. Odayı aç, davet bağlantısını kopyala ve misafirlerin görünen adlarıyla katılmasını sağla. Aynı odada birden fazla ekran paylaşılabilir. Bir ekranı seçip tam ekran izleyebilir veya görüşme sırasında mesaj gönderebilirsin.

Odayı açtığın sekmede **Katılımcılar** panelinden misafirlerin mikrofonunu kapatabilir ve onay vererek oturumlarını sonlandırabilirsin. Sekmeyi yenilediğinde oda sahibi yetkin korunur. Davet bağlantısını yeni bir sekmede açan kişi misafir olarak katılır. Mikrofonu kapatılan misafir kendi mikrofonunu yeniden açabilir. Odadan çıkarılan misafir geçerli davet bağlantısıyla yeniden katılabilir.

**Yayın ayarları** panelinden mikrofon ve kamera kaynağını değiştirebilirsin. Tarayıcı cihazları gizliyorsa **Mikrofonları göster** veya **Kameraları göster** düğmesiyle izin isteyebilirsin. **Görüşme yerleşimi** ayarı paylaşılan ekranı ya da kameraları öne çıkarır veya ikisini yan yana gösterir. Yerleşim seçimin yalnızca kendi ekranını etkiler.

Kulaklık veya ses çıkışı değişiminden sonra paylaşılan ses kesilirse **Yayın ayarları → Ekran paylaşımı → Paylaşımı yenile** düğmesini kullan. Tarayıcının seçicisinde kaynağı yeniden seç ve ses paylaşımını işaretle. Seçimi iptal edersen mevcut yayın sürer.

## Yerelde çalıştır

Node.js 24, npm ve Docker Compose gerekir. Proje klasöründe:

```sh
docker compose -f compose.dev.yml up -d
npm ci
npm run build
npm start
```

[http://127.0.0.1:3000](http://127.0.0.1:3000) adresini aç. İkinci katılımcıyı denemek için davet bağlantısını ayrı bir tarayıcı profiline veya gizli pencereye yapıştır. Yerel medya sunucusu yalnızca bu makineden erişilebilecek şekilde bağlanır.

Arayüzü değiştirirken bir terminalde `npm run api`, diğerinde `npm run dev` çalıştır. Vite varsayılan olarak [http://127.0.0.1:5173](http://127.0.0.1:5173) adresini sunar. Yerel geliştirme için varsayılan değerleri [.env.example](.env.example) dosyasında görebilirsin.

## Kendi sunucuna kur

Örnek kurulum, Linux üzerinde Docker Engine ve Docker Compose 2.23.1 veya üzerini kullanır. Caddy, uygulama, sinyalleşme ve TURN/TLS trafiğini üç ayrı alan adıyla aynı HTTPS portunda karşılar.

1. Uygulama, LiveKit ve TURN için üç DNS A kaydını sunucunun genel IPv4 adresine yönlendir. HTTP tabanlı bir CDN vekili kullanıyorsan bu kayıtları yalnızca DNS modunda tut. Caddy'nin 80 ve 443 numaralı TCP portlarına erişebilmesi gerekir.
2. `cp .env.production.example .env.production` komutuyla dosyayı oluştur. Alan adlarını doldur. `openssl rand -hex 12` ile API anahtarı, `openssl rand -hex 32` ile API sırrı üret ve karşılık gelen alanlara yaz. `chmod 600 .env.production` ile dosya izinlerini sınırla.
3. Sunucu ve sağlayıcı güvenlik duvarlarında aşağıdaki gelen bağlantılara izin ver.

   | Port | Kullanım |
   | --- | --- |
   | 80/TCP | HTTP yönlendirmesi ve sertifika doğrulaması |
   | 443/TCP | HTTPS, WebSocket ve TURN/TLS |
   | 7881/TCP | WebRTC için TCP yedeği |
   | 7882/UDP | Doğrudan WebRTC medya trafiği |
   | 3478/UDP | TURN/UDP |

   7880, 5349, 13000 ve 17880 numaralı TCP portlarını dışarıya kapalı tut. Üretim Compose yapılandırması Linux ana makine ağını kullanır.
4. Uygulamayı başlat.

   ```sh
   docker compose --env-file .env.production -f compose.prod.yml up -d --build
   docker compose --env-file .env.production -f compose.prod.yml ps
   ```

5. `https://` ile başlayan uygulama alan adını aç. İki farklı ağdaki cihazla oda, ekran, mikrofon ve sohbeti doğrula. TURN/TLS yedeğini ayrıca UDP'nin kapalı olduğu bir ağdan dene. Sorun olursa `docker compose --env-file .env.production -f compose.prod.yml logs --tail 100` ile servis günlüklerine bak.

Bir davet bağlantısını bilen herkes odaya katılabilir. Varsayılan sınır 12 katılımcıdır. Oda açıldıktan sonra 10 dakika içinde kimse katılmazsa veya son katılımcının ayrılmasından sonra üç dakika geçerse oda kapanır. Katılım anahtarı sunucuda imzalanır ve ilk bağlantı için beş dakika geçerlidir. Görüşmeler kaydedilmez ve sohbet geçmişi kalıcı olarak saklanmaz.

### Coolify ile kurulum

Coolify’da Git deposunu Docker Compose uygulaması olarak ekle ve Compose dosyası olarak `/compose.coolify.yml` seç. HTTPS alan adlarını `app` için iç port `13000`, `livekit` için iç port `7880` olacak şekilde eşleştir. Bu dosya, Coolify’ın `https` girişini ve `letsencrypt` sertifika çözümleyicisini kullanan Traefik yapılandırmasına göre hazırlanmıştır.

Coolify’ın çalışma zamanı ortam değişkenlerinde `APP_DOMAIN`, `RTC_DOMAIN`, `TURN_DOMAIN`, `MEDIA_PUBLIC_IP`, `PROXY_NETWORK_CIDR`, `LIVEKIT_API_KEY` ve `LIVEKIT_API_SECRET` değerlerini gir. Alan adlarında protokol veya port kullanma. TURN alan adı doğrudan sunucunun genel IP adresine çözülmeli. `PROXY_NETWORK_CIDR` değerini Traefik’in LiveKit’e bağlandığı Docker ağının adres aralığına göre ayarla. Coolify’da etiket kaçışını kapat ve yukarıdaki üç medya portunun gelen trafiğine izin ver.

## Yayın kalitesi

| Ayar | Hedef |
| --- | --- |
| Metin ve sunum | 1080p, 15 fps ve 2,5 Mbps üst sınır. Yazı netliği için çözünürlüğe öncelik verir. |
| Video ve hareket | 1080p, 30 fps ve 5 Mbps üst sınır. Kare hızına öncelik verir. |
| Mikrofon | Mono Opus, yankı ve gürültü engelleme, Audio RED. |
| Ekran veya sekme sesi | Kaynak ses veriyorsa ayrı Opus kanalı. Stereo kaynakta stereo, 128 kbps üst sınır. |

Ekran yayını VP9 destekleyen yayıncılarda VP9 kullanır. H.264 uyumluluk yedeğidir. SFU, kodlanmış akışı izleyicilere dağıtır ve bağlantıya göre kalite katmanını seçer. Video çözünürlüğü, kare hızı ve bitrate hedefleri cihaz ile ağın izin verdiği ölçüde uygulanır. Bazı tarayıcılar ekran yayını açmayı veya ekran sesini yakalamayı desteklemez. Sekme sesi için desteklenen tarayıcıda sekmeyi seçip ses paylaşımı kutusunu işaretle.

Görüşmedeki **Yayın ayarları** paneli seçili ekranın codec'ini, gerçek çözünürlüğünü, kare hızını ve bitrate'ini gösterir. Alıcıda tarayıcının raporladığı paket kaybı ve donma sayısı da görünür. Örneğin 5 Mbps'lik bir ekranı 10 kişi en yüksek katmanda izlerse sunucu çıkışında video için yaklaşık 50 Mbps gerekir. Kamera, ses ve ağ ek yükü için ayrıca pay bırak.

## Test

```sh
npm run build
npm test
docker compose -f compose.dev.yml up -d
npx playwright install chromium
npm run test:e2e
```

Playwright iki ayrı tarayıcı oturumu ve sahte medya aygıtlarıyla gerçek yerel LiveKit sunucusunu kullanır. Testler davet bağlantısını, karşılıklı sohbeti, uzak kamera ve mikrofonu, eşzamanlı ekran yayınlarını, kalite göstergelerini ve mobil yerleşimi denetler. Windows'ta kurulu Edge ile çalıştırmak için PowerShell'de önce `$env:PLAYWRIGHT_CHANNEL = 'msedge'` ayarla.

Yerel LiveKit'i kapatmak için `docker compose -f compose.dev.yml down` çalıştır.
