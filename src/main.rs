use argon2::{password_hash::SaltString, Argon2, PasswordHash, PasswordHasher, PasswordVerifier};
use axum::{
    extract::{ConnectInfo, Path},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use rand::RngCore;
use rusqlite::{params, types::ValueRef, Connection, OptionalExtension};
use serde_json::{json, Value as V};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, VecDeque},
    env,
    net::{IpAddr, SocketAddr},
    sync::{LazyLock, Mutex},
    time::{Duration, Instant},
};
use tokio::sync::Semaphore;
static DUMMY: LazyLock<String> = LazyLock::new(|| hash(&random()));
static HASH_WORKERS: Semaphore = Semaphore::const_new(4);
static ATTEMPTS: LazyLock<Mutex<HashMap<IpAddr, VecDeque<Instant>>>> =
    LazyLock::new(Default::default);

fn limit(ip: IpAddr) -> Result<()> {
    let mut ips = ATTEMPTS.lock().map_err(|_| Error(503, "Please retry."))?;
    let now = Instant::now();
    ips.retain(|_, times| {
        while times
            .front()
            .is_some_and(|t| now.duration_since(*t) >= Duration::from_secs(60))
        {
            times.pop_front();
        }
        !times.is_empty()
    });
    let queue = ips.entry(ip).or_default();
    if queue.len() >= 20 {
        return Err(Error(429, "Too many attempts. Try again in a minute."));
    }
    queue.push_back(now);
    Ok(())
}
use tower_http::services::ServeDir;

