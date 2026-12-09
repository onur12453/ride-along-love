// A read cache only: Lovable Cloud RLS and RPCs own every operational change.
import { useSyncExternalStore } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
export type Role = 'yolcu' | 'gonullu' | 'yonetici' | 'belge_denetci';
export type Status = Tables<'ride_requests'>['status'];
export const STATUS_LABEL: Record<Status,string> = { olusturuldu:'Bekliyor',gonullu_bulundu:'Gönüllü bulundu',onaylandi:'Yardım devam ediyor',tamamlandi:'Tamamlandı',iptal_edildi:'İptal edildi' };
export const STATUS_ORDER: Status[] = ['olusturuldu','gonullu_bulundu','onaylandi','tamamlandi'];
export const HELP_TYPES = {yol_tarifi:'Yol tarifi',alisveris:'Alışveriş',hastane:'Hastane refakati',toplu_tasima:'Toplu taşıma desteği',resmi_kurum:'Resmi kurum işlemleri',diger:'Diğer'} as const;
export interface RideRequest { id:string;passenger:string;from:string;fromDistrict:string;to:string;toDistrict:string;date:string;time:string;wheelchair:boolean;special:string;companion:boolean;note:string;status:Status;volunteerId?:string|undefined;passengerOk:boolean;volunteerOk:boolean;mine:boolean;passengerCompleted:boolean;volunteerCompleted:boolean;helpType:string }
export interface Volunteer {id:string;name:string;status:'beklemede'|'onayli'|'reddedildi';regions:string[];days:string[];wheelchairCar:boolean;idChecked:boolean;licenseChecked:boolean;recordChecked:boolean;trainingPassed:boolean}
export interface Complaint {id:string;type:'sikayet'|'geri_bildirim';subject:string;message:string;status:'acik'|'inceleniyor'|'cozuldu';date:string}
interface State { recovery:boolean;userId:string|null;roles:Role[];role:Role|null;ready:boolean;loading:boolean;error:string;profile:Tables<'profiles'>|null;fontScale:number;contrast:boolean;requests:RideRequest[];volunteers:Volunteer[];complaints:Complaint[];meVolunteerId:string;openError:string }
export const DISTRICTS=['Kadıköy','Üsküdar','Beşiktaş','Şişli','Bakırköy','Ataşehir','Fatih','Maltepe'];
export const DAYS=['Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi','Pazar'];
const initial:State={recovery:false,userId:null,roles:[],role:null,ready:false,loading:false,error:'',profile:null,fontScale:1,contrast:false,requests:[],volunteers:[],complaints:[],meVolunteerId:'',openError:''};
let state=initial;
let generation=0;
const listeners=new Set<()=>void>();
function publish(p:Partial<State>){state={...state,...p};listeners.forEach(l=>l());}
export function setState(fn:(s:State)=>Partial<Pick<State,'fontScale'|'contrast'>>){const p=fn(state);publish({fontScale:p.fontScale??state.fontScale,contrast:p.contrast??state.contrast});}
export function markRecovery(){publish({recovery:true});}
export function clearAccount(){generation++;publish({...initial,ready:true,fontScale:state.fontScale,contrast:state.contrast});}
export function safeError(error:unknown){const code=typeof error==='object'&&error!==null&&'code' in error?String(error.code):'';return code==='P0001'?'İşlem yapılamadı. Yetkinizi, talebin durumunu ve gerekli onayları kontrol edin.':'İşlem tamamlanamadı. Bağlantınızı kontrol edip yeniden deneyin.';}
export async function refreshAccount(){
 const current=++generation;
 publish({loading:true,error:''});
 const {data:auth,error:authError}=await supabase.auth.getUser();
 if(current!==generation)return;
 if(!auth.user){clearAccount();return;}
 if(authError){publish({loading:false,ready:true,error:'Oturum doğrulanamadı. Yeniden giriş yapın.'});return;}
 const id=auth.user.id;
 try{
  const [profiles,roles,rides,details,areas,docs,complaints]=await Promise.all([
   supabase.from('profiles').select('*'),supabase.from('user_roles').select('user_id,role'),supabase.from('ride_requests').select('*'),supabase.from('ride_private_details').select('*'),supabase.from('volunteer_service_areas').select('*'),supabase.from('volunteer_documents').select('volunteer_id,document_type,status'),supabase.from('complaints').select('*')]);
  for(const r of [profiles,roles,rides,details,areas,docs,complaints])if(r.error)throw r.error;
  const ownRoles=(roles.data??[]).filter(r=>r.user_id===id).map(r=>r.role);
  const ownProfile=profiles.data?.find(p=>p.id===id)??null;
  let open:Tables<'ride_requests'>[]=[];let openError='';
  if(ownRoles.includes('gonullu')&&ownProfile?.volunteer_status==='onaylandi'&&ownProfile.training_passed){
   const response=await supabase.rpc('list_open_rides');
   if(response.error)openError=safeError(response.error);
   else open=(response.data??[]).map(r=>({...r,passenger_id:'',volunteer_id:null,passenger_ok:false,volunteer_ok:false,passenger_completed:false,volunteer_completed:false,status:'olusturuldu',updated_at:r.created_at,help_type:'toplu_tasima'}));
  }
  const rows=new Map([...open,...(rides.data??[])].map(r=>[r.id,r]));
  const requests=[...rows.values()].map(r=>{
   const detail=details.data?.find(d=>d.ride_id===r.id);
   return {id:r.id,passenger:profiles.data?.find(p=>p.id===r.passenger_id)?.display_name??'Yolcu',from:detail?.from_address??'',to:detail?.to_address??'',fromDistrict:r.from_district,toDistrict:r.to_district,date:r.ride_date,time:r.ride_time.slice(0,5),wheelchair:r.wheelchair,companion:r.companion,special:detail?.special_needs??'',note:detail?.note??'',status:r.status,volunteerId:r.volunteer_id??undefined,passengerOk:r.passenger_ok,volunteerOk:r.volunteer_ok,mine:r.passenger_id===id,passengerCompleted:r.passenger_completed,volunteerCompleted:r.volunteer_completed,helpType:r.help_type};
  });
  const volunteers=(profiles.data??[]).filter(p=>(roles.data??[]).some(r=>r.user_id===p.id&&r.role==='gonullu')).map(p=>{
   const checked=(kind:string)=>docs.data?.some(d=>d.volunteer_id===p.id&&d.document_type===kind&&d.status==='onaylandi')??false;
   return {id:p.id,name:p.display_name??p.full_name,status:p.volunteer_status==='onaylandi'?'onayli' as const:p.volunteer_status,regions:(areas.data??[]).filter(a=>a.volunteer_id===p.id).map(a=>a.district),days:p.available_days,wheelchairCar:p.wheelchair_vehicle,idChecked:checked('kimlik_on')&&checked('kimlik_arka'),licenseChecked:checked('ehliyet')&&checked('ruhsat'),recordChecked:checked('adli_sicil'),trainingPassed:p.training_passed};
  });
  if(current!==generation)return;
  publish({userId:id,roles:ownRoles,role:ownRoles.includes('yonetici')?'yonetici':ownRoles.includes('gonullu')?'gonullu':'yolcu',profile:ownProfile,ready:true,loading:false,requests,volunteers,meVolunteerId:id,openError,complaints:(complaints.data??[]).map(c=>({id:c.id,type:c.type==='sikayet'?'sikayet':'geri_bildirim',subject:c.subject,message:c.message,status:c.status as Complaint['status'],date:c.created_at.slice(0,10)}))});
 }catch(error){if(current===generation)publish({...initial,ready:true,userId:id,loading:false,error:safeError(error),fontScale:state.fontScale,contrast:state.contrast});}
}
function subscribe(l:()=>void){listeners.add(l);return()=>listeners.delete(l);}
export function useStore<T>(sel:(s:State)=>T){return sel(useSyncExternalStore(subscribe,()=>state,()=>initial));}
export function maskAddress(r:RideRequest,side:'from'|'to'){const district=side==='from'?r.fromDistrict:r.toDistrict;const full=side==='from'?r.from:r.to;return full&&(r.mine||(r.passengerOk&&r.volunteerOk))?`${full}, ${district}`:`${district} (açık adres onay sonrası paylaşılır)`;}
export async function rideAction(action:'accept_ride'|'confirm_ride'|'complete_ride'|'cancel_ride',id:string){const {error}=await supabase.rpc(action,{p_request_id:id});if(error)throw new Error(safeError(error));await refreshAccount();}
