create table bite.notes(id bigserial primary key, oid int not null references bite.orders, kind text not null, role text not null, body text not null, sent timestamptz default now());
create index notes_order on bite.notes(oid,id);
create table bite.handoff(oid int primary key references bite.orders, pin text not null, tries integer default 0, locked_until timestamptz);
create table bite.available(uid int primary key references bite.users, since_at timestamptz default now());
alter table bite.notes enable row level security;
alter table bite.available enable row level security;
alter table bite.handoff enable row level security;
grant select,insert,update,delete on bite.notes,bite.available,bite.handoff to service_role;
grant usage on sequence bite.notes_id_seq to service_role;
alter function public.bite_mobile(text,jsonb,text,text) rename to bite_v12;
alter function public.bite_v12(text,jsonb,text,text) set schema bite;

create function public.bite_mobile(action text,p jsonb,session_key text,peer_hash text) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,bite,extensions as $$
declare
 me users%rowtype; ord orders%rowtype; h handoff%rowtype; result jsonb;
 target int; driver_id int; category text:=p->>'kind'; msg text:=trim(p->>'body');
begin
 if action not in ('status','state','dispatch','note') then
   return bite.bite_v12(action,p,session_key,peer_hash);
 end if;
 select u.* into me from users u join sessions s on s.uid=u.id
 where s.token=encode(digest(session_key,'sha256'),'hex') and u.active=1 and s.expires>extract(epoch from now());
 if action='state' then
   result:=bite.bite_v12(action,p,session_key,peer_hash);
   if me.id is null or result?'error' then return result; end if;
   if me.role='rider' then
     result:=result||jsonb_build_object('dispatch',exists(select from available where uid=me.id and since_at>now()-interval '15 minutes'));
   end if;
   return result||jsonb_build_object('orders',array(
     select x||jsonb_build_object(
       'needsCode',exists(select from handoff where oid=o.id and o.rider=me.id),
       'handoff',(select pin from handoff where oid=o.id and me.id=o.customer and o.status='Picked up'),
       'messages',array(select jsonb_build_object('id',n.id,'role',n.role,'kind',n.kind,'body',n.body)
         from notes n where n.oid=o.id and (
         (n.kind='support' and (me.id=o.customer or me.role='admin')) or
         (n.kind='chat' and me.id in (o.customer,o.rider) and o.status in ('Assigned','Picked up')))
         order by n.id))
     from jsonb_array_elements(result->'orders') with ordinality t(x,pos) join orders o on o.id=(x->>'id')::int order by pos));
 end if;
 if me.id is null then return '{"error":"Sign in again."}'; end if;
 if action='dispatch' then
   if me.role<>'rider' then return '{"error":"Riders only."}'; end if;
   delete from available where uid=me.id;
   if p->>'enabled'='true' then insert into available(uid) values(me.id); end if;
   return '{"ok":true}';
 end if;
 target:=(p->>'id')::int;
 select * into ord from orders where id=target for update;
 if not found then return '{"error":"Order unavailable."}'; end if;
 if action='note' then
   if not coalesce((category='chat' and me.id in (ord.customer,ord.rider) and ord.status in ('Assigned','Picked up'))
      or (category='support' and (me.id=ord.customer or me.role='admin')),false)
      or coalesce(length(msg),0) not between 1 and 400 then return '{"error":"Invalid message or access denied."}'; end if;
   if (select count(*) from notes where oid=target and sent>now()-interval '1 minute' and role=me.role)>=12
      or (select count(*) from notes where oid=target and kind=category)>=200 then return '{"error":"Message limit reached."}'; end if;
   insert into notes(oid,kind,role,body) values(target,category,me.role,msg);
   return '{"ok":true}';
 end if;
 if p->>'next'='Delivered' and exists(select from handoff where oid=target) then
   if ord.rider is distinct from me.id or ord.status<>'Picked up' then return '{"error":"Not assigned."}'; end if;
   select * into h from handoff where oid=target for update;
   if not found or h.locked_until>now() then return '{"error":"Try again in five minutes."}'; end if;
   if h.pin is distinct from (p->>'code') then
     update handoff set tries=(tries+1)%5,locked_until=case when tries=4 then now()+interval '5 minutes' end where oid=target;
     return '{"error":"Incorrect delivery code."}';
   end if;
 end if;
 result:=bite.bite_v12(action,p,session_key,peer_hash);
 if result?'error' then return result; end if;
 if p->>'next'='Ready' then
   select a.uid into driver_id from available a join users u on u.id=a.uid
    where u.active=1 and u.role='rider' and a.since_at>now()-interval '15 minutes'
    and exists(select from sessions where uid=a.uid and expires>extract(epoch from now()))
    and not exists(select from orders where rider=a.uid and status in ('Assigned','Picked up'))
    order by a.since_at limit 1 for update of a,u skip locked;
   if found then
     update orders set rider=driver_id,status='Assigned' where id=target;
     insert into events(oid,status) values(target,'Assigned');
     delete from available where uid=driver_id;
   end if;
 elsif p->>'next'='Assigned' then delete from available where uid=me.id;
 elsif p->>'next'='Picked up' and ord.request_id like 'v13-%' and p->>'handoff'='true' then
   insert into handoff(oid,pin) values(target,lpad(((('x'||encode(gen_random_bytes(4),'hex'))::bit(32)::bigint)%1000000)::text,6,'0'));
 elsif p->>'next'='Delivered' then delete from handoff where oid=target;
 end if;
 return result;
end $$;
revoke all on function public.bite_mobile(text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.bite_mobile(text,jsonb,text,text) to service_role;
