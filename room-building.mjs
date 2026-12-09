const shapes=new Set(['box','sphere','cylinder','arch','roof','glass','stairs']);
const finishes=new Set(['ไม้','คอนกรีต','โลหะ','กระจก']);
const vector=(value,limit,minimum=-limit)=>Array.isArray(value)&&value.length===3&&value.every(n=>typeof n==='number'&&Number.isFinite(n)&&n<=limit&&n>=minimum);
export function validateRoomBuildings(data){
  let count=0;
  if(!Array.isArray(data))throw new Error('ต้องส่งรายการสิ่งปลูกสร้าง');
  function validate(node,depth){
    if(!node||typeof node!=='object'||Array.isArray(node)||++count>350||depth>12)throw new Error('ข้อมูลสิ่งปลูกสร้างเกินขีดจำกัด');
    const {p,r,s}=node;
    if(!vector(p,1000)||!vector(r,1000)||!vector(s,1000,.01))throw new Error('ค่าตำแหน่งหรือขนาดไม่ถูกต้อง');
    if(Array.isArray(node.children)&&node.children.length)return {p,r,s,children:node.children.map(child=>validate(child,depth+1))};
    const {shape,finish,color,opacity,solid}=node;
    if(!shapes.has(shape)||!finishes.has(finish)||typeof color!=='string'||!/^#[a-f0-9]{6}$/i.test(color)||typeof opacity!=='number'||!Number.isFinite(opacity)||opacity<.05||opacity>1||typeof solid!=='boolean')throw new Error('รูปทรงหรือวัสดุไม่ถูกต้อง');
    return {p,r,s,shape,finish,color,opacity,solid};
  }
  return data.map(node=>validate(node,0));
}
