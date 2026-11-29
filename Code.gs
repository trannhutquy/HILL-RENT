// ====== BACKEND TIỀN TRỌ - NHIỀU PHÒNG ======
// Dán vào: Sheet > Tiện ích mở rộng > Apps Script. Mỗi phòng có một mã riêng (không còn KEY chung).
const TZ = 'GMT+7';
const HEAD = ['id','name','total','payer','mode','val','date','note','room','period','to','recv'];

function colLetter_(n){ let s=''; for(;n>0;n=Math.floor((n-1)/26)) s=String.fromCharCode(65+(n-1)%26)+s; return s; }
function sheet_(n, head, txt){
  const ss = SpreadsheetApp.getActive(); let s = ss.getSheetByName(n);
  if(!s){ s = ss.insertSheet(n); s.appendRow(head); (txt||[]).forEach(c=>s.getRange(c+':'+c).setNumberFormat('@')); s.setFrozenRows(1); return s; }
  const cur = s.getRange(1,1,1,s.getLastColumn()).getValues()[0];
  for(let i=cur.length;i<head.length;i++){
    s.getRange(1,i+1).setValue(head[i]);
    const c = colLetter_(i+1); if((txt||[]).indexOf(c)>=0) s.getRange(c+':'+c).setNumberFormat('@');
  }
  return s;
}
function jsonVal_(v,fb){ if(v==null||v==='') return fb; if(typeof v!=='string') return v; try{ return JSON.parse(v); }catch(e){ return fb; } }
const dat_ = () => sheet_('DuLieu', HEAD, ['A','G','H','I','J','K']);
const his_ = () => sheet_('LichSu', ['room','pid','label','closed','n0','n1','count','total','o0','o1','namesJson','oJson'], ['A','B','C','D','K','L']);
const rem_ = () => sheet_('NhacHen', ['id','title','type','val','time','bal','on','last','room'], ['A','D','E','H','I']);
const tok_ = () => sheet_('Tokens', ['dev','token','ts','room'], ['D']);
const rom_ = () => sheet_('Phong', ['room','month','n0','n1','created','namesJson'], ['A','B','F']);