struct Error(u16, &'static str);
type Result<T> = std::result::Result<T, Error>;
impl From<rusqlite::Error> for Error {
    fn from(e: rusqlite::Error) -> Self {
        if matches!(e,rusqlite::Error::SqliteFailure(ref err,_) if err.extended_code==rusqlite::ffi::SQLITE_CONSTRAINT_UNIQUE)
        {
            Error(
                409,
                "Already registered or submitted. Refresh and check your orders.",
            )
        } else {
            Error(500, "Could not update the database.")
        }
    }
}
impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (
            StatusCode::from_u16(self.0).unwrap(),
            Json(json!({"error":self.1})),
        )
            .into_response()
    }
}
fn require(ok: bool, msg: &'static str) -> Result<()> {
    if ok {
        Ok(())
    } else {
        Err(Error(400, msg))
    }
}
fn text<'a>(p: &'a V, key: &str) -> Result<&'a str> {
    let s = p[key].as_str().unwrap_or("").trim();
    require(
        !s.is_empty() && s.len() <= 300,
        "Please fill in all required fields.",
    )?;
    Ok(s)
}
fn number(p: &V, key: &str, min: i64, max: i64) -> Result<i64> {
    p[key]
        .as_i64()
        .filter(|x| *x >= min && *x <= max)
        .ok_or(Error(400, "Invalid number or quantity."))
}
fn random() -> String {
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    format!("{:x}", Sha256::digest(bytes))
}
fn digest(s: &str) -> String {
    format!("{:x}", Sha256::digest(s))
}
fn hash(s: &str) -> String {
    Argon2::default()
        .hash_password(s.as_bytes(), &SaltString::generate(&mut rand::rngs::OsRng))
        .unwrap()
        .to_string()
}
fn db() -> Result<Connection> {
    let c = Connection::open(env::var("DB_PATH").unwrap_or("biterush.sqlite".into()))?;
    c.busy_timeout(Duration::from_secs(5))?;
    c.execute_batch("PRAGMA foreign_keys=ON;")?;
    Ok(c)
}
fn rows(c: &Connection, sql: &str, args: impl rusqlite::Params) -> Result<Vec<V>> {
    let mut stmt = c.prepare(sql)?;
    let names = stmt
        .column_names()
        .iter()
        .map(|n| n.to_string())
        .collect::<Vec<_>>();
    let mut records = stmt.query(args)?;
    let mut out = vec![];
    while let Some(row) = records.next()? {
        let mut obj = json!({});
        for (i, name) in names.iter().enumerate() {
            obj[name.as_str()] = match row.get_ref(i)? {
                ValueRef::Integer(x) => json!(x),
                ValueRef::Real(x) => json!(x),
                ValueRef::Text(x) => json!(String::from_utf8_lossy(x)),
                _ => V::Null,
            }
        }
        out.push(obj)
    }
    Ok(out)
}
fn init() -> Result<()> {
    let mut c = db()?;
    let tx = c.transaction()?;
    tx.execute_batch(include_str!("../schema.sql"))?;
    if tx.query_row("SELECT count(*) FROM users", [], |r| r.get::<_, i64>(0))? == 0 {
        tx.execute_batch(include_str!("../seed.sql"))?;
        let pass = random();
        let encoded = hash(&pass);
        for (name, role) in [
            ("Ruturaj", "customer"),
            ("Rider", "rider"),
            ("Admin", "admin"),
        ] {
            tx.execute(
                "INSERT INTO users(name,email,hash,role) VALUES(?,?,?,?)",
                params![name, format!("{role}@bite.test"), encoded, role],
            )?;
        }
        tx.execute("INSERT INTO users(name,email,hash,role,shop) SELECT name,'shop'||id||'@bite.test',?,'restaurant',id FROM shops",[&encoded])?;
        std::fs::write(
            env::var("ACCESS_FILE").unwrap_or(".local-access.txt".into()),
            format!("Local demo password for seeded accounts: {pass}\n"),
        )
        .map_err(|_| Error(500, "Cannot create demo access file"))?;
    }
    tx.commit()?;
    Ok(())
}
fn token(h: &HeaderMap) -> String {
    digest(
        h.get("cookie")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .split(';')
            .find_map(|v| v.trim().strip_prefix("br="))
            .unwrap_or(""),
    )
}
fn user(c: &Connection, h: &HeaderMap) -> Result<V> {
    Ok(rows(c,"SELECT u.id,name,email,role,shop FROM sessions s JOIN users u ON s.uid=u.id WHERE token=? AND expires>unixepoch() AND active=1",[token(h)])?.pop().unwrap_or(V::Null))
}
async fn state(h: HeaderMap) -> Result<Json<V>> {
    let c = db()?;
    let u = user(&c, &h)?;
    let role = u["role"].as_str().unwrap_or("");
    let admin = role == "admin";
    let shops=rows(&c,"SELECT s.*,round(avg(o.rating),1) as stars,count(o.rating) as ratings FROM shops s LEFT JOIN orders o ON s.id=o.shop WHERE approved=1 OR ? OR s.id=? GROUP BY s.id ORDER BY s.id",params![admin,u["shop"]])?;
    let menu=rows(&c,"SELECT m.* FROM menu m JOIN shops s ON m.shop=s.id WHERE (s.approved=1 AND m.available=1) OR ? OR s.id=?",params![admin,u["shop"]])?;
    let orders=rows(&c,"SELECT o.*,s.name AS restaurant,s.area,r.name AS driver FROM orders o JOIN shops s ON s.id=o.shop LEFT JOIN users r ON r.id=o.rider WHERE ?1='admin' OR (?1='customer' AND o.customer=?2) OR (?1='restaurant' AND o.shop=?3) OR (?1='rider' AND (o.rider=?2 OR (o.status='Ready' AND o.rider IS NULL))) ORDER BY o.id DESC",params![role,u["id"],u["shop"]])?;
    let mut visible = vec![];
    for mut o in orders {
        if role == "rider" && o["rider"].is_null() {
            o["phone"] = V::Null;
            o["address"] = V::Null;
        }
        o["items"] = serde_json::from_str(o["items"].as_str().unwrap()).unwrap_or(V::Null);
        o["events"] = json!(rows(
            &c,
            "SELECT status,at FROM events WHERE oid=? ORDER BY id",
            params![o["id"]]
        )?);
        visible.push(o)
    }
    let accounts = if admin {
        rows(&c, "SELECT id,name,email,role,active FROM users", [])?
    } else {
        vec![]
    };
    let commission: i64 = c.query_row("SELECT commission FROM config", [], |r| r.get(0))?;
    let reviews = rows(
        &c,
        "SELECT shop,rating,review FROM orders WHERE rating IS NOT NULL ORDER BY id DESC",
        [],
    )?;
    let addresses = rows(
        &c,
        "SELECT id,label,area,street,phone FROM addresses WHERE uid=?",
        params![u["id"]],
    )?;
    let applications = rows(
        &c,
        "SELECT * FROM applications WHERE uid=? OR ?",
        params![u["id"], admin],
    )?;
    Ok(Json(
        json!({"user":u,"shops":shops,"menu":menu,"orders":visible,"accounts":accounts,"commission":commission,"reviews":reviews,"addresses":addresses,"applications":applications}),
    ))
}

