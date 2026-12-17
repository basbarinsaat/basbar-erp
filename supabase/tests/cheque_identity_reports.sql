-- Isolated CHREV-A fixture, transaction always rolled back.
begin;
do $test$
declare c uuid:=(select id from public.companies where code='CHREV-A'); u uuid; b jsonb; r jsonb; obj jsonb; rid uuid:=gen_random_uuid(); ref text:='0001745'; failed boolean:=false;
begin
 select user_id into strict u from public.company_memberships where company_id=c and is_active and role='owner' limit 1;
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform public.trade_desk(c,'create',jsonb_build_object('kind','supplier','ref','320.B3','name','Deneme tedarikçisi'));
 perform public.money_desk(c,'card','{"kind":"bank","ref":"102.B3","name":"Deneme banka hesabı","bank":"AKBANK T.A.Ş.","currency":"TRY","number":"000912","branch":"Test","branchCode":"0015","ownerName":"Deneme sahibi"}');
 b:=jsonb_build_object('request',rid,'kind','out','ref',ref,'day',current_date,'due',current_date+90,'instrument','cheque','project','general','party','320.B3','bankAccount','102.B3','amount','150000','currency','TRY');
 perform public.trade_desk(c,'bill',b);
 r:=public.trade_desk(c,'read','{}');
 select v into strict obj from jsonb_array_elements(r->'bills') v where v->>'id'=rid::text;
 if obj->>'branch' is distinct from '0015' or obj->>'account_no' is distinct from '000912' or obj->>'ref' is distinct from ref or obj->>'holder' is distinct from 'Deneme sahibi' then raise exception 'Banka kartı alanları uyuşmuyor';end if;
 begin perform public.trade_desk(c,'bill',b||jsonb_build_object('request',gen_random_uuid()));exception when unique_violation then failed:=true;end;
 if not failed then raise exception 'Mükerrer kayıt';end if;
 perform public.trade_desk(c,'status',b||jsonb_build_object('request',gen_random_uuid(),'id',rid,'kind','paid','seq',1,'other','102.B3'));
 if (select count(*) from basbar_trade.events where bill=rid and status='paid' and entry is not null)<>1 then raise exception 'Ödeme hareketi eksik';end if;
 b:=b||jsonb_build_object('request',gen_random_uuid(),'kind','in','ref','0001846','bank','AKBANK T.A.Ş.','branch','0015','account_no','0022','holder','Örnek keşideci');
 perform public.trade_desk(c,'bill',b);
 failed:=false;begin perform public.trade_desk(c,'bill',b||jsonb_build_object('request',gen_random_uuid(),'ref','0000999','branch','1X'));exception when raise_exception then failed:=true;end;if not failed then raise exception 'Hatalı şube kabul edildi';end if;
end $test$;

rollback;
