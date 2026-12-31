from mathutils.kdtree import KDTree
# ---------- arrugas esculpidas: polilíneas en proyección frontal (x,y)
wx=x+.010*fn(9); wy=y+.010*fn(9.7)
def dpol(pts,X,Y):
    d=np.full(len(X),9.); tt=np.zeros(len(X)); L=len(pts)-1
    for i in range(L):
        a=np.array(pts[i]);b=np.array(pts[i+1]); ab=b-a; t=np.clip(((X-a[0])*ab[0]+(Y-a[1])*ab[1])/(ab@ab),0,1); q=np.hypot(X-a[0]-t*ab[0],Y-a[1]-t*ab[1]); m=q<d; d[m]=q[m]; tt[m]=(i+t[m])/L
    return d,tt
DISP=np.zeros(len(x)); SURCO=np.zeros(len(x)); ff=(z>.25)
def surco(pts,prof,ancho,lados=(1,-1),lomo=.45):
    for s in lados:
        q=[(px*s+random.gauss(0,.006),py+random.gauss(0,.006)) for px,py in pts]; d,t=dpol(q,wx,wy); fade=np.sin(np.pi*np.clip(t*.86+.07,0,1))**.7*ff
        g=np.exp(-(d/ancho)**2)*fade; l=np.exp(-((d-ancho*2.1)/(ancho*1.2))**2)*fade; DISP[:]+=-prof*g+prof*lomo*l; SURCO[:]=np.maximum(SURCO,g*min(1,prof/.014))
K={'gloria':.8,'serio':1.,'furia':1.35}[MOOD]
surco([(.055,8.04),(.07,8.11),(.065,8.21)],.024*K,.013); surco([(.115,8.09),(.125,8.17)],.012*K,.010); surco([(.012,8.06),(.006,8.17)],.012*K,.009,(1,))
for yy,w in ((7.965,.10),(7.925,.085),(7.885,.06)): surco([(-w,yy+.012),(0,yy-.004),(w,yy+.012)],.011*K,.009,(1,))
for i,(a,b) in enumerate((((.47,7.985),(.60,8.06)),((.475,7.955),(.62,7.965)),((.465,7.925),(.60,7.87)),((.45,7.90),(.55,7.79)))): surco([a,((a[0]+b[0])/2,(a[1]+b[1])/2-.008),b],.012,.009)
surco([(.15,7.90),(.22,7.845),(.32,7.825),(.42,7.86)],.012,.012); surco([(.17,7.865),(.25,7.80),(.36,7.785),(.45,7.83)],.010,.014); surco([(.19,7.83),(.28,7.755),(.40,7.755)],.006,.010)
surco([(.195,7.555),(.27,7.47),(.335,7.35),(.36,7.22),(.355,7.12)],.020,.015); surco([(.29,7.25),(.325,7.13),(.33,7.0)],.018,.013); surco([(.43,7.45),(.475,7.28),(.465,7.10)],.010,.014); surco([(.55,7.50),(.585,7.30),(.55,7.10)],.007,.012)
surco([(-.17,7.125),(0,7.145),(.17,7.125)],.014,.016,(1,))
for yy in (8.27,8.36): surco([(-.5,yy),(-.2,yy+.03),(.2,yy+.03),(.5,yy)],.012,.012,(1,))
for yy in (6.72,6.58,6.44): surco([(-.5,yy+.1),(0,yy),(.5,yy+.1)],.014,.016,(1,))
# cicatriz: corta la ceja y baja por la mejilla izquierda de la imagen
CIC=[(-.36,8.24),(-.345,8.12),(-.335,8.05)]; CI2=[(-.365,7.84),(-.40,7.70),(-.44,7.55),(-.455,7.42),(-.50,7.33)]
cic=np.zeros(len(x))
for q in (CIC,CI2):
    d,t=dpol(q,x+.012*fn(14),y); f=np.clip(np.sin(np.pi*np.clip(t*.94+.03,0,1))*2.5,0,1)*ff; g=np.exp(-(d/.013)**2)*f; DISP+=-.017*g+.010*np.exp(-((d-.026)/.012)**2)*f*(1+fn(30)); cic=np.maximum(cic,np.exp(-(d/.022)**2)*f)
