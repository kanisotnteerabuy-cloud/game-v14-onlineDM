// Pure shared simulation. All currency and infrastructure are fictional game state.
export const SIM_PLANS={AIS:[{days:1,price:30,speed:8},{days:7,price:120,speed:30},{days:30,price:300,speed:30}],dtac:[{days:1,price:15,speed:8},{days:7,price:60,speed:15},{days:30,price:150,speed:30}]};
export const SERVICE_SITES=[
 {id:'power',name:'โรงไฟฟ้าเมือง',p:[120,0,-120],height:12},
 {id:'ais1',carrier:'AIS',name:'AIS · สถานีเหนือ',p:[120,0,-75],height:29},
 {id:'ais2',carrier:'AIS',name:'AIS · สถานีใต้',p:[168,0,120],height:30},
 {id:'ais3',carrier:'AIS',name:'AIS · สถานีตะวันตก',p:[-120,0,-168],height:28},
 {id:'dtac1',carrier:'dtac',name:'dtac · สถานีเหนือ',p:[168,0,-75],height:19},
 {id:'dtac2',carrier:'dtac',name:'dtac · สถานีใต้',p:[-120,0,120],height:20},
 {id:'leak1',name:'จุดซ่อมสายลานร้านค้า',p:[-44,0,54],height:0},
 {id:'leak2',name:'จุดซ่อมสายสวน',p:[48,0,55],height:0},
 {id:'leak3',name:'จุดซ่อมสายสำนักงาน',p:[80,0,160],height:0}
];
const error=(text,status=400)=>Object.assign(Error(text),{status});
function finite(v,min,max){if(!Number.isFinite(v)||v<min||v>max)throw error('ค่าต้องเป็นตัวเลขระหว่าง '+min+'–'+max);return v;}
function carrier(v){if(v!=='AIS'&&v!=='dtac')throw error('เลือก AIS หรือ dtac');return v;}
export function ensureServices(room){
 return room.services??={power:true,stablePower:false,noLeaks:false,equalSignal:false,prices:{},plans:structuredClone(SIM_PLANS),networks:{AIS:{online:true,stable:false,strength:1},dtac:{online:true,stable:false,strength:.58}},faults:{},revision:0};
}
export function ensureSIM(p){return p.sim??={active:'AIS',AIS:{balance:0,until:0,speed:0},dtac:{balance:0,until:0,speed:0}};}
export function serviceSignal(room,p,now=Date.now()){
 const s=ensureServices(room),sim=ensureSIM(p),n=s.networks[sim.active],plan=sim[sim.active];
 const sites=SERVICE_SITES.filter(x=>x.carrier===sim.active&&!s.faults[x.id]);
 const distance=Math.min(...sites.map(x=>Math.hypot(x.p[0]-p.p[0],x.p[2]-p.p[2])));
 const coverage=Math.max(.16,1-distance/510),strength=s.equalSignal?1:n.strength;
 const bars=(!s.power||!n.online||!sites.length)?0:Math.min(5,Math.max(1,Math.ceil(5*strength*(s.equalSignal?1:coverage))));
 const speed=plan.until>now?Math.round(plan.speed*bars/5*100)/100:0;
 return {carrier:sim.active,bars,speed,active:bars>0&&speed>0,until:plan.until};
}
export function serviceView(room,p){return {world:ensureServices(room),sim:ensureSIM(p),signal:serviceSignal(room,p)};}
export function priceFor(room,catalog,id){return ensureServices(room).prices[id]??catalog[id]?.[2];}
const puzzleNames=['แยกโซนจำลอง','จับคู่สัญลักษณ์','เรียงบล็อกสี','ตรวจเส้นทาง','ล็อกสวิตช์จำลอง','หาค่าที่หายไป','ปรับสมดุล','จับคู่พลังงาน','ตรวจจุดต่อจำลอง','ห่อฉนวนจำลอง','ประกอบแผ่นป้องกัน','สวมปลอกจำลอง','ทดสอบสถานะ','ตรวจความครบถ้วน','คืนระบบ'];
function challenge(p){
 const a=p.repair,step=a.step,seed=a.seed+step*7;
 let question,answer,choices;
 const n=seed%7+2;
 const numeric=(text,value)=>{question=text;answer=String(value);choices=[value-1,value+2,value,value+1].map(String);};
 const choose=(text,value,options)=>{question=text;answer=value;choices=options;};
 switch(step){
  case 0:choose('โซนจำลองแสดง ✕ · เลือกสถานะพักก่อนเริ่ม','พัก',['พัก','เดินระบบ','เร่ง','ข้าม']);break;
  case 1:choose('จับคู่หัวต่อจำลอง: ◇ ต้องเข้าช่องใด','◇',['○','□','△','◇']);break;
  case 2:choose('เรียงสีตามตัวอย่าง ฟ้า → ทอง → ม่วง · สีที่สองคือ','ทอง',['ม่วง','เขียว','ฟ้า','ทอง']);break;
  case 3:numeric(`แผนผังเกมมี ${n} จุด แต่ละจุดเชื่อม 2 โหนด · รวมกี่โหนด`,n*2);break;
  case 4:choose('ป้ายแม่แบบกำหนด A=พัก B=พัก · เลือกชุดเดียวกัน','A:พัก B:พัก',['A:เดิน B:พัก','A:พัก B:เดิน','A:พัก B:พัก','A:เดิน B:เดิน']);break;
  case 5:numeric(`บล็อกข้อมูล ${n} + ? = ${n*3}`,n*2);break;
  case 6:numeric(`ถาดซ้าย ${n+4} ถาดขวา ${n} · เติมขวาเท่าใดให้เท่ากัน`,4);break;
  case 7:numeric(`พัลส์ตัวอย่าง ${n}, ${n*2}, ${n*3}, ?`,n*4);break;
  case 8:choose('สองเส้นทางในเกม: A→B→C และ A→D→C · จุดปลายร่วมคือ','C',['A','B','C','D']);break;
  case 9:numeric(`แถบภาพยาว ${n*3} ช่อง แพตช์คลุมครั้งละ 3 ช่อง · ต้องกี่แพตช์`,n);break;
  case 10:choose('ชิ้นส่วนช่องวงกลมมีรอยบาก △ · เลือกแม่แบบตรงกัน','○△',['○□','□△','○△','△○']);break;
  case 11:numeric(`วงแหวนจำลองเรียง 2, 4, 8, ?`,16);break;
  case 12:choose('จอทดสอบ: 1 0 1 0 · แม่แบบต้องสลับทุกช่อง · ช่องถัดไปคือ','1',['0','1','2','3']);break;
  case 13:numeric(`เช็กลิสต์ ${n+5} รายการ ผ่านแล้ว ${n} · เหลือกี่รายการ`,5);break;
  case 14:choose('ตรวจครบทุกบทแล้ว เลือกผลทดสอบพร้อมคืนระบบ','ผ่านครบ',['ข้ามการตรวจ','ลบข้อมูล','ผ่านครบ','เริ่มเหตุซ้ำ']);break;
 }
 const offset=seed%4;choices=choices.slice(offset).concat(choices.slice(0,offset));
 return {step:step+1,total:a.total,title:puzzleNames[step],question,choices,answer};
}
function publicChallenge(p){const {answer,...view}=challenge(p);return view;}
export function serviceAction(room,p,data,{debit,catalog,now=Date.now()}){
 const s=ensureServices(room),sim=ensureSIM(p),kind=data.kind;
 if(kind==='sim-view')return serviceView(room,p);
 if(kind==='sim-active'){sim.active=carrier(data.carrier);return serviceView(room,p);}
 if(kind==='sim-topup'){
  const c=carrier(data.carrier),amount=finite(data.amount,1,1000000);if(!Number.isSafeInteger(amount))throw error('เติมเงินเป็นจำนวนเต็ม');
  if(sim[c].balance+amount>10000000)throw error('ยอดซิมเต็มแล้ว');
  debit(amount,'sim-topup','เติมซิมจำลอง '+c);sim[c].balance+=amount;return serviceView(room,p);
 }
 if(kind==='sim-package'){
  const c=carrier(data.carrier),index=data.index;
  if(!Number.isInteger(index)||index<0||index>2)throw error('เลือกแพ็กเกจ');
  const plan=s.plans[c][index];if(sim[c].balance<plan.price)throw error('เงินในซิมไม่พอ กรุณาเติมก่อน');
  sim[c].balance-=plan.price;sim[c].until=Math.max(now,sim[c].until)+plan.days*86400000;sim[c].speed=plan.speed;sim.active=c;
  return serviceView(room,p);
 }
 if(kind==='inventory-drop'){
  const id=data.item;if(!Object.hasOwn(catalog,id)||!(p.inventory[id]>0))throw error('ไม่มีสินค้านี้');
  const count=finite(data.count??1,1,p.inventory[id]);if(!Number.isSafeInteger(count))throw error('จำนวนต้องเป็นจำนวนเต็ม');
  const drops=room.itemDrops??=[];if(drops.length>=200)throw error('ของบนพื้นเต็มแล้ว กรุณาเก็บก่อน');
  p.inventory[id]-=count;const drop={id:'item-'+now+'-'+(s.revision++),item:id,count,p:[p.p[0]+Math.sin(p.yaw||0),p.p[1],p.p[2]+Math.cos(p.yaw||0)]};drops.push(drop);return {drop};
 }
 if(kind==='inventory-pickup'){
  const drops=room.itemDrops??=[],index=drops.findIndex(x=>x.id===data.id),drop=drops[index];
  if(!drop||Math.hypot(...drop.p.map((n,i)=>n-p.p[i]))>2.5)throw error('เดินเข้าใกล้ของก่อน');
  p.inventory[drop.item]=(p.inventory[drop.item]||0)+drop.count;drops.splice(index,1);return {};
 }
 if(kind==='repair-start'){
  const site=SERVICE_SITES.find(x=>x.id===data.id);if(!site||Math.hypot(...site.p.map((n,i)=>n-p.p[i]))>4)throw error('เดินไปที่ตู้บริการก่อน');
  if(site.id==='power'?s.power:site.carrier?!s.faults[site.id]&&s.networks[site.carrier].online:!s.faults[site.id])throw error('จุดนี้ทำงานปกติ');
  const tool=site.id==='power'?'repair-kit':'tape';if(!(p.inventory[tool]>0))throw error('ซื้อ '+catalog[tool][0]+' จากโลตัสก่อน');
  p.repair={id:site.id,step:0,total:site.id==='power'?15:site.carrier?5:3,tool,seed:Math.floor(Math.random()*100),expires:now+900000};
  return {challenge:publicChallenge(p)};
 }
 if(kind==='repair-step'){
  const job=p.repair,site=job&&SERVICE_SITES.find(x=>x.id===job.id);
  if(!job||job.expires<now||!site)throw error('เริ่มงานซ่อมใหม่');
  if(Math.hypot(...site.p.map((n,i)=>n-p.p[i]))>4)throw error('อยู่ใกล้ตู้ระหว่างซ่อม');
  if(data.step!==job.step+1)throw error('บทนี้ส่งแล้ว กรุณาเปิดงานใหม่',409);
  if(data.answer!==challenge(p).answer)throw error('ยังไม่ตรงตัวอย่าง ลองใหม่');
  if(!(p.inventory[job.tool]>0))throw error('ไม่มีเครื่องมือในกระเป๋า');
  if(job.step+1<job.total){job.step++;return {challenge:publicChallenge(p)};}
  p.inventory[job.tool]--;if(job.id==='power')s.power=true;else if(site.carrier){s.networks[site.carrier].online=true;s.faults[site.id]=false;}else s.faults[site.id]=false;
  s.revision++;delete p.repair;return {complete:true,...serviceView(room,p)};
 }
 throw error('ไม่พบงานบริการ');
}
export function serviceAdmin(room,p,data,catalog){
 if(!p.admin)throw error('เฉพาะแอดมิน',403);
 const s=ensureServices(room),kind=data.operation;
 if(kind==='price'){
  if(!Object.hasOwn(catalog,data.item))throw error('ไม่พบสินค้า');
  s.prices[data.item]=finite(data.value,0,10000000);
 }else if(kind==='network'){
  const c=carrier(data.carrier),n=s.networks[c];
  if(!['online','stable','strength'].includes(data.field))throw error('ไม่พบการตั้งค่าเครือข่าย');
  if(data.field==='strength')n.strength=finite(data.value,0,10);
  else {if(typeof data.value!=='boolean')throw error('ระบุเปิดหรือปิด');if(data.field==='online'&&!data.value&&n.stable)throw error('ปิดป้องกันเครือข่ายก่อน');n[data.field]=data.value;if(n.stable)n.online=true;}
 }else if(kind==='power'||kind==='stablePower'||kind==='noLeaks'||kind==='equalSignal'){
  if(typeof data.value!=='boolean')throw error('ระบุเปิดหรือปิด');
  if(kind==='power'&&!data.value&&s.stablePower)throw error('ปิดป้องกันไฟฟ้าก่อน');
  s[kind]=data.value;if(s.stablePower)s.power=true;
  if(s.noLeaks)for(const site of SERVICE_SITES)if(site.id.startsWith('leak'))s.faults[site.id]=false;
 }else if(kind==='fault'){
  const site=SERVICE_SITES.find(x=>x.id===data.id);if(!site||site.id==='power'||typeof data.value!=='boolean')throw error('เลือกจุดที่ถูกต้อง');
  if(data.value&&(site.carrier?s.networks[site.carrier].stable:s.noLeaks))throw error('จุดนี้เปิดโหมดป้องกันอยู่');s.faults[site.id]=data.value;
 }else if(kind==='plan'){
  const c=carrier(data.carrier);if(!Number.isInteger(data.index)||data.index<0||data.index>2)throw error('เลือกแพ็กเกจ');
  const price=finite(data.price,0,1000000),speed=finite(data.speed,.1,10000);s.plans[c][data.index]={...s.plans[c][data.index],price,speed};
 }else throw error('ไม่พบเครื่องมือบริการ');
 s.revision++;return serviceView(room,p);
}
export function serviceHazard(room,p,now=Date.now()){
 const s=ensureServices(room);if(!s.power||s.noLeaks||p.unlimited?.hp||p.admin&&p.unlimited?.electricity||now-(p.lastShock||0)<1000)return;
 const leak=SERVICE_SITES.find(x=>x.id.startsWith('leak')&&s.faults[x.id]&&Math.hypot(...x.p.map((n,i)=>n-p.p[i]))<1.6);
 if(leak){p.hp=Math.max(1,p.hp-8);p.lastShock=now;}
}