function out_(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function day_(v){ return v instanceof Date ? Utilities.formatDate(v,TZ,'yyyy-MM-dd') : String(v); }
function tm_(v){ return v instanceof Date ? Utilities.formatDate(v,TZ,'HH:mm') : String(v); }
function money_(n){ return String(Math.round(+n||0)).replace(/\B(?=(\d{3})+(?!\d))/g,'.')+' đ'; }
const chr_ = () => sheet_('TrucNhat', ['id','title','every','start','who0','time','notify','last','doneKey','doneBy','cnt0','cnt1','room','cntJson'], ['A','D','F','H','I','M','N']);
function dnum_(s){ const p=String(s).split('-'); return Date.UTC(+p[0],+p[1]-1,+p[2])/864e5; }
function dstr_(n){ return new Date(n*864e5).toISOString().slice(0,10); }
function cyc_(c,today,names){ const n=Math.max(2,(names||[]).length||2), L=+c.every||1, a=dnum_(c.start), k=Math.floor((dnum_(today)-a)/L); return {k, start:dstr_(a+k*L), who:((((+c.who0||0)+k)%n)+n)%n}; }
function readChores_(room){
  const nm = names_(room), n = nm.length;
  return chr_().getDataRange().getValues().slice(1).filter(r=>r[0]!==''&&String(r[12])===room)
    .map(r=>{
      let cnt = jsonVal_(r[13],null); if(!Array.isArray(cnt)) cnt = [+r[10]||0,+r[11]||0];
      return {id:Number(r[0]),title:String(r[1]),every:+r[2]||1,start:day_(r[3]),who0:+r[4]||0,time:tm_(r[5]),notify:+r[6]||0,doneKey:day_(r[8]),doneBy:r[9]===''?-1:+r[9],cnt:Array.from({length:n},(_,i)=>Math.max(0,+cnt[i]||0))};
    });
}
function chRow_(s,id,room){
  const n=s.getLastRow(); if(n<2) return 0; const v=s.getRange(1,1,n,14).getValues();
  for(let i=1;i<n;i++) if(String(v[i][0])===String(id)&&String(v[i][12])===room) return i+1;
  return 0;
}
function sharesOf_(it,n){
  const t=Math.max(0,+it.total||0), v=+it.val||0, p=+it.payer||0, out=Array(n).fill(0);
  if(it.mode==='pay') return out;
  const raw = Array.isArray(it.to)&&it.to.length ? it.to : [p,1-p];
  const P = [...new Set(raw.map(x=>Math.max(0,Math.min(n-1,+x||0))))], k = P.length; if(!k) return out;
  const each = it.mode==='equal' ? t/k : it.mode==='pct' ? t*Math.max(0,Math.min(v,100))/100 : it.mode==='fixed' ? Math.max(0,Math.min(v,t)) : it.mode==='full' ? t/Math.max(1,k-1) : 0;
  P.forEach(j=>{ if(j!==p&&each>0) out[j]+=each; }); return out;
}
function shareOf_(it,n){ if(it.mode==='pay') return Math.max(0,+it.total||0); const a=sharesOf_(it,n||2); return a.length?a[0]:0; }
function balancesOf_(items,n){
  const bal=Array(n).fill(0);
  (items||[]).forEach(it=>{
    const t=Math.max(0,+it.total||0), p=+it.payer||0;
    if(it.mode==='pay'){ const r=it.recv==null?1-p:+it.recv; if(r>=0&&r<n){ bal[p]+=t; bal[r]-=t; } return; }
    sharesOf_(it,n).forEach((a,j)=>{ if(a>0){ bal[p]+=a; bal[j]-=a; } });
  });
  return bal.map(x=>Math.round(x));
}
function balances_(d){ return balancesOf_(d.items,d.names); }
function settle_(bal){
  const debt=[],credit=[]; (bal||[]).forEach((v,i)=>{ const x=Math.round(+v||0); if(x<=-1) debt.push({i,a:-x}); else if(x>=1) credit.push({i,a:x}); });
  debt.sort((a,b)=>b.a-a.a); credit.sort((a,b)=>b.a-a.a);
  const out=[]; let di=0,ci=0;
  while(di<debt.length&&ci<credit.length){ const d=debt[di],c=credit[ci],amt=Math.min(d.a,c.a); if(amt>=1) out.push({from:d.i,to:c.i,amount:amt}); d.a-=amt; c.a-=amt; if(d.a<1) di++; if(c.a<1) ci++; }
  const rest=debt.slice(di).reduce((s,x)=>s+x.a,0); if(rest>0&&out.length) out[out.length-1].amount+=rest;
  return out;
}
function carryItem_(cmd,label,today,seq){
  return {id:Date.now()+1+(seq||0),name:'Nợ kỳ trước ('+label+')',total:Math.round(Math.abs(cmd.amount)),payer:+cmd.to||0,mode:'full',val:0,date:today,note:'',to:[+cmd.from||0],recv:+cmd.to||0};
}
function newCode_(){ return Utilities.getUuid().replace(/-/g,'').slice(0,16).toUpperCase().match(/.{4}/g).join('-'); }

// ---------- Phòng ----------
function roomRow_(code){
  code = String(code||'').trim().toUpperCase(); if(!code) return 0;
  const s = rom_(), n = s.getLastRow(); if(n<2) return 0;
  const v = s.getRange(2,1,n-1,1).getValues();
  for(let i=0;i<v.length;i++) if(String(v[i][0])===code) return i+2;
  return 0;
}
function names_(room){
  const rr = roomRow_(room); if(!rr) return ['Người 1','Người 2'];
  const p = rom_().getRange(rr,2,1,5).getValues()[0];
  let a = jsonVal_(p[4],null);
  if(!Array.isArray(a)||a.length<2) a = [String(p[1]||'Người 1'),String(p[2]||'Người 2')];
  return a.slice(0,8).map(String);
}
function setSet_(room,st){
  const rr = roomRow_(room), nm = Array.isArray(st.names)&&st.names.length>=2 ? st.names : names_(room);
  rom_().getRange(rr,2,1,3).setValues([[st.month||'',String(nm[0]),String(nm[1])]]);
  rom_().getRange(rr,6,1,1).setValue(JSON.stringify(nm.map(String)));
}
function itemFromRow_(r){
  const p = +r[3]||0, to = jsonVal_(r[10],null);
  const it = {id:Number(r[0]),name:String(r[1]),total:Number(r[2]),payer:p,mode:String(r[4]),val:Number(r[5]),date:day_(r[6]),note:String(r[7]),
    to:Array.isArray(to)&&to.length ? to.map(x=>Math.max(0,+x||0)) : [p,1-p]};
  if(it.mode==='pay') it.recv = (r[11]===''||r[11]==null) ? 1-p : Math.max(0,+r[11]||0);
  else if(r[11]!==''&&r[11]!=null) it.recv = Math.max(0,+r[11]||0);
  return it;
}
function read_(room){
  const rr = roomRow_(room); if(!rr) return null;
  const p = rom_().getRange(rr,2,1,5).getValues()[0];
  const rows = dat_().getDataRange().getValues().slice(1).filter(r=>r[0]!==''&&String(r[8])===room);
  const items = rows.filter(r=>String(r[9]||'')==='').map(itemFromRow_);
  const hist = his_().getDataRange().getValues().slice(1).filter(r=>String(r[0])===room)
    .map(r=>{
      let nm = jsonVal_(r[10],null); if(!Array.isArray(nm)||nm.length<2) nm = [String(r[4]||'Người 1'),String(r[5]||'Người 2')];
      let bal = jsonVal_(r[11],null); if(!Array.isArray(bal)) bal = [(+r[9]||0)-(+r[8]||0),(+r[8]||0)-(+r[9]||0)];
      return {pid:String(r[1]),label:String(r[2]),closed:day_(r[3]),names:nm.map(String),count:+r[6],total:+r[7],o:[+r[8]||0,+r[9]||0],bal:bal.map(x=>+x||0)};
    }).reverse();
  let names = jsonVal_(p[4],null); if(!Array.isArray(names)||names.length<2) names = [String(p[1]||'Người 1'),String(p[2]||'Người 2')];
  return { room, items, hist, chores:readChores_(room), rem:readRem_(room), settings:{ month:String(p[0]), names:names.map(String) } };
}
function toRow_(it,room){
  const p = +it.payer||0, pay = it.mode==='pay';
  const recv = pay ? (it.recv==null?1-p:+it.recv) : (it.recv==null?'':+it.recv);
  const to = Array.isArray(it.to)&&it.to.length ? it.to : [p,pay?recv:1-p];
  return [String(it.id),it.name||'',Math.max(0,+it.total||0),p,it.mode||'equal',Math.max(0,+it.val||0),it.date||'',it.note||'',room,'',JSON.stringify(to.map(x=>Math.max(0,+x||0))),recv===''?'':Math.max(0,+recv||0)];
}
function rowOf_(s,id,room){
  const n=s.getLastRow(); if(n<2) return 0;
  const v=s.getRange(1,1,n,Math.min(12,s.getLastColumn())).getValues();
  for(let i=1;i<n;i++) if(String(v[i][0])===String(id)&&String(v[i][8])===room&&String(v[i][9]||'')==='') return i+1;
  return 0;
}
function rowAny_(s,id,room){
  const n=s.getLastRow(); if(n<2) return 0;
  const v=s.getRange(1,1,n,Math.min(12,s.getLastColumn())).getValues();
  for(let i=1;i<n;i++) if(String(v[i][0])===String(id)&&String(v[i][8])===room) return i+1;
  return 0;
}
function hRow_(s,id,room){
  const n=s.getLastRow(); if(n<2) return 0;
  const v=s.getRange(1,1,n,s.getLastColumn()).getValues();
  for(let i=1;i<n;i++) if(String(v[i][0])===String(id)&&String(v[i][8])===room) return i+1;
  return 0;
}
function addItems_(room,items){
  if(!items.length) return; const s=dat_();
  s.getRange(s.getLastRow()+1,1,items.length,12).setValues(items.map(it=>toRow_(it,room)));
}
function rowOf_(s,id,room){
  const n=s.getLastRow(); if(n<2) return 0;
  const v=s.getRange(1,1,n,Math.min(10,s.getLastColumn())).getValues();
  for(let i=1;i<n;i++) if(String(v[i][0])===String(id)&&String(v[i][8])===room&&String(v[i][9]||'')==='') return i+1;
  return 0;
}
function rowAny_(s,id,room){
  const n=s.getLastRow(); if(n<2) return 0;
  const v=s.getRange(1,1,n,Math.min(10,s.getLastColumn())).getValues();
  for(let i=1;i<n;i++) if(String(v[i][0])===String(id)&&String(v[i][8])===room) return i+1;
  return 0;
}
function hRow_(s,id,room){
  const n=s.getLastRow(); if(n<2) return 0;
  const v=s.getRange(1,1,n,s.getLastColumn()).getValues();
  for(let i=1;i<n;i++) if(String(v[i][0])===String(id)&&String(v[i][8])===room) return i+1;
  return 0;
}
function addItems_(room,items){
  if(!items.length) return; const s=dat_();
  s.getRange(s.getLastRow()+1,1,items.length,10).setValues(items.map(it=>toRow_(it,room)));
}

function doGet(e){
  const room = String(e.parameter.room||'').trim().toUpperCase();
  return out_(read_(room) || {error:'Sai mã phòng'});
}
function doPost(e){
  let b;
  try{ b = JSON.parse((e&&e.postData&&e.postData.contents)||'{}'); }
  catch(err){ return out_({error:'Dữ liệu gửi lên không hợp lệ'}); }
  if(!b||typeof b!=='object'||Array.isArray(b)) return out_({error:'Dữ liệu gửi lên không hợp lệ'});
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try{
    let room = String(b.room||'').trim().toUpperCase(), note = null, invite = null, detail = null;
    if(b.op==='create'){
      room = newCode_(); const nm = Array.isArray(b.names)&&b.names.length>=2 ? b.names : ['Người 1','Người 2'];
      rom_().appendRow([room,String(b.month||''),String(nm[0]),String(nm[1]),new Date(),JSON.stringify(nm.map(String))]);
      addItems_(room,b.items||[]);
    } else if(b.op==='join'){
      // Mã mời 6 số: sống 15 phút, đổi lấy mã phòng thật. Giới hạn 30 lần sai/phút cho toàn hệ thống.
      const c=CacheService.getScriptCache(), k='jf'+Math.floor(Date.now()/60000), n=+c.get(k)||0;
      if(n>=30) return out_({error:'Thử quá nhiều lần, đợi 1 phút rồi thử lại'});
      const r=c.get('inv'+String(b.code||'').replace(/\D/g,''));
      if(!r||!roomRow_(r)){ c.put(k,String(n+1),120); return out_({error:'Mã mời sai hoặc đã hết hạn'}); }
      return out_(read_(r));
    } else {
      if(!roomRow_(room)) return out_({error:'Sai mã phòng'});
      const s = dat_();
      if(b.op==='upsert'){
        const row=rowOf_(s,b.item.id,room);
        if(!row&&rowAny_(s,b.item.id,room)) return out_({error:'Khoản này đã thuộc kỳ đã chốt nên không sửa được'});
        const v=toRow_(b.item,room);
        if(row) s.getRange(row,1,1,12).setValues([v]); else s.appendRow(v);
        const nm=names_(room), pi=+b.item.payer||0;
        if(b.item.mode==='pay'){
          const ri = b.item.recv==null ? 1-pi : +b.item.recv;
          note = ['Đã trả tiền', nm[pi]+' đã chuyển '+money_(b.item.total)+' cho '+nm[ri]];
        } else {
          const who = sharesOf_(b.item,nm.length).map((a,i)=>a>0?nm[i]+' '+money_(a):null).filter(Boolean).join(', ');
          note = [row?'Sửa khoản chi':'Khoản mới', nm[pi]+' chi '+money_(b.item.total)+(who?' · '+who:'')+' - '+(b.item.name||'')];
        }
      } else if(b.op==='del'){
        const row=rowOf_(s,b.id,room);
        if(row){ const o=s.getRange(row,1,1,9).getValues()[0]; s.deleteRow(row); note=['Xoá khoản chi',String(o[1])+' ('+money_(o[2])+')']; }
      } else if(b.op==='settings'){
        setSet_(room,b.settings);
      } else if(b.op==='bulk'){
        const d=s.getDataRange().getValues();
        for(let i=d.length-1;i>=1;i--) if(String(d[i][8])===room&&String(d[i][9]||'')==='') s.deleteRow(i+1);
        addItems_(room,b.items||[]); setSet_(room,b.settings);
      } else if(b.op==='close'){
        const d=s.getDataRange().getValues(), idx=[], items=[]; let total=0;
        for(let i=1;i<d.length;i++) if(String(d[i][8])===room&&String(d[i][9]||'')===''&&d[i][0]!==''){
          idx.push(i); const it=itemFromRow_(d[i]); items.push(it); if(it.mode!=='pay') total+=+it.total||0;
        }
        if(!idx.length) return out_({error:'Kỳ này chưa có khoản nào để chốt'});
        const pid=String(Date.now()), nm=names_(room), bal=balancesOf_(items,nm.length), cmds=settle_(bal), today=Utilities.formatDate(new Date(),TZ,'yyyy-MM-dd');
        const label=String(b.label||'').trim()||('Kỳ '+today);
        s.getRange(1,10).setValue('period'); s.getRange('J:J').setNumberFormat('@');
        const col=s.getRange(1,10,d.length,1).getValues(); idx.forEach(i=>{col[i][0]=pid;}); s.getRange(1,10,d.length,1).setValues(col);
        his_().appendRow([room,pid,label,today,nm[0],nm[1],idx.length,total,bal[0]||0,bal[1]||0,JSON.stringify(nm),JSON.stringify(bal)]);
        if(cmds.length) addItems_(room,cmds.map((c,i)=>carryItem_(c,label,today,i)));
        note=['Đã chốt kỳ',label+' · '+cmds.length+' lệnh nợ'];
      } else if(b.op==='periodItems'){
        const pid=String(b.pid||'');
        detail={pid, items:s.getDataRange().getValues().slice(1).filter(r=>r[0]!==''&&String(r[8])===room&&pid&&String(r[9]||'')===pid).map(itemFromRow_)};
      } else if(b.op==='choreSave'){
        const cs=chr_(), c=b.chore, row=chRow_(cs,c.id,room), f=p=>Utilities.formatDate(new Date(),TZ,p);
        const base=[String(c.id),c.title||'',+c.every||1,String(c.start),+c.who0||0,String(c.time||'07:00'),+c.notify?1:0];
        const cnt=Array.isArray(c.cnt)?c.cnt:[+c.cnt0||0,+c.cnt1||0];
        if(row){ cs.getRange(row,1,1,7).setValues([base]); cs.getRange(row,14,1,1).setValue(JSON.stringify(cnt)); }
        else cs.appendRow(base.concat([(String(c.time||'07:00')<=f('HH:mm'))?f('yyyy-MM-dd'):'','','',0,0,room,JSON.stringify(cnt)]));
      } else if(b.op==='choreDel'){
        const cs=chr_(), row=chRow_(cs,b.id,room); if(row) cs.deleteRow(row);
      } else if(b.op==='choreSwap'){
        const cs=chr_(), row=chRow_(cs,b.id,room);
        if(row){
          const cell=cs.getRange(row,5), w = b.who==null ? 1-(+cell.getValue()||0) : Math.max(0,+b.who||0);
          cell.setValue(w); cs.getRange(row,9,1,2).setValues([['','']]);
        }
      } else if(b.op==='choreDone'){
        const cs=chr_(), row=chRow_(cs,b.id,room);
        if(row){
          const nm=names_(room), v=cs.getRange(row,1,1,14).getValues()[0], key=String(b.key||''), by=+b.by;
          let cnt=jsonVal_(v[13],null); if(!Array.isArray(cnt)) cnt=[+v[10]||0,+v[11]||0];
          cnt=Array.from({length:nm.length},(_,i)=>Math.max(0,+cnt[i]||0));
          const pk=day_(v[8]), pb=v[9]===''?-1:+v[9];
          if(pk&&pk===key&&pb>=0&&pb<cnt.length) cnt[pb]=Math.max(0,cnt[pb]-1);
          if(by>=0){
            cnt[by]=(cnt[by]||0)+1;
            cs.getRange(row,9,1,4).setValues([[key,by,cnt[0]||0,cnt[1]||0]]);
            note=['Đã xong việc nhà',nm[by]+' đã làm: '+String(v[1])];
          } else cs.getRange(row,9,1,4).setValues([['','',cnt[0]||0,cnt[1]||0]]);
          cs.getRange(row,14,1,1).setValue(JSON.stringify(cnt));
        }
      } else if(b.op==='remSave'){
        const f=p=>Utilities.formatDate(new Date(),TZ,p), r=b.rem;
        rem_().appendRow([String(r.id),r.title,r.type,String(r.val),String(r.time),+r.bal?1:0,1,(String(r.time)<=f('HH:mm'))?f('yyyy-MM-dd'):'',room]);
      } else if(b.op==='remDel'){
        const rs=rem_(), row=hRow_(rs,b.id,room); if(row) rs.deleteRow(row);
      } else if(b.op==='token'){
        saveToken_(room,b.dev,b.token);
      } else if(b.op==='leave'){
        dropTokens_(room,b.dev);
      } else if(b.op==='invite'){
        const c=CacheService.getScriptCache(); let code;
        do{ code=String(Math.floor(100000+Math.random()*900000)); }while(c.get('inv'+code));
        c.put('inv'+code,room,900); invite=code;
      } else if(b.op==='health'){
        let trigger=false; try{ trigger=ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='kiemTraNhacHen'); }catch(e){}
        let sa=false; try{ sa=!!JSON.parse(PropertiesService.getScriptProperties().getProperty('SA')||'null'); }catch(e){}
        const d=tok_().getDataRange().getValues();
        const tokens=d.slice(1).filter(r=>r[1]&&String(r[3])===room).length;
        return out_({health:{trigger,sa,tokens}});
      } else if(b.op==='testpush'){
        const n=push_(room,b.dev,'Thử thông báo','Nếu bạn thấy tin này, thông báo đẩy đang hoạt động.');
        return out_({test:{sent:n||0}});
      }
    }
    SpreadsheetApp.flush();
    if(note) push_(room,b.dev,note[0],note[1]);
    const res = read_(room); if(invite) res.invite = invite; if(detail) res.detail = detail;
    return out_(res);
  } finally { lock.releaseLock(); }
}