if MOOD=='furia':
    for q in ([(.50,8.36),(.56,8.22),(.53,8.12),(.60,8.0)],[(-.52,8.36),(-.60,8.2),(-.57,8.06)],[(.33,6.9),(.40,6.6),(.36,6.3)]): d,t=dpol(q,wx,wy); DISP+=.013*np.exp(-(d/.022)**2)*np.sin(np.pi*t)**.5*ff
# irregularidad de la carne: bultos suaves, pliegues finos horizontales y verticales
DISP+=(.010*fn(4.2)+.0040*fn(11)+.0010*fn(26)+.0005*fn(52))*np.clip((z+.2)*2,0,1)
par=((x-np.sign(x)*.29)/.2)**2+((y-7.97)/.085)**2; ojo=np.exp(-par**2); DISP*=1-.85*ojo; 
lab=np.exp(-(((x)/.27)**4+((y-7.285)/.05)**2)); DISP*=1-.8*lab
HX=H0+HN*DISP[:,None]
# cavidad: oscurece los pliegues
ed=np.empty(len(hm.edges)*2,dtype=np.int32); hm.edges.foreach_get('vertices',ed); ed=ed.reshape(-1,2); cnt=np.bincount(ed.ravel(),minlength=len(HX)).astype(float)
def suav(a,n):
    for _ in range(n):
        b=np.zeros_like(a)
        for k in range(a.shape[1]): b[:,k]=np.bincount(ed[:,0],a[ed[:,1],k],len(a))+np.bincount(ed[:,1],a[ed[:,0],k],len(a))
        a=.3*a+.7*b/cnt[:,None]
    return a
CAV=((suav(HX.copy(),14)-HX)*HN).sum(1); CAV=np.clip(CAV/.012,-1,1)
# ---------- color de piel por vértice
G=lambda c,s:np.exp(-(((ax-c[0])/s[0])**2+((y-c[1])/s[1])**2+((z-c[2])/s[2])**2))
roj={'gloria':.75,'serio':.6,'furia':1.5}[MOOD]
C=np.tile(np.array([.475,.300,.225]),(len(x),1))
def mez(c,w): global C; w=np.clip(w,0,1)[:,None]; C=C*(1-w)+np.array(c)*w
n1,n2,n3=fn(5.5),fn(16),fn(40)
mez((.50,.17,.115),roj*(.42*G((.40,7.66,1.25),(.22,.17,.5))+.30*G((0,7.50,1.72),(.17,.12,.3))+.4*G((.85,7.85,.4),(.12,.4,.4)))*(1+.8*n1+.6*n2)+(.18 if MOOD=='furia' else 0))
mez((.40,.25,.145),.28*(n1>0)*n1*2); mez((.60,.40,.29),.35*np.clip(-n1,0,1)*1.6)
mez((.27,.135,.12),.60*G((.27,7.875,1.35),(.17,.055,.4))+.45*G((.14,7.97,1.4),(.07,.07,.3))+.35*G((.30,8.04,1.4),(.18,.05,.4)))
barba=(1/(1+np.exp((y-(7.42+.33*np.clip(ax-.38,0,1)))*28)))*(1/(1+np.exp(-(y-6.62)*14)))*np.clip((z-.35)*3,0,1); mez((.235,.185,.165),.40*barba*(1+.5*n3))
mez((.33,.125,.10),.75*np.exp(-(((x)/.25)**4+((y-7.265)/.034)**2))*(z>1.2))
for _ in range(34):
    a=random.uniform(-.75,.75); b=random.uniform(7.3,8.3); r_=random.uniform(.008,.024); mez((.23,.115,.065),random.uniform(.25,.6)*np.exp(-(((wx-a)**2+(wy-b)**2)/r_**2)**1.5)*(z>.4))
