-- Run only on the isolated CHREV test project. All fixtures are rolled back.
begin;
do $$
declare c uuid;other_company uuid;u uuid;acc text;pid uuid:=gen_random_uuid(); inv uuid;
 info jsonb;parts jsonb:='[]';x jsonb;pr uuid;doc uuid;n int;quota int;
begin
 select id into strict c from public.companies where code='CHREV-A';
 select id into strict other_company from public.companies where code='CHREV-B';
 select user_id into strict u from public.company_memberships where company_id=c and role='owner' and is_active limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 info:='{"fields":{"name":"İzole karma cari","kind":"supplier","role":"both"},"protected":{"vkn":"0000000000"}}';
 acc:=public.cari_desk(c,'save',info)->>'id';
 if public.cari_desk(c,'save',info)->>'duplicate' is distinct from acc then raise exception 'Mükerrer cari';end if;
 if public.cari_source_match(c,'C02-external','0000000000',null,acc) is distinct from acc or public.cari_source_match(c,'C02-external') is distinct from acc then raise exception 'Paraşüt eşleşmesi';end if;
 perform public.cari_desk(c,'group','{"label":"Alt grup","parent":"İzole grup"}');
 if not ((public.cari_desk(c,'index')->'groups') @> '[{"label":"Alt grup","parent":"İzole grup"}]'::jsonb) then raise exception 'Cari grup';end if;
 if not basbar_cari.dual_role(c,acc) then raise exception 'Çift rol';end if;
 perform public.finance_flow(c,'account','{"kind":"expense","ref":"770.C02","name":"Deneme gider"}');
 perform public.finance_flow(c,'account','{"kind":"revenue","ref":"600.C02","name":"Deneme gelir"}');
 perform public.finance_flow(c,'account','{"kind":"cash","ref":"100.C02","name":"Deneme kasa"}');
 x:=jsonb_build_object('day',current_date,'due',current_date,'currency','TRY','party',acc,'project','general','description','Cari izole kontrol');
 perform public.cari_payment(c,x||jsonb_build_object('kind','pay','asAdvance','yes','ref','ADV02','request',pid,'amount','300000','other','100.C02'),'[]');
 if not ((public.cari_desk(c,'index')->'advances') @> jsonb_build_array(pid)) then raise exception 'Avans işareti eksik';end if;
 for n in 1..3 loop
 pr:=public.create_construction_project(c,'CARI-02-'||n,'İzole proje '||n);
 perform public.finance_flow(c,'invoice',x||jsonb_build_object('kind','purchase','amount',(array['100000','150000','250000'])[n],'project',pr,'other','770.C02','request',gen_random_uuid(),'ref','C02-'||n));
 select id into strict inv from public.finance_invoices where company_id=c and number='C02-'||n;
 parts:=parts||jsonb_build_array(jsonb_build_object('invoice',inv,'request',gen_random_uuid(),'amount',(array['100000','150000','50000'])[n]));
 end loop;
 perform public.cari_allocate(c,acc,pid,parts);perform public.cari_allocate(c,acc,pid,parts);
 select sum(amount) into quota from public.finance_effective_invoice_allocations where company_id=c and payment_entry_id=pid;
 if quota<>300000 then raise exception 'Mahsup tutarı hatalı';end if;
 perform public.finance_flow(c,'invoice',x||jsonb_build_object('kind','sale','amount','100','other','600.C02','request',gen_random_uuid(),'ref','SAT-C02'));
 perform public.cari_desk(c,'document',jsonb_build_object('code',acc,'info','{"title":"Deneme","filename":"test.txt"}'::jsonb,'bytes','VEVTVA=='));
 select id into strict doc from basbar_cari.items where company_id=c and account_code=acc and kind='document';
 perform public.cari_desk(c,'document',jsonb_build_object('code',acc,'info','{"title":"Deneme","filename":"test2.txt"}'::jsonb,'bytes','VEVTVA=='));
 if not exists(select from basbar_cari.items i where i.company_id=c and i.account_code=acc and i.info->>'version'='2') then raise exception 'Belge sürümü';end if;
 if public.cari_desk(c,'file',jsonb_build_object('code',acc,'id',doc))->>'bytes'<>'VEVTVA==' then raise exception 'Belge bütünlüğü';end if;
 perform public.cari_desk(c,'reconciliation',jsonb_build_object('code',acc,'info',jsonb_build_object('day',current_date,'from',current_date,'currency','TRY','title','Deneme mutabakat','official','199900','status','Mutabık')));
 begin
 perform public.cari_desk(other_company,'file',jsonb_build_object('code',acc,'id',doc));raise exception 'Şirketler arası erişim';
 exception when insufficient_privilege or no_data_found then null;end;
 select user_id into strict u from public.company_memberships where company_id=c and role='viewer' and is_active limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 begin
 info:=public.cari_desk(c,'card',jsonb_build_object('code',acc));
 if jsonb_typeof(info->'protected')<>'null' or exists(select from jsonb_array_elements(info->'items') i where i->>'kind'='document') then raise exception 'Hassas bilgiler görüntüleyene açıldı';end if;
 exception when insufficient_privilege then null;end;
 begin perform public.cari_desk(c,'file',jsonb_build_object('code',acc,'id',doc));raise exception 'Görüntüleyene belge açıldı';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin perform public.cari_desk(c,'file',jsonb_build_object('code',acc,'id',doc));raise exception 'Yetkisiz belge erişimi';exception when insufficient_privilege then null;end;
end$$;
rollback;
