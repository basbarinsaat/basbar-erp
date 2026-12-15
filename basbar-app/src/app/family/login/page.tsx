"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "../../../lib/supabase/client";

export default function FamilyLoginPage(){
 const [db]=useState(createClient);
 const router=useRouter();
 const [email,setEmail]=useState("");
 const [password,setPassword]=useState("");
 const [mode,setMode]=useState<"login"|"signup">("signup");
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy)return;
  setBusy(true);setError("");setMessage("");
  try{
   const accountEmail=email.trim().toLowerCase();
   if(mode==="signup"){
    const result=await db.auth.signUp({
      email:accountEmail,password,
      options:{emailRedirectTo:window.location.origin+"/family"},
    });
    if(result.error)throw result.error;
    if(result.data.session){
      router.replace("/family");router.refresh();return;
    }
    setMessage("Kayıt isteği alındı. E-posta doğrulaması gerekiyorsa gelen kutusundaki bağlantıyı açın; ardından giriş yapın.");
    setMode("login");
    setPassword("");
   }else{
    const result=await db.auth.signInWithPassword({email:accountEmail,password});
    if(result.error){
      if(result.error.message.toLowerCase().includes("email not confirmed"))
        setError("E-posta doğrulanmamış. Gelen kutusundaki doğrulama bağlantısını açın.");
      else
        setError("E-posta veya şifre hatalı. Bu test ortamındaki hesabınız, ana BAŞBAR ERP hesabından ayrıdır.");
      return;
    }
    router.replace("/family");router.refresh();
   }
  }catch(e){
   setError(mode==="signup"
    ?"Test ortamında hesap açılamadı. Kayıt kapalıysa test ortamı yöneticisinin erişim daveti gerekir."
    :"Bağlantı kurulamadı. Test ortamının girişini tekrar deneyin.");
  }finally{setBusy(false);}
 }
 return <main className="flex min-h-screen items-center justify-center bg-slate-950 p-5">
   <section className="w-full max-w-md space-y-5 rounded-2xl bg-white p-7 text-slate-900">
    <div><Link href="/" className="text-sm text-slate-500 underline">ERP ana sayfası</Link>
      <h1 className="mt-3 text-2xl font-bold">Aile ve Kişisel Finans</h1>
      <p className="mt-2 text-sm text-slate-600">Ayrı test ortamı · Kurumsal ERP şifreniz burada geçerli olmayabilir.</p>
    </div>
    <div className="flex gap-2">
     <button type="button" className={"flex-1 rounded-lg border px-3 py-2 text-sm "+(mode==="signup"?"bg-slate-900 text-white":"")}
       onClick={()=>{setMode("signup");setError("");setMessage("");}}>Test hesabı oluştur</button>
     <button type="button" className={"flex-1 rounded-lg border px-3 py-2 text-sm "+(mode==="login"?"bg-slate-900 text-white":"")}
       onClick={()=>{setMode("login");setError("");setMessage("");}}>Hesabımla giriş</button>
    </div>
    <form onSubmit={e=>{void submit(e);}} className="space-y-4">
      <label className="grid gap-1 text-sm">E-posta adresi
       <input className="rounded-lg border px-3 py-2" type="email" autoComplete="email"
        required value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label className="grid gap-1 text-sm">Şifre
       <input className="rounded-lg border px-3 py-2" type="password" minLength={8}
        autoComplete={mode==="signup"?"new-password":"current-password"}
        required value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <button className="w-full rounded-lg bg-slate-900 px-4 py-3 text-sm text-white disabled:opacity-50"
       disabled={busy}>{busy?"İşleniyor…":mode==="signup"?"Test hesabı oluştur":"Giriş yap"}</button>
    </form>
    {error&&<p role="alert" className="rounded-lg border border-red-200 p-3 text-sm text-red-800">{error}</p>}
    {message&&<p role="status" className="rounded-lg border p-3 text-sm text-emerald-800">{message}</p>}
    <p className="text-xs text-slate-500">Güvenlik için şifrenizi burada benimle paylaşmayın. Bu giriş, ana BAŞBAR ERP hesap ve verilerine erişim sağlamaz.</p>
   </section>
 </main>;
}