fn checkout(c: &Connection, p: &V, uid: i64) -> Result<i64> {
    require(
        !c.prepare("SELECT 1 FROM applications WHERE uid=?")?
            .exists([uid])?,
        "Partner application pending.",
    )?;
    let key = text(p, "key")?;
    if let Some(id) = c
        .query_row(
            "SELECT id FROM orders WHERE customer=? AND request_id=?",
            params![uid, key],
            |r| r.get(0),
        )
        .optional()?
    {
        return Ok(id);
    }
    let shop = number(p, "shop", 1, 1000000)?;
    let lines = p["items"].as_array().ok_or(Error(400, "Empty bag."))?;
    require(!lines.is_empty() && lines.len() <= 40, "Choose 1–40 items.")?;
    let mut total = 0;
    let mut items = vec![];
    for line in lines {
        let qty = number(line, "qty", 1, 20)?;
        let mut item=rows(c,"SELECT m.id,m.name,m.price FROM menu m JOIN shops s ON m.shop=s.id JOIN users u ON u.shop=s.id WHERE m.id=? AND s.id=? AND m.available AND s.approved AND s.opened AND u.active",params![line["id"],shop])?.pop().ok_or(Error(409,"This item is unavailable. Refresh your bag."))?;
        item["qty"] = json!(qty);
        total += item["price"].as_i64().unwrap() * qty;
        items.push(item)
    }
    let discount = match p["coupon"].as_str().unwrap_or("") {
        "" => 0,
        "RUSH20" if total >= 199 => (total / 5).min(100),
        _ => return Err(Error(400, "RUSH20 requires ₹199 of food.")),
    };
    require(
        p["total"] == json!(total - discount + 35),
        "Prices changed. Review your bag.",
    )?;
    let phone = text(p, "phone")?;
    require(
        phone.len() == 10 && phone.bytes().all(|x| x.is_ascii_digit()),
        "Enter a 10-digit phone number.",
    )?;
    let payment = text(p, "payment")?;
    require(
        matches!(payment, "Cash on delivery" | "Test payment"),
        "Invalid payment.",
    )?;
    c.execute("INSERT INTO orders(customer,shop,items,address,phone,subtotal,discount,fee,commission,payment,status,request_id) VALUES(?,?,?,?,?,?,?,35,(SELECT commission FROM config),?,'Placed',?)",params![uid,shop,json!(items),text(p,"address")?,phone,total,discount,payment,key])?;
    let id = c.last_insert_rowid();
    c.execute("INSERT INTO events(oid,status) VALUES(?,'Placed')", [id])?;
    Ok(id)
}
fn transition(c: &Connection, p: &V, u: &V) -> Result<()> {
    let next = text(p, "next")?;
    let id = number(p, "id", 1, i64::MAX)?;
    let o = rows(
        c,
        "SELECT status,customer,shop,rider FROM orders WHERE id=?",
        [id],
    )?
    .pop()
    .ok_or(Error(404, "Order not found."))?;
    let allowed = match (
        u["role"].as_str().unwrap_or(""),
        o["status"].as_str().unwrap_or(""),
        next,
    ) {
        ("customer", "Placed", "Cancelled") => o["customer"] == u["id"],
        ("restaurant", "Placed", "Preparing" | "Declined")
        | ("restaurant", "Preparing", "Ready") => o["shop"] == u["shop"],
        ("rider", "Ready", "Assigned") => o["rider"].is_null(),
        ("rider", "Assigned", "Picked up") | ("rider", "Picked up", "Delivered") => {
            o["rider"] == u["id"]
        }
        _ => false,
    };
    if !allowed {
        return Err(Error(
            409,
            "Order changed or permission denied. Refresh and try again.",
        ));
    }
    c.execute("UPDATE orders SET status=?1,rider=CASE WHEN ?1='Assigned' THEN ?2 ELSE rider END,lat=NULL,lng=NULL,updated=NULL WHERE id=?3",params![next,u["id"],id])?;
    c.execute(
        "INSERT INTO events(oid,status) VALUES(?,?)",
        params![id, next],
    )?;
    Ok(())
}
fn execute(action: String, h: HeaderMap, p: V) -> Result<Response> {
    let mut conn = db()?;
    // Never hold the SQLite writer lock during password hashing or verification.
    let invalid = || Error(401, "Invalid login or inactive account.");
    enum Auth {
        New(String, String),
        Existing(i64, String),
    }
    let auth = if matches!(action.as_str(), "register" | "login") {
        let email = text(&p, "email")?.to_lowercase();
        let pass = text(&p, "password")?;
        require(
            email.contains('@') && pass.len() >= 8,
            "Provide email and at least 8 password characters.",
        )?;
        if action == "register" {
            text(&p, "name")?;
            Some(Auth::New(email, hash(pass)))
        } else {
            let record = conn
                .query_row(
                    "SELECT id,hash FROM users WHERE email=? AND active=1",
                    [email],
                    |row| Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?)),
                )
                .optional()?;
            let encoded = record
                .as_ref()
                .map(|(_, s)| s.as_str())
                .unwrap_or_else(|| DUMMY.as_str());
            let parsed = PasswordHash::new(encoded).map_err(|_| invalid())?;
            Argon2::default()
                .verify_password(pass.as_bytes(), &parsed)
                .map_err(|_| invalid())?;
            let (uid, encoded) = record.ok_or_else(invalid)?;
            Some(Auth::Existing(uid, encoded))
        }
    } else {
        None
    };
    let c = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let mut cookie = None;
    let mut result = json!({"ok":true});
    if let Some(auth) = auth {
        let uid = match auth {
            Auth::New(email, encoded) => {
                c.execute(
                    "INSERT INTO users(name,email,role,hash) VALUES(?,?,'customer',?)",
                    params![text(&p, "name")?, email, encoded],
                )?;
                c.last_insert_rowid()
            }
            Auth::Existing(uid, encoded) => c
                .query_row(
                    "SELECT id FROM users WHERE id=? AND hash=? AND active=1",
                    params![uid, encoded],
                    |r| r.get::<_, i64>(0),
                )
                .optional()?
                .ok_or_else(invalid)?,
        };
        let raw = random();
        c.execute(
            "DELETE FROM sessions WHERE token=? OR expires<=unixepoch()",
            [token(&h)],
        )?;
        c.execute(
            "INSERT INTO sessions(token,uid,expires) VALUES(?,?,unixepoch()+28800)",
            params![digest(&raw), uid],
        )?;
        cookie = Some(format!(
            "br={raw}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800"
        ))
    } else if action == "logout" {
        c.execute("DELETE FROM sessions WHERE token=?", [token(&h)])?;
        cookie = Some("br=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0".into())
    } else {
        let u = user(&c, &h)?;
        let uid = u["id"].as_i64().ok_or(Error(401, "Sign in to continue."))?;
        match (u["role"].as_str().unwrap_or(""), action.as_str()) {
            ("customer", "address" | "apply") => {
                let area = text(&p, "area")?;
                let phone = text(&p, "phone")?;
                require(
                    matches!(area, "Patia" | "Saheed Nagar" | "Chandrasekharpur")
                        && phone.len() == 10
                        && phone.bytes().all(|x| x.is_ascii_digit()),
                    "Check area and phone.",
                )?;
                if action == "address" {
                    let label = text(&p, "label")?;
                    require(
                        c.query_row(
                            "SELECT count(*) FROM addresses WHERE uid=? AND label<>?",
                            params![uid, label],
                            |r| r.get::<_, i64>(0),
                        )? < 10,
                        "Limit of 10 addresses.",
                    )?;
                    c.execute("INSERT INTO addresses(uid,label,area,street,phone) VALUES(?,?,?,?,?) ON CONFLICT(uid,label) DO UPDATE SET area=excluded.area,street=excluded.street,phone=excluded.phone",params![uid,label,area,text(&p,"street")?,phone])?;
                } else {
                    let kind = text(&p, "kind")?;
                    require(
                        matches!(kind, "restaurant" | "rider")
                            && !c
                                .prepare("SELECT 1 FROM orders WHERE customer=?")?
                                .exists([uid])?,
                        "Use a new account for partner registration.",
                    )?;
                    c.execute(
                        "INSERT INTO applications VALUES(?,?,?,?,?,?)",
                        params![
                            uid,
                            kind,
                            text(&p, "title")?,
                            area,
                            text(&p, "category")?,
                            phone
                        ],
                    )?;
                }
            }
            ("customer", "remove_address") => {
                require(
                    c.execute(
                        "DELETE FROM addresses WHERE id=? AND uid=?",
                        params![p["id"], uid],
                    )? == 1,
                    "Address unavailable.",
                )?;
            }
            ("admin", "review_partner") => {
                let id = number(&p, "id", 1, i64::MAX)?;
                let a=rows(&c,"SELECT a.* FROM applications a JOIN users u ON a.uid=u.id WHERE a.uid=? AND u.active=1 AND u.role='customer'",[id])?.pop().ok_or(Error(400,"Application unavailable."))?;
                let decision = text(&p, "decision")?;
                require(
                    matches!(decision, "approve" | "reject"),
                    "Invalid decision.",
                )?;
                if decision == "approve" {
                    let shop = if a["kind"] == "restaurant" {
                        let photo = [
                            "Biryani",
                            "Burgers",
                            "Pizza",
                            "South Indian",
                            "North Indian",
                            "Momos",
                            "Desserts",
                            "Healthy",
                            "Chinese",
                        ]
                        .iter()
                        .position(|s| a["category"] == *s)
                        .ok_or(Error(400, "Invalid category."))?;
                        c.execute("INSERT INTO shops(name,area,category,photo,eta,approved) VALUES(?,?,?,?,30,1)",params![text(&a,"title")?,text(&a,"area")?,text(&a,"category")?,photo])?;
                        Some(c.last_insert_rowid())
                    } else {
                        None
                    };
                    c.execute(
                        "UPDATE users SET role=?,shop=? WHERE id=?",
                        params![text(&a, "kind")?, shop, id],
                    )?;
                    c.execute("DELETE FROM sessions WHERE uid=?", [id])?;
                }
                c.execute("DELETE FROM applications WHERE uid=?", [id])?;
            }
            ("customer", "order") => result = json!({"id":checkout(&c,&p,uid)?}),
            (_, "status") => transition(&c, &p, &u)?,
            ("customer", "rate") => {
                require(c.execute("UPDATE orders SET rating=?,review=? WHERE id=? AND customer=? AND status='Delivered' AND rating IS NULL",params![number(&p,"rating",1,5)?,text(&p,"review")?,p["id"],uid])?==1,"Rating unavailable.")?;
            }
            ("restaurant", "open") => {
                c.execute(
                    "UPDATE shops SET opened=1-opened WHERE id=?",
                    params![u["shop"]],
                )?;
            }
            ("restaurant", "item") => {
                let price = number(&p, "price", 1, 5000)?;
                let name = text(&p, "name")?;
                let photo = number(&p, "photo", 0, 8)?;
                let veg = p["veg"] == true;
                if p["id"].is_null() {
                    c.execute(
                        "INSERT INTO menu(shop,name,price,veg,photo) VALUES(?,?,?,?,?)",
                        params![u["shop"], name, price, veg, photo],
                    )?;
                } else {
                    require(
                        c.execute(
                            "UPDATE menu SET name=?,price=?,veg=?,photo=? WHERE id=? AND shop=?",
                            params![name, price, veg, photo, p["id"], u["shop"]],
                        )? == 1,
                        "Unknown menu item.",
                    )?;
                }
            }
            ("restaurant", "toggle") => {
                require(
                    c.execute(
                        "UPDATE menu SET available=1-available WHERE id=? AND shop=?",
                        params![p["id"], u["shop"]],
                    )? == 1,
                    "Unknown menu item.",
                )?;
            }

            ("rider", "position") => {
                let lat = p["lat"]
                    .as_f64()
                    .filter(|n| n.abs() <= 90.)
                    .ok_or(Error(400, "Invalid latitude."))?;
                let lng = p["lng"]
                    .as_f64()
                    .filter(|n| n.abs() <= 180.)
                    .ok_or(Error(400, "Invalid longitude."))?;
                require(c.execute("UPDATE orders SET lat=?,lng=?,updated=unixepoch() WHERE id=? AND rider=? AND status='Picked up'",params![lat,lng,p["id"],uid])?==1,"Delivery not active.")?;
            }
            ("admin", "approve") => {
                c.execute(
                    "UPDATE shops SET approved=1-approved WHERE id=?",
                    params![p["id"]],
                )?;
            }
            ("admin", "commission") => {
                c.execute(
                    "UPDATE config SET commission=?",
                    [number(&p, "value", 0, 50)?],
                )?;
            }
            ("admin", "user") => {
                let id = number(&p, "id", 1, i64::MAX)?;
                require(id != uid, "You cannot disable yourself.")?;
                require(c.query_row("SELECT count(*) FROM orders WHERE status NOT IN ('Delivered','Cancelled','Declined') AND (customer=?1 OR rider=?1 OR shop=(SELECT shop FROM users WHERE id=?1))",[id],|r|r.get::<_,i64>(0))?==0,"Finish active orders before changing access.")?;
                c.execute("UPDATE users SET active=1-active WHERE id=?", [id])?;
                c.execute("DELETE FROM sessions WHERE uid=?", [id])?;
            }
            _ => return Err(Error(403, "Permission denied.")),
        }
    }
    c.commit()?;
    let mut response = Json(result).into_response();
    if let Some(value) = cookie {
        response
            .headers_mut()
            .insert("set-cookie", value.parse().unwrap());
    }
    Ok(response)
}
async fn handle(
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Path(action): Path<String>,
    h: HeaderMap,
    Json(p): Json<V>,
) -> Result<Response> {
    if !h.contains_key("x-biterush") {
        return Err(Error(403, "Use the BiteRush app."));
    }
    let permit = if matches!(action.as_str(), "login" | "register") {
        limit(peer.ip())?;
        Some(
            HASH_WORKERS
                .try_acquire()
                .map_err(|_| Error(429, "Login busy. Please retry shortly."))?,
        )
    } else {
        None
    };
    tokio::task::spawn_blocking(move || {
        let _permit = permit;
        execute(action, h, p)
    })
    .await
    .map_err(|_| Error(500, "Please retry."))?
}
#[tokio::main]
async fn main() {
    if let Err(e) = init() {
        panic!("{}", e.1)
    }
    LazyLock::force(&DUMMY);
    let app = Router::new()
        .route("/api/state", get(state))
        .route("/api/{action}", post(handle))
        .fallback_service(ServeDir::new("dist"));
    let listener = tokio::net::TcpListener::bind("0.0.0.0:5184").await.unwrap();
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
    .unwrap()
}
