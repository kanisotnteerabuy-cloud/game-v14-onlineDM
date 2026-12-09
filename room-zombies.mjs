const levels=new Set(['ต่ำ','กลาง','โหด']);
const speed={ต่ำ:1.25,กลาง:2.05,โหด:3.3};
const impact={ต่ำ:5,กลาง:9,โหด:14};
const safeRoad=(x,z)=>Math.abs(x)<5.5||Math.abs(z)<5.5;
export function zombieRules(room,value={}){
  const previous=room.zombieRules||{count:0,level:'กลาง',giant:false,enabled:true};
  const merged={...previous,...value};
  if(!Number.isInteger(merged.count)||merged.count<0||merged.count>48||!levels.has(merged.level)||typeof merged.giant!=='boolean'||typeof merged.enabled!=='boolean')throw new Error('ค่าฝูงซอมบี้ไม่ถูกต้อง');
  room.zombieRules=merged;
  room.zombies??=[];
  room.zombies.length=Math.min(room.zombies.length,merged.enabled?merged.count:0);
  for(let i=room.zombies.length;i<(merged.enabled?merged.count:0);i++){
    const along=9+(i%12)*2.8;
    const x=i%2?(i%4===1?along:-along):((i%5)-2)*1.8;
    const z=i%2?((i%5)-2)*1.8:(i%4===0?along:-along);
    room.zombies.push({id:i,x,z,yaw:0,moving:false,attackAt:0});
  }
  return merged;
}
export function tickZombies(room,now,dt){
  if(!room.zombies?.length)return;
  const players=[...room.members.values()].filter(p=>now-p.last<9000&&p.mode==='foot'&&!p.unlimited.hp&&p.p[1]<1.9&&!room.bans.has(p.id));
  const settings=room.zombieRules;
  for(const z of room.zombies){
    let nearest=null,distance=42;
    for(const p of players){
      const d=Math.hypot(p.p[0]-z.x,p.p[2]-z.z);
      if(d<distance){distance=d;nearest=p;}
    }
    z.moving=false;
    if(!nearest)continue;
    const dx=nearest.p[0]-z.x,dz=nearest.p[2]-z.z;
    if(distance>1.6){
      const onZ=Math.abs(z.x)<5.5,onX=Math.abs(z.z)<5.5;
      const targetX=onZ&&!onX&&Math.abs(nearest.p[0])>=5.5?0:nearest.p[0];
      const targetZ=onX&&!onZ&&Math.abs(nearest.p[2])>=5.5?0:nearest.p[2];
      const tx=targetX-z.x,tz=targetZ-z.z,length=Math.hypot(tx,tz)||1;
      const step=Math.min(length,speed[settings.level]*dt*(settings.giant?.8:1));
      const x=z.x+tx/length*step,nextZ=z.z+tz/length*step;
      if(safeRoad(x,nextZ)){z.x=x;z.z=nextZ;z.yaw=Math.atan2(tx,tz);z.moving=true;}
    }else if(now-z.attackAt>1600){
      nearest.hp-=impact[settings.level]*(settings.giant?1.5:1);
      z.attackAt=now;z.yaw=Math.atan2(dx,dz);
    }
  }
}