cap=np.clip(1-abs(fn(22))*16,0,1)*(G((.36,7.66,1.3),(.17,.13,.5))+G((0,7.52,1.72),(.15,.1,.3))); mez((.42,.05,.045),.45*cap)
mez((.62,.36,.29),.75*cic); mez((.40,.15,.12),.5*np.exp(-((cic-.45)/.2)**2)*(cic>.1))
mez((.19,.075,.055),.55*np.clip(CAV,0,1)*np.clip((z)*2,0,1)); mez((.60,.41,.31),.22*np.clip(-CAV,0,1)); mez((.20,.08,.06),.35*SURCO)
C=np.clip(C,.01,1)
# ---------- material
sk=mat('skin',(.5,.3,.2),.46,Subsurface_Weight=1.,Subsurface_Scale=.035,Specular_IOR_Level=.5); b=sk.node_tree.nodes['Principled BSDF']; b.inputs['Subsurface Radius'].default_value=(1,.38,.22)
t=sk.node_tree; at=t.nodes.new('ShaderNodeVertexColor'); at.layer_name='col'; t.links.new(at.outputs[0],b.inputs['Base Color']); ar=t.nodes.new('ShaderNodeAttribute'); ar.attribute_name='rug'; t.links.new(ar.outputs['Fac'],b.inputs['Roughness'])
bump(sk,'voro',85,.30,.005,coord='REPOSO'); bump(sk,'voro',150,.25,.003,coord='REPOSO'); bump(sk,'noise',38,.22,.007,8,coord='REPOSO'); bump(sk,'noise',34,.16,.007,4,coord='REPOSO',stretch=(.35,1,1.6))
hm.materials.clear(); hm.materials.append(sk); head=bpy.data.objects.new('head',hm); col.objects.link(head); hm.polygons.foreach_set('use_smooth',[True]*len(hm.polygons))
hm.vertices.foreach_set('co',HX.ravel()); hm.update()
hm.color_attributes.new('col','FLOAT_COLOR','POINT').data.foreach_set('color',np.c_[C,np.ones(len(C))].ravel()); hm.attributes.new('reposo','FLOAT_VECTOR','POINT').data.foreach_set('vector',H0.ravel())
rug=.50-.12*G((0,7.7,1.7),(.16,.35,.4))-.08*G((0,8.2,1.6),(.4,.2,.4))-.06*G((.4,7.75,1.3),(.2,.12,.4))+.05*n2+.08*barba-.12*np.exp(-((x/.25)**4+((y-7.265)/.03)**2)); hm.attributes.new('rug','FLOAT','POINT').data.foreach_set('value',np.clip(rug,.24,.7))
HB=BVHTree.FromPolygons([tuple(v) for v in HX],[tuple(p.vertices) for p in hm.polygons]); kd=KDTree(len(HX))
for i,v in enumerate(HX): kd.insert(v,i)
kd.balance()
def cara(px,py):
    h=HB.ray_cast(Vector((px,-6,py)),Vector((0,1,0))); return (-h[0].y,h[1],h[2]) if h[0] else (None,None,None)
# ---------- dientes, lengua
MO={}
def dientes(n,paso,oro):
    a,f=sel([n],lambda v:True); a1,_=sel([n],lambda v:True,V+dBOCA); d=(np.array(a1)-np.array(a)).mean(0)
    o=obj('t_',a,f,None,sub=3); me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); p=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',p); p=p.reshape(-1,3); q=np.empty(p.size); me.vertices.foreach_get('normal',q); q=q.reshape(-1,3)
    cy=p[:,1].max(); ang=np.arctan2(p[:,0],cy-p[:,1]); u=ang/paso; fr=abs(u-np.round(u)); idd=np.round(u-.5).astype(int); hue=np.exp(-(fr/.09)**2); p2=p-q*(hue*.016)[:,None]; rn=np.random.RandomState(5).uniform(.65,1.05,60)[idd%60]
    c=np.array([.60,.49,.31])*rn[:,None]*(1-.88*hue)[:,None]; c[idd==oro]=np.array([.85,.52,.12])*(1-.8*hue[idd==oro])[:,None]
    me.vertices.foreach_set('co',p2.ravel()); me.color_attributes.new('col','FLOAT_COLOR','POINT').data.foreach_set('color',np.c_[c,np.ones(len(c))].ravel()); m=mat(n,(.6,.5,.3),.2,Coat_Weight=.5); vc=m.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name='col'; m.node_tree.links.new(vc.outputs[0],m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    me.materials.clear(); me.materials.append(m); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); o=bpy.data.objects.new(n,me); col.objects.link(o); MO[n]=(o,p2,np.tile(d,(len(p2),1)))
