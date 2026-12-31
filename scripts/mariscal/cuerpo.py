gold=mat('gold',(.80,.52,.17),.27,1); bump(gold,'noise',14,.12,.02)
goldt=mat('goldt',(.66,.42,.12),.44,1); bump(goldt,'noise',60,.5,.01)
silver=mat('silver',(.75,.75,.78),.3,1)
ivory=mat('ivory',(.56,.51,.41),.88,Sheen_Weight=.25); bump(ivory,'noise',2.2,.55,.10,3); bump(ivory,'noise',150,.45,.008,2); bump(ivory,'noise',55,.25,.008,3,stretch=(1,1,.25))
redc=mat('red',(.20,.004,.007),.8,Sheen_Weight=.15); bump(redc,'noise',150,.4,.006,2)
satin=mat('satin',(.24,.004,.008),.42,Sheen_Weight=.12); bump(satin,'noise',90,.12,.004,2)
black=mat('black',(.006,.006,.008),.13,Coat_Weight=1.,Coat_Roughness=.06); bump(black,'noise',3,.12,.02,3)
CUERPO0=set(col.objects); HEADG=set(o for o in col.objects if o is not head)
vs,fs=sel(['helper-tights'],lambda v:v[1]<6.72 and v[1]>1.5 and abs(v[0])<4.6)
uni=obj('uni',vs,fs,ivory); nr=[v.normal.copy() for v in uni.data.vertices]
for v,n in zip(uni.data.vertices,nr): v.co+=n*(.15+.10*max(0,min(1,(6-v.co.z)/1.5)))
sm=uni.modifiers.new('m','SMOOTH'); sm.factor=.5; sm.iterations=14
su=uni.modifiers.new('s','SUBSURF'); su.levels=2; su.render_levels=2
bpy.context.view_layer.update(); UB=BVHTree.FromObject(uni,bpy.context.evaluated_depsgraph_get())
def pecho(x,y):
    h=UB.ray_cast(P(x,y,8),Vector((0,1,0))); return (h[0],h[1]) if h[0] else (P(x,y,.6),Vector((0,-1,0)))
def arriba(x,z):
    h=UB.ray_cast(P(x,12,z),Vector((0,0,-1))); return h[0] if h[0] else P(x,6,z)
def curva(pts,r,m,cyc=False,res=4,name='c'):
    c=bpy.data.curves.new(name,'CURVE'); c.dimensions='3D'; c.bevel_depth=r; c.bevel_resolution=res
    for ps in pts:
        s=c.splines.new('POLY'); s.points.add(len(ps)-1); s.use_cyclic_u=cyc
        for q,p in zip(s.points,ps): q.co=(*p,1)
        s.use_smooth=True
    o=bpy.data.objects.new(name,c); col.objects.link(o); c.materials.append(m); return o
def cuerda(path,r,m,vueltas):
    out=[[],[],[]]; n=len(path)
    for i,p in enumerate(path):
        t=(path[min(i+1,n-1)]-path[max(i-1,0)]).normalized(); a=t.orthogonal().normalized() if i==0 else a-(a.dot(t))*t; a.normalize(); b=t.cross(a)
        for k in range(3): w=vueltas*2*math.pi*i/n+k*2.094; out[k].append(p+r*.62*(a*math.cos(w)+b*math.sin(w)))
    return curva(out,r*.62,m)
def torno(prof,cx,m,rx,rz,n=96,f=None,sub=1,name='t'):
    vs=[];fs=[]
    for r,y in prof:
        for i in range(n): a=2*math.pi*i/n; vs.append(P(math.sin(a)*r*rx,y+(f(r,y,a) if f else 0),cx+math.cos(a)*r*rz))
    for j in range(len(prof)-1):
        for i in range(n): b=(i+1)%n; fs.append([j*n+i,j*n+b,(j+1)*n+b,(j+1)*n+i])
    return obj(name,vs,fs,m,sub=sub)
