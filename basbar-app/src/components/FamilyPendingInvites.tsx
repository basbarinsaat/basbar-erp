"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "../lib/supabase/client";

type Invitation={id:string;household_id:string;role:"viewer"|"editor";created_at:string};
export default function FamilyPendingInvites({
  userId,onAccepted,
}: { userId:string;onAccepted:()=>void }) {
 const [db]=useState(createClient);
 const [pending,setPending]=useState<Invitation[]>([]);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [confirmId,setConfirmId]=useState("");
 const busy=useRef(false);
 const [pendingBusy,setPendingBusy]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
   let active=true;
   async function load(){
     try{
       const r=await db.from("family_invitations")
         .select("id,household_id,role,created_at")
         .eq("invited_user_id",userId).eq("status","pending")
         .order("created_at",{ascending:false}).limit(100);
       if(!active)return;
       if(r.error){setError("Aile davet kayıtları henüz kurulmadı veya erişilemiyor.");return;}
       setPending((r.data??[]) as Invitation[]);
       setError("");
     }catch{if(active)setError("Aile davetleri yüklenemedi.");}
   }
   void load();
   return ()=>{active=false;};
 },[db,userId,revision]);
 async function decide(id:string,accept:boolean){
   if(busy.current||(accept&&confirmId!==id))return;
   busy.current=true;setPendingBusy(true);setError("");setMessage("");
   try{
     const r=await db.rpc("respond_family_invitation",{p_invitation_id:id,p_accept:accept});
     if(r.error||!r.data)throw Error("Davet sonucu kaydedilemedi.");
     setMessage(accept?"Davet kabul edildi. Artık yetkili olduğunuz aileyi seçebilirsiniz.":"Davet reddedildi.");
     setConfirmId("");setRevision(n=>n+1);
     if(accept)onAccepted();
   }catch{setError("Davet kararı kaydedilemedi. Durum veya kullanıcı yetkisi değişmiş olabilir.");}
   finally{busy.current=false;setPendingBusy(false);}
 }
 if(!pending.length&&!error&&!message)return null;
 return <section className="space-y-2 rounded-xl border bg-white p-4">
   <h2 className="font-semibold">Size gönderilen aile erişim davetleri</h2>
   <p className="text-xs text-slate-600">Aile sahibinin davetini kabul etmedikçe finansal kayıtlar size açılmaz.</p>
   {pending.map(i=><div className="space-y-2 rounded-lg border p-3" key={i.id}>
     <p className="text-sm">Aile kimliği: {i.household_id.slice(0,8)}… ·
       Rol: {i.role==="viewer"?"Salt okunur":"Kayıt düzenleme"} · {i.created_at.slice(0,10)}</p>
     <label className="flex gap-2 text-sm">
       <input type="checkbox" checked={confirmId===i.id}
         onChange={e=>setConfirmId(e.target.checked?i.id:"")}/>
       Kabul ettiğimde bu ailenin finansal kayıtlarına erişebileceğimi anladım.
     </label>
     <div className="flex gap-2">
       <button type="button" disabled={pendingBusy||confirmId!==i.id}
         className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50"
         onClick={()=>{void decide(i.id,true);}}>Daveti kabul et</button>
       <button type="button" className="rounded-lg border px-3 py-2 text-sm"
         onClick={()=>{void decide(i.id,false);}}>Reddet</button>
     </div>
   </div>)}
   {error&&<p role="alert" className="text-sm text-red-800">{error}</p>}
   {message&&<p role="status" className="text-sm text-green-800">{message}</p>}
 </section>;
}
