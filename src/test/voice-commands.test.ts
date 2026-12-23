import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VoiceAssistant } from "@/components/VoiceAssistant";
import { pageGuidance, voiceCommand, VOICE_ADDRESS_EVENT, type VoiceAddressDetail } from "@/lib/voice-commands";

const { navigate, location } = vi.hoisted(() => ({ navigate: vi.fn(), location: { pathname: "/" } }));
vi.mock("@tanstack/react-router", () => ({ useLocation: () => location, useNavigate: () => navigate }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); location.pathname = "/"; navigate.mockClear(); });

describe("Türkçe sesli komut güvenliği", () => {
  it.each([
    ["ANA SAYFA", "/"], ["Yardım al!", "/talep"], ["GÖNÜLLÜ OL", "/gonullu"],
    ["Yolculuklarım", "/takip"], ["Giriş", "/auth"], ["İletişim", "/geri-bildirim"],
  ])("%s yalnızca doğru sayfayı açar", (text, route) => {
    expect(voiceCommand(text)).toEqual({ kind: "navigate", route });
  });
  it.each([
    ["Alınacak adres Örnek Sokak No:12", "from", "örnek sokak no:12"],
    ["Başlangıç adresi İstasyon Caddesi 4", "from", "istasyon caddesi 4"],
    ["Bırakılacak adres Örnek Hastanesi", "to", "örnek hastanesi"],
    ["Varış adresi Merkez Mahallesi", "to", "merkez mahallesi"],
  ])("%s doğru adres alanını doldurur", (text, field, value) => {
    expect(voiceCommand(text)).toEqual({ kind: "address", field, value });
  });
  it.each(["Alınacak adres", "Bırakılacak adres ab", `Varış adresi ${"a".repeat(151)}`])("geçersiz adresi forma yazmaz: %s", text => {
    expect(voiceCommand(text)).toEqual({ kind: "addressInvalid" });
  });
  it("sesi durdur komutu konuşmayı durdurur", () => {
    expect(voiceCommand("Sesi durdur")).toEqual({ kind: "stop" });
  });
  it("sayfa okuma ve komut yardımı farklıdır", () => {
    expect(voiceCommand("Sayfayı oku")).toEqual({ kind: "read" });
    expect(voiceCommand("Yardım")).toEqual({ kind: "help" });
  });
  it.each(["Talebi gönder", "Yolculuğu onayla", "112 ara", "Yardım al ve iptal et", "Yönetici"])("%s hassas işlem çalıştırmaz", text => {
    expect(voiceCommand(text)).toEqual({ kind: "unknown" });
  });
  it("hesap sayfasında şifre okunmaz", () => {
    expect(pageGuidance("/auth")).toContain("Şifreniz seslendirilmez");
  });
});

describe("Sesli adres yazma", () => {
  const recognitionWith = (transcript: string) => class {
    static available = vi.fn().mockResolvedValue("available");
    processLocally = false;
    onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null = null;
    onerror = null;
    onend = null;
    start() { queueMicrotask(() => this.onresult?.({ results: [[{ transcript }]] })); }
    abort() {}
  };

  it("adresi talep formuna iletir fakat açık adresi genel duyuruya yazmaz", async () => {
    location.pathname = "/talep";
    const received: VoiceAddressDetail[] = [];
    const receive = (event: Event) => received.push((event as CustomEvent<VoiceAddressDetail>).detail);
    window.addEventListener(VOICE_ADDRESS_EVENT, receive);
    vi.stubGlobal("SpeechRecognition", recognitionWith("Alınacak adres Örnek Sokak No 12"));
    try {
      render(createElement(VoiceAssistant));
      fireEvent.click(screen.getByRole("button", { name: "Sesli komut (mikrofon izni)" }));
      await waitFor(() => expect(received).toEqual([{ field: "from", value: "örnek sokak no 12" }]));
      expect(screen.getByRole("status").textContent).toContain("Alınacak adres alanı yazıldı");
      expect(screen.getByRole("status").textContent).not.toContain("örnek sokak");
    } finally { window.removeEventListener(VOICE_ADDRESS_EVENT, receive); }
  });

  it("başka sayfada adres olayı göndermez", async () => {
    const receive = vi.fn();
    window.addEventListener(VOICE_ADDRESS_EVENT, receive);
    vi.stubGlobal("SpeechRecognition", recognitionWith("Bırakılacak adres Örnek Hastanesi"));
    try {
      render(createElement(VoiceAssistant));
      fireEvent.click(screen.getByRole("button", { name: "Sesli komut (mikrofon izni)" }));
      await waitFor(() => expect(screen.getByRole("status").textContent).toContain("önce yardım al sayfasını açın"));
      expect(receive).not.toHaveBeenCalled();
    } finally { window.removeEventListener(VOICE_ADDRESS_EVENT, receive); }
  });
});

describe("Mikrofon gizliliği", () => {
  it("desteksiz tarayıcıda mikrofon açmaz", async () => {
    vi.stubGlobal("SpeechRecognition", undefined);
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    render(createElement(VoiceAssistant));
    fireEvent.click(screen.getByRole("button", { name: "Sesli komut (mikrofon izni)" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Mikrofon açılmadı"));
  });
  it("Türkçe dil paketi yokken tanımayı başlatmaz", async () => {
    const start = vi.fn();
    class Recognition {
      static available = vi.fn().mockResolvedValue("unavailable");
      start = start;
    }
    vi.stubGlobal("SpeechRecognition", Recognition);
    render(createElement(VoiceAssistant));
    fireEvent.click(screen.getByRole("button", { name: "Sesli komut (mikrofon izni)" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Türkçe dil paketi hazır değil"));
    expect(start).not.toHaveBeenCalled();
    expect(Recognition.available).toHaveBeenCalledWith({ langs: ["tr-TR"], processLocally: true });
  });
  it("mikrofon kendiliğinden açılmaz ve sadece cihaz içi çalışır", async () => {
    const modes: boolean[] = [];
    class Recognition {
      static available = vi.fn().mockResolvedValue("available");
      processLocally = false;
      start() { modes.push(this.processLocally); }
      abort() {}
    }
    vi.stubGlobal("SpeechRecognition", Recognition);
    render(createElement(VoiceAssistant));
    expect(modes).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Sesli komut (mikrofon izni)" }));
    await screen.findByRole("button", { name: "Dinlemeyi durdur" });
    expect(modes).toEqual([true]);
    fireEvent.click(screen.getByRole("button", { name: "Dinlemeyi durdur" }));
    expect(screen.getByRole("status").textContent).toContain("mikrofon durduruldu");
  });
});