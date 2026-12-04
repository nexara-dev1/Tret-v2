// Backend Nexara Store. Node 20+, tanpa dependency.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {QRIS_API_KEY,ADMIN_PASSWORD,PORT=3000}=process.env;
if(!QRIS_API_KEY||!ADMIN_PASSWORD){console.error('Isi QRIS_API_KEY dan ADMIN_PASSWORD di file .env');process.exit(1)}
const BASE='https://qris.kaskuy.com/api/v1',DB=path.join(__dirname,'data.json');
let db={products:[
{id:1,c:'akun',n:'Akun FF Sultan Lv.70',p:150000,d:'Bundle langka, diamond melimpah.',e:'ff.contoh@mail.com',pw:'GantiIni123'},
{id:2,c:'nokos',n:'Nokos WhatsApp Indonesia',p:3500,d:'Nomor virtual aktif, OTP instan.'},
{id:3,c:'apk',n:'APK Editor Premium',p:25000,d:'Semua fitur premium terbuka.',l:'https://contoh.com/editor.apk'}],orders:{}};
try{db=JSON.parse(fs.readFileSync(DB,'utf8'))}catch{}
const persist=()=>fs.writeFileSync(DB,JSON.stringify(db));
const tokens=new Set();
const send=(res,code,o)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(o))};
const readBody=req=>new Promise((ok,no)=>{let b='',n=0;req.on('data',c=>{n+=c.length;if(n>8e6){no(new Error('big'));req.destroy()}else b+=c});req.on('end',()=>{try{ok(b?JSON.parse(b):{})}catch(e){no(e)}});req.on('error',no)});
async function qris(method,p,body,idem){
  const r=await fetch(BASE+p,{method,headers:{Authorization:'Bearer '+QRIS_API_KEY,'Content-Type':'application/json',...(idem?{'Idempotency-Key':idem}:{})},body:body?JSON.stringify(body):undefined});
  const j=await r.json().catch(()=>({}));
  if(!r.ok||!j.success)throw new Error((j.error&&j.error.code)||'QRIS_'+r.status);
  return j.data}
const pub=({e,pw,l,...rest})=>rest; // buang data rahasia
const isAdmin=req=>tokens.has(req.headers['x-token']);
http.createServer(async(req,res)=>{
  const u=new URL(req.url,'http://x'),p=u.pathname;
  try{
    if(req.method==='GET'&&(p==='/'||p==='/index.html')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(fs.readFileSync(path.join(__dirname,'public/index.html')))}
    if(req.method==='GET'&&p==='/api/products')return send(res,200,db.products.map(pub));
    if(req.method==='POST'&&p==='/api/login'){const b=await readBody(req);
      const a=Buffer.from(String(b.password||'')),z=Buffer.from(ADMIN_PASSWORD);
      if(a.length===z.length&&crypto.timingSafeEqual(a,z)){const t=crypto.randomBytes(24).toString('hex');tokens.add(t);return send(res,200,{token:t})}
      await new Promise(r=>setTimeout(r,800));return send(res,401,{error:'salah'})}
    if(p==='/api/pay'&&req.method==='POST'){const b=await readBody(req),prod=db.products.find(x=>x.id===b.productId);
      if(!prod)return send(res,404,{error:'produk tidak ada'});
      const invoice='NX-'+Date.now().toString(36).toUpperCase()+crypto.randomBytes(2).toString('hex').toUpperCase();
      const d=await qris('POST','/payments',{invoice,amount:prod.p,description:prod.n.slice(0,100),expires_in:900},invoice);
      db.orders[d.payment_id]={pid:prod.id,amount:prod.p,invoice,at:Date.now()};persist();
      const left=Math.max(60,Math.round((new Date(d.expires_at)-Date.now())/1000));
      return send(res,200,{id:d.payment_id,qr:d.qr_string,total:d.total_amount,expires:left})}
    if(p.startsWith('/api/status/')&&req.method==='GET'){const id=decodeURIComponent(p.slice(12)),o=db.orders[id];
      if(!o)return send(res,404,{error:'tidak ditemukan'});
      const d=await qris('GET','/payments/'+encodeURIComponent(id));
      if(d.status!=='PAID')return send(res,200,{paid:false,status:d.status});
      const prod=db.products.find(x=>x.id===o.pid)||{};
      return send(res,200,{paid:true,info:{e:prod.e,pw:prod.pw,l:prod.l}})} // info HANYA keluar setelah PAID dari gateway
    if(p.startsWith('/api/admin/')){
      if(!isAdmin(req))return send(res,401,{error:'login dulu'});
      if(p==='/api/admin/products'&&req.method==='GET')return send(res,200,db.products);
      if(p==='/api/admin/products'&&req.method==='POST'){const b=await readBody(req);
        const o={id:Number(b.id)||Date.now(),c:['akun','nokos','apk'].includes(b.c)?b.c:'akun',n:String(b.n||'').slice(0,120),p:Math.max(1,Math.round(+b.p||0)),d:String(b.d||'').slice(0,500),e:b.e,pw:b.pw,l:b.l,img:b.img};
        const i=db.products.findIndex(x=>x.id===o.id);
        if(i>=0){if(!o.img)o.img=db.products[i].img;db.products[i]=o}else db.products.push(o);
        persist();return send(res,200,{ok:true})}
      if(p.startsWith('/api/admin/products/')&&req.method==='DELETE'){const id=+p.split('/').pop();db.products=db.products.filter(x=>x.id!==id);persist();return send(res,200,{ok:true})}}
    send(res,404,{error:'not found'})
  }catch(e){console.error(e.message);send(res,502,{error:'gagal'})}
}).listen(PORT,()=>console.log('Jalan di port '+PORT));
