import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { pageGuidance, voiceCommand, VOICE_ADDRESS_EVENT, VOICE_HELP } from "@/lib/voice-commands";

interface LocalRecognition {
  processLocally: boolean;
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
interface RecognitionConstructor {
  new(): LocalRecognition;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
}

// Only on-device recognition is allowed. Never silently fall back to a remote service.
export function VoiceAssistant() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [enabled, setEnabled] = useState(true);
  const [listening, setListening] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("Sesli rehber ilk dokunuş veya tuşla başlar. Alt+S: sesi aç/kapat. Alt+M: sesli komut. Alt+R: sayfa rehberi.");
  const activated = useRef(false);
  const recognition = useRef<LocalRecognition | null>(null);
  const mounted = useRef(true);
  const requestVersion = useRef(0);
  const lastPath = useRef(pathname);

  const stop = useCallback(() => {
    requestVersion.current += 1;
    if (recognition.current) {
      recognition.current.onend = null;
      recognition.current.onresult = null;
      recognition.current.onerror = null;
    }
    recognition.current?.abort();
    recognition.current = null;
    setListening(false);
    setMessage("Ses ve mikrofon durduruldu.");
    window.speechSynthesis?.cancel();
  }, []);

  const speak = useCallback((text: string) => {
    setMessage(text);
    if (!enabled || !activated.current || !window.speechSynthesis || recognition.current) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "tr-TR";
    const voice = window.speechSynthesis.getVoices().find(v => v.lang.toLowerCase().startsWith("tr") && v.localService);
    if (!voice) {
      setMessage(`${text} Cihazınızda yerel Türkçe ses bulunamadı; ekran okuyucunuzu kullanabilirsiniz.`);
      return;
    }
    utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
  }, [enabled]);

  const toggle = useCallback(() => {
    activated.current = true;
    stop();
    setEnabled(value => !value);
    setMessage(enabled ? "Sesli rehber kapalı. Ekran okuyucunuzu kullanabilirsiniz." : "Sesli rehber açık. Alt+R ile sayfa rehberini dinleyebilirsiniz.");
  }, [enabled, stop]);

