import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VoiceAssistant } from "@/components/VoiceAssistant";
import { pageGuidance, voiceCommand } from "@/lib/voice-commands";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useLocation: () => ({ pathname: "/" }), useNavigate: () => navigate }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Türkçe sesli komut güvenliği", () => {
  it.each([
    ["ANA SAYFA", "/"], ["Yardım al!", "/talep"], ["GÖNÜLLÜ OL", "/gonullu"],
    ["Yolculuklarım", "/takip"], ["Giriş", "/auth"], ["İletişim", "/geri-bildirim"],
  ])("%s yalnızca doğru sayfayı açar", (text, route) => {
    expect(voiceCommand(text)).toEqual({ kind: "navigate", route });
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