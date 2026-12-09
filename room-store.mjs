import {mkdirSync,readFileSync,renameSync,writeFileSync,unlinkSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {serialize,deserialize} from 'node:v8';

const roomCode=/^[0-9A-F]{8}$/;
export function createRoomStore(directory){
  const folder=resolve(directory);
  mkdirSync(folder,{recursive:true,mode:0o700});
  const path=code=>join(folder,code+'.room');
  const lastWrite=new Map();
  function load(code){
    if(!roomCode.test(code))return null;
    let bytes;
    try{bytes=readFileSync(path(code));}
    catch(error){if(error.code==='ENOENT')return null;throw error;}
    const data=deserialize(bytes);
    if(data.version!==1||data.room?.code!==code||!(data.room.members instanceof Map))throw Error('Room data is invalid '+code);
    const room=data.room;
    // Keep persisted accounts and reconnect credentials. Drop temporary connections.
    room.last=Date.now();
    room.sessions=new Map();
    for(const p of room.members.values()){
      room.sessions.set(p.token,p);
      p.last=0;p.tick=Date.now();p.vehicle=null;p.passenger=null;
      p.emoteInvite=null;p.rideInvite=null;
      if(p.bank)p.bank.challenge=null;
    }
    for(const vehicle of room.spawns.values()){
      vehicle.driver=null;vehicle.passenger=null;
    }
    return room;
  }
  function save(room,snapshotOnly=false){
    if(!roomCode.test(room.code))throw Error('Invalid room code');
    const now=Date.now();
    if(snapshotOnly&&now-(lastWrite.get(room.code)||0)<8000)return;
    const final=path(room.code),staged=final+'.tmp';
    try{
      writeFileSync(staged,serialize({version:1,room}),{mode:0o600,flush:true});
      renameSync(staged,final);
      lastWrite.set(room.code,now);
    }catch(error){
      try{unlinkSync(staged);}catch{}
      throw error;
    }
  }
  return {
    load,save,
    has(code){
      if(!roomCode.test(code))return false;
      return existsSync(path(code));
    },
    release:code=>lastWrite.delete(code)
  };
}