  const listen = useCallback(async () => {
    activated.current = true;
    if (recognition.current) { stop(); return; }
    stop();
    const browser = window as typeof window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
    const Constructor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Constructor?.available) {
      setMessage("Bu tarayıcı cihaz içi Türkçe sesli komutları desteklemiyor. Mikrofon açılmadı; menü veya ekran okuyucunuzu kullanın.");
      return;
    }
    setChecking(true);
    const version = requestVersion.current;
    try {
      const availability = await Constructor.available({ langs: ["tr-TR"], processLocally: true });
      if (!mounted.current || requestVersion.current !== version) return;
      if (availability !== "available") {
        setMessage("Cihaz içi Türkçe dil paketi hazır değil. Mikrofon açılmadı. Tarayıcınızın dil desteğini kontrol edin.");
        return;
      }
      const instance = new Constructor();
      if (!("processLocally" in instance)) {
        setMessage("Güvenli cihaz içi tanıma desteklenmiyor; mikrofon açılmadı.");
        return;
      }
      instance.processLocally = true;
      instance.lang = "tr-TR";
      instance.continuous = false;
      instance.interimResults = false;
      instance.onresult = event => {
        const command = voiceCommand(event.results[0]?.[0]?.transcript ?? "");
        instance.abort();
        recognition.current = null;
        setListening(false);
        if (command.kind === "navigate") { void navigate({ to: command.route }); }
        else if (command.kind === "stop") { stop(); setEnabled(false); setMessage("Sesli rehber kapalı."); }
        else if (command.kind === "help") speak(VOICE_HELP);
        else if (command.kind === "read") speak(pageGuidance(pathname));
        else if (command.kind === "addressInvalid") speak("Adres en az 3, en fazla 150 karakter olmalı. Adresi yeniden söyleyin.");
        else if (command.kind === "address") {
          if (pathname !== "/talep") speak("Adres yazmak için önce yardım al sayfasını açın.");
          else {
            window.dispatchEvent(new CustomEvent(VOICE_ADDRESS_EVENT, { detail: { field: command.field, value: command.value } }));
            speak(command.field === "from" ? "Alınacak adres alanı yazıldı. Adresi kontrol edip düzeltebilirsiniz." : "Bırakılacak adres alanı yazıldı. Adresi kontrol edip düzeltebilirsiniz.");
          }
        }
        else speak("Komut anlaşılamadı. Ana sayfa, yardım al veya yardım diyebilirsiniz.");
      };
      instance.onerror = () => { recognition.current = null; setListening(false); setMessage("Sesli komut alınamadı. Mikrofon iznini ve cihaz içi Türkçe desteğini kontrol edin."); };
      instance.onend = () => {
        if (recognition.current !== instance) return;
        recognition.current = null;
        setListening(false);
        setMessage("Dinleme sona erdi. Yeni komut için sesli komutu yeniden açabilirsiniz.");
      };
      recognition.current = instance;
      instance.start();
      setListening(true);
      setMessage("Dinleniyor. Bir komut söyleyin. Alt+M veya Dinlemeyi durdur ile mikrofonu kapatın.");
    } catch {
      stop();
      if (mounted.current) setMessage("Cihaz içi ses tanıma başlatılamadı. Menü ve ekran okuyucu kullanılabilir.");
    } finally { if (mounted.current) setChecking(false); }
  }, [navigate, pathname, speak, stop]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; recognition.current?.abort(); window.speechSynthesis?.cancel(); };
  }, []);

  useEffect(() => {
    const activate = (event: Event) => {
      if (activated.current || (event.target instanceof Element && event.target.closest("[data-voice-controls]"))) return;
      activated.current = true;
      speak(`${pageGuidance(pathname)} Sesli rehberi Alt+S ile kapatabilirsiniz. Sesli komut için Alt+M kullanın; mikrofon kendiliğinden açılmaz.`);
    };
    document.addEventListener("pointerdown", activate);
    document.addEventListener("keydown", activate);
    return () => { document.removeEventListener("pointerdown", activate); document.removeEventListener("keydown", activate); };
  }, [pathname, speak]);

  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    stop();
    speak(pageGuidance(pathname));
    const frame = requestAnimationFrame(() => {
      if (activated.current) document.getElementById("icerik")?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, speak, stop]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      if (!["s", "m", "r"].includes(key)) return;
      event.preventDefault();
      activated.current = true;
      if (key === "s") toggle();
      else if (key === "m" && !checking) void listen();
      else if (key === "r") speak(pageGuidance(pathname));
    };
    document.addEventListener("keydown", keyboard);
    const visibility = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", visibility);
    return () => { document.removeEventListener("keydown", keyboard); document.removeEventListener("visibilitychange", visibility); };
  }, [checking, listen, speak, stop, toggle]);

  return <section data-voice-controls aria-label="Sesli erişilebilirlik" className="border-b bg-card">
    <div className="max-w-7xl mx-auto px-5 py-3 text-sm">
      <div className="flex flex-wrap gap-2 items-center">
        <Button variant="outline" type="button" aria-pressed={enabled} aria-keyshortcuts="Alt+S" onClick={toggle}>{enabled ? "Sesli rehberi kapat" : "Sesli rehberi aç"}</Button>
        <Button variant="outline" type="button" aria-pressed={listening} aria-keyshortcuts="Alt+M" disabled={checking} onClick={() => void listen()}>{checking ? "Dil desteği kontrol ediliyor" : listening ? "Dinlemeyi durdur" : "Sesli komut (mikrofon izni)"}</Button>
        <Button variant="outline" type="button" aria-keyshortcuts="Alt+R" onClick={() => { activated.current = true; speak(pageGuidance(pathname)); }}>Sayfa rehberini oku</Button>
        <Button variant="outline" type="button" onClick={() => { activated.current = true; speak(VOICE_HELP); }}>Sesli komut yardımı</Button>
      </div>
      <p className="mt-2" role="status" aria-live={enabled ? "off" : "polite"} aria-atomic="true">{message}</p>
      <p className="mt-1 text-xs text-muted-foreground">VoiceOver, TalkBack veya NVDA kullanıyorsanız çift konuşmayı önlemek için sesli rehberi kapatın. Mikrofon yalnızca seçiminiz ve izninizle, cihaz içi Türkçe desteği varsa açılır. Ses kaydedilmez; harici ses hizmeti kullanılmaz.</p>
    </div>
  </section>;
}