// ---------- Thông báo đẩy (Firebase) - cần Script property "SA" ----------
function saveToken_(room,dev,token){
  const s=tok_(), d=s.getDataRange().getValues();
  for(let i=1;i<d.length;i++) if((String(d[i][0])===String(dev)||String(d[i][1])===String(token))&&String(d[i][3])===room){ s.getRange(i+1,1,1,4).setValues([[dev,token,new Date(),room]]); return; }
  s.appendRow([dev,token,new Date(),room]);
}
function dropTokens_(room,dev){
  const s=tok_(), d=s.getDataRange().getValues();
  for(let i=d.length-1;i>=1;i--) if(d[i][0]===dev&&String(d[i][3])===room) s.deleteRow(i+1);
}
function b64_(x){ return Utilities.base64EncodeWebSafe(x).replace(/=+$/,''); }
function accessToken_(sa){
  const c=CacheService.getScriptCache(), k=c.get('fcmtok'); if(k) return k;
  const now=Math.floor(Date.now()/1000);
  const hd=b64_(JSON.stringify({alg:'RS256',typ:'JWT'}));
  const cl=b64_(JSON.stringify({iss:sa.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600}));
  const sig=b64_(Utilities.computeRsaSha256Signature(hd+'.'+cl,sa.private_key));
  const r=UrlFetchApp.fetch('https://oauth2.googleapis.com/token',{method:'post',payload:{grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:hd+'.'+cl+'.'+sig}});
  const t=JSON.parse(r.getContentText()).access_token; c.put('fcmtok',t,3000); return t;
}
function push_(room,dev,title,body,all){
  try{
    const sa=JSON.parse(PropertiesService.getScriptProperties().getProperty('SA')||'null'); if(!sa) return 0;
    const s=tok_(), d=s.getDataRange().getValues(), targets=[];
    for(let i=1;i<d.length;i++) if(d[i][1] && String(d[i][3])===room && (all||d[i][0]!==dev)) targets.push({row:i+1,token:d[i][1]});
    if(!targets.length) return 0;
    const at=accessToken_(sa), dead=[];
    targets.forEach(t=>{
      const r=UrlFetchApp.fetch('https://fcm.googleapis.com/v1/projects/'+sa.project_id+'/messages:send',{method:'post',contentType:'application/json',
        headers:{Authorization:'Bearer '+at},muteHttpExceptions:true,
        payload:JSON.stringify({message:{token:t.token,data:{title:title,body:body},webpush:{headers:{Urgency:'high',TTL:'86400'}}}})});
      if(r.getResponseCode()===404||/UNREGISTERED/.test(r.getContentText())) dead.push(t.row);
    });
    dead.sort((a,b)=>b-a).forEach(r=>s.deleteRow(r));
    return targets.length;
  }catch(e){ console.error(e); return 0; }
}

