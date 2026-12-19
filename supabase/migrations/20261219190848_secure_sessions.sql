create or replace function public.bite_mobile(action text,p jsonb,session_key text,peer_hash text) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,bite,extensions as $$
declare
 me users%rowtype; application applications%rowtype; purchase orders%rowtype;
 result jsonb; code_row codes%rowtype; link payment_links%rowtype;
 mail text:=lower(trim(p->>'email')); pw text:=p->>'password';
 sid text:=encode(digest(session_key,'sha256'),'hex');
 raw text; hits int; target int; store_id int; pic int; channel_name text;
begin
 if action='_discard' then
    delete from codes where uid=(select id from users where email=mail) and purpose=p->>'purpose' and digest=p->>'digest';
    return '{}';
 end if;
 if action in ('_issue','verify_code','login','register') then
   delete from attempts where until_at<now();
   insert into attempts values('global',1,now()+interval '1 minute') on conflict(peer) do update set n=attempts.n+1 returning n into hits;
   if hits>150 then return '{"error":"Too many requests. Try again shortly."}'; end if;
   insert into attempts values('account:'||encode(digest(coalesce(mail,''),'sha256'),'hex'),1,now()+interval '5 minutes')
    on conflict(peer) do update set n=attempts.n+1 returning n into hits;
   if hits>20 then return '{"error":"Try again in five minutes."}'; end if;
 end if;
 if action in ('_issue','verify_code') then
  delete from attempts where until_at<now();
  insert into attempts values('code'||peer_hash,1,now()+interval '5 minutes')
  on conflict(peer) do update set n=attempts.n+1 returning n into hits;
  if hits>15 then return '{"error":"Try again in five minutes."}'; end if;
  select * into me from users where email=mail and active=1 for update;
  if action='_issue' then
    if me.id is null or exists(select 1 from codes where uid=me.id and purpose=p->>'purpose' and expires>now()+interval '9 minutes') then return '{}'; end if;
    insert into codes(uid,purpose,digest,expires) values(me.id,p->>'purpose',p->>'digest',now()+interval '10 minutes')
    on conflict(uid) do update set purpose=excluded.purpose,digest=excluded.digest,expires=excluded.expires,tries=0;
    return '{"send":true}';
  end if;
  select * into code_row from codes where uid=me.id and expires>now() and tries<5 for update;
  if not found or code_row.digest is distinct from p->>'digest' or code_row.purpose is distinct from p->>'purpose' then
    update codes set tries=tries+1 where uid=me.id and tries<5;
    return '{"error":"Invalid or expired code."}';
  end if;
  if code_row.purpose='reset' then
    if coalesce(length(pw),0)<8 or octet_length(pw)>72 then return '{"error":"Use an 8–72 byte password."}'; end if;
    update users set hash=crypt(pw,gen_salt('bf',11)) where id=me.id;
    delete from sessions where uid=me.id;
  end if;
  delete from codes where uid=me.id;
  raw:=encode(gen_random_bytes(32),'hex');
  insert into sessions(token,uid,expires) values(encode(digest(raw,'sha256'),'hex'),me.id,extract(epoch from now())::int+28800);
  return jsonb_build_object('token',raw);
 end if;

 select u.* into me from users u join sessions s on u.id=s.uid where s.token=sid and s.expires>extract(epoch from now()) and u.active=1;
 if action='state' then
   result:=public.bite_api(action,p,session_key,peer_hash);
   me.id:=(result->'user'->>'id')::int;
   me.role:=result->'user'->>'role';
   return result||jsonb_build_object(
    'channel',case when me.id is not null then encode(digest('events:'||sid,'sha256'),'hex') end,
    'addresses',array(select to_jsonb(a)-'uid' from addresses a where uid=me.id order by id),
    'applications',array(select to_jsonb(a) from applications a where a.uid=me.id or me.role='admin'));
 end if;
 if action in ('login','register','logout') then return public.bite_api(action,p,session_key,peer_hash); end if;
 select u.* into me from users u join sessions s on s.uid=u.id where s.token=sid and u.active=1 and s.expires>extract(epoch from clock_timestamp()) for update of u for share of s;
 if me.id is null then return '{"error":"Sign in to continue."}'; end if;
 target:=(p->>'id')::int;
 if action in ('address','apply') and me.role='customer' then
   if coalesce(p->>'phone','') !~ '^[0-9]{10}$' or coalesce(p->>'area','') not in ('Patia','Saheed Nagar','Chandrasekharpur') then return '{"error":"Check your area and phone."}'; end if;
   perform 1 from users where id=me.id for update;
   if action='address' then
     if coalesce(length(trim(p->>'street')),0) not between 1 and 180 or coalesce(length(trim(p->>'label')),0) not between 1 and 32 then return '{"error":"Check label and address."}'; end if;
     if (select count(*) from addresses where uid=me.id)>=10 and not exists(select 1 from addresses where uid=me.id and label=trim(p->>'label')) then return '{"error":"Limit of 10 addresses."}'; end if;
     insert into addresses(uid,label,area,street,phone) values(me.id,trim(p->>'label'),p->>'area',trim(p->>'street'),p->>'phone')
     on conflict(uid,label) do update set street=excluded.street,area=excluded.area,phone=excluded.phone;
   else
     if coalesce(p->>'kind','') not in ('restaurant','rider') or coalesce(length(trim(p->>'title')),0) not between 1 and 70 or coalesce(length(trim(p->>'category')),0) not between 1 and 32 then return '{"error":"Check your partner details."}'; end if;
     if exists(select 1 from orders where customer=me.id) then return '{"error":"Use a new account for partner registration."}'; end if;
     insert into applications values(me.id,p->>'kind',trim(p->>'title'),p->>'area',p->>'category',p->>'phone') on conflict do nothing;
   end if;
 elsif action='remove_address' then delete from addresses where uid=me.id and id=target;
 elsif action='review_partner' and me.role='admin' then
   perform 1 from users where id=target and active=1 and role='customer' for update;
   if not found then return '{"error":"Account inactive."}'; end if;
   select * into application from applications where uid=target for update;
   if not found then return '{"error":"Already reviewed."}'; end if;
   if p->>'decision'='approve' then
     if exists(select 1 from orders where customer=target) then return '{"error":"Partners must use an account with no previous orders."}'; end if;
     if application.kind='restaurant' then
       pic:=array_position(array['Biryani','Burgers','Pizza','South Indian','North Indian','Momos','Desserts','Healthy','Chinese'],application.category)-1;
       if pic is null then return '{"error":"Invalid cuisine."}'; end if;
       insert into shops(name,area,category,photo,eta,approved) values(application.title,application.area,application.category,pic,30,1) returning id into store_id;
     end if;
     update users set role=application.kind,shop=store_id where id=target;
     delete from sessions where uid=target;
     delete from codes where uid=target;
   elsif p->>'decision' is distinct from 'reject' then return '{"error":"Choose approve or reject."}'; end if;
   delete from applications where uid=target;
 elsif action in ('_payment','_link','_paid','_cancel_payment') then
   select * into purchase from orders where id=target and customer=me.id and status='Awaiting payment' for update;
   if not found then return '{"error":"Payment is no longer pending."}'; end if;
   select * into link from payment_links where order_id=target;
   if action='_payment' then
     if p->>'intent'='pay' and link.order_id is null then
       insert into payment_links(order_id) values(target) returning * into link;
     end if;
     return jsonb_build_object('started',link.order_id is not null,'amount',(purchase.subtotal-purchase.discount+purchase.fee)*100,'provider_id',link.provider_id,'url',link.url);
   elsif action='_link' then
     update payment_links set provider_id=p->>'provider_id',url=p->>'url' where order_id=target and (provider_id is null or provider_id=p->>'provider_id');
     if not found then return '{"error":"Retry to retrieve the current link."}'; end if;
   elsif action='_paid' and link.provider_id=p->>'provider_id' then
     update orders set status='Placed',payment='Razorpay test · paid' where id=target;
     insert into events(oid,status) values(target,'Placed');
   elsif action='_cancel_payment' and (link.order_id is null or link.provider_id=p->>'provider_id') then
     update orders set status='Cancelled' where id=target;
     insert into events(oid,status) values(target,'Cancelled');
   else return '{"error":"Invalid payment."}'; end if;
 elsif action='_map' then
   select * into purchase from orders where id=target and (customer=me.id or rider=me.id or me.role='admin') and status='Picked up' and lat is not null;
   if not found then return '{"error":"Location unavailable."}'; end if;
   return jsonb_build_object('lat',purchase.lat,'lng',purchase.lng);
 else
   if action='order' then
     perform 1 from users where id=me.id and role='customer' for update;
     if not found or exists(select 1 from applications where uid=me.id) then return '{"error":"Partner account under review."}'; end if;
   end if;
   if action='order' and p->>'payment'='Razorpay test' then
     if exists(select 1 from orders where customer=me.id and request_id=p->>'key') then
       return jsonb_build_object('id',(select id from orders where customer=me.id and request_id=p->>'key'));
     end if;
     result:=public.bite_api(action,p||'{"payment":"Test payment"}'::jsonb,session_key,peer_hash);
     if result?'error' then return result; end if;
     target:=(result->>'id')::int;
     update orders set payment='Razorpay test',status='Awaiting payment' where id=target;
     update events set status='Awaiting payment' where oid=target;
   else
     result:=public.bite_api(action,p,session_key,peer_hash);
   end if;
 end if;
 if action in ('status','order','_paid','_cancel_payment') and not coalesce(result?'error',false) then
   select * into purchase from orders where id=coalesce((result->>'id')::int,target);
   for channel_name in select encode(digest('events:'||s.token,'sha256'),'hex') from sessions s join users u on u.id=s.uid
      where s.expires>extract(epoch from now()) and u.active=1 and (u.id=purchase.customer or u.shop=purchase.shop or u.id=purchase.rider or u.role='admin' or (u.role='rider' and purchase.status in ('Ready','Assigned')))
   loop
     perform realtime.send('{}'::jsonb,'refresh',channel_name,false);
   end loop;
 end if;
 return coalesce(result,'{"ok":true}'::jsonb);
end $$;
revoke all on function public.bite_mobile(text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.bite_mobile(text,jsonb,text,text) to service_role;
