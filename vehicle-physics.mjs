export function carDimensions(model){return model==='125 บังลม'?[.48,1.05,1.5]:model==='McLaren P1 GTR'?[1,2.3,1.4]:model==='รถเก็บขยะ'?[1.5,3.4,3.5]:null;}
export function withinCar(point,car,margin=.27){
 const size=carDimensions(car.model);if(!size)return false;
 const scale=car.scale||1;if(point[1]>=car.p[1]+size[2]*scale||point[1]+1.7<=car.p[1])return false;
 const x=point[0]-car.p[0],z=point[2]-car.p[2],a=-car.yaw,c=Math.cos(a),s=Math.sin(a);
 return Math.abs(x*c+z*s)<size[0]*scale+margin&&Math.abs(-x*s+z*c)<size[1]*scale+margin;
}
export function sweptCarHit(point,from,to,car){
 const size=carDimensions(car.model);if(!size||Math.abs(point[1]-to[1])>1.7)return false;
 const dx=to[0]-from[0],dz=to[2]-from[2],length=dx*dx+dz*dz;
 const t=length?Math.max(0,Math.min(1,((point[0]-from[0])*dx+(point[2]-from[2])*dz)/length)):0;
 return Math.hypot(point[0]-from[0]-dx*t,point[2]-from[2]-dz*t)<size[0]*(car.scale||1)+.4;
}
