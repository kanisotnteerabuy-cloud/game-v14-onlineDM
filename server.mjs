import {retireWave} from './retired-vehicles.mjs';
import {withinCar,sweptCarHit} from './vehicle-physics.mjs';
import {serviceView,serviceAction,serviceAdmin,serviceHazard,priceFor} from './city-services.mjs';
import {zombieRules,tickZombies} from './room-zombies.mjs';
import {createRoomStore} from './room-store.mjs';
import {validateRoomBuildings} from './room-building.mjs';
import {cityBank} from './bank.mjs';
import {citySocial} from './social.mjs';
import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,createReadStream,statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const pages=new Map([
  ['/offline',readFileSync(new URL('./V14_Offline_Creator.html',import.meta.url))],
  ['/gallery',readFileSync(new URL('./V14_Vehicle_Gallery.html',import.meta.url))]
]);
const html=readFileSync(new URL('./Game_V14_Life_Online.html',import.meta.url));
const catalog=JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url),'utf8'));
const wardrobe=JSON.parse(readFileSync(new URL('./wardrobe.json',import.meta.url),'utf8'));
const assetFiles=new Set([...Object.values(wardrobe).map(item=>item.file),'mclaren','raptor']);
const pin=process.env.ADMIN_PIN||'030128';
const rooms=new Map();
const storage=createRoomStore(process.env.V14_DATA_DIR||fileURLToPath(new URL('./.v14-data',import.meta.url)));
const token=()=>randomBytes(24).toString('hex');
const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const number=(v,min,max,d=0)=>typeof v==='number'&&Number.isFinite(v)?Math.max(min,Math.min(max,v)):d;
const point=(v,maxY=130)=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)?[number(v[0],-286,286),number(v[1],0,maxY),number(v[2],-286,286)]:null;
const near=(a,b,r)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])<=r;
const SHOP=[-24,0,70], SHOP2=[-24,4.2,70], PUMP=[-20,0,24];
const spawn=[0,0,8];
const props=['F-22','F-16 ไทย','Gripen','TITAN','รถถังอาร์เคด','รถเก็บขยะ','ถังขยะ','McLaren P1 GTR'];
const err=(msg,status=400)=>Object.assign(Error(msg),{status});
const banking=cityBank({event,err,clean,audit});
const social=citySocial({event,err,clean,near,number,banking});
const maxRooms=Number(process.env.MAX_ROOMS)||32;
function createRoom(){
  if(rooms.size>=maxRooms)throw err('เซิร์ฟเวอร์มีห้องเต็มแล้ว',503);
  let code;do{code=randomBytes(4).toString('hex').toUpperCase();}while(rooms.has(code)||storage.has(code));
  const room={code,members:new Map(),sessions:new Map(),bans:new Map(),owner:null,events:[],seq:0,spawns:new Map(),litter:new Map(),season:0,pvp:false,last:Date.now()};
  const types=['general','organic','recycle','hazardous'];
  for(let i=0;i<32;i++){
    const id='initial-'+i,a=i*2.399,d=3+(i%8)*1.9;
    room.litter.set(id,{id,type:types[i%4],p:[Math.sin(a)*d,0,8+Math.cos(a)*d]});
  }
  rooms.set(code,room);return room;
}
function audit(room,action,fields={}){
  const row={at:Date.now(),action,room:room.code,...fields};
  room.audit??=[];room.audit.unshift(row);if(room.audit.length>600)room.audit.pop();
  if(process.env.AUDIT_STDOUT==='1')process.stdout.write(JSON.stringify(row)+'\n');
}
function event(room,type,data={}){
  room.events.push({id:++room.seq,type,...data});
  if(room.events.length>100)room.events.shift();
}
function newPlayer(data){
  const p={id:randomBytes(8).toString('hex'),name:clean(data.name,20)||'ผู้เล่น',avatar:['ชาย','หญิง','ตัวละครเดิม'].includes(data.avatar)?data.avatar:'ชาย',p:[...spawn],yaw:0,moving:false,mode:'foot',money:550,hp:100,maxHp:100,food:100,water:100,score:0,fuel:100,inventory:{},unlimited:{},admin:false,last:Date.now(),tick:Date.now(),action:null,pet:'',pvp:false,held:null};
  return p;
}
function join(data){
  const code=clean(data.room,8).toUpperCase();
  let room=data.create?createRoom():rooms.get(code);
  if(!room){
    const saved=storage.load(code);
    if(saved){
      if(rooms.size>=maxRooms)throw err('เซิร์ฟเวอร์มีห้องเต็มแล้ว',503);
      room=saved;rooms.set(code,room);
    }
  }
  if(!room)throw err('ไม่พบรหัสห้อง',404);
  if(retireWave(room))audit(room,'migration.remove-wave');
  let p=room.sessions.get(data.resume);
  if(p){
    if(room.bans.has(p.id))throw err('ถูกแบน · '+room.bans.get(p.id),403);
    if(p.kickUntil>Date.now())throw err('ถูกเตะ · '+p.kickReason,403);
    p.last=Date.now();p.tick=p.last;room.last=p.last;storage.save(room);return {room:room.code,token:p.token,p:profile(p),owner:p.id===room.owner,season:room.season,cursor:room.seq};
  }
  if(room.members.size>=24)throw err('ห้องมีผู้เล่นเต็มแล้ว',409);
  p=newPlayer(data);p.token=token();
  room.members.set(p.id,p);room.sessions.set(p.token,p);
  if(data.create)room.owner=p.id;
  room.last=p.last;storage.save(room);
  return {room:room.code,token:p.token,p:profile(p),owner:p.id===room.owner,season:room.season,cursor:room.seq};
}
function profile(p){
  return {id:p.id,name:p.name,avatar:p.avatar,avatarModel:p.admin?p.avatarModel||null:null,garment:p.garment||null,p:p.p,yaw:p.yaw,moving:p.moving,mode:p.mode,money:p.money,hp:p.hp,maxHp:p.maxHp,food:p.food,water:p.water,score:p.score,fuel:p.fuel,inventory:p.inventory,unlimited:p.unlimited,admin:p.admin,pet:p.pet,pvp:p.pvp,held:p.held};
}
function advance(room,p,now){
  const dt=Math.min(5,(now-p.tick)/1000);p.tick=now;
  p.food=p.unlimited.food?100:Math.max(0,p.food-dt*.092);
  p.water=p.unlimited.water?100:Math.max(0,p.water-dt*.153);
  if(p.moving&&p.mode!=='foot'&&!p.unlimited.fuel)p.fuel=Math.max(0,p.fuel-dt*.32);
  if(!p.food||!p.water)p.hp-=dt*2;
  if(p.unlimited.hp)p.hp=p.maxHp;
  if(p.hp<=0){p.hp=p.maxHp;p.food=45;p.water=55;p.p=[...spawn];p.mode='foot';p.force=now;event(room,'notice',{text:p.name+' กลับมาที่ลานเมือง'});}
}
function state(room,p,data){
  const now=Date.now();advance(room,p,now);serviceHazard(room,p,now);room.last=now;
  if(near(p.p,[-24,0,65],27)&&now-(room.litterAt||now)>23000&&room.litter.size<85){
    const id='visitor-'+now;room.litter.set(id,{id,type:'general',p:[-29.4,0,56.4]});room.litterAt=now;
    event(room,'visitor',{at:now});
  }else if(!room.litterAt)room.litterAt=now;
  const candidate=typeof data.vehicle==='string'?room.spawns.get(data.vehicle):null;
  const prop=candidate&&(candidate.model==='125 บังลม'?candidate.owner===p.id:p.admin)?candidate:null;
  if(p.vehicle&&p.vehicle!==prop?.id){
    const old=room.spawns.get(p.vehicle);if(old?.driver===p.id)old.driver=null;
  }
  p.vehicle=null;
  if(prop&&(!prop.driver||prop.driver===p.id||now-prop.drivenAt>1800)&&near(prop.p,p.p,16*Math.min(prop.scale,2))){
    prop.driver=p.id;prop.drivenAt=now;
  }
  let ride=room.spawns.get(p.passenger);
  if(ride&&(!ride.driver||now-(ride.drivenAt||0)>2000)){ride.passenger=null;ride=null;p.passenger=null;p.force=now;}
  if(ride){p.p=[...ride.p];p.yaw=ride.yaw;}
  const before=p.p;
  const v=point(data.p);
  if(!ride&&v&&now>(p.force||0)+800){
    const limit=(p.admin||p.bikeSport||p.vehicleLimit?90:36)*Math.max(.15,Math.min(1.1,(now-p.last)/1000))+3;
    if(near(v,p.p,limit))p.p=v;
  }
  if(!ride&&prop?.driver!==p.id&&data.mode==='foot'&&[...room.spawns.values()].some(v=>withinCar(p.p,v))){p.p=before;p.force=now;}
  p.last=now;p.yaw=number(data.yaw,-1000,1000);
  if(!ride&&prop?.driver===p.id&&prop.drivenAt===now){prop.p=[...p.p];prop.yaw=p.yaw;p.vehicle=prop.id;prop.steer=number(data.steer,-1,1);
    if(['125 บังลม','McLaren P1 GTR','รถเก็บขยะ'].includes(prop.model)&&room.pvp&&p.pvp&&now-(p.lastBump||0)>1400&&Math.hypot(p.p[0]-before[0],p.p[2]-before[2])>.40){
      const hit=[...room.members.values()].find(q=>q!==p&&q.pvp&&!q.vehicle&&!q.passenger&&now-q.last<6000&&sweptCarHit(q.p,before,p.p,prop));
      if(hit){p.lastBump=now;hit.hp-=hit.unlimited.hp?0:8;hit.p=[p.p[0]+Math.sin(p.yaw)*1.9,hit.p[1],p.p[2]+Math.cos(p.yaw)*1.9];hit.force=now;
        event(room,'phone',{text:'ถูกรถชนในโหมดดวล',recipientIds:[hit.id]});}
    }}
  p.moving=Boolean(data.moving);p.mode=['foot','truck','air','mech','tank','bike'].includes(data.mode)&&(p.admin||data.mode==='foot'||data.mode==='truck'&&p.inventory.truck||data.mode==='bike'&&prop?.model==='125 บังลม'&&p.vehicle===prop.id)?data.mode:'foot';
  const last=Number.isSafeInteger(data.cursor)?data.cursor:room.seq;
  const buildState=room.building||{version:0,records:[]};
  storage.save(room,true);
  return {brokenProps:room.brokenProps||[],services:serviceView(room,p),itemDrops:room.itemDrops||[],p:profile(p),zombieRules:room.zombieRules||null,zombies:(room.zombies||[]).map(({id,x,z,yaw,moving})=>({id,x,z,yaw,moving})),buildingVersion:buildState.version,buildings:data.buildingVersion===buildState.version?undefined:buildState.records,force:p.force||0,owner:p.id===room.owner,season:room.season,pvp:room.pvp,cursor:room.seq,players:[...room.members.values()].filter(q=>q!==p&&!q.removed&&now-q.last<9000).map(q=>({id:q.id,p:q.p,yaw:q.yaw,name:q.name,avatar:q.avatar,avatarModel:q.admin?q.avatarModel||null:null,garment:q.garment||null,moving:q.moving,mode:q.mode,pvp:q.pvp,pet:q.pet,action:q.action,vehicle:q.vehicle||q.passenger||null,note:q.note||''})),social:social.visible(room,p),events:room.events.filter(e=>e.id>last&&(!e.recipientIds||e.recipientIds.includes(p.id))),spawns:[...room.spawns.values()],litter:[...room.litter.values()]};
}
function playerAction(room,p,kind,data){
  if(kind==='break-prop'){
    const prop=room.spawns.get(p.vehicle),parts=typeof data.id==='string'?data.id.split(':'):[];
    if(!prop||prop.driver!==p.id||parts.length!==3||!['tree','lamp'].includes(parts[0]))throw err('ต้องขับยานพาหนะเข้าชน');
    const x=Number(parts[1]),z=Number(parts[2]);if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>300||Math.abs(z)>300||!near(p.p,[x,p.p[1],z],5))throw err('สิ่งกีดขวางอยู่ไกลเกินไป');
    if(Date.now()-(p.lastBreak||0)<300)throw err('รอสักครู่');p.lastBreak=Date.now();room.brokenProps??=[];
    if(room.brokenProps.length>=600)throw err('จำนวนวัตถุแตกหักเต็มแล้ว');if(!room.brokenProps.includes(data.id))room.brokenProps.push(data.id);return {};
  }

  if(["sim-view","sim-active","sim-topup","sim-package","repair-start","repair-step","inventory-drop","inventory-pickup"].includes(kind))return serviceAction(room,p,data,{catalog,debit:(amount,type,note)=>{if(p.money<amount)throw err("เงินไม่พอ");banking.game(room,p,-amount,type,note);}});
  if(kind==='bike125')throw err('ยานพาหนะนี้ถูกนำออกแล้ว');
  if(data.app==='phone'&&typeof kind==='string'&&kind.startsWith('bank-')){
    try{return banking.action(room,p,data);}
    catch(error){
      if(kind==='bank-send'||kind==='bank-pin')audit(room,kind==='bank-send'?'bank.transfer':'bank.pin',{actor:p.id,status:'rejected'});
      throw error;
    }
  }
  if(data.app==='phone')return social.action(room,p,data);
  if(kind==='wear'){
    if(typeof data.id!=='string'||!/^shirt-[a-z]+$/.test(data.id)||!Object.hasOwn(catalog,data.id)||!p.inventory[data.id]||typeof data.color!=='string'||!/^#[0-9a-f]{6}$/i.test(data.color))throw err('เลือกเสื้อที่ซื้อแล้วและระบุสี');
    p.garment={id:data.id,color:data.color};return {};
  }
  if(kind==='checkout'){
    if(!near(p.p,SHOP,7)&&!near(p.p,SHOP2,7))throw err('ต้องอยู่ใกล้แคชเชียร์');
    if(!data.items||typeof data.items!=='object'||Array.isArray(data.items))throw err('ตะกร้าไม่ถูกต้อง');
    const lines=Object.entries(data.items);
    if(!lines.length||lines.length>20)throw err('ตะกร้าว่าง');
    let cost=0;
    for(const [id,qty] of lines){
      if(!Object.hasOwn(catalog,id)||!Number.isInteger(qty)||qty<1||qty>30)throw err('รายการสินค้าไม่ถูกต้อง');
      cost+=priceFor(room,catalog,id)*qty;
    }
    if(p.money<cost&&!p.unlimited.money)throw err('เงินไม่พอ');
    if(!p.unlimited.money)banking.game(room,p,-cost,'purchase','ซื้อของที่โลตัส');
    for(const [id,qty] of lines)p.inventory[id]=(p.inventory[id]||0)+qty;
    return {cost,lines};
  }
  if(kind==='eat'){
    const id=data.id,info=Object.hasOwn(catalog,id)?catalog[id]:null;
    if(!info||!p.inventory[id]||!info[3]&&!info[4])throw err('รายการนี้กินหรือดื่มไม่ได้');
    if(p.action&&Date.now()-p.action.at<1200)throw err('กำลังกินหรือดื่ม');
    p.inventory[id]--;p.food=Math.min(100,p.food+info[3]);p.water=Math.min(100,p.water+info[4]);
    p.action={kind:info[3]?'eat':'drink',id,at:Date.now()};
    event(room,'consume',{player:p.id,...p.action});return {};
  }
  if(kind==='place-bin'){
    const k=data.id;
    if(!['bin-blue','bin-red','bin-yellow','bin-green'].includes(k)||!p.inventory[k])throw err('ไม่มีถังชนิดนี้');
    if(room.spawns.size>=120)throw err('พื้นที่วางของในห้องเต็มแล้ว');
    const id=randomBytes(8).toString('hex');
    p.inventory[k]--;
    room.spawns.set(id,{id,model:'ถังขยะ',color:k,p:[p.p[0]+1.3,p.p[1],p.p[2]],yaw:p.yaw,scale:1});
    return {};
  }
  if(kind==='pickup'){
    const t=room.litter.get(data.id);
    if(p.held||!t||!near(t.p,p.p,2.5))throw err('ต้องอยู่ใกล้ขยะและมือว่าง');
    p.held=t;room.litter.delete(t.id);return {};
  }
  if(kind==='discard'||kind==='drop-ground'){
    const t=p.held;
    if(!t)throw err('ยังไม่ได้หยิบขยะ');
    let bin=null;
    if(kind==='discard'){
      bin=[['hazardous',-6],['recycle',-2],['general',2],['organic',6]].find(([,x])=>near(p.p,[x,0,-8],2.4));
      if(!bin)throw err('เดินเข้าใกล้ถัง หรือใช้ปุ่มวางลงพื้น');
      if(bin[0]===t.type){banking.game(room,p,15,'reward','รางวัลเก็บขยะ');p.score+=10;}
    }else{
      const destination=point(data.p);
      t.p=destination&&near(destination,p.p,1.2)&&Math.abs(destination[1]-p.p[1])<.2?destination:[...p.p];
      room.litter.set(t.id,t);
    }
    p.held=null;return {dropped:t,bin:bin?.[0]||null};
  }
  if(kind==='fuel'){
    if(!near(p.p,PUMP,8))throw err('ต้องจอดใกล้ปั๊ม');
    const cost=Math.ceil((100-p.fuel)*.65);
    if(p.money<cost&&!p.unlimited.money)throw err('เงินไม่พอเติมน้ำมัน');
    if(!p.unlimited.money)banking.game(room,p,-cost,'fuel','เติมน้ำมันที่สถานี');p.fuel=100;return {cost};
  }
  if(kind==='pet'){p.pet=clean(data.name,22);return {};}
  if(kind==='pvp'){p.pvp=Boolean(data.value);return {};}
  if(kind==='attack'){
    if(!room.pvp||!p.pvp||Date.now()-(p.attack||0)<650)return {};
    const q=room.members.get(data.target);
    if(!q||q===p||!q.pvp||q.removed||!near(p.p,q.p,2.75))return {};
    p.attack=Date.now();if(!q.unlimited.hp)q.hp-=data.knife?12:6;return {};
  }
  throw err('ไม่พบการกระทำนี้');
}
function useAdmin(room,p,data){
  if(!p.admin)throw err('ต้องเป็นแอดมิน',403);
  const kind=data.kind;
  if(kind==='services')return serviceAdmin(room,p,data,catalog);
  if(kind==='audit'){
    if(p.id!==room.owner)throw err('เฉพาะเจ้าของห้องที่เปิดบันทึกได้',403);
    return {audit:room.audit||[]};
  }
  if(kind==='bike-upgrade')throw err('ยานพาหนะนี้ถูกนำออกแล้ว');
  if(['role','pair','speed','bring'].includes(kind))return social.admin(room,p,data);
  if(kind==='notice'){
    const text=clean(data.text,240);if(!text)throw err('ใส่ข้อความก่อน');
    if(Date.now()-(p.notice||0)<1500)throw err('รอก่อนส่งประกาศถัดไป');
    p.notice=Date.now();event(room,'notice',{text,from:p.name});return {};
  }
  if(kind==='ig-posting'){
    if(typeof data.value!=='boolean')throw err('ค่าเปิดปิดไม่ถูกต้อง');
    room.igPosting=data.value;return {};
  }
  if(kind==='avatar-model'){
    if(data.model!==''&&(typeof data.model!=='string'||!Object.hasOwn(wardrobe,data.model)||wardrobe[data.model].starter))throw err('เลือกโมเดลแอดมินจากรายการ');
    p.avatarModel=data.model||null;return {};
  }
  if(kind==='publish-build'){
    const current=room.building||{version:0,records:[]};
    if(data.version!==current.version)throw err('มีคนบันทึกงานสร้างก่อนคุณ ให้สำรอง JSON แล้วโหลดฉบับล่าสุด',409);
    let records;
    try{records=validateRoomBuildings(data.buildings);}
    catch(error){throw err(error.message);}
    room.building={version:current.version+1,records};
    return {buildingVersion:room.building.version};
  }
  if(kind==='zombie-rules'){
    const values={};
    for(const key of ['count','level','giant','enabled'])if(Object.hasOwn(data,key))values[key]=data[key];
    if(!Object.keys(values).length)throw err('เลือกการตั้งค่าฝูงซอมบี้');
    try{return {zombieRules:zombieRules(room,values)};}catch(error){throw err(error.message);}
  }
  if(kind==='season'){
    if(!Number.isInteger(data.season)||data.season<0||data.season>3)throw err('ฤดูกาลไม่ถูกต้อง');
    room.season=data.season;return {season:room.season};
  }
  if(kind==='arena'){room.pvp=Boolean(data.value);return {};}
  if(kind==='effect'){
    if(!['ฟ้าผ่าแฟนตาซี','พายุสีรุ้ง','วาฬยักษ์','ระเบิดแสง','คลื่นแสงยักษ์','ฝนดาว','ลูกโป่ง'].includes(data.effect))throw err('ไม่พบเอฟเฟกต์');
    const v=point(data.p)||p.p;
    if(Date.now()-(p.effect||0)<700)throw err('รอเอฟเฟกต์ก่อนหน้า');
    p.effect=Date.now();const origin=point(data.origin);event(room,'effect',{name:data.effect,p:v,origin,size:number(data.size,.5,30,1),at:Date.now()+(origin?1225:500)});return {};
  }
  const q=room.members.get(data.target)||(!data.target?p:null);
  if(!q||q.removed)throw err('ไม่พบผู้เล่น');
  if(kind==='grant'){
    const v=number(data.amount,0,100000);
    if(!['money','hp','food','water','fuel','item'].includes(data.field))throw err('ไม่พบค่าที่เลือก');
    if(data.field==='item'){
      if(!Object.hasOwn(catalog,data.item))throw err('ไม่พบสินค้า');
      q.inventory[data.item]=(q.inventory[data.item]||0)+Math.trunc(v);return {};
    }
    if(data.field==='money'){
      const reason=clean(data.reason,140);
      if(!reason)throw err('ระบุเหตุผลการแก้ยอดเงิน');
      const delta=data.operation==='set'?Math.trunc(v)-q.money:Math.trunc(v);
      const receipt=banking.game(room,q,delta,'admin-adjust',reason,p.id);
      event(room,'phone',{channel:'bank',text:'แอดมินปรับยอดเงินในเกม · '+reason,recipientIds:[q.id]});
      return {receipt};
    }
    if(data.field==='hp'){q.maxHp=Math.max(q.maxHp,v);q.hp=Math.min(q.maxHp,q.hp+v);}
    else q[data.field]=Math.min(data.field==='money'?1e9:100,q[data.field]+v);
    if(typeof data.unlimited==='boolean')q.unlimited[data.field]=data.unlimited;
    return {};
  }
  if(kind==='rename'){q.name=clean(data.text,20)||q.name;return {};}
  if(kind==='teleport'){
    const dest=point(data.p);if(!dest)throw err('พิกัดไม่ถูกต้อง');
    q.p=dest;q.force=Date.now();return {};
  }
  if(kind==='kick'||kind==='ban'){
    if(q.id===room.owner||q.admin)throw err('ผู้เล่นนี้มีสิทธิ์จัดการห้อง');
    const reason=clean(data.text,180);if(!reason)throw err('ใส่เหตุผลก่อน');
    q.kickReason=reason;q.kickUntil=kind==='ban'?Infinity:Date.now()+30000;
    if(kind==='ban')room.bans.set(q.id,reason);
    event(room,'notice',{text:q.name+' ออกจากห้อง · '+reason});return {};
  }
  if(kind==='spawn'){
    if(!props.includes(data.model))throw err('ไม่พบโมเดลนี้');
    if(room.spawns.size>=120)throw err('จำนวนของในห้องเต็มแล้ว ลบชิ้นที่ไม่ใช้ก่อน');
    const id=randomBytes(8).toString('hex'),v=point(data.p)||[q.p[0]+Math.sin(q.yaw)*5,q.p[1],q.p[2]+Math.cos(q.yaw)*5];

    if(data.model==='รถเก็บขยะ')q.inventory.truck=Math.max(1,q.inventory.truck||0);
    room.spawns.set(id,{id,model:data.model,owner:q.id,p:v,yaw:q.yaw,scale:number(data.size,.25,24,1)});
    return {id};
  }
  if(kind==='remove'){
    if(!room.spawns.delete(data.id))throw err('ไม่พบของชิ้นนี้');return {};
  }
  throw err('ไม่พบเครื่องมือแอดมิน');
}
async function body(req){
  let bytes=0;const parts=[];
  for await(const part of req){
    bytes+=part.length;if(bytes>188000)throw err('ข้อมูลใหญ่เกินไป',413);parts.push(part);
  }
  try{return JSON.parse(Buffer.concat(parts).toString());}catch{throw err('JSON ไม่ถูกต้อง');}
}
function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));}
const routes=new Set(['/api/join','/api/tick','/api/action','/api/admin','/api/unlock']);
const server=http.createServer(async(req,res)=>{
  try{
    if(req.method==='GET'&&req.url==='/health')return json(res,200,{ok:true});
    const path=req.url?.split('?')[0];
    const model=/^\/assets\/([a-z-]+)\.glb$/.exec(path);
    if(req.method==='GET'&&model&&assetFiles.has(model[1])){
      const asset=new URL('./assets/'+model[1]+'.glb',import.meta.url);
      try{
        const {size}=statSync(asset);
        res.writeHead(200,{'content-type':'model/gltf-binary','content-length':size,'x-content-type-options':'nosniff','cache-control':'private, max-age=3600'});
        createReadStream(asset).on('error',()=>res.destroy()).pipe(res);
      }catch{return json(res,404,{error:'ไม่พบโมเดล'});}
      return;
    }
    if(req.method==='GET'&&(['/','/index.html'].includes(path)||pages.has(path))){
      res.writeHead(200,{'content-type':'text/html; charset=utf-8','x-content-type-options':'nosniff'});return res.end(pages.get(path)||html);
    }
    if(req.method!=='POST'||!routes.has(req.url))return json(res,404,{error:'ไม่พบหน้า'});
    const data=await body(req);
    if(!data||typeof data!=='object')throw err('ข้อมูลไม่ถูกต้อง');
    if(req.url==='/api/join')return json(res,200,join(data));
    const room=rooms.get(data.room),p=room?.sessions.get(data.token);
    if(!p)throw err('เชื่อมต่อห้องอีกครั้ง',401);
    if(room.bans.has(p.id)||p.kickUntil>Date.now())throw err((room.bans.has(p.id)?'ถูกแบน · ':'ถูกเตะ · ')+p.kickReason,403);
    if(Date.now()-p.last>1800000)throw err('เซสชันพักนานเกิน 30 นาที ให้เข้าห้องเดิมใหม่',401);
    if(req.url==='/api/tick')return json(res,200,state(room,p,data));
    if(req.url==='/api/unlock'){
      if(room.owner!==p.id)throw err('เฉพาะคนสร้างห้องเท่านั้น',403);
      const now=Date.now();
      if(now-(p.pinTry||0)<1800)throw err('รอก่อนลองรหัสใหม่',429);
      p.pinTry=now;
      const candidate=Buffer.from(clean(data.pin,64)),expected=Buffer.from(pin);
      if(candidate.length!==expected.length||!timingSafeEqual(candidate,expected))throw err('รหัสไม่ถูกต้อง',403);
      p.admin=true;audit(room,'admin.unlock',{actor:p.id,status:'ok'});storage.save(room);return json(res,200,{p:profile(p)});
    }
    let result;
    if(req.url==='/api/admin'){
      const fields={actor:p.id,target:clean(data.target,32)||p.id};
      const action=clean(data.kind,48)||'unknown';
      try{
        result=useAdmin(room,p,data);
        if(action!=='audit')audit(room,'admin.'+action,{...fields,status:'ok',reason:action==='grant'&&data.field==='money'?clean(data.reason,140):undefined});
      }catch(e){audit(room,'admin.'+action,{...fields,status:'rejected'});storage.save(room);throw e;}
    }else{
      try{result=playerAction(room,p,data.kind,data);}
      catch(error){if(data.app==='phone'&&String(data.kind).startsWith('bank-'))storage.save(room);throw error;}
    }
    storage.save(room);
    return json(res,200,{...result,p:profile(p),social:social.visible(room,p)});
  }catch(e){if(!e.status)console.error(e);if(!res.headersSent)json(res,e.status||500,{error:e.status?e.message:'เซิร์ฟเวอร์ทำรายการไม่สำเร็จ'});}
});
const cleanup=setInterval(()=>{
  const now=Date.now();
  for(const room of rooms.values())if(now-room.last>3*3600_000){
    try{storage.save(room);rooms.delete(room.code);storage.release(room.code);}
    catch(error){console.error('Room archive failed',error.message);}
  }
},60_000);cleanup.unref();
const bankTimer=setInterval(()=>{
  for(const room of rooms.values()){
    try{if(banking.settle(room))storage.save(room);}
    catch(error){console.error('Bank settlement failed',error.message);}
  }
},4000);bankTimer.unref();
const zombiesTimer=setInterval(()=>{
  const now=Date.now();
  for(const room of rooms.values())tickZombies(room,now,.25);
},250);zombiesTimer.unref();
const port=Number(process.env.PORT)||3000;
if(process.argv[1]===fileURLToPath(import.meta.url))server.listen(port,'0.0.0.0',()=>console.log('Game V14 Life Online · http://localhost:'+port));
export {server};
