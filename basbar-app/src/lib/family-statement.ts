import { parseFamilyInputCents, type FamilyCurrency } from "./family-finance.ts";
export type FamilyStatementLine={
  id:string;date:string;description:string;amountCents:bigint;
  category:string;currency:FamilyCurrency;
};
const MAX=1000;
function splitLine(line:string):string[]{
  const fields:string[]=[];
  let current="";
  let quoted=false;
  let ended=false;
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(c==='"'){
      if(quoted&&line[i+1]==='"'){current+='"';i++;}
      else if(quoted){quoted=false;ended=true;}
      else if(!current&&!ended){quoted=true;}
      else throw new Error("CSV tırnak düzeni geçersiz.");
    } else if(c===';'&&!quoted){
      fields.push(current.trim());current="";ended=false;
    }else{
      if(ended&&c.trim())throw new Error("Kapanmış CSV alanında ek metin var.");
      if(!ended)current+=c;
    }
  }
  if(quoted)throw new Error("Kapanmamış CSV alanı.");
  fields.push(current.trim());
  return fields;
}
function dateValue(value:string):string{
  let iso=value;
  if(/^\d{2}\.\d{2}\.\d{4}$/.test(value)){
    const [d,m,y]=value.split(".");
    iso=y+"-"+m+"-"+d;
  }
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))throw new Error("Ekstre tarihi geçersiz.");
  const date=new Date(iso+"T00:00:00Z");
  if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==iso)
    throw new Error("Ekstre tarihi geçersiz.");
  return iso;
}
export function parseFamilyStatementCsv(
  csv:string,
  selectedCurrency:FamilyCurrency,
  today:string,
):FamilyStatementLine[]{
  if(csv.length>1_000_000||!csv.trim())throw new Error("Ekstre boş veya 1 MB sınırından büyük.");
  const clean=csv.replace(/^\uFEFF/,"");
  const lines=clean.split(/\r?\n/).filter(x=>x.trim());
  if(lines.length<2||lines.length>MAX+1)throw new Error("1–1000 arası ekstre hareketi gerekiyor.");
  const headings=splitLine(lines[0]).map(x=>x.toLocaleLowerCase("tr-TR"));
  if(headings.join(";")!=="tarih;islem_no;aciklama;tutar;para_birimi;kategori"){
    throw new Error("CSV başlıkları: tarih;islem_no;aciklama;tutar;para_birimi;kategori");
  }
  const ids=new Set<string>();
  return lines.slice(1).map(line=>{
    const fields=splitLine(line);
    if(fields.length!==6)throw new Error("Ekstre satırı altı sütun içermeli.");
    const [dateText,id,description,amountText,currency,category]=fields;
    const date=dateValue(dateText);
    const amountCents=parseFamilyInputCents(amountText);
    if(id.length<6||id.length>120||ids.has(id)||
       description.length>500||category.length<2||category.length>100||
       !["TRY","USD","EUR"].includes(currency)||currency!==selectedCurrency||
       amountCents===BigInt(0)||date<"2000-01-01"||date>today){
       throw new Error("Tekrarlanan işlem, geçersiz tutar, tarih, kategori veya para birimi.");
    }
    ids.add(id);
    return {id,date,description,amountCents,category,currency:selectedCurrency};
  });
}
export function familyStatementKind(
  signedCents:bigint,accountKind:"bank"|"credit_card"
):"income"|"expense"|"transfer_in"{
  if(signedCents===BigInt(0))throw new Error("Sıfır tutar");
  if(accountKind==="bank")return signedCents<0?"expense":"income";
  // A positive card statement movement means spending, negative means
  // a credit/payment toward the card. Never treat a card payment as income.
  return signedCents>0?"expense":"transfer_in";
}
