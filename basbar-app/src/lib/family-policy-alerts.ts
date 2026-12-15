export type FamilyPolicyView={
 id:string;asset_id:string;policy_kind:"traffic"|"casco"|"dask";
 end_date:string;
};
export function currentFamilyPolicies<T extends FamilyPolicyView>(records:T[]):T[]{
 const map=new Map<string,T>();
 for(const row of records){
  const key=row.asset_id+":"+row.policy_kind;
  const previous=map.get(key);
  if(!previous||row.end_date>previous.end_date)map.set(key,row);
 }
 return [...map.values()];
}
export function familyPolicyRemainingDays(end:string,today:string):number{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(end)||!/^\d{4}-\d{2}-\d{2}$/.test(today))
  throw Error("Invalid policy date");
 const diff=Date.parse(end+"T00:00:00Z")-Date.parse(today+"T00:00:00Z");
 if(!Number.isFinite(diff))throw Error("Invalid policy date");
 return Math.floor(diff/86400000);
}
export function familyPolicyWarnings<T extends FamilyPolicyView>(records:T[],today:string,daysBefore=30):T[]{
 if(daysBefore<0||daysBefore>365)throw Error("Invalid reminder period");
 return currentFamilyPolicies(records)
  .filter(x=>familyPolicyRemainingDays(x.end_date,today)<=daysBefore)
  .sort((x,y)=>x.end_date.localeCompare(y.end_date));
}
