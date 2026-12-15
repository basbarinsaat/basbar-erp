import { NextRequest, NextResponse } from "next/server";

// Server-side allowlisted catalog gateway. User-supplied values are IDs only,
// never arbitrary upstream URLs, secrets, account details or redirect targets.
export const runtime="nodejs";
type Item={id:string;name:string};
type ResponseShape={items:Item[];source:string};
const TURKIYE="https://api.turkiyeapi.dev/v2";
const CARS="https://fleetcatalog.disturbingbyte.pt/v1";
const options={next:{revalidate:86400},signal:AbortSignal.timeout(12000)};
function asItem(value:unknown):Item|null {
 if(typeof value!=="object"||value===null)return null;
 const obj=value as Record<string,unknown>;
 if((typeof obj.id!=="string"&&typeof obj.id!=="number")||
   typeof obj.name!=="string"||!obj.name.trim()||obj.name.length>160)return null;
 return {id:String(obj.id),name:obj.name.trim()};
}
async function getJson(url:string):Promise<unknown> {
 const response=await fetch(url,options);
 if(!response.ok)throw new Error("Catalog upstream unavailable");
 return response.json();
}
async function turkey(path:string):Promise<Item[]> {
 const raw=await getJson(TURKIYE+path);
 const value=raw as {data?:unknown};
 if(!Array.isArray(value?.data))throw new Error("Malformed administrative list");
 const result=value.data.map(asItem).filter((x):x is Item=>!!x);
 if(!result.length||result.length!==value.data.length)throw new Error("Incomplete administrative list");
 return result;
}
async function fleet(path:string):Promise<Item[]> {
 // Provider max pageSize is 100; retrieve all declared pages with a hard cap.
 const first=await getJson(CARS+path+(path.includes("?")?"&":"?")+"page=1&pageSize=100") as {
   items?:unknown;total?:number;
 };
 if(!Array.isArray(first.items)||!Number.isInteger(first.total)||
    first.total===undefined||first.total<1||first.total>3000)throw new Error("Invalid vehicle catalog");
 const pages=Math.ceil(first.total/100);
 if(pages>30)throw new Error("Vehicle catalog unexpectedly large");
 const others=await Promise.all(Array.from({length:pages-1},(_,i)=>
   getJson(CARS+path+(path.includes("?")?"&":"?")+"page="+(i+2)+"&pageSize=100")));
 const all=[...first.items];
 for(const response of others){
  const list=(response as {items?:unknown}).items;
  if(!Array.isArray(list))throw new Error("Vehicle page is incomplete");
  all.push(...list);
 }
 const result=all.map(asItem).filter((x):x is Item=>!!x);
 if(result.length!==first.total)throw new Error("Vehicle catalog is incomplete");
 return result;
}
function isId(value:string|null):value is string {
 return typeof value==="string"&&/^[0-9a-zA-Z-]{1,60}$/.test(value);
}
export async function GET(req:NextRequest) {
 const qs=req.nextUrl.searchParams,kind=qs.get("kind");
 try {
  let items:Item[];
  let source:string;
  if(kind==="provinces"){
   items=await turkey("/provinces?limit=100&fields=id,name");source="TurkiyeAPI";
  }else if(kind==="districts"){
   const id=qs.get("provinceId");
   if(!id||!/^(?:[1-9]|[1-7][0-9]|8[01])$/.test(id))
    return NextResponse.json({error:"Invalid province"},{status:400});
   items=await turkey("/districts?provinceId="+id+"&limit=1000&fields=id,name");source="TurkiyeAPI";
  }else if(kind==="neighborhoods"){
   const id=qs.get("districtId");
   if(!id||!/^[0-9]{1,7}$/.test(id))
    return NextResponse.json({error:"Invalid district"},{status:400});
   items=await turkey("/districts/"+id+"/neighborhoods?limit=1000&fields=id,name");source="TurkiyeAPI";
  }else if(kind==="brands"){
   items=await fleet("/makes");source="fleetByte";
  }else if(kind==="models"){
   const makeId=qs.get("makeId");
   if(!isId(makeId))return NextResponse.json({error:"Invalid make"},{status:400});
   items=await fleet("/makes/"+makeId+"/models");source="fleetByte";
  }else{
   return NextResponse.json({error:"Unknown catalog"},{status:400});
  }
  items.sort((a,b)=>a.name.localeCompare(b.name,"tr-TR"));
  const result:ResponseShape={items,source};
  return NextResponse.json(result,{headers:{"Cache-Control":"public, s-maxage=3600, stale-while-revalidate=86400"}});
 }catch{
  return NextResponse.json({error:"Liste servisine erişilemiyor. Tekrar deneyin."},
    {status:503,headers:{"Cache-Control":"no-store"}});
 }
}