dientes('helper-upper-teeth',.19,-99); dientes('helper-lower-teeth',.16,1)
a,f=sel(['helper-tongue'],lambda v:True); a1,_=sel(['helper-tongue'],lambda v:True,V+dBOCA); o=obj('lengua',a,f,mat('tongue',(.30,.07,.06),.35),sub=1); MO['lengua']=(o,np.array(a),np.array(a1)-np.array(a))
# ---------- ojos: esclerótica con venas, iris gris acero, córnea abombada
def ojo_(s,c,R):
    nu,nv=160,120; vs=[];cs=[]; rnd=random.Random(3+s)
    venas=[(rnd.uniform(0,6.28),rnd.uniform(.62,.9),rnd.uniform(1,3)) for _ in range(26)]
    for j in range(nv+1):
        th=math.pi*(j/nv)**1.35
        for i in range(nu):
            a=2*math.pi*i/nu; r=R*(1+.075*max(0,1-(th/.50)**2)**1.2 if th<.5 else 1); vs.append((r*math.sin(th)*math.cos(a),-r*math.cos(th),r*math.sin(th)*math.sin(a)))
            fib=noise.noise(Vector((math.cos(a)*9,math.sin(a)*9,th*3)))*.5+noise.noise(Vector((math.cos(a)*24,math.sin(a)*24,th*5)))*.5
            if th<.19: c_=(.002,.002,.003)
            elif th<.46:
                u=(th-.19)/.27; k=.75+.9*fib; c_=np.array([.27,.36,.41])*k*(1-.25*u); c_=c_*(1-math.exp(-((u)/.22)**2)*.55)+np.array([.20,.13,.05])*math.exp(-((u)/.22)**2)*.55; c_=c_*(1-.88*max(0,(u-.72)/.28)**1.5)
            else:
                k=min(1,(th-.46)/.09); c_=np.array([.74,.70,.64])*k+np.array([.05,.06,.07])*(1-k); v_=0
                for (va,v0,fr_) in venas: d=abs((a-va-.10*math.sin(th*9*fr_)+3.14)%6.283-3.14)*math.sin(th); v_=max(v_,math.exp(-(d/.014)**2)*max(0,min(1,(th-v0)*2.2)))
                c_=c_*(1-.65*v_)+np.array([.45,.05,.04])*.65*v_; k=min(1,max(0,(th-.75)/.7)); c_=c_*(1-.45*k)+np.array([.45,.18,.14])*.45*k
            cs.append((*c_,1))
    fs=[[j*nu+i,j*nu+(i+1)%nu,(j+1)*nu+(i+1)%nu,(j+1)*nu+i] for j in range(nv) for i in range(nu)]
    m=mat('ojo%d'%s,(.5,.5,.5),.32,Coat_Weight=1.,Coat_Roughness=.015,Coat_IOR=1.45,Subsurface_Weight=.15,Subsurface_Scale=.01); vc=m.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name='col'; m.node_tree.links.new(vc.outputs[0],m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
    me=bpy.data.meshes.new('ojo'); me.from_pydata(vs,[],fs); me.update(); me.color_attributes.new('col','FLOAT_COLOR','POINT').data.foreach_set('color',np.array(cs,dtype=np.float32).ravel()); me.materials.append(m); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    o=bpy.data.objects.new('ojo',me); col.objects.link(o); o.location=c; return o
OJO=[ojo_(k,c,r*1.0) for k,(c,r) in enumerate(OJ)]
# ---------- pelo
PELO=[]
def pelo(st,r,m,name,raiz=None,punta=.75):
    k=len(st[0]); st=np.array(st,dtype=np.float32); c=bpy.data.hair_curves.new(name); c.add_curves([k]*len(st)); c.position_data.foreach_set('vector',st.ravel())
    rr=np.random.uniform(.7,1.25,(len(st),1))*r*(1-punta*(np.arange(k)/(k-1))**2); (c.attributes.get('radius') or c.attributes.new('radius','FLOAT','POINT')).data.foreach_set('value',rr.astype(np.float32).ravel()); c.materials.append(m)
    o=bpy.data.objects.new(name,c); col.objects.link(o); id_=[kd.find(p[0])[1] for p in st]; PELO.append((o,st,DB[id_][:,None,:],DP[id_][:,None,:])); return o
def mpelo(n,cs,rug_=.32):
    m=bpy.data.materials.new(n); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); h=t.nodes.new('ShaderNodeBsdfHairPrincipled'); h.parametrization='COLOR'; h.inputs['Roughness'].default_value=rug_; h.inputs['Radial Roughness'].default_value=.55; h.inputs['Random Roughness'].default_value=.4
    i=t.nodes.new('ShaderNodeHairInfo'); r=t.nodes.new('ShaderNodeValToRGB'); e=r.color_ramp.elements
    while len(e)<len(cs): e.new(.5)
    for q,(p,c) in zip(e,cs): q.position=p; q.color=(*c,1)
    r.color_ramp.interpolation='LINEAR'; t.links.new(i.outputs['Random'],r.inputs[0]); t.links.new(r.outputs[0],h.inputs['Color']); o=t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(h.outputs[0],o.inputs[0]); return m
