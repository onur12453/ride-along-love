import { Button } from "@/components/ui/button";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Accessibility } from "lucide-react";
import { PageHeader, FreeBadge, RoleGate } from "@/components/Layout";
import { supabase } from "@/integrations/supabase/client";
import { DISTRICTS, HELP_TYPES, refreshAccount, safeError } from "@/lib/store";
import { VOICE_ADDRESS_EVENT, type VoiceAddressDetail } from "@/lib/voice-commands";

export const Route = createFileRoute("/talep")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Ücretsiz Ulaşım Talebi — Engelsiz Yol" },
      { name: "description", content: "Erişilebilir ve ücretsiz yolculuk için talep oluşturun." },
      { property: "og:title", content: "Ücretsiz Ulaşım Talebi — Engelsiz Yol" },
      { property: "og:description", content: "Gönüllü sürücüyle ücretsiz yolculuk talebi oluşturun." },
    ],
  }),
  component: Talep,
});

const schema = z.object({
  from: z.string().trim().min(3, "Alınacak adresi yazın").max(150),
  fromDistrict: z.string().min(1),
  to: z.string().trim().min(3, "Bırakılacak adresi yazın").max(150),
  toDistrict: z.string().min(1),
  date: z.string().min(1, "Tarih seçin"),
  time: z.string().min(1, "Saat seçin"),
  special: z.string().max(200),
  note: z.string().max(500),
});

