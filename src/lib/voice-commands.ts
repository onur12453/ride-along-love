export const VOICE_ROUTES = {
  "ana sayfa": "/", "yardım iste": "/talep", "yardım al": "/talep",
  "gönüllü ol": "/gonullu", "yolculuklarım": "/takip", "takip": "/takip",
  "giriş": "/auth", "hesabım": "/auth", "iletişim": "/geri-bildirim",
  "sık sorulan sorular": "/sss", "nasıl çalışır": "/nasil-calisir",
} as const;

export const VOICE_ADDRESS_EVENT = "engelsiz-yol:voice-address";
export interface VoiceAddressDetail { field: "from" | "to"; value: string }

export const VOICE_HELP = "Ana sayfa, yardım al, gönüllü ol, yolculuklarım, giriş, iletişim diyebilirsiniz. Yardım talebi sayfasında alınacak adres veya bırakılacak adres diyerek adresi söyleyebilirsiniz. Sayfayı oku, yardım ve sesi durdur komutları da kullanılabilir. Talep gönderme ve onay işlemleri sesle yapılmaz.";

export function voiceCommand(text: string) {
  const spoken = text.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
  const address = spoken.match(/^(alınacak adres|başlangıç adresi|bırakılacak adres|varış adresi|gideceğim adres)(?:\s+(.*))?$/);
  if (address) {
    const value = address[2]?.trim() ?? "";
    if (value.length < 3 || value.length > 150) return { kind: "addressInvalid" } as const;
    const field = address[1] === "alınacak adres" || address[1] === "başlangıç adresi" ? "from" : "to";
    return { kind: "address", field, value } as const;
  }
  const normalized = spoken.replace(/[.,!?]/g, "");
  if (normalized === "sesi durdur" || normalized === "sessiz") return { kind: "stop" } as const;
  if (normalized === "yardım") return { kind: "help" } as const;
  if (normalized === "sayfayı oku") return { kind: "read" } as const;
  const route = VOICE_ROUTES[normalized as keyof typeof VOICE_ROUTES];
  return route ? { kind: "navigate", route } as const : { kind: "unknown" } as const;
}

export function pageGuidance(path: string) {
  switch (path) {
    case "/": return "Engelsiz Yol’a hoş geldiniz. Yardım almak veya gönüllü olmak için menüyü kullanabilirsiniz.";
    case "/talep": return "Yardım talebi sayfası. Giriş yaptıktan sonra yardım türü, adres ve tarih alanlarını doldurun. Alt+M ile alınacak adres veya bırakılacak adres komutunu söyleyebilirsiniz. Bilgileri kontrol ederek gönderin.";
    case "/takip": return "Yolculuklarım sayfası. Giriş yaptıktan sonra taleplerinizi ve yolculuk durumunu inceleyebilirsiniz.";
    case "/gonullu": return "Gönüllü sayfası. Gönüllü hesabınızla giriş yaparak uygunluk ve doğrulama durumunu inceleyebilirsiniz.";
    case "/auth": return "Hesap sayfası. Giriş yapabilir veya kayıt olabilirsiniz. Şifreniz seslendirilmez.";
    case "/reset-password": return "Şifre yenileme sayfası. E-postanızdaki güvenli bağlantıyla yeni şifre belirleyin.";
    case "/yonetici": return "Yönetici sayfası. Yalnızca yetkili hesaplar erişebilir.";
    case "/sss": return "Sık sorulan sorular. Soruyu seçerek cevabını açabilirsiniz.";
    case "/nasil-calisir": return "Nasıl çalışır sayfası. Yardım ve gönüllülük adımları açıklanıyor.";
    case "/geri-bildirim": return "İletişim sayfası. Giriş yaparak konu ve mesaj alanlarını doldurabilirsiniz.";
    default: return "Sayfa açıldı. İçeriğe atla bağlantısıyla ana içeriğe geçebilirsiniz.";
  }
}