cz=.36; cf=lambda r,y,a:-.16*max(0,math.cos(a))**2
torno([(1.0,6.3),(.95,6.5),(.91,6.68),(.89,6.80),(.91,6.82),(.87,6.81),(.85,6.6)],cz,redc,.80,.86,f=cf,name='collar')
cuerda([P(math.sin(a)*.90*.80,6.82+cf(0,0,a),cz+math.cos(a)*.90*.86) for a in np.linspace(.12,2*math.pi-.12,150)],.022,goldt,60)
def hoja(o,d,n,l,w):
    d=d.normalized(); s=d.cross(n).normalized(); vs=[];fs=[]
    for i in range(7): t=i/6; ww=w*math.sin(math.pi*min(.98,t*.9+.08))**.8; c=o+d*l*t+n*.02*math.sin(math.pi*t); vs+=[c-s*ww,c+n*w*.45,c+s*ww]
    for i in range(6): b=i*3; fs+=[[b,b+1,b+4,b+3],[b+1,b+2,b+5,b+4]]
    return vs,fs
def hojas(L,m,name='h'):
    vs=[];fs=[]
    for a in L: v,f=hoja(*a); k=len(vs); vs+=v; fs+=[[i+k for i in q] for q in f]
    return obj(name,vs,fs,m,sub=1)
L=[]
for s in (-1,1):
    for j in range(5):
        a=s*(.22+.13*j); p=P(math.sin(a)*.945*.80,6.62+cf(0,0,a),cz+math.cos(a)*.945*.86); n=Vector((math.sin(a),-math.cos(a),0)); t=Vector((math.cos(a)*s,math.sin(a)*s,0))
        for u in (-1,1): L.append((p,t+Vector((0,0,.8*u)),n,.16,.032))
hojas(L,gold)
curva([[pecho(.10,y)[0]+pecho(.10,y)[1]*.015 for y in np.linspace(6.35,2.5,60)]],.022,ivory)
def disco(o,n,r,m,h=.03,dom=.5):
    q=n.to_track_quat('Z','Y'); vs=[];fs=[];R=[(1,0),(1,h*.7),(.9,h),(.82,h*.8),(.6,h*(1+dom)),(.25,h*(1.2+dom)),(0,h*(1.25+dom))]; k=28
    for rr,z in R:
        for i in range(k): a=2*math.pi*i/k; vs.append(o+q@Vector((r*rr*math.cos(a),r*rr*math.sin(a),z)))
    for j in range(len(R)-1):
        for i in range(k): b=(i+1)%k; fs.append([j*k+i,j*k+b,(j+1)*k+b,(j+1)*k+i])
    return obj('d',vs,fs,m)
for y in (5.75,5.05,4.35,3.65):
    for x in (-.42,.42): a,n=pecho(x,y); disco(a,n,.12,gold)
def cinta(p0,p1,w0,w1,m,off,n=70,k=10):
    d=np.array(p1)-np.array(p0); u=np.array([-d[1],d[0]])/np.hypot(*d); vs=[];fs=[]
    for i in range(n+1):
        c=np.array(p0)+d*i/n
        for j in range(k+1): q=c+u*(w0+(w1-w0)*j/k); a,nn=pecho(*q); vs.append(a+nn*off+Vector((0,-off*.6,0)))
    for i in range(n):
        for j in range(k): b=i*(k+1)+j; fs.append([b,b+1,b+k+2,b+k+1])
    return obj('cinta',vs,fs,m,sub=1)
p0,p1=(-1.75,6.35),(2.1,2.2); cinta(p0,p1,-.42,.42,satin,.05); cinta(p0,p1,-.42,-.32,goldt,.062,k=2); cinta(p0,p1,.32,.42,goldt,.062,k=2)
def estrella(o,n,r,m,p=5,ri=.45,h=.05,rot=0):
    q=n.to_track_quat('Z','Y'); vs=[o+q@Vector((0,0,h))]
    for i in range(2*p): a=math.pi/2+math.pi*i/p+rot; rr=r if i%2==0 else r*ri; vs.append(o+q@Vector((rr*math.cos(a),rr*math.sin(a),0)))
    return obj('e',vs,[[0,i+1,(i+1)%(2*p)+1] for i in range(2*p)],m,smooth=False)
