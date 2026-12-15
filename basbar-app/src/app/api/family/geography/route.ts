import { NextRequest, NextResponse } from "next/server";

type GeoEntry={id:number;name:string};
type Upstream={data?:unknown;meta?:unknown};
export async function GET(request:NextRequest){
 const level=request.nextUrl.searchParams.get("level");
 const province=request.nextUrl.searchParams.get("province");
 const district=request.nextUrl.searchParams.get("district");
 let path:string;
 if(level==="provinces")path="/v2/provinces?limit=100&fields=id,name";
 else if(level==="districts"&&province&&/^(?:[1-9]|[1-7][0-9]|8[01])$/.test(province)){
  path="/v2/districts?provinceId="+province+"&limit=1000&fields=id,name";
 }else if(level==="neighborhoods"&&district&&/^\d{3,6}$/.test(district)){
  path="/v2/districts/"+district+"/neighborhoods?limit=1000&fields=id,name";
 }else return NextResponse.json({error:"Invalid geographic query"},{status:400});
 try{
  const response=await fetch("https://api.turkiyeapi.dev"+path,{
   signal:AbortSignal.timeout(7000),
   next:{revalidate:86400},
   headers:{accept:"application/json"}
  });
  if(!response.ok)return NextResponse.json({error:"Address catalog temporarily unavailable"},{status:503});
  const body=(await response.json()) as Upstream;
  if(!Array.isArray(body.data))throw Error("Unexpected data");
  const options=body.data.filter((v):v is GeoEntry=>
   typeof v==="object"&&v!==null&&
   typeof (v as GeoEntry).id==="number"&&
   typeof (v as GeoEntry).name==="string"&&
   (v as GeoEntry).name.length<=150&&
   (v as GeoEntry).name.length>0
  ).map(x=>({id:x.id,name:x.name}));
  if(!options.length)return NextResponse.json({error:"No listed address result"},{status:503});
  return NextResponse.json({options},{headers:{"Cache-Control":"public, max-age=3600, s-maxage=86400"}});
 }catch{
  return NextResponse.json({error:"Address catalog temporarily unavailable"},{status:503});
 }
}
