import { PILLS } from './headline.js';
import { bayer } from './pixels.js';

/** The small orange train is your model, the long grey one is the big model. */
export function localLine(root) {
let kind=0,elapsed=0,last=0,request,travel=0,slow=0;
const canvas=root.querySelector(':scope > canvas'), view=canvas.getContext('2d');
const backdrop=new OffscreenCanvas(1,1);
let pen,wide=0,high=0,seed=75;
const navy='#173859',blue='#305778',slate='#5d819b',ice='#abd1dc',aqua='#59adba',white='#fffef1',ivory='#ffeac9',red='#be4324',flame='#ff6826',orange='#ffa134',sun='#ffe275';
function rand(){seed=seed*16807%2147483647;return seed/2147483647}
function fill(left,top,width,height,color){
  pen.fillStyle=color;pen.fillRect(Math.round(left),Math.round(top),Math.round(width),Math.round(height));
}
function rim(left,top,width,height,color,edge=navy){
  fill(left,top,width,height,edge);fill(left+1,top+1,width-2,height-2,color);
}
function stroke(left,top,right,bottom,color,size=1){
  const steps=Math.max(Math.abs(right-left),Math.abs(bottom-top),1);
  for(let step=0;step<=steps;step++)fill(left+(right-left)*step/steps,top+(bottom-top)*step/steps,size,size,color);
}
function puff(center,level,wideRadius,highRadius,color){
  for(let row=-highRadius;row<=highRadius;row++){
    const radius=Math.round(wideRadius*Math.sqrt(1-row*row/((highRadius+.15)*(highRadius+.15))));
    fill(center-radius,level+row,radius*2+1,1,color);
  }
}
function cloud(left,top,span,tint){
  const parts=[[0,.05],[.13,.12],[.28,.17],[.44,.24],[.61,.17],[.71,.13],[.87,.08],[.95,.04]];
  for(const [offset,size] of parts){
    const radius=Math.round(size*span);
    puff(left+span*offset,top-radius*.27,radius,Math.ceil(radius*.82),tint);
  }
  fill(left+span*.07,top,span*.81,Math.ceil(span*.05),tint);
  fill(left+span*.13,top+span*.14,Math.ceil(span*.35),2,tint);
}
function city(){
  for(let row=0;row<3;row++){
    const wall=['#ffe6d0','#f7ccb0','#e6ab95'][row];
    const side=['#fbd8bd','#eab799','#cf917f'][row];
    for(let left=-15;left<wide;){
      const width=12+Math.floor(rand()*21);
      const top=Math.floor(47+row*17+rand()*35-18*Math.cos(left/wide*Math.PI*4));
      fill(left,top,width,139-top,wall);fill(left+width-5,top,5,139-top,side);
      if(rand()>.4){fill(left+3,top-4,width-9,4,side);fill(left+5,top-11,1,9,side)}
      fill(left,top,width-4,2,'#fffaf080');
      for(let level=top+5;level<128;level+=6){
        for(let pane=left+3;pane<left+width-6;pane+=5)fill(pane,level,3,3,rand()>.65?'#fff6d8':side);
      }
      left+=width+2+Math.floor(rand()*4);
    }
  }
}
function shrub(left,level,radius){
  const colors=['#234457','#2f6163','#4c8069','#7fa06a','#b9b96d','#ecd48a'];
  puff(left,level,radius,radius,colors[0]);
  for(let count=0;count<radius*radius*.63;count++){
    const angle=rand()*Math.PI*2,spread=rand()**.5;
    const offset=Math.sin(angle)*spread, rise=Math.cos(angle)*spread;
    const shade=Math.min(5,Math.max(0,Math.floor(1.4-1.8*rise-offset+rand()*1.7)));
    const start=left+offset*radius,top=level+rise*radius;
    fill(start,top,4,2,colors[shade]);fill(start-1,top+1,3,2,colors[shade]);
  }
}
function tower(left,top){
  fill(left,top,18,119-top,'#d99a86');fill(left,top,6,119-top,'#f6cdb6');
  fill(left+2,top-6,14,6,'#b97868');fill(left+5,top-10,7,5,'#dba08d');
  fill(left+8,top-28,1,20,slate);fill(left+8,top-29,2,3,flame);
  for(let level=top+3;level<95;level+=5){fill(left-1,level,20,2,'#ffeada');fill(left+12,level,7,2,'#eab9a4')}
}
const alphabet={A:'0e11111f111111',D:'1e11111111111e',E:'1f10101e10101f',L:'1010101010101f',M:'111b1515111111',O:'0e11111111110e',P:'1e11111e101010',R:'1e11111e141211',S:'0f10100e01011e',T:'1f040404040404',U:'1111111111110e',X:'11110a040a1111',B:'1e11111e11111e',G:'0f10101711110f',I:'0e04040404040e',Y:'11110a04040404'};
function lettering(center,top,label){
  let left=center-Math.floor((label.length*6-1)/2);
  for(const letter of label){
    if(letter!==' ')for(let row=0;row<7;row++){
      const code=parseInt(alphabet[letter].slice(row*2,row*2+2),16);
      for(let column=0;column<5;column++)if(code&(16>>column))fill(left+column,top+row,1,1,white);
    }
    left+=6;
  }
}
function station(center,label,index){
  const width=92;
  fill(center-44,79,88,32,slate);fill(center-41,79,82,32,'#b7d3d6');
  for(let left=center-39;left<center+37;left+=14){
    rim(left,81,13,27,ice,slate);stroke(left+1,95,left+11,85,'#def2ed',2);fill(left+1,83,11,4,'#7ca4bc');
  }
  for(const left of [center-42,center+37]){
    rim(left,73,5,38,ivory);fill(left+3,78,1,32,'#b28c6a');fill(left,98,5,3,flame);
  }
  fill(center-44,72,width-4,5,red);fill(center-39,69,width-14,3,flame);
  rim(center-48,75,96,6,flame);fill(center-47,76,94,1,orange);
  fill(center-46,81,92,2,navy);
  for(let left=center-44;left<center+44;left+=9)fill(left,78,5,2,white);
  const signWidth=label.length*6+15;
  const start=center-Math.floor(signWidth/2);
  rim(start-1,54,signWidth+2,20,ivory,blue);rim(start+1,56,signWidth-2,16,navy);
  lettering(center,60,label);
  for(const left of [center-24,center+22])fill(left,73,3,3,blue);
  if(index===0){
    for(let row=0;row<3;row++){
      const left=center-26+row*12,top=91+row%2*3;
      rim(left,top,15,17,white);fill(left+3,top+3,6,2,flame);fill(left+3,top+7,9,1,slate);fill(left+3,top+10,7,1,slate);
    }
  }else if(index===1){
    rim(center-19,85,39,20,white);rim(center-17,87,35,16,navy);
    for(let row=0;row<3;row++)fill(center-14,89+row*5,[14,27,19][row],2,row===1?'#84f6ba':ice);
    fill(center-3,105,7,4,blue);
  }else{
    rim(center-13,87,27,20,orange);rim(center-10,90,21,12,navy);
    for(const offset of [-5,3])fill(center+offset,93,3,5,white);
    for(const offset of [-10,6])fill(center+offset,106,5,4,navy);
    fill(center,84,1,3,navy);fill(center-1,83,3,2,flame);
  }
  rim(center-53,109,106,6,ivory);fill(center-52,110,104,1,white);
  for(let left=center-47;left<center+51;left+=7)fill(left,112,3,1,red);
}
function catenary(left,right){
  for(let pos=left;pos<right;pos++){
    const level=39+Math.sin((pos-left)/(right-left)*Math.PI)*10;
    fill(pos,level,1,1,slate);if((pos-left)%27===0)fill(pos,level,1,53-level,slate);
  }
  fill(left,52,right-left,1,slate);
  rim(left-1,34,4,100,ice,blue);fill(left-6,38,14,2,blue);fill(left-4,35,2,3,blue);fill(left+5,35,2,3,blue);
}
function bridge(){
  fill(0,146,wide,50,'#f3d9b6');for(let index=0;index<wide*.5;index++)fill(rand()*wide,150+rand()*44,2+rand()*5,1,rand()>.5?'#e2bd92':'#fdebcf');
  for(let left=0;left<wide;left+=67){fill(left,145,15,30,blue);fill(left+4,146,10,29,slate);fill(left+11,145,3,30,ice);stroke(left+12,160,left+27,145,blue,3);stroke(left,160,left-15,145,blue,3);fill(left-4,147,24,5,navy)}
  fill(0,134,wide,14,navy);fill(0,135,wide,2,ice);fill(0,140,wide,6,slate);
  for(let pos=0;pos<wide;pos+=11){fill(pos,137,5,2,blue);fill(pos,141,2,4,blue);fill(pos+3,141,8,1,ice)}
  fill(0,183,wide,13,'#dcb88c');for(let pos=0;pos<wide;pos+=9)fill(pos,186,5,3,'#a9805f');fill(0,184,wide,2,slate);fill(0,184,wide,1,ice);
}
function rise(){const x=wide*.5,rad=Math.min(46,wide*.12);for(let j=-rad;j<=rad;j++)for(let i=-rad;i<=rad;i++){const d=(i*i+j*j)/(rad*rad);if(d<1&&bayer(Math.abs(Math.round(i)),Math.abs(Math.round(j)))<1.25-(j+rad)/(rad*2)*.9)fill(x+i,52+j,1,1,'#ffb35c')}}
function landscape(){
  seed=75;
  for(let left=-100;left<wide;left+=75+rand()*60)cloud(left,41+rand()*18,132,'#fffaf2');
  rise();city();tower(wide*.048,32);tower(wide*.91,43);
  for(let left=-15;left<wide;left+=15)shrub(left,104-rand()*10,10+Math.floor(rand()*13));
  fill(0,109,wide,26,blue);fill(0,110,wide,2,ice);fill(0,114,wide,20,slate);
  for(let left=-5;left<wide;left+=13)fill(left,118,9,12,blue);
  for(let index=-1;index<=3;index++)catenary(Math.round(wide*(index+.02)/3),Math.round(wide*(index+1.02)/3));
  ['EXAMPLES','TESTS','YOUR MODEL'].forEach((label,index)=>station(Math.round(wide*(index+.5)/3),label,index));
  bridge();
  for(const pos of [0,wide*.33,wide*.66,wide]){
    for(let index=0;index<3;index++)shrub(pos+rand()*45-23,196+rand()*6,10+Math.round(rand()*11));
  }
}
function attendant(center,flip,phase){
  pen.save();pen.translate(Math.round(center),109);pen.scale(flip,1);
  const shift=Math.round(Math.sin(phase));
  fill(-3+shift,-5,2,5,navy);fill(1-shift,-5,2,5,navy);
  rim(-4,-11,8,8,white);fill(-3,-7,6,2,flame);
  rim(-4,-16,8,7,navy);fill(0,-14,4,4,'#ffbd82');fill(2,-14,1,2,navy);
  fill(-4,-17,7,3,flame);fill(-5,-15,11,1,orange);fill(4,-9+shift,3,2,navy);
  pen.restore();
}
function cargo(left,top){
  rim(left,top,16,12,white);
  if(kind===1){for(let pos=0;pos<5;pos++){const height=[3,7,4,9,5][pos];fill(left+3+pos*2,top+6-height/2,1,height,blue)}}
  else if(kind===2){stroke(left+3,top+5,left+6,top+8,aqua,2);stroke(left+6,top+8,left+11,top+3,aqua,2)}
  else if(kind===3){stroke(left+1,top+1,left+8,top+6,blue);stroke(left+8,top+6,left+14,top+1,blue)}
  else{fill(left+3,top+2,5,2,flame);fill(left+3,top+6,10,1,slate);fill(left+3,top+8,8,1,slate)}
}
function train(front){
  for(let car=0;car<3;car++){
    const left=front-46-car*49;
    fill(left-3,127,50,4,navy);
    for(const axle of [left+8,left+36]){puff(axle,131,3,3,navy);puff(axle,131,1,1,ice)}
    rim(left,113,46,18,ivory);fill(left+1,114,44,14,white);
    rim(left+2,110,42,5,flame);fill(left+3,111,40,1,orange);fill(left+1,114,44,2,flame);
    fill(left+1,124,44,4,flame);fill(left+1,128,44,1,red);
    if(car!==1)for(let pane=0;pane<4;pane++){const pos=left+3+pane*10;rim(pos,116,8,7,blue);fill(pos+1,117,6,1,ice);fill(pos+1,118,2,3,slate)}
    else{fill(left+2,115,42,9,navy);lettering(left+23,116,'YOURS')}
    if(car===0){
      rim(left+34,115,12,9,navy);stroke(left+37,121,left+41,117,ice,2);
      fill(left+42,125,4,2,sun);fill(left+43,125,3,1,white);
      rim(left+7,115,8,14,flame);fill(left+8,116,6,7,navy);
      fill(left+20,107,13,3,blue);fill(left+21,107,10,1,ice);
    }else if(car===2){cargo(left+15,115)}
  }
}
function local(front){
  const names=['','MODEL','BIG','','MODEL','BIG','',''];
  names.forEach((name,car)=>{const left=front-52-car*55;fill(left-3,178,56,3,'#59636f');for(const axle of [left+9,left+42]){puff(axle,181,3,3,'#3b444e');puff(axle,181,1,1,'#cfd5da')}
    rim(left,154,52,25,'#d5d9dd','#59636f');fill(left+1,155,50,3,'#aeb5bd');fill(left+1,174,50,4,'#aeb5bd');
    if(name){fill(left+3,161,46,11,'#59636f');lettering(left+26,163,name)}else for(let pane=0;pane<4;pane++)rim(left+4+pane*11,161,9,9,'#f1f3f4','#7a848e')});
}
function birds(left,level,wing){
  for(const side of [-1,1]){
    stroke(left,level,left+side*3,level-wing,slate);stroke(left+side*3,level-wing,left+side*5,level-wing,slate);
  }
}
function draw(){
  if(!wide)return;
  pen=view;pen.clearRect(0,0,wide,high);pen.save();pen.translate(0,high-196);
  const breeze=Math.sin(elapsed*.21)*8;
  cloud(-51+breeze,-Math.round((high-196)*.62),wide*.22,'#fff3e6');
  cloud(wide*.91+breeze,-Math.round((high-196)*.76),wide*.19,'#fff3e6');
  if(high>600){
    cloud(-47+breeze,-66,wide*.34,'#fffefa');cloud(wide*.83+breeze,-115,wide*.28,'#fffefa');
    for(let index=0;index<4;index++)birds(wide*.4+index*15+breeze,-78+index%3*7,Math.round(Math.sin(elapsed*3+index)*2));
  }
  cloud(wide*.79-breeze,9,wide*.27,'#fffef4');cloud(-13-breeze,8,wide*.3,'#fffef4');
  pen.drawImage(backdrop,0,0);
  for(let index=0;index<3;index++){
    const center=wide*(index+.5)/3;
    attendant(center+27+Math.sin(elapsed*.9+index)*5,-1,elapsed*6);
    if(index!==0)attendant(center-29+Math.sin(elapsed*1.3)*5,1,elapsed*7);
    birds(wide*.66+index*12+Math.sin(elapsed*.31)*19,15+Math.sin(elapsed+index)*4-index%2*6,Math.round(Math.cos(elapsed*3+index)*2));
  }
  const front=Math.round((wide*.4+travel)%(wide+150));
  train(front);
  local(Math.round((wide*.44+slow)%(wide+450)));
  pen.restore();
}
function resize(){
  const scale=Math.min(root.querySelector('.scenery').clientHeight/196,canvas.clientWidth/378,2.9);
  canvas.width=wide=Math.round(canvas.clientWidth/scale);canvas.height=high=Math.round(canvas.clientHeight/scale);
  backdrop.width=wide;backdrop.height=196;pen=backdrop.getContext('2d');landscape();draw();
}
const calm=matchMedia('(prefers-reduced-motion: reduce)');
function tick(now){
  const delta=last?Math.min(now-last,50)/1000:0;
  last=now;elapsed+=delta;travel+=delta*(kind?150:95);slow+=delta*11;draw();request=requestAnimationFrame(tick);
}
function play(){
  cancelAnimationFrame(request);last=0;
  if(!document.hidden&&!calm.matches)request=requestAnimationFrame(tick);
  else if(calm.matches){elapsed=0;travel=0;draw()}
}
const ro=new ResizeObserver(resize);ro.observe(root);ro.observe(root.querySelector('.scenery'));
document.addEventListener('visibilitychange',play);calm.addEventListener('change',play);resize();play();
return {
  typed:(v)=>{const i=PILLS.findIndex((p)=>p[1]===v);kind=!v?0:i===3?3:i===1?2:4;draw()},
  stop:()=>{ro.disconnect();cancelAnimationFrame(request);document.removeEventListener('visibilitychange',play);calm.removeEventListener('change',play)},
};
}
