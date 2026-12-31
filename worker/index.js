const fleet = [
{id:'swift',name:'Maruti Suzuki Swift',category:'Hatchback',rate:1499,seats:5,gear:'Manual',fuel:'Petrol',color:'#e95c4e',kind:'compact'},
{id:'creta',name:'Hyundai Creta',category:'SUV',rate:2799,seats:5,gear:'Automatic',fuel:'Petrol',color:'#c4d3d7',kind:'suv'},
{id:'city',name:'Honda City',category:'Sedan',rate:2299,seats:5,gear:'Automatic',fuel:'Petrol',color:'#667c91',kind:'sedan'},
{id:'thar',name:'Mahindra Thar',category:'SUV',rate:3499,seats:4,gear:'Manual',fuel:'Diesel',color:'#5b7765',kind:'suv'},
{id:'innova',name:'Toyota Innova Crysta',category:'MPV',rate:3999,seats:7,gear:'Manual',fuel:'Diesel',color:'#b6b9bd',kind:'suv'},
{id:'nexon',name:'Tata Nexon EV',category:'Electric',rate:2899,seats:5,gear:'Automatic',fuel:'Electric',color:'#8cb6bd',kind:'compact'},
{id:'activa',name:'Honda Activa',category:'Scooter',rate:399,seats:2,gear:'Automatic',fuel:'Petrol',color:'#b6beca',kind:'scooter',vehicleType:'bike'},
{id:'passion',name:'Hero Passion',category:'Commuter',rate:449,seats:2,gear:'Manual',fuel:'Petrol',color:'#b33334',kind:'commuter',vehicleType:'bike'},
{id:'apache',name:'TVS Apache',category:'Sport',rate:699,seats:2,gear:'Manual',fuel:'Petrol',color:'#d4d9df',kind:'sport',vehicleType:'bike'},
{id:'pulsar',name:'Bajaj Pulsar',category:'Sport',rate:649,seats:2,gear:'Manual',fuel:'Petrol',color:'#263f75',kind:'sport',vehicleType:'bike'},
{id:'royal-enfield',name:'Royal Enfield Classic 350',category:'Cruiser',rate:999,seats:2,gear:'Manual',fuel:'Petrol',color:'#596c4d',kind:'cruiser',vehicleType:'bike'},
{id:'shine',name:'Honda Shine',category:'Commuter',rate:499,seats:2,gear:'Manual',fuel:'Petrol',color:'#2f414e',kind:'commuter',vehicleType:'bike'},
{id:'splendor',name:'Hero Splendor',category:'Commuter',rate:449,seats:2,gear:'Manual',fuel:'Petrol',color:'#864342',kind:'commuter',vehicleType:'bike'}
];
const locations=['Delhi','Mumbai','Bengaluru','Indore','Jaipur','Pune'];
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const dates=(a,b)=> {if(!/^\d{4}-\d{2}-\d{2}$/.test(a||'')||!/^\d{4}-\d{2}-\d{2}$/.test(b||''))return 0;let x=new Date(a),y=new Date(b);if(!Number.isFinite(+x)||!Number.isFinite(+y)||x.toISOString().slice(0,10)!==a||y.toISOString().slice(0,10)!==b)return 0;let d=(y-x)/86400000;return d>=1&&d<=90?d:0;};
const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
const hourlyRate=rate=>Math.ceil(rate/80)*10;
const istNow=()=>new Date(Date.now()+19800000).toISOString().slice(0,16);
function rentalLength(a,b,unit){
 if(unit==='day')return a>=today()?dates(a,b):0;
 if(unit!=='hour'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(a||'')||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(b||'')||a<istNow())return 0;
 const x=new Date(a+'Z'),y=new Date(b+'Z');
 if(!Number.isFinite(+x)||!Number.isFinite(+y)||x.toISOString().slice(0,16)!==a||y.toISOString().slice(0,16)!==b)return 0;
 const hours=(y-x)/3600000;return Number.isInteger(hours)&&hours>=1&&hours<=24?hours:0;
}
async function cars(db){const {results}=await db.prepare('SELECT * FROM fleet_settings').all();return fleet.map(c=>{const s=results.find(x=>x.car_id===c.id);const rate=s?.rate??c.rate;return {...c,active:s?s.active===1:true,rate,hourlyRate:hourlyRate(rate)}})}
// Preserve the original booking and store a single immutable completed-return record.
const returnSchema="CREATE TABLE IF NOT EXISTS booking_returns (booking_id TEXT PRIMARY KEY, actual_pickup TEXT NOT NULL, actual_return TEXT NOT NULL, original_amount INTEGER NOT NULL, final_amount INTEGER NOT NULL, billable_hours INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)";
function wallTime(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return NaN;
 const d=new Date(value+'Z');return Number.isFinite(+d)&&d.toISOString().slice(0,16)===value?+d:NaN;
}
function bookedTime(value){return wallTime(value.length===10?value+'T00:00':value)}
function calculateReturn(b,a,z){
 const start=wallTime(a),end=wallTime(z),bookedStart=bookedTime(b.pickup),bookedEnd=bookedTime(b.return_date);
 if(![start,end,bookedStart,bookedEnd].every(Number.isFinite)||start<bookedStart||end<=start||end>bookedEnd||end>Date.now()+19800000)return null;
 const hours=Math.ceil((end-start)/3600000),hourly=b.pickup.includes('T'),original=Number(b.amount);
 const duration=(bookedEnd-bookedStart)/(hourly?3600000:86400000);
 if(!Number.isFinite(original)||original<0||duration<=0)return null;
 const price=original/duration;
 const fullDays=Math.floor(hours/24),remainder=hours%24;
 const charge=hourly?hours*price:fullDays*price+Math.min(price,remainder*hourlyRate(price));
 const finalAmount=Math.min(original,Math.round(charge));
 return {billableHours:hours,originalAmount:original,finalAmount,savings:original-finalAmount};
}
async function api(req,env,url){
 const db=env.DB;if(!db)return json({error:'Database binding is unavailable.'},503);
 const path=url.pathname, method=req.method;
 if(method!=='GET'&&req.headers.get('origin')&&req.headers.get('origin')!==url.origin)return json({error:'Invalid origin'},403);
 // Idempotent migration, no removal or modification of original records.
 if(['/api/cars','/api/bookings','/api/admin','/api/admin/booking'].includes(path))await db.prepare(returnSchema).bind().run();
 if(path==='/api/cars'&&method==='GET'){
  const type=url.searchParams.get('type')||'car';if(!['car','bike'].includes(type))return json({error:'Invalid vehicle type.'},400);const items=(await cars(db)).filter(c=>(c.vehicleType||'car')===type);let a=url.searchParams.get('pickup'),b=url.searchParams.get('return');let unavailable=[];
  const unit=url.searchParams.get('unit')||'day';if(!['day','hour'].includes(unit))return json({error:'Invalid rental duration.'},400);
  if(a||b){if(!rentalLength(a,b,unit))return json({error:unit==='hour'?'Choose future times, 1–24 whole hours (IST).':'Choose valid future rental dates.'},400);
  const r=await db.prepare("SELECT DISTINCT car_id FROM bookings WHERE status != 'Cancelled' AND NOT EXISTS (SELECT 1 FROM booking_returns WHERE booking_id=bookings.id) AND datetime(pickup) < datetime(?) AND datetime(return_date) > datetime(?)").bind(b,a).all();unavailable=r.results.map(x=>x.car_id)}
  return json({cars:items.map(c=>({...c,available:c.active&&!unavailable.includes(c.id)}))});
 }
 if(path==='/api/bookings'&&method==='POST'){
  const b=await req.json();const {car_id,location,pickup,return_date}=b;let name=String(b.name||'').trim(),email=String(b.email||'').trim(),phone=String(b.phone||'').trim();
  const unit=b.rental_unit??'day';const n=rentalLength(pickup,return_date,unit);if(!n||!locations.includes(location)||name.length<2||name.length>100||!/^\S+@\S+\.\S+$/.test(email)||email.length>150||!/^\+?[\d\s-]{8,20}$/.test(phone))return json({error:'Please provide valid dates, contact details and pickup city.'},400);
  const car=(await cars(db)).find(c=>c.id===car_id&&c.active);if(!car)return json({error:'This vehicle is not available.'},409);const amount=(unit==='hour'?car.hourlyRate:car.rate)*n;
  const id='DG-'+crypto.randomUUID().slice(0,8).toUpperCase();
  const r=await db.prepare("INSERT INTO bookings (id,car_id,location,pickup,return_date,name,email,phone,amount,status) SELECT ?,?,?,?,?,?,?,?,?, 'Pending' WHERE NOT EXISTS (SELECT 1 FROM bookings WHERE car_id=? AND status!='Cancelled' AND NOT EXISTS (SELECT 1 FROM booking_returns WHERE booking_id=bookings.id) AND datetime(pickup)<datetime(?) AND datetime(return_date)>datetime(?)) AND NOT EXISTS (SELECT 1 FROM fleet_settings WHERE car_id=? AND active=0)").bind(id,car_id,location,pickup,return_date,name,email,phone,amount,car_id,return_date,pickup,car_id).run();
  if(!r.meta.changes)return json({error:'This vehicle has just become unavailable for those dates. Choose another.'},409);
  return json({id,amount,...(unit==='hour'?{hours:n}:{days:n}),rental_unit:unit,status:'Pending'},201);
 }
 // The entire deployed site is owner-private. Do not enable public sharing before adding role-based authentication.
 if(path==='/api/admin'&&method==='GET'){
 const {results}=await db.prepare("SELECT b.*,r.actual_pickup,r.actual_return,r.final_amount,r.billable_hours FROM bookings b LEFT JOIN booking_returns r ON r.booking_id=b.id ORDER BY b.created_at DESC LIMIT 200").all();
 return json({bookings:results.map(b=>({...b,status:b.actual_return?'Returned':b.status})),cars:await cars(db)})
 }
 if(path==='/api/admin/booking'&&method==='PATCH'){
 const {id,status,action,actual_pickup,actual_return}=await req.json();
 if(typeof id!=='string')return json({error:'Invalid booking reference'},400);
 if(action==='return_quote'||action==='return'){
  const {results}=await db.prepare("SELECT b.* FROM bookings b WHERE b.id=? AND b.status='Confirmed' AND NOT EXISTS (SELECT 1 FROM booking_returns WHERE booking_id=b.id)").bind(id).all();
  const b=results[0];if(!b)return json({error:'Only an active confirmed booking can be returned.'},409);
  const quote=calculateReturn(b,actual_pickup,actual_return);
  if(!quote)return json({error:'Enter actual pickup and return times within the booking window. Return must be after pickup and not in the future (IST).'},400);
  if(action==='return_quote')return json(quote);
  // Atomic, one-time settlement: a concurrent cancellation/return cannot overwrite a completed return.
  const result=await db.prepare("INSERT OR IGNORE INTO booking_returns(booking_id,actual_pickup,actual_return,original_amount,final_amount,billable_hours) SELECT id,?,?,?,?,? FROM bookings WHERE id=? AND status='Confirmed'").bind(actual_pickup,actual_return,quote.originalAmount,quote.finalAmount,quote.billableHours,id).run();
  return result.meta.changes?json({...quote,status:'Returned'}):json({error:'Booking was already returned or cancelled.'},409);
 }
 if(!['Confirmed','Cancelled'].includes(status))return json({error:'Invalid status'},400);
 const r=await db.prepare("UPDATE bookings SET status=? WHERE id=? AND status!='Cancelled' AND NOT EXISTS (SELECT 1 FROM booking_returns WHERE booking_id=bookings.id)").bind(status,id).run();
 return r.meta.changes?json({ok:true}):json({error:'Booking not found, returned or already cancelled'},404);
 }
 if(path==='/api/admin/car'&&method==='PATCH'){const {id,active,rate}=await req.json();if(!fleet.some(c=>c.id===id)||typeof active!=='boolean'||!Number.isInteger(rate)||rate<100||rate>100000)return json({error:'Invalid vehicle settings'},400);await db.prepare('INSERT INTO fleet_settings(car_id,active,rate) VALUES(?,?,?) ON CONFLICT(car_id) DO UPDATE SET active=excluded.active,rate=excluded.rate').bind(id,active?1:0,rate).run();return json({ok:true})}
 return json({error:'Not found'},404);
}
const html=String.raw`<!doctype html>
<html lang="en"><head><meta name="google-site-verification" content="XSvNft2mEgLKUD12DIkHCKCO3jif0fnuJDukcZ_xN4s" /><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#142535"><title>DriveGo — The road is yours</title><meta name="description" content="Browse and book your next ride with DriveGo."><style>
:root{
 color-scheme:dark;--ink:#edf4fa;--muted:#9caebd;--teal:#55e4b0;--accent:#27c89a;--green:#147a66;--paper:#0c1723;--white:#f1f7fb;--line:#2b4050;--panel:#142332;--deep:#101c29;--shadow:0 18px 44px #030b1466
}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:106px}
body{margin:0;font:16px/1.55 "Segoe UI",system-ui,-apple-system,sans-serif;color:var(--ink);background:radial-gradient(ellipse at 92% 12%,#204236 0,transparent 36%),radial-gradient(ellipse at 0% 40%,#192e45 0,transparent 42%),#0c1723;min-height:100vh}
button,input,select{font:inherit}
a{text-decoration:none;color:inherit}
button{cursor:pointer}
button,a,input,select{outline-offset:5px}
:where(button,a,input,select):focus-visible{outline:2px solid #6ceec0;outline-offset:3px}
.wrap{width:min(1200px,92%);margin:0 auto}
.header{position:sticky;top:0;z-index:10;background:#142535ef;border-bottom:1px solid #2b4954;backdrop-filter:blur(18px)}
.nav{height:78px;display:flex;align-items:center;justify-content:space-between;gap:18px}
.brand{font-size:29px;font-weight:850;letter-spacing:-1.8px;display:inline-flex;align-items:center;gap:0;color:#f4fafc;line-height:1}
.brand:before{content:"↗";width:32px;height:32px;display:inline-grid;place-items:center;border-radius:9px;margin-right:10px;background:linear-gradient(135deg,#51e7b7,#159b87);color:#092f27;font-size:23px;font-weight:900;box-shadow:0 5px 18px #3ee5a62c;line-height:1;letter-spacing:0}
.brand b{color:var(--teal)}
.brand-mark{display:none}
.navlinks{display:flex;align-items:center;gap:23px;font-size:14px;font-weight:600}
.navlinks a{color:#bdcbd5;position:relative;transition:color .2s ease,transform .2s ease}
.navlinks a:hover{color:var(--teal);transform:translateY(-2px)}
.navlinks a:after{content:"";position:absolute;left:0;right:0;bottom:-9px;height:2px;border-radius:4px;background:var(--teal);transform:scaleX(0);transition:transform .2s}
.navlinks a:hover:after,.navlinks a[aria-current="true"]:after{transform:scaleX(1)}
.navlinks a[aria-current="true"]{color:var(--teal)}
.button{border:1px solid transparent;border-radius:10px;background:linear-gradient(135deg,#5ef2be,#24bc92);color:#07281e;font-weight:800;padding:13px 22px;display:inline-flex;align-items:center;justify-content:center;gap:8px;line-height:1.25;box-shadow:0 5px 15px #24c9a32c}
.button.secondary{color:var(--ink);background:#213544;border-color:#3b5866;box-shadow:none}
.button.dark{background:linear-gradient(135deg,#61ecc0,#26ba96);color:#062b20}
.button:disabled,button:disabled{opacity:.48;cursor:not-allowed;transform:none!important;box-shadow:none!important}
:where(.button,.vehicle-tab,.chip,.close,td button){transition:transform .18s cubic-bezier(.2,.8,.2,1),background .2s,color .2s,box-shadow .2s,border-color .2s;will-change:auto}
@media(hover:hover){
 :where(.button,.vehicle-tab,.chip,.close,td button):hover:not(:disabled){transform:translateY(-3px) scale(1.035);border-color:#61eabd;box-shadow:0 0 0 1px #60edb64d,0 8px 25px #31dba555;filter:brightness(1.10)}
 .card:hover{transform:translateY(-5px);border-color:#4a8177;box-shadow:0 22px 45px #030b14aa,0 0 30px #45dbad12}
 .card:hover .card-art svg{transform:scale(1.045)}
}
:where(.button,.vehicle-tab,.chip,.close,td button):active:not(:disabled){transform:translateY(1px) scale(.975);box-shadow:0 0 14px #44dea85e}
.hero{position:relative;overflow:hidden;padding:72px 0 76px;background:linear-gradient(110deg,#172b40 0%,#162b36 51%,#1a4c43 100%);border-bottom:1px solid #3b5b60}
.hero:before{content:"";position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(125deg,transparent 0,transparent 125px,#7aeac607 126px,#7aeac607 127px),radial-gradient(ellipse at 87% 43%,#4fe6bd25,transparent 57%)}
.hero .wrap{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.04fr);align-items:center;gap:42px}
.kicker{display:inline-flex;align-items:center;gap:8px;color:#65e1b4;font-size:11px;font-weight:800;letter-spacing:2.3px;text-transform:uppercase}
.kicker:before{content:"";height:2px;width:20px;background:var(--teal);border-radius:4px}
.hero h1{font-size:clamp(47px,5.7vw,82px);line-height:1.01;letter-spacing:-.065em;margin:19px 0 20px;font-weight:780}
.hero h1 span{color:var(--teal)}
.hero p{color:#b8c8d4;font-size:17px;max-width:510px;margin:0 0 30px}
.tag{display:inline-flex;align-items:center;gap:8px;border-radius:5px;color:#89ebc9;background:#30554766;border:1px solid #589b8b70;padding:6px 11px;font-size:11px;font-weight:750;letter-spacing:1.65px}
.tag:before{content:"";height:6px;width:6px;border-radius:50%;background:#64f5ba;box-shadow:0 0 13px #6cfcbe}
.hero-actions{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.hero-actions .button{padding:15px 24px}
.hero-link{color:#b3d8cf;font-weight:600;font-size:14px}
.hero-link:hover{color:var(--teal)}
.hero-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;margin-top:34px;border-top:1px solid #42606a;padding-top:18px}
.hero-stat{min-width:0;display:flex;flex-direction:column;gap:2px}
.hero-stat b{font-size:22px;line-height:1.15;letter-spacing:-.6px;color:#f7fafc}
.hero-stat small{color:#a7bbca;font-size:12px}
.hero-art{position:relative;min-height:326px;display:flex;align-items:center;justify-content:center;border:1px solid #436a6c;border-radius:22px;overflow:hidden;background:radial-gradient(ellipse at 50% 40%,#396f5f,#1c3d45 56%,#152b3a 95%);box-shadow:0 26px 65px #03121e63}
.hero-art:before{content:"DRIVEGO / COLLECTION";position:absolute;z-index:1;top:19px;left:20px;color:#b4d8d1;font-size:10px;letter-spacing:2px;font-weight:700}
.hero-art:after{content:"SELF-DRIVE  /  HOURLY & DAILY";position:absolute;bottom:15px;left:20px;font-size:10px;color:#a4c9c2;letter-spacing:1.8px;font-weight:700}
.hero-art svg{width:96%;max-width:570px;filter:drop-shadow(0 28px 17px #06131b8c);transform:translateY(7%);position:relative}
.search-shell{position:relative;margin:-25px auto 0;z-index:3;padding:22px 26px 24px;border:1px solid #42626d;background:linear-gradient(135deg,#1d3546,#172c3a);box-shadow:0 24px 65px #020c1666;border-radius:18px}
.search-shell>.wrap{width:100%;margin:0}
.vehicle-tabs{display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin:0;padding:0 0 18px;border-bottom:1px solid #35515d}
.vehicle-tabs .label{font-weight:700;font-size:12px;color:#a5bac8;letter-spacing:.6px;text-transform:uppercase;margin-right:8px}
.vehicle-tab,.chip{border:1px solid #395463;color:#c4d5de;background:#203846;padding:10px 17px;border-radius:9px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;gap:8px;font-size:14px}
.vehicle-tab[aria-pressed="true"],.chip.active{background:#66e8bc;color:#092b23;border-color:#74efc7;box-shadow:0 4px 17px #32c49b2b}
.vehicle-tab svg{width:22px;height:18px}
#rentalMode{display:flex;align-items:center;gap:9px;flex-wrap:wrap;margin-left:auto;color:#c1d3dd;font-size:13px;font-weight:700}
#rentalMode select{background:#132838;color:#edf9f4;border:1px solid #44646d;border-radius:8px;padding:10px 28px 10px 12px}
#rentalMode.hidden{display:none}
.searchbox{display:grid;grid-template-columns:1.12fr 1fr 1fr auto;gap:13px;align-items:end;margin-top:19px}
.field{display:grid;gap:7px;min-width:0}
.field label{font-size:12px;letter-spacing:.25px;font-weight:700;color:#beced9}
.field input,.field select{background:#102535;color:#eef7fa;border:1px solid #3c5264;border-radius:9px;padding:12px;min-width:0;width:100%;height:48px;transition:border-color .2s,box-shadow .2s}
.field input::placeholder{color:#8198a8}
.field input:hover,.field select:hover,#rentalMode select:hover{border-color:#6cb5a8}
.field input:focus,.field select:focus,#rentalMode select:focus{border-color:var(--teal);box-shadow:0 0 0 3px #51e4b322}
.searchbox .button{height:48px;white-space:nowrap}
.section{padding:58px 0 36px}
.title-row{display:flex;justify-content:space-between;gap:16px;align-items:end;margin-bottom:23px}
.title-row h2,.why h2{font-size:clamp(30px,3.6vw,45px);line-height:1.12;letter-spacing:-1.8px;margin:7px 0 7px;font-weight:760}
.title-row p{margin:0;color:var(--muted)}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.chip{border-radius:8px;font-size:13px;padding:8px 15px;white-space:nowrap}
.bike-note{color:#9fb3c2;font-size:12px;margin:6px 0 0;line-height:1.6}
#resultCount{border:1px solid #397762;background:#20514870;padding:8px 13px;border-radius:8px;color:#80efc5;font-size:12px;font-weight:750;flex-shrink:0}
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;margin-top:22px}
.card{background:linear-gradient(150deg,#203648,#172939 68%);border:1px solid #365262;border-radius:15px;overflow:hidden;padding:13px;box-shadow:0 10px 28px #07152170;transition:transform .22s,border-color .22s,box-shadow .22s;display:flex;flex-direction:column;min-width:0}
.card-art{position:relative;overflow:hidden;background:radial-gradient(ellipse at 60% 33%,#447c72,#2c5260 53%,#203848 94%);border:1px solid #496975;border-radius:10px;min-height:184px;aspect-ratio:1.9;display:flex;align-items:center;justify-content:center;padding:27px 9px 5px}
.card-art:after{content:"DRIVEGO";position:absolute;right:9px;bottom:6px;font-size:8px;font-weight:700;color:#9ebec077;letter-spacing:1.4px}
.card-art svg{width:100%;filter:drop-shadow(0 16px 9px #0a1b24a0);transition:transform .25s}
.card-art img{width:100%;height:100%;object-fit:cover}
.badge{position:absolute;z-index:1;top:10px;left:10px;font-size:10px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;padding:5px 9px;border-radius:5px;background:#162f3de8;border:1px solid #668d92;color:#d5f1ec}
.availability{font-size:12px;font-weight:750;color:#85edc5}
.card h3{font-size:19px;line-height:1.18;margin:16px 2px 6px;letter-spacing:-.5px;font-weight:760}
.card>.availability{margin:0 2px}
.meta{display:flex;flex-wrap:wrap;gap:6px;font-size:12px;margin:13px 2px 16px;color:#bdcdd7}
.meta span{background:#263e4c;border:1px solid #37515e;border-radius:6px;padding:5px 8px}
.card-bottom{border-top:1px solid #35515e;padding:14px 2px 2px;display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:auto}
.price{font-size:25px;font-weight:790;letter-spacing:-1px;color:#f3fcf8;white-space:nowrap}
.price small{font-size:12px;color:#a1b7c5;font-weight:500;letter-spacing:0}
.card-bottom button{padding:12px 15px;font-size:13px;white-space:nowrap}
.why{display:grid;grid-template-columns:1fr 1.6fr;gap:28px;padding:30px;background:linear-gradient(120deg,#1f3948,#1a353b);border:1px solid #42616b;border-radius:16px;margin:28px auto 56px;box-shadow:0 12px 32px #06141d66}
.why p{color:var(--muted);margin:7px 0}
.features{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.feature{background:#203646;border:1px solid #385561;padding:16px;border-radius:10px}
.feature strong{display:block;margin:7px 0;color:#edf8fa}
.feature .icon{font-size:17px;font-weight:750;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:8px;background:#2d5e55;color:#8cf2d0}
.footer{background:#162a39;border-top:1px solid #344f5d;color:#abbfc9;padding:27px 0}
.footer .wrap{display:flex;justify-content:space-between;align-items:center;gap:15px}
.footer .brand{color:#f3fafb}
.disclaimer{font-size:12px;color:#9bb2bf}
.modal{padding:0;background:#1b3142;border:1px solid #45626e;border-radius:16px;color:var(--ink);width:min(540px,94vw);max-height:90vh;box-shadow:0 28px 90px #020c18bb}
.modal::backdrop{background:#05101cce;backdrop-filter:blur(6px)}
.modal-inner{padding:26px}
.modal h2{margin:0;font-size:27px;letter-spacing:-1px}
.modal p{margin:7px 0;color:#b2c6d2}
.modal-head{display:flex;justify-content:space-between;gap:10px;align-items:start;border-bottom:1px solid #3a5665;padding-bottom:13px}
.close{border:1px solid #52717c;background:#274554;color:#e8f4f8;border-radius:8px;width:36px;height:36px;font-size:24px;line-height:1;flex-shrink:0}
.formgrid{display:grid;gap:13px;margin-top:18px}
.formgrid .split{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.total{background:#254c47;border:1px solid #477e70;border-radius:9px;padding:14px;display:flex;justify-content:space-between;gap:12px;font-weight:750;color:#b9f6df}
.notice{padding:13px;background:#5b4132;color:#ffe1bd;border:1px solid #9d7155;border-radius:9px;margin:12px 0}
.hidden{display:none!important}
.success{text-align:center;padding:24px 0}
.success .check{background:#55e4b0;color:#09332a;border-radius:50%;width:65px;height:65px;margin:auto;display:grid;place-items:center;font-size:32px;box-shadow:0 0 32px #56e4b04d}
.admin{padding:36px 0 64px}
.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:15px}
.metric{border:1px solid #42606f;background:linear-gradient(145deg,#23404e,#1b2f40);padding:22px;border-radius:12px;color:#b3c8d5;box-shadow:0 8px 21px #03111b50}
.metric strong{font-size:32px;letter-spacing:-1px;color:#f0f9f9;display:block}
.panel{margin-top:20px;background:#1b3040;border:1px solid #425d6c;border-radius:14px;padding:22px;box-shadow:0 10px 25px #05111c45;min-width:0}
.panel h2{margin:0 0 15px;font-size:22px}
.table-scroll{overflow:auto}
table{width:100%;border-collapse:collapse;white-space:nowrap;text-align:left;font-size:14px;color:#d9e6ed}
th,td{border-bottom:1px solid #365260;padding:12px 9px}
th{background:#244150;color:#b9d4dc;font-size:12px;text-transform:uppercase;letter-spacing:.4px}
td button{border:1px solid #45675f;border-radius:7px;padding:7px 9px;font-size:12px;font-weight:650;background:#2b4f48;color:#d6f6e8;margin:3px}
td button[data-status="Cancelled"]{background:#4c323b;color:#ffbebe;border-color:#86555f}
td button[data-return]{background:#254f61;color:#aaeaf4;border-color:#4c8897}
.status{font-weight:750}
.status.Pending{color:#f3c778}
.status.Confirmed{color:#7fe9be}
.status.Cancelled{color:#ff9d9d}
.status.Returned{color:#8ed9ed}
.admin-car{display:grid;grid-template-columns:minmax(125px,1fr) minmax(90px,140px) minmax(90px,145px) minmax(68px,95px) auto;gap:12px;align-items:center;padding:13px 0;border-bottom:1px solid #395562}
.admin-car label,.admin-car small{font-size:13px;color:#a9c1cd}
.admin-car input[type=number]{padding:8px;width:100%;border:1px solid #48636d;border-radius:7px;background:#122a37;color:#d5e8ed}
.admin-car input[type=checkbox]{accent-color:var(--teal)}
.empty{grid-column:1/-1;padding:34px;background:#1c3342;border:1px solid #395867;border-radius:12px;text-align:center;color:#adc1cf}
@media(max-width:1000px){.hero .wrap{gap:24px}.navlinks{gap:14px}.hero-art{min-height:280px}.grid{gap:14px}.card-bottom{flex-wrap:wrap}.card-bottom button{flex:1}}
@media(max-width:760px){
 html{scroll-padding-top:80px}.nav{height:66px}.navlinks a{display:none}.navlinks{gap:8px}.brand{font-size:25px}.brand:before{height:26px;width:26px;margin-right:8px}.nav .button{font-size:12px;padding:9px 12px}
 .hero{padding:35px 0 56px}.hero .wrap{grid-template-columns:1fr;gap:25px}.hero h1{letter-spacing:-2.4px;margin:14px 0}.hero p{font-size:15px;margin-bottom:20px}.hero-stats{margin-top:22px;padding-top:14px}.hero-stat b{font-size:20px}.hero-art{min-height:190px;max-height:250px;aspect-ratio:1.75}.hero-art svg{max-height:205px}
 .search-shell{padding:15px;margin-top:-29px;border-radius:13px}.vehicle-tabs{gap:7px;padding-bottom:13px}.vehicle-tabs .label{flex-basis:100%;margin-bottom:1px}.vehicle-tab{flex:1;padding:10px 7px}.vehicle-tabs #rentalMode{width:100%;margin-left:0;justify-content:space-between;gap:6px}.vehicle-tabs #rentalMode select{min-width:114px}
 .searchbox{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:14px;gap:10px}.searchbox .field:first-child,.searchbox .button{grid-column:1/-1}.field input,.field select{font-size:13px;padding:10px 8px}.searchbox input[type=datetime-local]{font-size:12px}.field label{font-size:12px}
 .section{padding:37px 0 25px}.title-row{align-items:start;flex-direction:column;gap:10px;margin-bottom:17px}.title-row h2,.why h2{font-size:32px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:17px}.card{padding:10px}.card-art{min-height:0;aspect-ratio:1.6;padding:25px 2px 3px}.badge{left:6px;top:6px;font-size:8px;padding:4px 6px}.card-art:after{display:none}.card h3{font-size:16px;line-height:1.22;margin-top:12px}.card-bottom{flex-direction:column;align-items:stretch;gap:5px;padding-top:10px}.price{font-size:21px}.card-bottom button{width:100%;padding:11px 8px;font-size:12px;flex:auto}.meta{gap:4px;margin:8px 0 12px}.meta span{font-size:10px;padding:4px 5px}.availability{font-size:11px}
 .why{grid-template-columns:1fr;padding:20px;margin:18px auto 35px}.feature{padding:12px}.features{gap:10px}.footer .wrap{align-items:start;flex-direction:column}.metrics{grid-template-columns:1fr}.panel{padding:15px}.admin-car{grid-template-columns:1fr 1fr;gap:8px}.admin-car strong{grid-column:1/-1}.admin-car .button{grid-column:2}.modal-inner{padding:20px}
}
@media(max-width:400px){.grid{grid-template-columns:1fr}.hero h1{font-size:44px}.hero-stats{gap:8px}.hero-stat small{font-size:11px}.card-art{aspect-ratio:1.9}.card-bottom{flex-direction:row;align-items:center}.card-bottom button{width:auto}.features{grid-template-columns:1fr}.formgrid .split{grid-template-columns:1fr}.hero-actions{gap:12px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*:before,*:after{transition:none!important;animation:none!important;transform:none!important}}
</style></head><body>
<header class="header"><div class="wrap nav"><a class="brand" href="#" id="home">drive<b>go.</b></a><nav class="navlinks"><a href="#fleet">Our fleet</a><a href="#vehicleTabs" id="bikeNav">Bike rental</a><a href="#how">How it works</a><button class="button secondary" id="adminToggle">Admin dashboard</button></nav></div></header>
<main id="customer"><section class="hero"><div class="wrap"><div><span class="tag">SELF-DRIVE CAR &amp; BIKE RENTALS</span><h1>The road<br>is <span>yours.</span></h1><p>From city commutes to weekend escapes. Find your ideal car or bike, choose an hourly or daily rental, and travel on your own terms.</p><div class="hero-actions"><a class="button" href="#vehicleTabs">Find your ride <span aria-hidden="true">→</span></a><a class="hero-link" href="#fleet">Explore our fleet ↗</a></div><div class="hero-stats"><div class="hero-stat"><b>13</b><small>Vehicle models</small></div><div class="hero-stat"><b>6</b><small>Pickup cities</small></div><div class="hero-stat"><b>Flexible</b><small>Hourly or daily</small></div></div></div><div class="hero-art" id="heroCar"></div></div></section>
<div class="wrap search-shell"><div class="wrap vehicle-tabs" id="vehicleTabs" role="group" aria-label="Rental vehicle type"><span class="label">Choose rental type</span><button type="button" class="vehicle-tab" id="carsTab" aria-pressed="true"><svg viewBox="0 0 24 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 12l2-6h14l2 6v5H3zM5 12h14M6 17v2M18 17v2M5 14h3M16 14h3"/></svg>Car Rental</button><button type="button" class="vehicle-tab" id="bikesTab" aria-pressed="false"><svg viewBox="0 0 24 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="5" cy="14" r="4"/><circle cx="19" cy="14" r="4"/><path d="M5 14l5-8h5l4 8M9 14h7l-4-6M15 6l-1-3h4"/></svg>Bike Rental</button><div id="rentalMode"><label for="rentalUnit">Rental duration</label> <select id="rentalUnit" aria-label="Rental duration"><option value="day">Daily</option><option value="hour">Hourly</option></select></div></div>
<div class="wrap searchbox"><div class="field"><label for="city">Pickup city</label><select id="city"></select></div><div class="field"><label for="pickup">Pickup date</label><input type="date" id="pickup"></div><div class="field"><label for="return">Return date</label><input type="date" id="return"></div><button class="button dark" id="search">Search cars</button></div></div>
<section class="wrap section" id="fleet"><div class="title-row"><div><span class="kicker">THE DRIVEGO COLLECTION</span><h2>Find your perfect ride.</h2><p id="fleetCaption">Choose your car, your dates and your adventure.</p></div><span id="resultCount" class="availability">Loading fleet...</span></div><div id="filters" class="chips"></div><p class="bike-note">Hourly rentals are 1–24 whole hours, in Indian Standard Time (IST). Early returns can be recorded by the admin; demo charges are recalculated, no payments are processed.</p><p class="bike-note hidden" id="bikeNote">Sample two-wheelers and demo rates. A valid licence and helmet are required.</p><div id="fleetNotice" class="notice hidden"></div><div class="grid" id="cars"></div></section>
<section class="wrap why" id="how"><div><span class="kicker">DRIVE WITH FREEDOM</span><h2>Rent your ride in minutes.</h2><p>No complicated steps, just choose your ride and request your booking.</p></div><div class="features"><div class="feature"><span class="icon">01</span><strong>Choose a city</strong><p>Select your pickup location.</p></div><div class="feature"><span class="icon">02</span><strong>Pick dates</strong><p>Check availability and pricing.</p></div><div class="feature"><span class="icon">03</span><strong>Book your ride</strong><p>Submit your booking request.</p></div><div class="feature"><span class="icon">04</span><strong>Get confirmed</strong><p>Admin reviews your request.</p></div></div></section></main>
<main id="admin" class="wrap admin hidden"><div class="title-row"><div><span class="kicker">OWNER WORKSPACE</span><h2>Fleet dashboard</h2><p>Manage demo bookings and vehicle settings.</p></div><button class="button secondary" id="refresh">Refresh</button></div><div id="adminNotice" class="notice hidden"></div><div class="metrics" id="metrics"></div><section class="panel"><h2>Booking requests</h2><div class="table-scroll" id="bookingTable"></div></section><section class="panel"><h2>Fleet management</h2><div id="fleetSettings"></div></section></main>
<footer class="footer"><div class="wrap"><span class="brand">drive<b>go.</b></span><div>Explore more. Drive your way.</div><span class="disclaimer">Demo project · Sample inventory · No real payments</span></div></footer>
<dialog class="modal" id="booking"><div class="modal-inner"><div class="modal-head"><div><h2 id="bookingTitle">Book your ride</h2><p id="bookingCar"></p></div><button class="close" aria-label="Close" id="close">×</button></div><form id="bookingForm" class="formgrid"><div class="field"><label for="bCity">Pickup city</label><select id="bCity" required></select></div><div class="split"><div class="field"><label for="bStart">Pickup</label><input type="date" id="bStart" required></div><div class="field"><label for="bEnd">Return</label><input type="date" id="bEnd" required></div></div><div class="field"><label for="name">Full name</label><input id="name" maxlength="100" required autocomplete="name" placeholder="Your name"></div><div class="field"><label for="email">Email</label><input id="email" maxlength="150" type="email" required autocomplete="email" placeholder="you@example.com"></div><div class="field"><label for="phone">Phone number</label><input id="phone" type="tel" required autocomplete="tel" placeholder="+91 98765 43210"></div><div class="total"><span id="daysLabel">Estimated total</span><span id="total">—</span></div><div id="bookNotice" class="notice hidden" role="alert"></div><button class="button" type="submit" id="submit">Request booking</button><p class="disclaimer">Demo only. No payment will be collected.</p></form><div id="success" class="success hidden"><div class="check">✓</div><h2>Request received!</h2><p>Booking reference</p><h3 id="ref"></h3><p>Pending admin confirmation. No payment was collected.</p><button id="done" class="button">Done</button></div></div></dialog>
<dialog class="modal" id="returnDialog"><div class="modal-inner"><div class="modal-head"><div><h2>Record vehicle return</h2><p id="returnBooking"></p></div><button type="button" class="close" aria-label="Close return" id="closeReturn">×</button></div><form id="returnForm" class="formgrid"><p class="disclaimer">Only record this after the vehicle has physically been returned. Times are IST.</p><div class="field"><label for="actualPickup">Actual pickup time (IST)</label><input id="actualPickup" type="datetime-local" required></div><div class="field"><label for="actualReturn">Actual return time (IST)</label><input id="actualReturn" type="datetime-local" required></div><button type="button" class="button secondary" id="quoteReturn">Calculate revised charge</button><div class="hidden" id="returnQuote"><div class="total"><span>Original estimate</span><span id="originalCharge"></span></div><div class="total"><span>Final payable amount</span><span id="finalCharge"></span></div><div class="total"><span>Estimated reduction</span><span id="reduction"></span></div><p class="disclaimer" id="returnHours"></p></div><div id="returnNotice" class="notice hidden" role="alert"></div><button type="submit" class="button" id="saveReturn" disabled>Record return &amp; release vehicle</button><p class="disclaimer">Demo calculation only. No automatic refund or payment.</p></form></div></dialog>
<script>
const $=s=>document.querySelector(s),fmt=n=>'₹'+Number(n).toLocaleString('en-IN'), cities=['Delhi','Mumbai','Bengaluru','Indore','Jaipur','Pune'];
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=cities.map(x=>'<option>'+x+'</option>').join('');$('#city').innerHTML=options;$('#bCity').innerHTML=options;$('#city').value='Indore';
function day(offset){const d=new Date(Date.now()+19800000+offset*86400000);return d.toISOString().slice(0,10)}
$('#pickup').min=$('#bStart').min=day(0);$('#pickup').value=day(0);$('#return').value=day(2);$('#return').min=day(1);
function carSvg(color,kind='suv',id='h'){const suv=kind==='suv', roof=suv?'M69 84 L106 48 Q117 39 141 39 L237 39 Q260 40 280 65 L303 91':'M65 87 L116 56 Q144 38 177 38 L210 38 Q241 42 273 79 L302 89';return '<svg viewBox="0 0 360 175" role="img" aria-label="Stylized car illustration" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="paint'+id+'" x2="0" y2="1"><stop stop-color="'+color+'"/><stop offset=".57" stop-color="'+color+'"/><stop offset="1" stop-color="#283c40"/></linearGradient><linearGradient id="window'+id+'" x2="1" y2="1"><stop stop-color="#77979f"/><stop offset=".5" stop-color="#283e4b"/><stop offset="1" stop-color="#14232a"/></linearGradient></defs><ellipse cx="180" cy="146" rx="160" ry="9" fill="#101d22" opacity=".23"/><path d="'+roof+' L322 92 Q342 96 345 112 L347 128 L334 136 L21 136 L10 126 L13 108 Q16 96 41 92 Z" fill="url(#paint'+id+')" stroke="#23363a" stroke-width="1.9"/><path d="M83 84 L117 52 Q130 45 148 46 L175 46 L175 86 Z M184 46 L222 46 Q244 48 267 78 L183 86 Z" fill="url(#window'+id+')" stroke="#c0ced0" stroke-opacity=".7" stroke-width="1.2"/><path d="M78 89 H299 M178 89 V129 M112 89 L105 124 M270 87 L278 124" stroke="#263c41" stroke-opacity=".46" fill="none"/><path d="M21 104 L51 99 L45 109 L17 112 M315 98 L337 102 L339 111 L316 109" fill="#f9fbdf"/><path d="M17 115 L48 115 M315 121 H343" stroke="#1a3039" stroke-width="6"/><path d="M139 98 h15 M202 98 h15" stroke="#21373d" stroke-width="3" stroke-linecap="round"/><path d="M20 127 H338" stroke="#14242a" stroke-width="5"/><g><circle cx="79" cy="130" r="25" fill="#17232a"/><circle cx="79" cy="130" r="16" fill="#aabbc1"/><circle cx="79" cy="130" r="12" fill="#57666d"/><path d="M79 115 V145 M64 130 H94 M69 120 L89 140 M89 120 L69 140" stroke="#cfd7db" stroke-width="2.5"/><circle cx="79" cy="130" r="5" fill="#a8b8bc"/></g><g transform="translate(204 0)"><circle cx="79" cy="130" r="25" fill="#17232a"/><circle cx="79" cy="130" r="16" fill="#aabbc1"/><circle cx="79" cy="130" r="12" fill="#57666d"/><path d="M79 115 V145 M64 130 H94 M69 120 L89 140 M89 120 L69 140" stroke="#cfd7db" stroke-width="2.5"/><circle cx="79" cy="130" r="5" fill="#a8b8bc"/></g><path d="M47 94 Q98 89 159 89 L301 89" stroke="#fff" stroke-opacity=".3" stroke-width="2" fill="none"/></svg>'}
$('#heroCar').innerHTML=carSvg('#b6dc9c','suv','hero');
let cars=[],category='All cars',selected=null,adminPassword='',vehicleType='car',rentalUnit='day',bookingUnit='day',loadSequence=0;
const carCategories=['All cars','Hatchback','SUV','Sedan','MPV','Electric'], bikeCategories=['All bikes','Scooter','Commuter','Sport','Cruiser'];
function allCategory(){return vehicleType==='bike'?'All bikes':'All cars'}
function setVehicleType(type){if(type===vehicleType)return;vehicleType=type;category=allCategory();cars=[];rentalUnit='day';$('#rentalUnit').value='day';configureDates();$('#carsTab').setAttribute('aria-pressed',String(type==='car'));$('#bikesTab').setAttribute('aria-pressed',String(type==='bike'));$('#bikeNav').setAttribute('aria-current',String(type==='bike'));$('#search').textContent=type==='bike'?'Search bikes':'Search cars';$('#fleetCaption').textContent=type==='bike'?'Choose your bike, scooter, dates and your adventure.':'Choose your car, your dates and your adventure.';$('#bikeNote').classList.toggle('hidden',type!=='bike');renderFilters();loadCars()}
$('#carsTab').onclick=()=>setVehicleType('car');$('#bikesTab').onclick=()=>setVehicleType('bike');$('#bikeNav').onclick=()=>{showAdmin(false);setVehicleType('bike')};
function nextHour(offset){const d=new Date(Date.now()+19800000);d.setUTCMinutes(0,0,0);d.setUTCHours(d.getUTCHours()+1+offset);return d.toISOString().slice(0,16)}
function configureDates(){
 const hourly=rentalUnit==='hour',a=$('#pickup'),b=$('#return');
 a.type=b.type=hourly?'datetime-local':'date';a.step=b.step=hourly?'3600':'1';
 document.querySelector('label[for="pickup"]').textContent=hourly?'Pickup time (IST)':'Pickup date';document.querySelector('label[for="return"]').textContent=hourly?'Return time (IST)':'Return date';
 a.min=hourly?nextHour(0):day(0);a.value=a.min;b.value=hourly?nextHour(2):day(2);adjust(a,b);
}
$('#rentalUnit').onchange=()=>{rentalUnit=$('#rentalUnit').value;configureDates();loadCars()};
function bikeSvg(c){
const scooter=c.kind==='scooter',cruiser=c.kind==='cruiser',sport=c.kind==='sport';
const body=scooter?'M73 98 Q81 64 125 69 L172 81 L209 102 L231 100 L238 66 L256 45 L270 50 L257 98 L244 113 L148 118 L89 115 Z':cruiser?'M85 99 L111 70 L172 74 Q189 49 224 64 L251 90 L221 103 L197 113 L126 110 Z':sport?'M87 82 L124 66 L171 70 L204 49 L242 58 L255 83 L232 108 L170 111 L121 100 Z':'M79 94 L106 72 L161 74 L182 61 Q205 45 231 70 L245 83 L216 101 L173 108 L122 104 Z';
return '<svg viewBox="0 0 360 175" role="img" aria-label="Stylized '+(scooter?'scooter':'motorcycle')+' illustration" xmlns="http://www.w3.org/2000/svg"><ellipse cx="180" cy="151" rx="147" ry="8" fill="#101d22" opacity=".2"/><g fill="#19282e" stroke="#19282e" stroke-width="4"><circle cx="92" cy="125" r="29"/><circle cx="271" cy="125" r="29"/></g><g fill="#a9b9be" stroke="#51636a" stroke-width="3"><circle cx="92" cy="125" r="20"/><circle cx="271" cy="125" r="20"/></g><g stroke="#405159" stroke-width="3"><path d="M72 125H112 M92 105V145 M78 111L106 139 M78 139L106 111 M251 125H291 M271 105V145 M257 111L285 139 M257 139L285 111"/></g><path d="M92 125 L143 100 L201 121 L241 79 L271 125 M242 78 L250 48 L264 42 M249 48 L231 39" fill="none" stroke="#667b83" stroke-width="9" stroke-linecap="round"/><path d="'+body+'" fill="'+c.color+'" stroke="#25363b" stroke-width="2"/><path d="'+(scooter?'M83 75 Q125 58 182 78 L172 91 L95 89 Z':'M97 67 L165 65 L180 76 L159 83 L100 80 Z')+'" fill="#203039"/><path d="M250 52 L272 53 L275 63 L253 65 Z" fill="#fff4c9" stroke="#637477" stroke-width="2"/><path d="M71 91 Q93 78 116 98 M244 101 Q270 83 294 105" fill="none" stroke="'+c.color+'" stroke-width="9" stroke-linecap="round"/>'+(scooter?'':'<path d="M151 91 h45 l11 31 h-65 Z" fill="#66777e" stroke="#25363b" stroke-width="2"/><path d="M149 96h45 M146 104h50 M144 112h52" stroke="#c2ced1" stroke-width="3"/>')+'<path d="M126 128 H199" stroke="#a8b9bf" stroke-width="7" stroke-linecap="round"/></svg>'
}
function renderFilters(){ $('#filters').innerHTML=(vehicleType==='bike'?bikeCategories:carCategories).map(c=>'<button class="chip '+(c===category?'active':'')+'" aria-pressed="'+String(c===category)+'" data-cat="'+c+'">'+c+'</button>').join('');document.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{category=b.dataset.cat;renderFilters();renderCars()})}
function renderCars(){let list=cars.filter(c=>c.active&&(category===allCategory()||c.category===category));$('#resultCount').textContent=list.filter(c=>c.available).length+' available '+(vehicleType==='bike'?'bikes':'cars');$('#cars').innerHTML=list.length?list.map(c=>'<article class="card"><div class="card-art"><span class="badge">'+c.category+'</span>'+(c.vehicleType==='bike'?bikeSvg(c):carSvg(c.color,c.kind,c.id))+'</div><h3>'+c.name+'</h3><span class="availability">'+(c.available?'● Available':'Unavailable for selected dates')+'</span><div class="meta"><span>'+c.seats+' seats</span><span>'+c.gear+'</span><span>'+c.fuel+'</span></div><div class="card-bottom"><div class="price">'+fmt(rentalUnit==='hour'?c.hourlyRate:c.rate)+'<small> / '+(rentalUnit==='hour'?'hour':'day')+'</small></div><button class="button" data-car="'+c.id+'" '+(c.available?'':'disabled')+'>Book now</button></div></article>').join('') : '<div class="empty">No '+(vehicleType==='bike'?'bikes':'cars')+' match this filter.</div>';document.querySelectorAll('[data-car]').forEach(b=>b.onclick=()=>openBooking(b.dataset.car))}
function notice(id,msg){const e=$(id);e.textContent=msg||'';e.classList.toggle('hidden',!msg)}
async function request(url,opt){if(url.startsWith('/api/admin')){opt={...opt,headers:{...opt?.headers,authorization:'Bearer '+adminPassword}}}const r=await fetch(url,opt);const data=await r.json();if(!r.ok)throw Error(data.error||'Request failed');return data}
async function loadCars(){const seq=++loadSequence;notice('#fleetNotice','');$('#resultCount').textContent='Loading fleet...';$('#cars').innerHTML='';try{const start=$('#pickup').value,end=$('#return').value;const d=await request('/api/cars?pickup='+encodeURIComponent(start)+'&return='+encodeURIComponent(end)+'&type='+vehicleType+'&unit='+rentalUnit);if(seq!==loadSequence)return;cars=d.cars;renderCars()}catch(e){if(seq!==loadSequence)return;cars=[];renderCars();notice('#fleetNotice',e.message)}}
function rentalCount(a,b,unit){const diff=(Date.parse(b+(unit==='hour'?'Z':''))-Date.parse(a+(unit==='hour'?'Z':'')))/(unit==='hour'?3600000:86400000);return Number.isInteger(diff)&&diff>=1&&diff<=(unit==='hour'?24:90)?diff:0}
function adjust(start,end){const hour=start.type==='datetime-local',d=new Date(start.value+(hour?'Z':''));if(Number.isFinite(+d)){const min=new Date(+d+(hour?3600000:86400000));end.min=min.toISOString().slice(0,hour?16:10);if(hour)end.max=new Date(+d+86400000).toISOString().slice(0,16);else end.removeAttribute('max');if(!end.value||end.value<end.min||(hour&&end.value>end.max))end.value=end.min}}
$('#pickup').onchange=()=>adjust($('#pickup'),$('#return'));$('#search').onclick=()=>{loadCars();$('#fleet').scrollIntoView({behavior:'smooth'})};
function updateTotal(){let n=rentalCount($('#bStart').value,$('#bEnd').value,bookingUnit);$('#daysLabel').textContent=n>0?n+' '+bookingUnit+(n===1?'':'s')+' rental':'Estimated total';$('#total').textContent=n>0&&selected?fmt(n*(bookingUnit==='hour'?selected.hourlyRate:selected.rate)):'—'}
function openBooking(id){selected=cars.find(c=>c.id===id);if(!selected)return;bookingUnit=rentalUnit;$('#bookingForm').reset();const hourly=bookingUnit==='hour';$('#bStart').type=$('#bEnd').type=hourly?'datetime-local':'date';$('#bStart').step=$('#bEnd').step=hourly?'3600':'1';$('#bStart').min=hourly?nextHour(0):day(0);document.querySelector('label[for="bStart"]').textContent=hourly?'Pickup time (IST)':'Pickup';document.querySelector('label[for="bEnd"]').textContent=hourly?'Return time (IST)':'Return';$('#bookingTitle').textContent=selected.vehicleType==='bike'?'Book your bike':'Book your car';$('#bookingCar').textContent=selected.name+' · '+fmt(bookingUnit==='hour'?selected.hourlyRate:selected.rate)+'/'+bookingUnit;$('#bCity').value=$('#city').value;$('#bStart').value=$('#pickup').value;$('#bEnd').value=$('#return').value;adjust($('#bStart'),$('#bEnd'));$('#bookingForm').classList.remove('hidden');$('#success').classList.add('hidden');notice('#bookNotice','');updateTotal();$('#booking').showModal()}
$('#bStart').onchange=()=>{adjust($('#bStart'),$('#bEnd'));updateTotal()};$('#bEnd').onchange=updateTotal;$('#close').onclick=$('#done').onclick=()=>$('#booking').close();
$('#bookingForm').onsubmit=async e=>{e.preventDefault();$('#submit').disabled=true;notice('#bookNotice','');try{const data=await request('/api/bookings',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({car_id:selected.id,rental_unit:bookingUnit,location:$('#bCity').value,pickup:$('#bStart').value,return_date:$('#bEnd').value,name:$('#name').value,email:$('#email').value,phone:$('#phone').value})});$('#ref').textContent=data.id;$('#bookingForm').classList.add('hidden');$('#success').classList.remove('hidden');loadCars()}catch(e){notice('#bookNotice',e.message)}finally{$('#submit').disabled=false}};
let returning=null,quoted=null;
function returnPayload(action){return {id:returning.id,action,actual_pickup:$('#actualPickup').value,actual_return:$('#actualReturn').value}}
function invalidateReturnQuote(){quoted=null;$('#returnQuote').classList.add('hidden');$('#saveReturn').disabled=true}
function openReturn(booking){
 returning=booking;$('#returnForm').reset();invalidateReturnQuote();notice('#returnNotice','');$('#returnBooking').textContent=booking.id+' · '+fmt(booking.amount)+' original estimate';
 const earliest=booking.pickup.length===10?booking.pickup+'T00:00':booking.pickup, latest=booking.return_date.length===10?booking.return_date+'T00:00':booking.return_date;
 const now=new Date(Date.now()+19800000).toISOString().slice(0,16);
 $('#actualPickup').min=$('#actualReturn').min=earliest;$('#actualPickup').max=$('#actualReturn').max=latest<now?latest:now;
 $('#actualPickup').value=booking.pickup.includes('T')?booking.pickup:'';
 $('#actualReturn').value=latest<now?latest:now;$('#returnDialog').showModal();
}
$('#closeReturn').onclick=()=>$('#returnDialog').close();
$('#actualPickup').oninput=$('#actualReturn').oninput=()=>{invalidateReturnQuote();notice('#returnNotice','')};
$('#quoteReturn').onclick=async()=>{invalidateReturnQuote();if(!$('#returnForm').reportValidity())return;const button=$('#quoteReturn');button.disabled=true;try{const payload=returnPayload('return_quote');const q=await request('/api/admin/booking',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});if(!returning||returning.id!==payload.id||$('#actualPickup').value!==payload.actual_pickup||$('#actualReturn').value!==payload.actual_return)return;quoted=q;$('#originalCharge').textContent=fmt(q.originalAmount);$('#finalCharge').textContent=fmt(q.finalAmount);$('#reduction').textContent=fmt(q.savings);$('#returnHours').textContent=q.billableHours+' billable hour(s). Partial hours round up; daily charges are capped at the original estimate.';$('#returnQuote').classList.remove('hidden');$('#saveReturn').disabled=false;notice('#returnNotice','')}catch(e){notice('#returnNotice',e.message)}finally{button.disabled=false}};
$('#returnForm').onsubmit=async e=>{e.preventDefault();if(!quoted||!returning)return;const button=$('#saveReturn');button.disabled=true;try{await request('/api/admin/booking',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(returnPayload('return'))});$('#returnDialog').close();returning=null;quoted=null;await loadAdmin();notice('#adminNotice','Vehicle returned, final amount recorded and availability released.')}catch(e){notice('#returnNotice',e.message);button.disabled=false}};
function bookedStartReached(pickup){return (pickup.length===10?pickup+'T00:00':pickup)<=new Date(Date.now()+19800000).toISOString().slice(0,16)}
async function loadAdmin(){notice('#adminNotice','');try{const {bookings,cars}=await request('/api/admin');const confirmed=bookings.filter(b=>b.status==='Confirmed'||b.status==='Returned');$('#metrics').innerHTML=[['Total requests',bookings.length],['Pending requests',bookings.filter(b=>b.status==='Pending').length],['Confirmed/returned value',fmt(confirmed.reduce((s,b)=>s+(b.final_amount??b.amount),0))]].map(x=>'<div class="metric">'+x[0]+'<strong>'+x[1]+'</strong></div>').join('');$('#bookingTable').innerHTML=bookings.length?'<table><thead><tr><th>Reference</th><th>Customer</th><th>Vehicle / city</th><th>Dates</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+bookings.map(b=>'<tr><td>'+escapeHtml(b.id)+'</td><td>'+escapeHtml(b.name)+'<br>'+escapeHtml(b.email)+'<br>'+escapeHtml(b.phone)+'</td><td>'+escapeHtml(cars.find(c=>c.id===b.car_id)?.name||b.car_id)+'<br>'+escapeHtml(b.location)+'</td><td>'+escapeHtml(b.pickup.replace('T',' '))+' to '+escapeHtml(b.return_date.replace('T',' '))+(b.actual_return?'<br><small>Returned '+escapeHtml(b.actual_return.replace('T',' '))+'</small>':'')+'</td><td>'+fmt(b.final_amount??b.amount)+(b.actual_return?'<br><small>Original '+fmt(b.amount)+' · Reduction '+fmt(b.amount-b.final_amount)+'</small>':'')+'</td><td class="status '+escapeHtml(b.status)+'">'+escapeHtml(b.status)+'</td><td>'+(b.status==='Pending'?'<button data-book="'+b.id+'" data-status="Confirmed">Confirm</button>':'')+(b.status!=='Cancelled'&&b.status!=='Returned'?'<button data-book="'+b.id+'" data-status="Cancelled">Cancel</button>':'')+(b.status==='Confirmed'&&bookedStartReached(b.pickup)?'<button data-return="'+b.id+'">Return Early</button>':'')+'</td></tr>').join('')+'</tbody></table>':'<div class="empty">No bookings yet. Make a test booking from the fleet to see it here.</div>';document.querySelectorAll('[data-book]').forEach(b=>b.onclick=async()=>{try{b.disabled=true;await request('/api/admin/booking',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({id:b.dataset.book,status:b.dataset.status})});loadAdmin()}catch(e){notice('#adminNotice',e.message);b.disabled=false}});document.querySelectorAll('[data-return]').forEach(b=>b.onclick=()=>{const row=bookings.find(x=>x.id===b.dataset.return);if(row)openReturn(row)});$('#fleetSettings').innerHTML=cars.map(c=>'<div class="admin-car"><strong>'+c.name+'</strong><label>₹/day <input id="rate-'+c.id+'" type="number" min="100" max="100000" value="'+c.rate+'"></label>'+'<small>'+fmt(c.hourlyRate)+'/hour (calculated)</small>'+'<label><input id="active-'+c.id+'" type="checkbox" '+(c.active?'checked':'')+'> Active</label><button class="button secondary" data-save="'+c.id+'">Save</button></div>').join('');document.querySelectorAll('[data-save]').forEach(b=>b.onclick=async()=>{try{b.disabled=true;const id=b.dataset.save;await request('/api/admin/car',{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({id,rate:Number($('#rate-'+id).value),active:$('#active-'+id).checked})});loadAdmin()}catch(e){notice('#adminNotice',e.message);b.disabled=false}})}catch(e){notice('#adminNotice',e.message);if(e.message.includes('Admin access')){adminPassword='';showAdmin(false);alert('Incorrect admin password. Try again.')}}}
function showAdmin(on){if(on&&!adminPassword){adminPassword=prompt('Enter admin password')||'';if(!adminPassword)return;}if(!on)adminPassword='';$('#admin').classList.toggle('hidden',!on);$('#customer').classList.toggle('hidden',on);$('#adminToggle').textContent=on?'Back to fleet':'Admin dashboard';on?loadAdmin():loadCars();window.scrollTo(0,0)}
$('#adminToggle').onclick=()=>showAdmin($('#admin').classList.contains('hidden'));$('#home').onclick=e=>{e.preventDefault();showAdmin(false)};$('#refresh').onclick=loadAdmin;renderFilters();loadCars();
</script></body></html>`;
export default {async fetch(req,env){const url=new URL(req.url);try{if(url.pathname.startsWith('/api/'))return await api(req,env,url);if(req.method!=='GET')return new Response('Method not allowed',{status:405});if(url.pathname!=='/')return new Response('Not found',{status:404});return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}})}catch(e){console.error(e);return json({error:'Something went wrong. Please try again.'},500)}}};