mb_=mpelo('mbig',[(0,(.030,.026,.024)),(.35,(.11,.10,.095)),(.70,(.20,.19,.18)),(1,(.55,.53,.50))]); mc_=mpelo('mcej',[(0,(.020,.017,.015)),(.55,(.07,.062,.056)),(1,(.45,.43,.40))]); mg_=mpelo('mpat',[(0,(.05,.046,.043)),(.5,(.20,.19,.18)),(1,(.5,.48,.46))])
_env={}
def env(px,py):
    k=(round(px/.01),round(py/.01))
    if k not in _env:
        c=[cara(k[0]*.01,k[1]*.01+e)[0] for e in (-.05,-.035,-.02,0,.02,.035,.05)]; c=[q for q in c if q and q<1.62]; _env[k]=sum(sorted(c)[-3:])/3 if len(c)>2 else None
    return _env[k]
def sigue(o,d,L_,n,alza,ondas=.0,grav=0,piel=None):
    """mechón que nace en la piel y la recorre por fuera: nunca la atraviesa"""
    p=Vector(o); q=[p.copy()]; ph=random.uniform(0,6.3); d=Vector(d).normalized()
    for i in range(1,n):
        u=i/(n-1); d=(d+Vector((ondas*math.sin(ph+u*5),0,-grav/n+ondas*.4*math.cos(ph*2+u*4)))).normalized(); p=p+d*(L_/(n-1)); s=(piel or (lambda a,b:cara(a,b)[0]))(p.x,p.z)
        if s is not None and s>0: p.y=-(max(s,0)+alza*math.sin(min(1,u*2.2)*math.pi/2)*(1-.25*u)+.004)
        q.append(p.copy())
    return q
# bigote: raíces solo en el labio superior, entre la base de la nariz y la boca
yb=[yy for yy,zz in frente if 7.35<yy<7.62]; zz_={round(a,2):b_ for a,b_ in frente}
nb=min([yy for yy,zz in frente if 7.36<yy<7.62 and zz>1.62] or [7.44]); lb=nb-.155
if A.get('mide'): print('base nariz',nb)
ST=[]
while len(ST)<int(A.get('nb',19000)):
    px=random.uniform(-.315,.315); a_=abs(px); alto=nb-.012-.55*max(0,a_-.13)**1.2; bajo=lb+.045-.50*a_**1.6
    if a_<.006 and random.random()<.6: continue
    py=random.uniform(bajo,alto); zz,nr,_=cara(px,py)
    if zz is None or zz>zz_.get(round(lb+.10,2),1.52)+.09: continue
    s=1 if px>0 else -1; k=a_/.315; lar=(.100+.085*k**1.5)*random.uniform(.75,1.12)*(1 if random.random()<.93 else 1.2); lar=min(lar,.10+(py-bajo)*.75+.07*k**1.4)
    mech=noise.noise(Vector((px*26,py*7,1.7))); d=(s*(.22+1.05*k**.8)+.30*mech+random.gauss(0,.10),0,-1-.2*k); gros=(.022+.060*(1-k**2))*random.random()**.6
    ST.append(sigue((px,-zz,py),d,lar,9,gros+.012*max(0,mech),.05,.5*k,env))