rib=[mat('r%d'%i,c,.7,Sheen_Weight=.3) for i,c in enumerate([(.25,.01,.02),(.02,.06,.18),(.5,.46,.38),(.03,.13,.06),(.42,.25,.03),(.09,.02,.15)])]
enam=mat('enam',(.3,.006,.012),.12,Coat_Weight=1.)
for fi in range(4):
    for i in range([5,6,6,5][fi]):
        x_=.86+i*.235+(0 if fi%2 else .1); y_=5.86-fi*.43; a,n=pecho(x_,y_); n=(n+Vector((0,-1.2,0))).normalized(); a=a+n*(.05+.02*(3-fi)); c1,c2=random.sample(rib,2)
        for k,(xa,xb,mm) in enumerate([(-.1,-.045,c1),(-.045,.045,c2),(.045,.1,c1)]): obj('rb',[a+Vector((xx,-.012*(k==1),yy)) for xx,yy in [(xa,.02),(xb,.02),(xb,-.2),(xa,-.2)]],[[0,1,2,3]],mm,smooth=False)
        c=a+Vector((0,-.05,-.29)); m=gold if random.random()<.72 else silver; t_=random.randrange(3)
        if t_==0: disco(c,n,.105,m,.03)
        elif t_==1: estrella(c,n,.135,m,5,.5,.05); disco(c+n*.03,n,.04,enam,.02)
        else: estrella(c,n,.135,m,8,.6,.04); disco(c+n*.02,n,.055,enam,.025)
for (x_,y_,r_) in ((-1.25,4.6,.30),):
    a,n=pecho(x_,y_); a+=n*.07; estrella(a,n,r_,silver,8,.62,.06); estrella(a+n*.03,n,r_*.78,gold,8,.55,.07,.39); disco(a+n*.07,n,r_*.36,enam,.04); disco(a+n*.11,n,r_*.17,gold,.04)
for s in (-1,1):
    n=16;k=8;vs=[];fs=[]
    for i in range(n+1):
        t_=i/n; x_=1.02+1.42*t_; w=.30+.10*t_**2
        for j in range(k+1): z_=.22+(j/k*2-1)*w; q=arriba(s*x_,.22); qq=arriba(s*x_,z_); vs.append(Vector((s*x_,-z_,max(q.z-.05,qq.z)+.09)))
    for i in range(n):
        for j in range(k): b=i*(k+1)+j; fs.append([b,b+1,b+k+2,b+k+1])
    o=obj('ch',vs,fs,goldt,sub=1); m=o.modifiers.new('so','SOLIDIFY'); m.thickness=.09; m.offset=0
    edge=[vs[i*(k+1)] for i in range(n+1)]+[vs[n*(k+1)+j] for j in range(k+1)]+[vs[i*(k+1)+k] for i in range(n,-1,-1)]
    cuerda([p.lerp(edge[min(i+1,len(edge)-1)],u/4)+Vector((0,0,.03)) for i,p in enumerate(edge) for u in range(4)],.05,gold,22)
    for xx,rr,yy in ((2.2,.2,.16),(1.65,.17,.15)): estrella(arriba(s*xx,.22)+Vector((0,0,yy)),Vector((s*.3,-.55,1)).normalized(),rr,silver,5,.42,.065)
    fl=[]; bz=min(v.z for v in vs[n*(k+1):])-.02
    for i in range(46):
        a=math.pi*(i/45)-math.pi/2; x_=2.40+.20*math.cos(a); z_=.22+.46*math.sin(a); L_=.60+random.uniform(-.03,.03); base=P(s*x_,bz,z_)+Vector((0,0,.02)); fl.append([base+Vector((s*(.05*u+.03*math.sin(u*46+i)*.35),-.012*math.cos(u*46+i),-L_*u)) for u in np.linspace(0,1,40)])
    curva(fl,.026,gold,res=2)
for d in (0,.13,.26):
    a=arriba(-1.55,.75); b=pecho(-.42,5.05)[0]; pts=[]
    for t_ in np.linspace(0,1,80): q=a.lerp(b,t_); yy=q.z-(.55+d*2.2)*math.sin(math.pi*t_)**1.1; h,n=pecho(q.x,yy); pts.append(h+n*.09+Vector((0,-.04-d*.12,0)))
    cuerda(pts,.036,gold,26)
