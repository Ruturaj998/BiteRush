create schema bite;
revoke all on schema bite from public,anon,authenticated;
set local search_path=	bite,pg_catalog;

CREATE TABLE IF NOT EXISTS shops(id serial PRIMARY KEY,name TEXT,area TEXT,category TEXT,photo INTEGER,eta INTEGER,approved INTEGER DEFAULT 0,opened INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS users(id serial PRIMARY KEY,name TEXT,email TEXT UNIQUE,hash TEXT NOT NULL,role TEXT,shop INTEGER REFERENCES shops,active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER REFERENCES users,expires INTEGER);
CREATE TABLE IF NOT EXISTS menu(id serial PRIMARY KEY,shop INTEGER REFERENCES shops,name TEXT,price INTEGER,veg INTEGER,photo INTEGER,available INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS config(id serial PRIMARY KEY,commission INTEGER);
INSERT INTO config VALUES(1,10);
CREATE TABLE IF NOT EXISTS orders(id serial PRIMARY KEY,customer INTEGER REFERENCES users,shop INTEGER REFERENCES shops,rider INTEGER REFERENCES users,items jsonb,address TEXT,phone TEXT,subtotal INTEGER,discount INTEGER,fee INTEGER,commission INTEGER,payment TEXT,status TEXT,created INTEGER DEFAULT(floor(extract(epoch from now()))),lat REAL,lng REAL,updated INTEGER,rating INTEGER,review TEXT,request_id TEXT,UNIQUE(customer,request_id));
CREATE TABLE IF NOT EXISTS events(id serial PRIMARY KEY,oid INTEGER REFERENCES orders,status TEXT,at INTEGER DEFAULT(floor(extract(epoch from now()))));
INSERT INTO shops(id,name,area,category,photo,eta,approved) VALUES
(1,'Dum & Spice','Patia','Biryani',0,25,1),(2,'Stack House','Saheed Nagar','Burgers',1,30,1),(3,'Crust Club','Patia','Pizza',2,22,1),(4,'The Dosa Co.','Chandrasekharpur','South Indian',3,18,1),(5,'Copper Kadai','Patia','North Indian',4,28,1),(6,'Momo Lane','Saheed Nagar','Momos',5,24,1),(7,'Scoop Theory','Patia','Desserts',6,15,1),(8,'Green Room','Chandrasekharpur','Healthy',7,20,1),(9,'Wok Street','Saheed Nagar','Chinese',8,32,1),(10,'Bowl Stories','Patia','Healthy',7,28,0);
INSERT INTO menu(shop,name,price,veg,photo) VALUES
(1,'Chicken dum biryani',249,0,0),(1,'Paneer butter masala',209,1,4),(1,'Vegetable biryani',189,1,0),
(2,'Classic chicken burger',179,0,1),(2,'Paneer crunch burger',169,1,1),(2,'Chocolate sundae',139,1,6),
(3,'Margherita pizza',249,1,2),(3,'Double cheese pizza',299,1,2),(3,'Garden salad',159,1,7),
(4,'Masala dosa',99,1,3),(4,'Ghee roast dosa',129,1,3),(4,'Mysore masala dosa',149,1,3),
(5,'Paneer butter masala',229,1,4),(5,'Chicken biryani',289,0,0),(5,'Kadai paneer',199,1,4),
(6,'Steamed veg momos',119,1,5),(6,'Chicken momos',149,0,5),(6,'Chilli garlic noodles',169,1,8),
(7,'Brownie sundae',169,1,6),(7,'Double chocolate sundae',189,1,6),
(8,'Avocado quinoa bowl',249,1,7),(8,'Garden salad',159,1,7),
(9,'Vegetable hakka noodles',159,1,8),(9,'Chicken noodles',189,0,8),(9,'Steamed momos',129,1,5),
(10,'Avocado salad',219,1,7);
create table attempts (peer text primary key, n int, until_at timestamptz);
grant usage on schema bite to service_role;
grant select,insert,update,delete on all tables in schema bite to service_role;
grant usage on all sequences in schema bite to service_role;
do $$ declare t text; begin
 for t in select tablename from pg_tables where schemaname='bite' loop
 execute format('alter table bite.%I enable row level security',t);
 end loop;
end $$;
create function public.bite_api(action text,p jsonb,session_key text,peer_hash text) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,bite,extensions as $$
declare
 me users%rowtype; ord orders%rowtype; dish menu%rowtype;
 now_s bigint:=floor(extract(epoch from now()));
 mail text:=lower(trim(p->>'email')); pw text:=p->>'password';
 sid text:=encode(digest(session_key,'sha256'),'hex');
 raw text; attempts_n int; item jsonb; lines jsonb:='[]'; quantity int; amount int:=0; promo int:=0;
 oid int; dest text:=p->>'next'; shop_id int;
begin
 if action in ('login','register') then
   delete from attempts where until_at<now();
   insert into attempts values(peer_hash,1,now()+interval '1 minute')
   on conflict(peer) do update set n=attempts.n+1 returning n into attempts_n;
   if attempts_n>20 then return '{"error":"Too many attempts. Try again in a minute."}'; end if;
   if coalesce(mail,'') !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' or length(mail)>254 or coalesce(length(pw),0)<8 or octet_length(pw)>72 then
    return '{"error":"Enter an email and a password of 8–72 bytes."}'; end if;
   if action='register' then
    if coalesce(length(trim(p->>'name')),0) not between 1 and 80 then return '{"error":"Enter your name."}'; end if;
    insert into users(name,email,role,hash) values(trim(p->>'name'),mail,'customer',crypt(pw,gen_salt('bf',11))) on conflict(email) do nothing returning * into me;
    if not found then return '{"error":"Could not register. Try signing in."}'; end if;
   else
    select * into me from users where email=mail and active=1 for share;
    if crypt(pw,coalesce(me.hash,gen_salt('bf',11))) is distinct from me.hash then return '{"error":"Invalid login or inactive account."}'; end if;
   end if;
   delete from sessions where expires<=now_s or token=sid;
   raw:=encode(gen_random_bytes(32),'hex');
   insert into sessions(token,uid,expires) values(encode(digest(raw,'sha256'),'hex'),me.id,now_s+28800);
   return jsonb_build_object('token',raw);
 end if;
 if action='logout' then delete from sessions where token=sid; return '{"ok":true}'; end if;
 select u.* into me from users u join sessions s on u.id=s.uid where s.token=sid and s.expires>now_s and u.active=1 for share of u;
 if action='state' then
 return jsonb_build_object(
 'user',case when me.id is not null then to_jsonb(me)-'hash' end,
 'shops',array(select to_jsonb(s)||jsonb_build_object('stars',round(avg(o.rating),1),'ratings',count(o.rating))
 from shops s left join orders o on o.shop=s.id where s.approved=1 or me.role='admin' or s.id=me.shop group by s.id order by s.id),
 'menu',array(select to_jsonb(m) from menu m join shops s on s.id=m.shop where (m.available=1 and s.approved=1) or me.role='admin' or m.shop=me.shop order by m.id),
 'orders',array(select (to_jsonb(o)-'request_id') ||
 case when me.role='rider' and o.rider is null then '{"address":null,"phone":null,"customer":null}'::jsonb else '{}'::jsonb end ||
 jsonb_build_object('restaurant',s.name,'area',s.area,'driver',r.name,'events',array(select jsonb_build_object('status',e.status,'at',e.at) from events e where e.oid=o.id order by e.id))
 from orders o join shops s on o.shop=s.id left join users r on r.id=o.rider
 where me.role='admin' or o.customer=me.id or o.shop=me.shop or (me.role='rider' and (o.rider=me.id or o.status='Ready')) order by o.id desc),
 'accounts',array(select to_jsonb(u)-'hash' from users u where me.role='admin' order by u.id),
 'commission',(select commission from config),
 'reviews',array(select jsonb_build_object('shop',shop,'rating',rating,'review',review) from orders where rating is not null order by id desc));
 end if;
 if me.id is null then return '{"error":"Sign in to continue."}'; end if;
 oid:=(p->>'id')::int;
 if action='order' and me.role='customer' then
  perform pg_advisory_xact_lock(1,me.id);
  select * into ord from orders where customer=me.id and request_id=p->>'key';
  if found then return jsonb_build_object('id',ord.id); end if;
  shop_id:=(p->>'shop')::int;
  if coalesce(jsonb_array_length(p->'items'),0) not between 1 and 40 or coalesce(length(p->>'key'),0) not between 1 and 100
   or coalesce(p->>'phone','') !~ '^[0-9]{10}$' or coalesce(length(trim(p->>'address')),0) not between 1 and 300
   or coalesce(p->>'payment','') not in ('Cash on delivery','Test payment') then return '{"error":"Check your bag and delivery details."}'; end if;
  for item in select value from jsonb_array_elements(p->'items') loop
    quantity:=(item->>'qty')::int;
    select m.* into dish from menu m join shops s on s.id=m.shop join users u on u.shop=s.id
    where m.id=(item->>'id')::int and m.shop=shop_id and m.available=1 and s.approved=1 and s.opened=1 and u.active=1 for share;
    if not found or coalesce(quantity,0) not between 1 and 20 then return '{"error":"Item unavailable or invalid quantity."}'; end if;
    amount:=amount+dish.price*quantity;
    lines:=lines||jsonb_build_object('id',dish.id,'name',dish.name,'price',dish.price,'qty',quantity);
  end loop;
  if p->>'coupon'='RUSH20' and amount>=199 then promo:=least(100,amount/5);
  elsif coalesce(p->>'coupon','')<>'' then return '{"error":"Invalid offer."}'; end if;
  if (p->>'total')::int is distinct from amount-promo+35 then return '{"error":"Review the updated total."}'; end if;
  insert into orders(customer,shop,items,address,phone,subtotal,discount,fee,commission,payment,status,request_id)
  values(me.id,shop_id,lines,p->>'address',p->>'phone',amount,promo,35,(select commission from config),p->>'payment','Placed',p->>'key') returning id into oid;
  insert into events(oid,status) values(oid,'Placed');
  return jsonb_build_object('id',oid);
 elsif action='status' then
  select * into ord from orders where id=oid for update;
  if not coalesce(
   (ord.customer=me.id and ord.status='Placed' and dest='Cancelled') or
   (ord.shop=me.shop and ((ord.status='Placed' and dest in ('Declined','Preparing')) or (ord.status='Preparing' and dest='Ready'))) or
   (me.role='rider' and ((ord.status='Ready' and dest='Assigned' and ord.rider is null) or
   (ord.rider=me.id and ((ord.status='Assigned' and dest='Picked up') or (ord.status='Picked up' and dest='Delivered'))))),false)
  then return '{"error":"Order changed or permission denied."}'; end if;
  update orders set status=dest,rider=case when dest='Assigned' then me.id else rider end,lat=null,lng=null,updated=null where id=oid;
  insert into events(oid,status) values(oid,dest);
 elsif action='rate' and me.role='customer' and (p->>'rating')::int between 1 and 5 and length(trim(p->>'review')) between 1 and 300 then
  update orders set rating=(p->>'rating')::int,review=p->>'review' where id=oid and customer=me.id and status='Delivered' and rating is null;
 elsif action='position' and me.role='rider' and abs((p->>'lat')::float)<=90 and abs((p->>'lng')::float)<=180 then
  update orders set lat=(p->>'lat')::float,lng=(p->>'lng')::float,updated=now_s where id=oid and rider=me.id and status='Picked up';
 elsif me.role='restaurant' and action='open' then update shops set opened=1-opened where id=me.shop;
 elsif me.role='restaurant' and action='toggle' then update menu set available=1-available where id=oid and shop=me.shop;
 elsif me.role='restaurant' and action='item' and (p->>'price')::int between 1 and 5000 and (p->>'photo')::int between 0 and 8 and length(trim(p->>'name')) between 1 and 120 then
  if oid is null then
   insert into menu(shop,name,price,veg,photo) values(me.shop,p->>'name',(p->>'price')::int,coalesce((p->>'veg')::boolean,false)::int,(p->>'photo')::int);
  else
   update menu set name=p->>'name',price=(p->>'price')::int,veg=coalesce((p->>'veg')::boolean,false)::int,photo=(p->>'photo')::int where id=oid and shop=me.shop;
  end if;
 elsif me.role='admin' and action='approve' then update shops set approved=1-approved where id=oid;
 elsif me.role='admin' and action='commission' and (p->>'value')::int between 0 and 50 then update config set commission=(p->>'value')::int;
 elsif me.role='admin' and action='user' and oid<>me.id then
  perform 1 from users where id=oid for update;
  if exists(select 1 from orders where status not in ('Delivered','Declined','Cancelled') and (customer=oid or rider=oid or shop=(select shop from users where id=oid))) then return '{"error":"Finish active orders first."}'; end if;
  delete from sessions where uid=oid;
  update users set active=1-active where id=oid;
 else return '{"error":"Invalid request or permission denied."}';
 end if;
 if not found then return '{"error":"Change unavailable."}'; end if;
 return '{"ok":true}';
end $$;
revoke all on function public.bite_api(text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.bite_api(text,jsonb,text,text) to service_role;
