export function compareMovement(a:{day:string;clock?:string;created?:string;id:string},b:{day:string;clock?:string;created?:string;id:string}){
 const clock=(v?:string)=>v?.length===5?v+":00":v||"";
 return a.day.localeCompare(b.day)||clock(a.clock).localeCompare(clock(b.clock))||(a.created||"").localeCompare(b.created||"")||a.id.localeCompare(b.id);
}