BODYG=set(col.objects)-CUERPO0; ANTES=set(col.objects)
# --- gorra
P0=P; GS=float(A.get('gorra',.20)); P=lambda x,y,z:P0(x,y+GS,z)
gz=.51; RX,RZ=.835,1.08; fr=lambda a:max(0,math.cos(a))
def sube(r,y,a): return (max(0,y-8.62)*.55*(math.cos(a)*.5+.5)**1.5)-.02*fr(a)
def copaf(r,y,a): k=min(1,max(0,y-8.6)*3); return sube(r,y,a)+k*(.030*noise.noise(Vector((math.sin(a)*3,math.cos(a)*3,y*3)))+.012*math.sin(a*14+y*9)*math.exp(-((y-8.8)/.12)**2))
torno([(1.0,8.26),(1.0,8.60)],gz,redc,RX,RZ,name='banda',f=sube)
torno([(1.0,8.60),(1.02,8.63),(1.12,8.76),(1.25,8.89),(1.36,8.98),(1.40,9.035),(1.37,9.09),(1.2,9.14),(.9,9.17),(.45,9.18),(.02,9.18)],gz,ivory,RX,RZ,name='copa',f=copaf,sub=2)
cuerda([P(math.sin(a)*1.395*RX,9.04+copaf(0,9.04,a),gz+math.cos(a)*1.395*RZ) for a in np.linspace(0,2*math.pi,260)],.018,redc,90)
for yy in (8.605,8.27): cuerda([P(math.sin(a)*1.005*RX,yy+sube(0,yy,a),gz+math.cos(a)*1.005*RZ) for a in np.linspace(0,2*math.pi,200)],.014,goldt,80)
cv=lambda a:(math.cos(a*1.18) if abs(a*1.18)<1.57 else 0)
vis=lambda r,a:(1+r*.40*cv(a)**.6, 8.29-.24*r*cv(a)-.07*r*r)
def pv(r,a): q,y_=vis(r,a); return P(math.sin(a)*q*RX,y_,gz+math.cos(a)*q*RZ)
n=60;vs=[];fs=[]; am=1.30
for j in range(9):
    for i in range(n+1): vs.append(pv(j/8,-am+2*am*i/n))
for j in range(8):
    for i in range(n): b=j*(n+1)+i; fs.append([b,b+1,b+n+2,b+n+1])
o=obj('visera',vs,fs,black,sub=1); m=o.modifiers.new('so','SOLIDIFY'); m.thickness=.03
curva([[pv(1.0,a) for a in np.linspace(-am,am,90)]],.012,black)
L=[]
for a in np.linspace(-.9,.9,27):
    for u in (-1,1):
        o_=pv(.52,a)+Vector((0,-.01,.025)); rad=(pv(.7,a)-pv(.4,a)).normalized(); tan=(pv(.5,a+.02)-pv(.5,a-.02)).normalized()*(1 if a>0 else -1); nn_=tan.cross(rad); nn_=nn_ if nn_.z>0 else -nn_; L.append((o_,tan*.8+rad*u,nn_,.13,.022))
hojas(L,goldt)
cuerda([P(math.sin(a)*1.035*RX,8.34+.03*math.cos(a*2.2),gz+math.cos(a)*1.035*RZ) for a in np.linspace(-1.25,1.25,120)],.034,goldt,40)
for s in (-1,1): a=s*1.27; disco(P(math.sin(a)*1.02*RX,8.34,gz+math.cos(a)*1.02*RZ),Vector((math.sin(a),-math.cos(a),0)),.06,gold)
ce_=P(0,8.93,gz+1.24*RZ); nn_=Vector((0,-1,.10)).normalized(); q=nn_.to_track_quat('Z','Y')
bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,radius=.105,location=ce_); o=bpy.context.object; o.data.materials.append(gold); bpy.ops.object.shade_smooth()
curva([[ce_+q@Vector((.21*math.cos(a)*math.cos(.35)-.078*math.sin(a)*math.sin(.35),.21*math.cos(a)*math.sin(.35)+.078*math.sin(a)*math.cos(.35),.12*-math.sin(a))) for a in np.linspace(0,2*math.pi,80)]],.016,gold,cyc=True)
L=[]
for s in (-1,1):
    for i in range(9):
        a=-math.pi/2+s*(.25+i*.27); c=ce_+q@Vector((.265*math.cos(a),.255*math.sin(a),-.03)); t_=q@Vector((-math.sin(a)*s,math.cos(a)*s,.1)); r_=q@Vector((math.cos(a),math.sin(a),0))
        for u in (-1,1): L.append((c,t_+r_*u*.75,nn_,.115,.028))
hojas(L,gold); P=P0
HEADG|=set(col.objects)-ANTES; ANTES=set(col.objects)
