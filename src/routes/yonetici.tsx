import { Button } from "@/components/ui/button";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";
import { PageHeader, RoleGate } from "@/components/Layout";
import { supabase } from "@/integrations/supabase/client";
import { useStore, refreshAccount, safeError, rideAction, STATUS_LABEL, type Volunteer, type Complaint } from "@/lib/store";

export const Route = createFileRoute("/yonetici")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Yönetici Paneli — Engelsiz Yol" },
      { name: "description", content: "Talepleri, gönüllü başvurularını ve şikâyetleri yönetin." },
      { property: "og:title", content: "Yönetici Paneli — Engelsiz Yol" },
      { property: "og:description", content: "Platform denetimi ve gönüllü doğrulama." },
    ],
  }),
  component: () => (
    <>
      <PageHeader title="Yönetici Paneli" subtitle="Talepleri, gönüllüleri ve şikâyetleri denetleyin." icon={<ShieldCheck className="size-10" aria-hidden />} />
      <RoleGate need="yonetici"><Admin /></RoleGate>
    </>
  ),
});

const TABS = ["Talepler", "Gönüllü başvuruları", "Şikâyetler", "Tamamlananlar"] as const;

function Admin() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Talepler");
  const requests = useStore((s) => s.requests);
  const volunteers = useStore((s) => s.volunteers);
  const complaints = useStore((s) => s.complaints);
  const updV = async (id:string, p:Partial<Volunteer>) => {
    if(!p.status)return;
    const {error}=await supabase.rpc("set_volunteer_status",{p_volunteer_id:id,p_status:p.status==="onayli"?"onaylandi":p.status});
    if(error){toast.error(safeError(error));return;}await refreshAccount();toast.success("Başvuru durumu kaydedildi.");
  };
  const updC = async (id:string,p:Partial<Complaint>) => {
    if(!p.status)return;
    const {error}=await supabase.rpc("set_complaint_status",{p_complaint_id:id,p_status:p.status});
    if(error){toast.error(safeError(error));return;}await refreshAccount();
  };
  const cancel = async (id:string) => {try{await rideAction("cancel_ride",id);toast.success("Talep iptal edildi.");}catch(e){toast.error(e instanceof Error?e.message:"İşlem tamamlanamadı.");}};
  const vName = (id?: string) => volunteers.find((v) => v.id === id)?.name ?? "—";

  const stats = [
    ["Toplam talep", requests.length],
    ["Açık talep", requests.filter((r) => r.status === "olusturuldu").length],
    ["Bekleyen başvuru", volunteers.filter((v) => v.status === "beklemede").length],
    ["Açık şikâyet", complaints.filter((c) => c.status !== "cozuldu").length],
  ] as const;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 grid gap-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map(([l, n]) => <div key={l} className="card p-5"><p className="text-3xl font-bold">{n}</p><p className="text-muted-foreground">{l}</p></div>)}
      </div>
      <div role="tablist" aria-label="Yönetici bölümleri" className="flex flex-wrap gap-2">
        {TABS.map((t) => <Button variant="legacy" size="legacy" key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`btn !min-h-10 !py-2 ${tab === t ? "btn-primary" : "btn-outline"}`}>{t}</Button>)}
      </div>

      <div role="tabpanel" className="card p-4 md:p-6 overflow-x-auto">
        {(tab === "Talepler" || tab === "Tamamlananlar") && (
          <table className="w-full text-left">
            <caption className="sr-only">{tab}</caption>
            <thead><tr className="border-b"><th className="p-2">No</th><th className="p-2">Yolcu</th><th className="p-2">Güzergâh (ilçe)</th><th className="p-2">Tarih</th><th className="p-2">Gönüllü</th><th className="p-2">Durum</th><th className="p-2">İşlem</th></tr></thead>
            <tbody>
              {requests.filter((r) => tab === "Talepler" || r.status === "tamamlandi").map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="p-2 font-bold">{r.id}</td><td className="p-2">{r.passenger}</td><td className="p-2">{r.fromDistrict} → {r.toDistrict}</td>
                  <td className="p-2">{r.date} {r.time}</td><td className="p-2">{vName(r.volunteerId)}</td><td className="p-2">{STATUS_LABEL[r.status]}</td>
                  <td className="p-2"><Button variant="legacy" size="legacy" className="text-destructive font-bold underline" onClick={() => cancel(r.id)} disabled={r.status === "tamamlandi" || r.status === "iptal_edildi"}>İptal et</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "Gönüllü başvuruları" && (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {volunteers.map((v) => (
              <article key={v.id} className="rounded-2xl border p-4 grid gap-2">
                <h3 className="font-bold text-lg">{v.name}</h3>
                <p>Durum: <b>{{ beklemede: "Beklemede", onayli: "Onaylı", reddedildi: "Reddedildi" }[v.status]}</b></p>
                <p className="text-sm text-muted-foreground">Bölgeler: {v.regions.join(", ") || "—"} · Araç: {v.wheelchairCar ? "Tekerlekli sandalye uyumlu" : "Standart"}</p>
                {([["idChecked", "Kimlik"], ["licenseChecked", "Ehliyet/ruhsat"], ["recordChecked", "Adli sicil"]] as const).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-primary" checked={v[k]} disabled />{l} doğrulandı</label>
                ))}
                <div className="flex gap-2 mt-2">
                  <Button variant="legacy" size="legacy" className="btn btn-accent flex-1 !min-h-10 !py-2" disabled={!(v.idChecked && v.trainingPassed)} onClick={() => updV(v.id, { status: "onayli" })}>Onayla</Button>
                  <Button variant="legacy" size="legacy" className="btn btn-danger flex-1 !min-h-10 !py-2" onClick={() => updV(v.id, { status: "reddedildi" })}>Reddet</Button>
                </div>
              </article>
            ))}
          </div>
        )}
        {tab === "Şikâyetler" && (
          <div className="grid gap-3">
            {complaints.length === 0 && <p>Kayıt yok.</p>}
            {complaints.map((c) => (
              <article key={c.id} className="rounded-2xl border p-4 flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex-1">
                  <p className="font-bold">{c.type === "sikayet" ? "Şikâyet" : "Geri bildirim"}: {c.subject} <span className="text-sm text-muted-foreground">({c.date})</span></p>
                  <p>{c.message}</p>
                </div>
                <label className="sr-only" htmlFor={`st-${c.id}`}>Durum</label>
                <select id={`st-${c.id}`} className="field !w-auto" value={c.status} onChange={(e) => updC(c.id, { status: e.target.value as Complaint["status"] })}>
                  <option value="acik">Açık</option><option value="inceleniyor">İnceleniyor</option><option value="cozuldu">Çözüldü</option>
                </select>
              </article>
            ))}
          </div>
        )}
      </div>
      <p className="text-sm text-muted-foreground">Gizlilik: Yönetici panelinde açık adres ve telefon numaraları gösterilmez; yalnızca ilçe bilgisi görünür.</p>
    </div>
  );
}
