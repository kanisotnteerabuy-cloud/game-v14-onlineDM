export function retireWave(room){
 let changed=false;const retired=new Set();
 if(room.itemDrops?.some(x=>x.item==='bike125')){room.itemDrops=room.itemDrops.filter(x=>x.item!=='bike125');changed=true;}
 for(const [id,v] of room.spawns||[])if(v.model==='125 บังลม'||v.model==='Wave 125'){room.spawns.delete(id);retired.add(id);changed=true;}
 for(const p of room.members?.values()||[]){
  if(p.inventory&&Object.hasOwn(p.inventory,'bike125')){delete p.inventory.bike125;changed=true;}
  if(p.bikeSport){p.bikeSport=false;changed=true;}
  if(retired.has(p.vehicle)||retired.has(p.passenger)||p.mode==='bike'){p.vehicle=null;p.passenger=null;p.mode='foot';p.force=Date.now();changed=true;}
  if(p.rideInvite){p.rideInvite=null;changed=true;}
 }return changed;
}
