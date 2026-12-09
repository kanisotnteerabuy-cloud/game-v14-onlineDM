export function citySocial({event,err,clean,near,number,banking}){
  const rooms=['คณิต','วิทย์','IS'], boardX={'คณิต':23,'วิทย์':34,IS:45};
  const closeToBoard=(p,board)=>rooms.includes(board)&&near(p.p,[boardX[board],0,-37],9);
  const online=(q,room)=>Boolean(q&&!room.bans.has(q.id)&&!(q.kickUntil>Date.now())&&Date.now()-q.last<12000);
  const two=(room,p,q,type,data)=>event(room,type,{...data,a:p.id,b:q.id,recipientIds:[p.id,q.id]});
  function audience(q){return {recipientIds:[q.id]};}
  function changed(room,p,key,wait=350){
    const now=Date.now();p.socialTimes??={};
    if(now-(p.socialTimes[key]||0)<wait)throw err('รอก่อนทำรายการอีกครั้ง',429);
    p.socialTimes[key]=now;
  }
  function admin(room,p,data){
    const q=room.members.get(data.target);
    if(!q)throw err('ไม่พบผู้เล่น');
    if(data.kind==='role'){
      if(p.id!==room.owner)throw err('เฉพาะเจ้าของห้องที่กำหนดสิทธิ์',403);
      if(q.id===room.owner)throw err('สิทธิ์เจ้าของห้องคงเดิม');
      if(data.role==='admin')q.admin=Boolean(data.value);
      else if(data.role==='teacher')q.teacher=Boolean(data.value);
      else throw err('ไม่พบสิทธิ์');
      event(room,'phone',{text:data.value?(data.role==='teacher'?'ได้รับสิทธิ์ครู':'ได้รับสิทธิ์แอดมิน'):'สิทธิ์ของคุณถูกปรับ',...audience(q)});
      return {};
    }
    if(data.kind==='pair'){
      const b=room.members.get(data.other);
      if(!b||q===b||!online(q,room)||!online(b,room))throw err('เลือกผู้เล่นออนไลน์สองคน');
      if(q.partner||b.partner)throw err('ผู้เล่นมีคู่อยู่แล้ว ให้ยกเลิกคู่เดิมก่อน');
      q.partner=b.id;b.partner=q.id;
      two(room,q,b,'phone',{text:'แอดมินกำหนดสถานะคู่ในเกม 💓 เปิดแอปคู่กันเพื่อดูหรือยกเลิกสถานะ'});
      return {};
    }
    if(data.kind==='speed'){
      const speed=number(data.speed,15,250,65);
      q.vehicleLimit=data.unlimited?250:speed;q.vehicleUnlimited=Boolean(data.unlimited);return {};
    }
    if(data.kind==='bring'){
      q.p=[p.p[0]+1.2,p.p[1],p.p[2]];q.force=Date.now();return {};
    }
    if(data.kind==='bike-upgrade'){
      if(!q.inventory.bike125)throw err('ผู้เล่นต้องมี 125 บังลม');
      q.bikeSport=Boolean(data.value);return {};
    }
    throw err('ไม่พบเครื่องมือ');
  }
  function cityPhotos(room,p,data){
    room.photos??=[];
    const kind=data.kind;
    const canSee=post=>{
      const q=room.members.get(post.author);
      return q&&!q.removed&&!p.blocked?.has(q.id)&&!q.blocked?.has(p.id);
    };
    if(kind==='ig-post'){
      if(room.igPosting===false)throw err('แอดมินปิดการลงรูปไว้',403);
      changed(room,p,kind,2500);
      if(typeof data.image!=='string'||data.image.length>125000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(data.image))throw err('รูปไม่ถูกต้อง',415);
      room.photoSeq=(room.photoSeq||0)+1;
      room.photos.unshift({id:String(room.photoSeq),author:p.id,text:clean(data.text,240),image:data.image,at:Date.now(),likes:new Set(),comments:[]});
      if(room.photos.length>20)room.photos.pop();
    }else if(kind!=='ig-feed'){
      const post=room.photos.find(x=>x.id===data.id&&canSee(x));
      if(!post)throw err('ไม่พบโพสต์',404);
      if(kind==='ig-like'){
        changed(room,p,kind);
        if(post.likes.has(p.id))post.likes.delete(p.id);else post.likes.add(p.id);
      }else if(kind==='ig-comment'){
        changed(room,p,kind,900);
        const text=clean(data.text,140);if(!text)throw err('พิมพ์ความเห็นก่อน');
        post.comments.push({author:p.id,text});
        if(post.comments.length>15)post.comments.shift();
      }else if(kind==='ig-remove'){
        if(post.author!==p.id)throw err('เฉพาะเจ้าของรูปที่ลบได้',403);
        room.photos.splice(room.photos.indexOf(post),1);
      }else throw err('ไม่พบการทำรายการ');
    }
    return {posts:room.photos.filter(canSee).map(post=>({
      id:post.id,name:room.members.get(post.author).name,image:post.image,text:post.text,at:post.at,
      mine:post.author===p.id,liked:post.likes.has(p.id),likes:post.likes.size,comments:post.comments.flatMap(comment=>{
        if(!canSee(comment))return [];
        return [{name:room.members.get(comment.author).name,text:comment.text}];
      })
    }))};
  }
  function action(room,p,data){
    const q=room.members.get(data.target),kind=data.kind;
    if(typeof kind==='string'&&kind.startsWith('ig-'))return cityPhotos(room,p,data);
    if(kind==='message'||kind==='love'||kind==='voice'){
      if(!online(q,room)||q===p)throw err('เลือกผู้เล่นออนไลน์');
      if(p.blocked?.has(q.id)||q.blocked?.has(p.id))throw err('ส่งข้อความถึงผู้เล่นนี้ไม่ได้');
      if(kind!=='message'&&(p.partner!==q.id||q.partner!==p.id))throw err('สำหรับคู่ที่ตอบรับแล้วเท่านั้น',403);
      changed(room,p,kind,kind==='voice'?2200:500);
      const record={id:Date.now()+'-'+p.id,from:p.id,name:p.name,at:Date.now(),kind};
      if(kind==='voice'){
        const value=data.audio;
        if(typeof value!=='string'||value.length>180000||!/^data:audio\/(?:webm|mp4|ogg)(?:;codecs=[a-z0-9.]+)?;base64,[A-Za-z0-9+/=]+$/i.test(value))throw err('ไฟล์เสียงไม่รองรับหรือใหญ่เกิน');
        record.audio=value;
      }else{
        record.text=clean(data.text,320);if(!record.text)throw err('พิมพ์ข้อความก่อน');
      }
      room.messages??=new Map();
      const key=[p.id,q.id].sort().join(':');
      const messages=room.messages.get(key)||[];messages.push(record);
      while(messages.length>35||messages.filter(m=>m.kind==='voice').length>3){
        if(messages.length>35)messages.shift();
        else messages.splice(messages.findIndex(m=>m.kind==='voice'),1);
      }
      room.messages.set(key,messages);
      event(room,'phone',{text:kind==='love'?p.name+' ส่งคำบอกรัก 💓':kind==='voice'?p.name+' ส่งข้อความเสียง':p.name+' ส่งข้อความ',from:p.id,channel:kind,...audience(q)});
      if(kind==='love'){
        room.loves??=new Map();
        const pair=room.loves.get(key)||{sent:new Set(),paid:false};pair.sent.add(p.id);room.loves.set(key,pair);
        if(pair.sent.size===2&&!pair.paid){
          const perPerson=5000;
          if(banking.roomCreditLimit(p)>=perPerson&&banking.roomCreditLimit(q)>=perPerson){
            banking.game(room,p,perPerson,'reward','รางวัลคู่ในเกม');
            banking.game(room,q,perPerson,'reward','รางวัลคู่ในเกม');
            pair.paid=true;
            two(room,p,q,'phone',{text:'รางวัลคู่ 10,000 บาท แบ่งคนละ 5,000 บาท'});
          }else two(room,p,q,'phone',{text:'บัญชีถึงเพดาน รางวัลคู่ยังรอรับ'});
        }
      }
      return {};
    }
    if(kind==='thread'){
      return {messages:room.messages?.get([p.id,data.target].sort().join(':'))||[]};
    }
    if(kind==='privacy'){
      if(data.target===p.id||!q)throw err('ไม่พบผู้เล่นนี้');
      p.blocked??=new Set();if(data.value)p.blocked.add(q.id);else p.blocked.delete(q.id);return {};
    }
    if(kind==='note'){changed(room,p,kind);p.note=clean(data.text,100);return {};}
    if(kind==='unpair'){
      const old=room.members.get(p.partner);if(old?.partner===p.id)old.partner=null;p.partner=null;return {};
    }
    if(kind==='board'){
      if(!closeToBoard(p,data.board))throw err('เดินเข้าใกล้กระดานในห้องเรียนก่อน');
      room.boards??={};
      return {board:room.boards[data.board]||{paths:[],version:0}};
    }
    if(kind==='board-write'){
      if(!p.teacher)throw err('เฉพาะครูที่เขียนกระดานได้',403);
      if(!closeToBoard(p,data.board))throw err('เดินเข้าใกล้กระดานก่อน');
      if(!Array.isArray(data.paths)||data.paths.length>48||data.paths.some(path=>!Array.isArray(path)||path.length>80||path.some(v=>!Array.isArray(v)||v.length!==2||v.some(n=>!Number.isInteger(n)||n<0||n>1000))))throw err('รูปวาดยาวเกินขนาดกระดาน');
      changed(room,p,kind);
      room.boards??={};
      const old=room.boards[data.board];
      if((old?.version||0)!==data.version)throw err('กระดานถูกแก้แล้ว กดโหลดกระดานล่าสุด',409);
      const board={paths:data.paths,text:clean(data.text,180),version:(old?.version||0)+1};room.boards[data.board]=board;
      event(room,'classboard',{board:data.board,version:board.version});return {board};
    }
    if(kind==='emote'){
      const name=clean(data.emote,30);
      if(!['โบกมือ','ไหว้','ก้มขอบคุณ','ปรบมือ','จับมือ','แตะมือ'].includes(name))throw err('ไม่พบท่าทาง');
      changed(room,p,kind,900);
      if(['จับมือ','แตะมือ'].includes(name)){
        if(!online(q,room)||q===p||!near(p.p,q.p,3)||q.blocked?.has(p.id))throw err('ยืนใกล้เพื่อนก่อน');
        q.emoteInvite={from:p.id,name,until:Date.now()+15000};event(room,'phone',{text:p.name+' ชวน'+name,...audience(q)});
      }else event(room,'emote',{who:p.id,emote:name});
      return {};
    }
    if(kind==='emote-answer'){
      const invite=p.emoteInvite;p.emoteInvite=null;
      if(!invite||invite.until<Date.now())throw err('คำเชิญหมดอายุ');
      const other=room.members.get(invite.from);
      if(data.value&&online(other,room)&&near(p.p,other.p,3.5))event(room,'emote',{who:p.id,partner:other.id,emote:invite.name});
      return {};
    }
    if(['ride-invite','ride-answer','ride-leave','bike-style'].includes(kind))throw err('ยานพาหนะนี้ถูกนำออกแล้ว');
    throw err('ไม่พบแอปที่เลือก');
  }
  function visible(room,p){
    return {teacher:!!p.teacher,igPosting:room.igPosting!==false,partner:p.partner||null,note:p.note||'',blocked:[...(p.blocked||[])],
      emoteInvite:p.emoteInvite?.until>Date.now()?p.emoteInvite:null,rideInvite:p.rideInvite?.until>Date.now()?p.rideInvite:null,
      passenger:p.passenger||null,bikeSport:!!p.bikeSport,vehicleLimit:p.vehicleLimit||null,vehicleUnlimited:!!p.vehicleUnlimited};
  }
  return {admin,action,visible};
}