function YesNo({ label, value, onChange, name }: { label: string; value: boolean; onChange: (v: boolean) => void; name: string }) {
  return (
    <fieldset>
      <legend className="font-bold text-lg mb-2">{label}</legend>
      <div className="flex gap-3">
        {[true, false].map((v) => (
          <label key={String(v)} className={`btn flex-1 border-2 cursor-pointer ${value === v ? "btn-primary border-primary" : "bg-card"}`}>
            <input type="radio" name={name} className="sr-only" checked={value === v} onChange={() => onChange(v)} />
            {v ? "Evet" : "Hayır"}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Talep() {
  const nav = useNavigate();
  const [f, setF] = useState({ from: "", fromDistrict: DISTRICTS[0], to: "", toDistrict: DISTRICTS[1], date: "", time: "", special: "", note: "" });
  const [wheelchair, setW] = useState(false);
  const [companion, setC] = useState(false);
  const [busy, setBusy] = useState(false);
  const [helpType, setHelpType] = useState("toplu_tasima");
  const [city, setCity] = useState("İstanbul");
  const [err, setErr] = useState<Record<string, string>>({});
  const up = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    const writeAddress = (event: Event) => {
      const detail = (event as CustomEvent<VoiceAddressDetail>).detail;
      if (!detail || (detail.field !== "from" && detail.field !== "to") || typeof detail.value !== "string" || detail.value.length < 3 || detail.value.length > 150) return;
      setF(current => detail.field === "from" ? { ...current, from: detail.value } : { ...current, to: detail.value });
      setErr(current => ({ ...current, [detail.field]: "" }));
      requestAnimationFrame(() => document.getElementById(detail.field)?.focus({ preventScroll: true }));
    };
    window.addEventListener(VOICE_ADDRESS_EVENT, writeAddress);
    return () => window.removeEventListener(VOICE_ADDRESS_EVENT, writeAddress);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = schema.safeParse(f);
    if (!r.success) {
      const m: Record<string, string> = {};
      r.error.issues.forEach((i) => (m[String(i.path[0])] = i.message));
      setErr(m);
      toast.error("Lütfen eksik alanları doldurun.");
      return;
    }
    setErr({});
    setBusy(true);
    const result = await supabase.rpc("create_help_request", {
      p_help_type: helpType, p_from_city: city, p_from_district: r.data.fromDistrict,
      p_from_address: r.data.from, p_to_city: city, p_to_district: r.data.toDistrict,
      p_to_address: r.data.to, p_ride_date: r.data.date, p_ride_time: r.data.time,
      p_wheelchair: wheelchair, p_special_needs: r.data.special, p_companion: companion, p_note: r.data.note,
    });
    setBusy(false);
    if (result.error || !result.data) { toast.error(safeError(result.error)); return; }
    await refreshAccount();
    toast.success("Talebiniz kaydedildi.");
    nav({ to: "/takip", search: { id: result.data } });
  };

  const Err = ({ k }: { k: string }) => (err[k] ? <p id={`${k}-error`} role="alert" className="text-destructive font-semibold mt-1">{err[k]}</p> : null);

  return (
    <>
      <PageHeader title="Ücretsiz Ulaşım İste" subtitle="Bilgilerinizi doldurun, size uygun bir gönüllü sürücü bulalım." icon={<Accessibility className="size-10" aria-hidden />} />
      <div className="mx-auto max-w-3xl px-4 py-10 grid gap-6">
        <FreeBadge text="Bu hizmet tamamen ÜCRETSİZDİR. Hiçbir gönüllü sizden ücret talep edemez." />
        <RoleGate need="yolcu"><form onSubmit={submit} noValidate className="card p-6 md:p-8 grid gap-6" aria-label="Ulaşım talep formu">
          <label className="grid gap-1">Yardım türü<select className="field" value={helpType} onChange={e=>setHelpType(e.target.value)}>{Object.entries(HELP_TYPES).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></label>
          <label className="grid gap-1">İl<input className="field" value={city} onChange={e=>setCity(e.target.value)} required maxLength={80}/></label>
          <p id="voice-address-help" className="text-sm text-muted-foreground">Sesle yazmak için Alt+M’ye basıp “Alınacak adres…” veya “Bırakılacak adres…” deyin. Yazılan adresi göndermeden önce kontrol edin.</p>
          <div className="grid md:grid-cols-[2fr_1fr] gap-4">
            <div><label htmlFor="from" className="font-bold text-lg">Nereden alınacak?</label><input id="from" className="field mt-1" value={f.from} onChange={up("from")} placeholder="Örn: Örnek Sokak No:1" aria-invalid={!!err["from"]} aria-describedby={`voice-address-help${err["from"] ? " from-error" : ""}`} /><Err k="from" /></div>
            <div><label htmlFor="fd" className="font-bold text-lg">İlçe</label><select id="fd" className="field mt-1" value={f.fromDistrict} onChange={up("fromDistrict")}>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></div>
          </div>
          <div className="grid md:grid-cols-[2fr_1fr] gap-4">
            <div><label htmlFor="to" className="font-bold text-lg">Nereye bırakılacak?</label><input id="to" className="field mt-1" value={f.to} onChange={up("to")} placeholder="Örn: Örnek Hastanesi" aria-invalid={!!err["to"]} aria-describedby={`voice-address-help${err["to"] ? " to-error" : ""}`} /><Err k="to" /></div>
            <div><label htmlFor="td" className="font-bold text-lg">İlçe</label><select id="td" className="field mt-1" value={f.toDistrict} onChange={up("toDistrict")}>{DISTRICTS.map((d) => <option key={d}>{d}</option>)}</select></div>
          </div>
          <p className="text-muted-foreground -mt-3">🔒 Açık adresiniz herkese gösterilmez; yalnızca karşılıklı onaydan sonra eşleşen gönüllüyle paylaşılır.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label htmlFor="date" className="font-bold text-lg">Yolculuk tarihi</label><input id="date" type="date" className="field mt-1" value={f.date} onChange={up("date")} /><Err k="date" /></div>
            <div><label htmlFor="time" className="font-bold text-lg">Saat</label><input id="time" type="time" className="field mt-1" value={f.time} onChange={up("time")} /><Err k="time" /></div>
          </div>
          <YesNo name="wc" label="Tekerlekli sandalye erişimi gerekiyor mu?" value={wheelchair} onChange={setW} />
          <div><label htmlFor="sp" className="font-bold text-lg">Araçta özel bir erişilebilirlik ihtiyacı var mı?</label><input id="sp" className="field mt-1" value={f.special} onChange={up("special")} placeholder="Örn: Rampa, rehber köpek, alçak basamak" /></div>
          <YesNo name="cp" label="Refakatçi ile seyahat edilecek mi?" value={companion} onChange={setC} />
          <div><label htmlFor="note" className="font-bold text-lg">Ek açıklama <span className="font-normal text-muted-foreground">(isteğe bağlı)</span></label><textarea id="note" rows={3} className="field mt-1" value={f.note} onChange={up("note")} maxLength={500} /></div>
          <Button variant="legacy" size="legacy" type="submit" disabled={busy} className="btn btn-primary text-xl !py-5">Ulaşım Talebi Oluştur</Button>
        </form></RoleGate>
      </div>
    </>
  );
}
