import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';

const maxPer=50000,maxDay=100000,maxBalance=1e9;
const thaiDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'});
const fees={normal:0,express:5};
const bills={mobile:{name:'เติมแพ็กเน็ตมือถือในเกม',price:35},station:{name:'เติมเครดิตปั๊มเต็มถัง',price:65}};
const id=()=>randomBytes(12).toString('hex');
export function cityBank({event,err,clean,audit}){
 function bank(p){
   return p.bank??={pin:null,failures:0,lockedUntil:0,challenge:null,savings:0,hold:0,spent:{day:'',total:0},entries:[],favorites:new Map(),operations:new Map()};
 }
 function book(room){return room.bankBook??={entries:[],system:0,fees:0,scheduled:new Map(),count:0};}
 function account(room,p,type){
   if(!p)return {id:'system:'+type,name:type==='fees'?'ค่าธรรมเนียม':'ระบบเกม',type,get:()=>book(room)[type],set:v=>book(room)[type]=v,system:true};
   const owner=p.id,state=bank(p);
   return {id:owner+':'+type,name:p.name,owner,type,get:()=>type==='wallet'?p.money:state[type],set:v=>{if(type==='wallet')p.money=v;else state[type]=v;}};
 }
 function post(room,source,destination,amount,{kind,note='',fee=0,actor,reference=null}){
   if(!Number.isSafeInteger(amount)||amount<=0||source.id===destination.id)throw err('จำนวนเงินไม่ถูกต้อง');
   const total=amount+fee;
   if(!source.system&&source.get()<total)throw err('ยอดเงินพร้อมใช้ไม่พอ');
   if(!destination.system&&destination.get()+amount+(destination.type==='wallet'&&!(source.type==='hold'&&source.owner===destination.owner)?bank(room.members.get(destination.owner)).hold:0)>maxBalance)throw err('บัญชีผู้รับถึงเพดานแล้ว');
   const items=[[source,-total],[destination,amount]];
   if(fee)items.push([account(room,null,'fees'),fee]);
   const tx={id:id(),kind,amount,fee,note,at:Date.now(),status:'completed',from:source.name,to:destination.name,reference};
   const entries=items.map(([line,delta])=>({accountId:line.id,accountType:line.type,owner:line.owner,delta,balanceAfter:line.get()+delta}));
   items.forEach(([line],i)=>line.set(entries[i].balanceAfter));
   const ledger=book(room);ledger.entries.push({tx,entries});if(ledger.entries.length>1500)ledger.entries.shift();
   for(const e of entries){
     if(!e.owner)continue;
     const p=room.members.get(e.owner);
     const rows=bank(p).entries;
     rows.unshift({...tx,...e});if(rows.length>350)rows.pop();
   }
   audit(room,'bank.'+kind,{actor,target:destination.owner||source.owner,transactionId:tx.id,amount,fee});
   return tx;
 }
 function pinValue(raw){
   if(typeof raw!=='string'||!/^\d{6}$/.test(raw))throw err('ใส่ PIN สำหรับเกม 6 หลัก');
   return raw;
 }
 const digest=(pin,salt)=>scryptSync(pin,salt,32,{N:4096,r:8,p:1});
 function pinVerify(p,raw){
   const b=bank(p),now=Date.now();
   if(b.lockedUntil>now)throw err('ล็อก PIN ชั่วคราว ลองใหม่อีกครั้งใน 1 นาที',429);
   if(!b.pin)throw err('ตั้ง PIN ธนาคารก่อน',409);
   const valid=typeof raw==='string'&&/^\d{6}$/.test(raw)&&timingSafeEqual(digest(raw,b.pin.salt),b.pin.hash);
   if(!valid){
     b.failures++;
     if(b.failures>=5){b.failures=0;b.lockedUntil=now+60000;b.challenge=null;throw err('ลอง PIN ผิดครบ 5 ครั้ง ล็อก 1 นาที',429);}
     throw err('PIN ไม่ถูกต้อง',403);
   }
   b.failures=0;
 }
 function amountValue(v){if(!Number.isSafeInteger(v)||v<1||v>maxPer)throw err('จำนวนเงินต่อรายการต้องอยู่ระหว่าง 1–50,000');return v;}
 function used(p){
   const b=bank(p),day=thaiDay.format(Date.now());if(b.spent.day!==day)b.spent={day,total:0};return b.spent;
 }
 function target(room,p,key){
   const q=room.members.get(key);
   if(!q||q===p||room.bans.has(q.id)||q.kickUntil>Date.now()||p.blocked?.has(q.id)||q.blocked?.has(p.id))throw err('ทำรายการกับผู้รับนี้ไม่ได้');
   return q;
 }
 function notice(room,p,text){
   event(room,'phone',{channel:'bank',text,recipientIds:[p.id]});
 }
 function charge(room,p,q,amount,fee,note,kind='transfer',reference){
   const receipt=post(room,account(room,p,'wallet'),account(room,q,'wallet'),amount,{kind,note,fee,actor:p.id,reference});
   notice(room,p,'โอนสำเร็จ '+amount.toLocaleString('th-TH')+' · '+q.name);
   notice(room,q,'เงินเข้า '+amount.toLocaleString('th-TH')+' · '+p.name);
   return receipt;
 }
 function settle(room,now=Date.now()){
   const ledger=room.bankBook;if(!ledger)return false;
   let updated=false;
   for(const [key,t] of ledger.scheduled){
     if(now<t.due)continue;
     ledger.scheduled.delete(key);updated=true;
     const p=room.members.get(t.from),q=room.members.get(t.to);
     if(!p)continue;
     if(t.reserved===false){
       try{
         target(room,p,t.to);
         if(t.amount>maxDay-used(p).total)throw err('เกินวงเงินวันนี้');
         charge(room,p,q,t.amount,0,t.note,'scheduled-transfer',t.id);
         used(p).total+=t.amount;
       }catch{notice(room,p,'ข้ามงวดโอนอัตโนมัติ เนื่องจากยอดหรือผู้รับไม่พร้อม');}
       repeatSchedule(ledger,t,now);
       continue;
     }
     if(bank(p).hold<t.amount)continue;
     const hold=account(room,p,'hold');
     let allowed=true;
     try{target(room,p,q?.id);}catch{allowed=false;}
     if(allowed&&q.money+bank(q).hold+t.amount<=maxBalance){
       post(room,hold,account(room,q,'wallet'),t.amount,{kind:'scheduled-transfer',note:t.note,actor:p.id,reference:t.id});
       notice(room,p,'โอนตามกำหนดสำเร็จ · '+q.name);notice(room,q,'เงินเข้าตามกำหนด · '+p.name);
     }else{
       post(room,hold,account(room,p,'wallet'),t.amount,{kind:'release',note:'คืนเงินที่กันไว้ · '+t.note,actor:p.id,reference:t.id});
       notice(room,p,'งวดแรกโอนตามกำหนดไม่ได้ คืนเงินที่กันไว้แล้ว');
     }
     repeatSchedule(ledger,t,now);
   }
   return updated;
 }
 function repeatSchedule(ledger,item,now){
   if(!item.interval||item.cycles<=1)return;
   const due=Math.max(now,item.due)+item.interval*60000;
   ledger.scheduled.set(item.id,{...item,due,cycles:item.cycles-1,reserved:false});
 }
 function jointKey(a,b){return [a,b].sort().join(':');}
 function jointRows(room,p){
   const rows=[...(room.jointAccounts?.entries()||[])].filter(([,record])=>record.shares.has(p.id));
   return rows.map(([key,record])=>({key,partner:room.members.get(record.members.find(member=>member!==p.id))?.name||'เพื่อน',
     balance:[...record.shares.values()].reduce((sum,value)=>sum+value,0),mine:record.shares.get(p.id)||0,active:p.partner&&key===jointKey(p.id,p.partner)}));
 }
 function sharedAccount(room,p,data){
   room.jointAccounts??=new Map();
   if(data.create){
     const partner=room.members.get(p.partner);
     if(!partner||partner.partner!==p.id)throw err('ต้องมีสถานะคู่ในเกมก่อน');
     const key=jointKey(p.id,partner.id);
     if(!room.jointAccounts.has(key))room.jointAccounts.set(key,{members:[p.id,partner.id],shares:new Map([[p.id,0],[partner.id,0]])});
     return {bank:overview(room,p)};
   }
   const shared=room.jointAccounts.get(data.id);
   if(!shared?.shares.has(p.id))throw err('ไม่พบบัญชีร่วมของคุณ',404);
   if(!data.withdraw&&(!p.partner||data.id!==jointKey(p.id,p.partner)))throw err('บัญชีคู่นี้รับได้เฉพาะการถอนเงินส่วนของคุณ');
   const amount=amountValue(data.amount);
   const common={id:'joint:'+data.id+':'+p.id,name:'บัญชีร่วมในเกม',owner:p.id,type:'joint',
     get:()=>shared.shares.get(p.id),set:value=>shared.shares.set(p.id,value)};
   const own=account(room,p,'wallet');
   const receipt=post(room,data.withdraw?common:own,data.withdraw?own:common,amount,{kind:data.withdraw?'joint-withdraw':'joint-deposit',note:clean(data.note,140),actor:p.id});
   const partner=room.members.get(shared.members.find(member=>member!==p.id));
   if(partner)notice(room,partner,p.name+' ทำรายการบัญชีร่วมในเกม');
   return {receipt,bank:overview(room,p)};
 }
 function cardAction(room,p,b,data){
   if(data.limit!==undefined&&(!Number.isSafeInteger(data.limit)||data.limit<50||data.limit>maxDay))throw err('วงเงินบัตรต้องอยู่ระหว่าง 50–100,000');
   if(!b.card)b.card={masked:'•••• '+String(parseInt(randomBytes(2).toString('hex'),16)%10000).padStart(4,'0'),active:true,limit:2000,day:'',spent:0};
   if(typeof data.active==='boolean')b.card.active=data.active;
   if(data.limit!==undefined)b.card.limit=data.limit;
   audit(room,'bank.card',{actor:p.id,limit:b.card.limit,active:b.card.active});
   return {bank:overview(room,p)};
 }
 function loanAction(room,p,b,data){
   if(data.repay){
     if(!b.loan?.remaining)throw err('ไม่มียอดเงินกู้');
     const amount=Math.min(b.loan.installment,b.loan.remaining);
     const receipt=game(room,p,-amount,'loan-payment','ผ่อนสินเชื่อในเกม');
     b.loan.remaining-=amount;
     if(b.loan.remaining)b.loan.due=Date.now()+86400000;
     return {receipt,bank:overview(room,p)};
   }
   if(b.loan?.remaining)throw err('ชำระสินเชื่อเดิมให้ครบก่อน');
   const principal=data.amount;
   if(!Number.isSafeInteger(principal)||principal<100||principal>10000)throw err('เลือกยอดตั้งแต่ 100–10,000 บาทในเกม');
   const total=principal+Math.ceil(principal*.04);
   const receipt=game(room,p,principal,'loan-credit','ได้รับเงินสินเชื่อในเกม');
   b.loan={principal,rate:4,remaining:total,installment:Math.ceil(total/4),due:Date.now()+86400000};
   return {receipt,bank:overview(room,p)};
 }
 function advancedAction(room,p,b,data){
   pinVerify(p,data.pin);
   if(data.kind==='bank-joint')return sharedAccount(room,p,data);
   if(data.kind==='bank-card')return cardAction(room,p,b,data);
   if(data.kind==='bank-loan')return loanAction(room,p,b,data);
   if(data.kind==='bank-goal'){
     if(!Number.isSafeInteger(data.amount)||data.amount<0||data.amount>maxBalance)throw err('เป้าหมายออมไม่ถูกต้อง');
     const name=clean(data.note,50);
     if(data.amount&&!name)throw err('ตั้งชื่อเป้าหมายก่อน');
     b.goal=data.amount?{name,amount:data.amount}:null;
     return {bank:overview(room,p)};
   }
 }
 function overview(room,p){
   const b=bank(p),spent=used(p);
   return {accountId:p.id,available:p.money,pending:b.hold,hold:b.hold,savings:b.savings,
    pinSet:Boolean(b.pin),lockedUntil:b.lockedUntil,dailyRemaining:maxDay-spent.total,
    caps:{per:maxPer,day:maxDay,expressFee:fees.express},
    history:b.entries,
    favorites:[...b.favorites].map(([target,f])=>({target,name:room.members.get(target)?.name||'เพื่อน',...f})),
    pendingItems:[...(room.bankBook?.scheduled.values()||[])].filter(t=>t.from===p.id).map(t=>({...t,to:room.members.get(t.to)?.name||'เพื่อน'})),
    joint:jointRows(room,p),canOpenJoint:Boolean(p.partner),card:b.card||null,loan:b.loan||null,goal:b.goal||null,bills};
 }
 function game(room,p,delta,kind,note='',actor=p.id){
   if(!delta)return null;
   const own=account(room,p,'wallet'),gameAcc=account(room,null,'system');
   return post(room,delta>0?gameAcc:own,delta>0?own:gameAcc,Math.abs(delta),{kind,note,actor});
 }
 function action(room,p,data){
   settle(room);
   const b=bank(p),kind=data.kind;
   if(kind==='bank-view')return {bank:overview(room,p)};
   if(['bank-joint','bank-card','bank-loan','bank-goal'].includes(kind))return advancedAction(room,p,b,data);
   if(kind==='bank-pin'){
     const next=pinValue(data.nextPin);
     if(b.pin)pinVerify(p,data.pin);
     const salt=randomBytes(16);b.pin={salt,hash:digest(next,salt)};b.challenge=null;
     audit(room,'bank.pin',{actor:p.id});return {bank:overview(room,p)};
   }
   if(kind==='bank-prepare'){
     if(!b.pin)throw err('ตั้ง PIN ธนาคารก่อน',409);
     if(b.lockedUntil>Date.now())throw err('PIN ถูกล็อกชั่วคราว',429);
     if(b.challenge&&Date.now()-b.challenge.issued<1250)throw err('รอก่อนขอรหัสใหม่',429);
     const amount=amountValue(data.amount),type=data.transferType;
     const delayed=type==='scheduled'||type==='recurring';
     if(!Object.hasOwn(fees,type)&&!delayed)throw err('ประเภทการโอนไม่ถูกต้อง');
     const q=target(room,p,data.target),fee=fees[type]||0;
     const delay=delayed?data.delay:0;
     if(delayed&&(!Number.isInteger(delay)||delay<1||delay>120))throw err('เลือก 1–120 นาที');
     const interval=type==='recurring'?data.interval:0,cycles=type==='recurring'?data.cycles:1;
     if(type==='recurring'&&(![15,60,1440].includes(interval)||!Number.isInteger(cycles)||cycles<2||cycles>12))throw err('กำหนดความถี่และจำนวนงวด 2–12 งวด');
     if(amount+fee>p.money||amount>maxDay-used(p).total)throw err('ยอดพร้อมใช้หรือวงเงินวันนี้ไม่พอ');
     const now=Date.now(),code=String(Number.parseInt(randomBytes(4).toString('hex'),16)%1000000).padStart(6,'0');
     const challenge={id:id(),code,issued:now,until:now+120000,target:q.id,amount,fee,type,delay,interval,cycles,note:clean(data.note,160)};
     b.challenge=challenge;
     notice(room,p,'รหัสยืนยันรายการในเกม '+code+' · ใช้ได้ 2 นาที');
     return {confirmation:{id:challenge.id,target:q.name,amount,fee,type,interval,cycles,due:delay?now+delay*60000:null}};
   }
   if(kind==='bank-send'){
     const key=data.key;
     if(typeof key!=='string'||!/^[a-z0-9-]{16,70}$/i.test(key))throw err('รหัสอ้างอิงรายการไม่ถูกต้อง');
     const prior=b.operations.get(key);
     if(prior){
       if(prior.challenge!==data.confirmation)throw err('รหัสนี้ใช้กับรายการอื่นแล้ว',409);
       return {receipt:prior.receipt,bank:overview(room,p)};
     }
     const c=b.challenge;
     if(!c||c.id!==data.confirmation||c.until<Date.now())throw err('หมดเวลายืนยัน กรุณาตรวจรายการใหม่',409);
     pinVerify(p,data.pin);
     if(typeof data.otp!=='string'||data.otp!==c.code){
       c.errors=(c.errors||0)+1;if(c.errors>=5)b.challenge=null;
       throw err('รหัสยืนยันไม่ถูกต้อง',403);
     }
     const q=target(room,p,c.target);
     if(p.money<c.amount+c.fee||c.amount>maxDay-used(p).total)throw err('ยอดพร้อมใช้หรือวงเงินวันนี้ไม่พอ');
     if(b.operations.size>=1200)throw err('ถึงจำนวนธุรกรรมสูงสุดของห้องนี้',409);
     let receipt;
     if(c.type==='scheduled'||c.type==='recurring'){
       const schedule=book(room).scheduled;if(schedule.size>=100)throw err('คิวโอนล่วงหน้าเต็ม');
       const due=c.issued+c.delay*60000;if(due<=Date.now())throw err('เวลานัดโอนผ่านไปแล้ว');
       const row=post(room,account(room,p,'wallet'),account(room,p,'hold'),c.amount,{kind:'hold',note:c.note,actor:p.id});
       schedule.set(row.id,{id:row.id,from:p.id,to:q.id,due,amount:c.amount,note:c.note,interval:c.interval,cycles:c.cycles,reserved:true});
       receipt={...row,to:q.name,due,status:'scheduled'};notice(room,p,'กันเงินสำหรับโอนล่วงหน้าแล้ว');
     }else receipt=charge(room,p,q,c.amount,c.fee,c.note);
     used(p).total+=c.amount;b.operations.set(key,{challenge:c.id,receipt});b.challenge=null;
     return {receipt,bank:overview(room,p)};
   }
   if(kind==='bank-cancel'){
     pinVerify(p,data.pin);
     const t=book(room).scheduled.get(data.id);
     if(!t||t.from!==p.id)throw err('ไม่พบรายการล่วงหน้าของคุณ',404);
     const receipt=t.reserved===false?null:post(room,account(room,p,'hold'),account(room,p,'wallet'),t.amount,{kind:'release',note:'ยกเลิกโอนล่วงหน้า',actor:p.id,reference:t.id});
     book(room).scheduled.delete(t.id);
     notice(room,p,receipt?'คืนยอดที่กันไว้แล้ว':'ยกเลิกการโอนอัตโนมัติครั้งถัดไปแล้ว');
     return {receipt,bank:overview(room,p)};
   }
   if(kind==='bank-beneficiary'){
     const q=target(room,p,data.target);
     if(data.remove)b.favorites.delete(q.id);
     else{
       if(!b.favorites.has(q.id)&&b.favorites.size>=24)throw err('บันทึกรายชื่อได้สูงสุด 24 คน');
       b.favorites.set(q.id,{nickname:clean(data.nickname,24),favorite:Boolean(data.favorite)});
     }
     return {bank:overview(room,p)};
   }
   if(kind==='bank-savings'){
     pinVerify(p,data.pin);const amount=amountValue(data.amount);
     const from=data.withdraw?'savings':'wallet',to=data.withdraw?'wallet':'savings';
     const receipt=post(room,account(room,p,from),account(room,p,to),amount,{kind:data.withdraw?'withdraw':'save',note:clean(data.note,160),actor:p.id});
     return {receipt,bank:overview(room,p)};
   }
   if(kind==='bank-bill'){
     pinVerify(p,data.pin);
     if(!Object.hasOwn(bills,data.bill))throw err('ไม่พบบิลเกม');
     const bill=bills[data.bill];
     if(data.bill==='station'&&p.fuel>=100)throw err('น้ำมันเต็มอยู่แล้ว');
     if(data.bill==='mobile'&&p.phoneDataUntil>Date.now())throw err('แพ็กเน็ตยังใช้งานได้');
     if(data.card){
       const current=b.card;
       if(!current?.active)throw err('บัตรยังไม่เปิดใช้งาน');
       const day=thaiDay.format(Date.now());
       if(current.day!==day){current.day=day;current.spent=0;}
       if(current.spent+bill.price>current.limit)throw err('เกินวงเงินของบัตรเกม');
     }
     const receipt=game(room,p,-bill.price,'bill',bill.name);
     if(data.card)b.card.spent+=bill.price;
     if(data.bill==='station')p.fuel=100;else p.phoneDataUntil=Date.now()+3600_000;
     notice(room,p,'จ่ายบิลเกมสำเร็จ · '+bill.name);return {receipt,bank:overview(room,p)};
   }
   throw err('ไม่พบฟังก์ชันธนาคาร',404);
 }
 function roomCreditLimit(p){return Math.max(0,maxBalance-p.money-bank(p).hold);}
 return {action,game,settle,roomCreditLimit};
}