// ---------- Nhắc hẹn ----------
function readRem_(room){
  return rem_().getDataRange().getValues().slice(1).filter(r=>r[0]!==''&&String(r[8])===room&&+r[6]!==0)
    .map(r=>({id:Number(r[0]),title:String(r[1]),type:String(r[2]),val:day_(r[3]),time:tm_(r[4]),bal:+r[5]||0,on:+r[6]||0}));
}
function balText_(room){
  const d=read_(room), n=d.settings.names, cs=settle_(balancesOf_(d.items,n.length));
  if(!cs.length) return 'Hiện không ai nợ ai';
  return cs.map(c=>n[c.from]+' cần chuyển cho '+n[c.to]+' '+money_(c.amount)).join('\n');
}
function kiemTraTrucNhat_(day,hm){
  const s=chr_(), d=s.getDataRange().getValues(); if(d.length<2) return;
  for(let i=1;i<d.length;i++){
    const r=d[i]; if(r[0]===''||+r[6]!==1||!roomRow_(r[12])) continue;
    if(day_(r[7])===day || tm_(r[5])>hm) continue;
    const room=String(r[12]), c=cyc_({every:r[2],start:day_(r[3]),who0:r[4]},day,names_(room)); if(c.start!==day) continue;
    push_(room,null,'Đến lượt '+names_(room)[c.who]+' trực nhật',String(r[1]));
    s.getRange(i+1,8).setValue(day);
  }
}
function kiemTraNhacHen(){
  kiemTraNhacHenCu_();
  const now=new Date(), f=p=>Utilities.formatDate(now,TZ,p);
  kiemTraTrucNhat_(f('yyyy-MM-dd'),f('HH:mm'));
}
function kiemTraNhacHenCu_(){
  const s=rem_(), d=s.getDataRange().getValues(); if(d.length<2) return;
  const now=new Date(), f=p=>Utilities.formatDate(now,TZ,p);
  const day=f('yyyy-MM-dd'), hm=f('HH:mm'), dom=+f('d'), dow=+f('u')%7, dim=new Date(+f('yyyy'),+f('M'),0).getDate();
  for(let i=1;i<d.length;i++){
    const r=d[i]; if(r[0]===''||+r[6]!==1||!roomRow_(r[8])) continue;
    const t=tm_(r[4]), val=day_(r[3]);
    if(day_(r[7])===day || t>hm) continue;
    const ok = r[2]==='month' ? dom===Math.min(+val,dim) : r[2]==='week' ? dow===+val : val===day;
    if(!ok) continue;
    push_(String(r[8]),null,String(r[1]),+r[5]?balText_(String(r[8])):'Đã đến giờ nhắc hẹn');
    s.getRange(i+1,8).setValue(day);
    if(r[2]==='once') s.getRange(i+1,7).setValue(0);
  }
}
function taoBoHen(){
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='kiemTraNhacHen').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('kiemTraNhacHen').timeBased().everyMinutes(10).create();
}

// ---------- CHẠY 1 LẦN: chuyển dữ liệu cũ (1 nhóm) vào hệ thống phòng ----------
function chuyenDuLieuCu(){
  const ss=SpreadsheetApp.getActive(), c=ss.getSheetByName('CaiDat');
  if(!c) throw new Error('Không thấy tab CaiDat');
  if(rom_().getLastRow()>1) throw new Error('Đã có phòng, không chuyển lại');
  const v=c.getRange('A1:B3').getValues(), code=newCode_();
  const old=[String(v[1][1]||'Người 1'),String(v[2][1]||'Người 2')];
  rom_().appendRow([code,String(v[0][1]),old[0],old[1],new Date(),JSON.stringify(old)]);
  [['DuLieu',9],['NhacHen',9],['Tokens',4]].forEach(a=>{
    const s=ss.getSheetByName(a[0]); if(!s) return;
    s.getRange(1,a[1]).setValue('room');
    const n=s.getLastRow()-1; if(n<1) return;
    const r=s.getRange(2,a[1],n,1); r.setNumberFormat('@'); r.setValues(Array.from({length:n},()=>[code]));
  });
  Logger.log('MÃ PHÒNG: '+code);
  return code;
}