pelo(ST,.0021,mb_,'bigote')
# cejas: espesas, caídas hacia el centro y despeinadas
sb={'gloria':.0,'serio':0,'furia':-.02}[MOOD]; ST=[]
for s in (-1,1):
    n=0
    while n<1000:
        u=random.random()**.9; px=s*(.085+.41*u); py=8.058+sb+.165*u-.13*max(0,u-.62)**1.3*2+random.gauss(0,.017*(1-.45*u)); n+=1
        if s<0 and abs(px+.345)<.020: continue
        zz=cara(px,py)[0]
        if zz is None: continue
        d=(s*(.35+1.0*min(1,u*1.8)),0,(1.0-1.45*min(1,u*1.25))+random.gauss(0,.28)); ST.append(sigue((px,-zz,py),d,random.uniform(.06,.115)*(1.35 if random.random()<.08 else 1),7,random.uniform(.006,.026),.06))
pelo(ST,.0021,mc_,'cejas')
# pestañas en el borde real del párpado
ST=[]
for k,(c,R) in enumerate(OJ):
    for px in np.linspace(c[0]-.12,c[0]+.12,90):
        prev=False
        for py in np.arange(8.08,7.86,-.004):
            zz=cara(px,py)[0]; q=R*R-(px-c[0])**2-(py-c[2])**2; e=-c[1]+math.sqrt(q) if q>0 else -9; dentro=zz is None or zz<e-.002
            if dentro and not prev: zz=cara(px,py+.006)[0]; ST.append([Vector((px+(px-c[0])*.5*u*.12/.12*.3,-(zz-.003+.045*u),py+.004+.004*u-.012*math.sin(u*3)+.012*u*u)) for u in np.linspace(0,1,6)]) if zz else None; prev=True
            if prev and not dentro: break
if ST: pelo(ST,.0016,mc_,'pest')
# barba de dos días y pelo rapado
ce=np.empty(len(hm.polygons)*3); hm.polygons.foreach_get('center',ce); ce=ce.reshape(-1,3); no=np.empty(ce.size); hm.polygons.foreach_get('normal',no); no=no.reshape(-1,3); are=np.empty(len(ce)); hm.polygons.foreach_get('area',are)
PV=np.array([p.vertices[0] for p in hm.polygons])
def siembra(n,w): w=np.clip(w,0,None)*are; return np.random.choice(len(ce),n,p=w/w.sum())
bw=barba[PV]*(1-np.exp(-((ce[:,0]/.27)**4+((ce[:,2]-7.265)/.045)**2)))*(1-cic[PV]); ST=[]
for i in siembra(int(A.get('bar',11000)),bw):
    o=Vector(ce[i])+Vector(np.random.normal(0,.004,3)); d=(Vector(no[i])*.75+Vector((0,0,-1))+Vector(np.random.normal(0,.25,3))).normalized(); l=random.uniform(.010,.026); ST.append([o-Vector(no[i])*.004+d*l*u for u in np.linspace(0,1,3)])
pelo(ST,.0014,mg_,'barba',punta=.4)
cx_,cy_,cz_=abs(ce[:,0]),ce[:,2],-ce[:,1]; w=((cx_>.52)&(cy_>7.78)&(cy_<8.75)&(cz_>.52)&(cz_<.98)&(cx_<.80)).astype(float)*np.clip((cx_-.56)*12,0,1)+((cz_<.18)&(cy_>7.25)&(cy_<8.7)&(cx_<.84)).astype(float); ST=[]
for i in siembra(16000,w):
    o=Vector(ce[i])+Vector(np.random.normal(0,.005,3)); d=(Vector(no[i])*.55+Vector((0,.45,-1))+Vector(np.random.normal(0,.2,3))).normalized(); l=random.uniform(.035,.075); ST.append([o+d*l*u-Vector(no[i])*.012*u*u for u in np.linspace(0,1,5)])
pelo(ST,.0018,mg_,'patillas')
