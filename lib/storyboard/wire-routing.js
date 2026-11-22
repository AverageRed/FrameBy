export function wirePath(ax,ay,bx,by) {
  const tension=Math.max(36,Math.abs(bx-ax)*.53);
  return 'M'+ax+' '+ay+' C'+(ax+tension)+' '+ay+' '+(bx-tension)+' '+by+' '+bx+' '+by;
}
export function portY(n) {
  return n.y+(n.kind==="variant"?91:98);
}
function simplifyWire(points) {
  const result=[];
  for(const point of points) {
    const last=result.at(-1),before=result.at(-2);
    if(last&&point[0]===last[0]&&point[1]===last[1])continue;
    if(before&&([0,1].some(axis=>before[axis]===last[axis]&&last[axis]===point[axis]))&&
      (last[0]-before[0])*(point[0]-last[0])+(last[1]-before[1])*(point[1]-last[1])>=0)result.pop();
    result.push(point);
  }
  return result;
}
export function roundedWire(points) {
  const route=simplifyWire(points);
  let path="M"+route[0].join(" ");
  for(let i=1;i<route.length-1;i++){
    const a=route[i-1],b=route[i],c=route[i+1];
    const d1=Math.hypot(b[0]-a[0],b[1]-a[1]),d2=Math.hypot(c[0]-b[0],c[1]-b[1]);
    const radius=Math.min(10,d1/2,d2/2);
    const near=(point,d)=>b.map((v,axis)=>Math.round((v+(point[axis]-v)*radius/d)*10)/10);
    path+=" L"+near(a,d1).join(" ")+" Q"+b.join(" ")+" "+near(c,d2).join(" ");
  }
  return path+" L"+route.at(-1).join(" ");
}
export function wireSegments(points) {
  return points.slice(1).map((b,i)=>{
    const a=points[i],h=a[1]===b[1],axis=h?0:1;
    return {h,k:a[1-axis],lo:Math.min(a[axis],b[axis]),hi:Math.max(a[axis],b[axis])};
  });
}
export function wireRoute(start,end,rects,taken,vertical) {
  const flip=p=>vertical?[p[1],p[0]]:p;
  const [ax,ay]=flip(start),[bx,by]=flip(end);
  const a=ax+16,b=bx-16;
  const obstacles=vertical?rects.map(r=>({l:r.t,r:r.b,t:r.l,b:r.r})):rects;
  const midpoint=(ay+by)/2;
  const rails=[ay,by,midpoint,...obstacles.flatMap(r=>[r.t-10,r.b+10])];
  const yOptions=[...new Set(rails)].sort((x,y)=>Math.abs(x-midpoint)-Math.abs(y-midpoint)).slice(0,24);
  yOptions.push(Math.min(ay,by,...obstacles.map(r=>r.t))-20,Math.max(ay,by,...obstacles.map(r=>r.b))+20);
  const candidates=[];
  if(a<=b){
    for(const share of [.5,.28,.72,.12,.88]){
      const x=Math.round(a+(b-a)*share);
      candidates.push([[ax,ay],[x,ay],[x,by],[bx,by]]);
    }
  }
  for(const y of yOptions) {
    for(const lane of [0,12,24]) {
      const l=a+lane,r=b-lane;
      candidates.push([[ax,ay],[l,ay],[l,y],[r,y],[r,by],[bx,by]]);
    }
  }
  let best,bestCost=Infinity;
  for(const candidate of candidates) {
    const local=wireSegments(simplifyWire(candidate));
    const path=simplifyWire(candidate.map(flip));
    const segments=wireSegments(path);
    let cost=(segments.length-1)*8;
    for(let i=0;i<local.length;i++) {
      const seg=local[i],real=segments[i];
      cost+=seg.hi-seg.lo;
      for(const rect of obstacles){
        const cross=seg.h?[rect.t,rect.b,rect.l,rect.r]:[rect.l,rect.r,rect.t,rect.b];
        if(seg.k>cross[0]&&seg.k<cross[1]&&Math.min(seg.hi,cross[3])>Math.max(seg.lo,cross[2]))cost+=2000;
      }
      for(const prev of taken){
        if(prev.h===real.h){
          const gap=Math.abs(prev.k-real.k);
          const overlap=Math.min(prev.hi,real.hi)-Math.max(prev.lo,real.lo);
          if(gap<8&&overlap>0)cost+=overlap*(8-gap)*.64;
        } else if(prev.lo+3<real.k&&real.k<prev.hi-3&&real.lo+3<prev.k&&prev.k<real.hi-3)cost+=62;
      }
      if(cost>=bestCost)break;
    }
    if(cost<bestCost){best=path;bestCost=cost;}
  }
  return best;
}
