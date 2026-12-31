import os,sys; AQ=os.path.dirname(os.path.abspath(sys.argv[0]))
for f_ in ('base','cabeza','cuerpo'): exec(open(f'{AQ}/{f_}.py').read())
CUARTO=A.get('cuarto'); PU=None; MICG=set()
def luz(p,t,e,sz,c):
    l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=sz; l.color=c; o=bpy.data.objects.new('l',l); o.location=p; o.rotation_euler=(t-p).to_track_quat('-Z','Y').to_euler(); col.objects.link(o)
if not CUARTO:
    dark=mat('dark',(.03,.03,.035),.35,1); mesh_=mat('malla',(.10,.10,.115),.4,1); bump(mesh_,'voro',26,.5,.012)
    for x_,z_,y_,gg in ((-1.25,3.0,5.34,.16),(-.62,3.3,5.39,.05),(.62,3.3,5.41,-.05),(1.25,2.95,5.34,-.2)):
        c=P(x_,y_,z_); d=Vector((-gg,.55,1)).normalized(); q=d.to_track_quat('Z','Y'); vs=[];fs=[];k=32;R=[(0,.36),(.1,.35),(.16,.30),(.18,.22),(.18,.02)]
        for r_,h in R:
            for i in range(k): a=2*math.pi*i/k; vs.append(c+q@Vector((r_*math.cos(a),r_*math.sin(a),h)))
        for j in range(len(R)-1):
            for i in range(k): b=(i+1)%k; fs.append([j*k+i,(j+1)*k+i,(j+1)*k+b,j*k+b])
        obj('mic',vs,fs,mesh_); curva([[c,c+q@Vector((0,0,.03))]],.195,gold); curva([[c,c-d*.55]],.145,dark); curva([[c-d*.5,c-d*.9+Vector((0,.1,-.3)),c-d*1+Vector((0,.2,-3))]],.05,dark)
    MICG=set(col.objects)-ANTES
    n=400; vs=[P(-13+26*i/n,yy,-5.2+.32*math.sin((-13+26*i/n)*4.6)+.14*math.sin((-13+26*i/n)*9.7+1)) for yy in (-2,16) for i in range(n+1)]
    telon=mat('telon',(.055,.002,.004),.85,Sheen_Weight=.12); obj('telon',vs,[[i,i+1,i+n+2,i+n+1] for i in range(n)],telon)
    for s in (-1,1):
        vs=[];k=24
        for j in range(31):
            for i in range(k+1): u=i/k; vs.append(P(s*3.95+(u-.5)*2.5,14-j*.33+(.0 if j<30 else -.9*(1-abs(2*u-1))),-3.6+.10*math.sin(u*9+j*.05)))
        obj('est',vs,[[j*(k+1)+i,j*(k+1)+i+1,(j+1)*(k+1)+i+1,(j+1)*(k+1)+i] for j in range(30) for i in range(k)],satin)
        for e in (-1.17,1.17): curva([[P(s*3.95+e,14,-3.45),P(s*3.95+e,3.2,-3.45)]],.045,goldt)
        c=P(s*3.95,7.5,-3.35); disco(c,Vector((0,-1,0)),.48,goldt,.12); curva([[c+Vector((.89*math.cos(a)-.085*math.sin(a),-.2-.45*math.sin(a),.32*math.cos(a)+.235*math.sin(a))) for a in np.linspace(0,2*math.pi,70)]],.07,goldt,cyc=True)
    madera=mat('madera',(.07,.017,.008),.22,Coat_Weight=.8,Coat_Roughness=.08); bump(madera,'noise',5,.15,.02,6,stretch=(.3,6,6))
    bpy.ops.mesh.primitive_cube_add(size=1,location=P(0,4.95,3.5)); at=bpy.context.object; at.scale=(12,2.0,.9); at.data.materials.append(madera); bv=at.modifiers.new('b','BEVEL'); bv.width=.06; bv.segments=4
    curva([[P(-6,5.36,4.51),P(6,5.36,4.51)]],.035,gold)
    guante=mat('guante',(.045,.040,.038),.42,Coat_Weight=.25,Coat_Roughness=.35); bump(guante,'noise',9,.35,.03,4); bump(guante,'voro',70,.3,.006)
    PU=bpy.data.objects.new('puno',None); col.objects.link(PU)
    mb=bpy.data.metaballs.new('m'); mb.resolution=.045; mb.render_resolution=.03; mb.threshold=.35; mo=bpy.data.objects.new('m',mb); col.objects.link(mo); mb.materials.append(guante); mo.parent=PU
    def capm(a,b,rad):
        a=Vector(a);b=Vector(b); L_=max(1,int((b-a).length/(rad*.45)))
        for i in range(L_+1): e=mb.elements.new(); e.type='BALL'; e.co=a.lerp(b,i/L_); e.radius=rad*1.45; e.stiffness=2.2
    for i in range(4):
        zz=.76-.215*i; k=[0,.03,.01,-.05][i]; capm((-.26,-.40-k,zz),(.20,-.42-k,zz-.02),.115); capm((-.30,-.36-k,zz),(-.34,.10,zz),.12); capm((.22,-.38-k,zz-.02),(.18,-.12,zz-.02),.10)
    for x_ in (-.18,.0,.12):
        for zz in (.22,.44,.66): capm((x_,-.1,zz),(x_,.22,zz),.17)
    capm((.10,.10,.86),(.16,-.30,.92),.12); capm((.16,-.30,.92),(-.08,-.50,.80),.105)
    def tubo(pts,rs,m):
        vs=[];fs=[];k=40
        for (p,rr) in zip(pts,rs):
            d=(Vector(pts[-1])-Vector(pts[0])).normalized(); a=d.cross(Vector((1,0,0))).normalized(); b=d.cross(a)
            for i in range(k): t=2*math.pi*i/k; vs.append(Vector(p)+(a*math.cos(t)+b*math.sin(t))*rr*(1+.02*math.sin(3*t+rr*40)))
        for j in range(len(pts)-1):
            for i in range(k): q=(i+1)%k; fs.append([j*k+i,j*k+q,(j+1)*k+q,(j+1)*k+i])
        o=obj('manga',vs,fs,m,sub=1); o.parent=PU
    d0=Vector((.0,.12,.44)); dd=Vector((-.42,1.0,-.62)).normalized()
    tubo([d0+dd*t for t in (.1,.3,.42,.5)],[.30,.33,.37,.36],guante); tubo([d0+dd*t for t in (.44,.46,.9,.92,.93,1.8,3.4)],[.36,.42,.45,.45,.43,.50,.62],ivory); tubo([d0+dd*t for t in (.50,.52,.84,.86)],[.43,.455,.47,.45],redc)
# --- articulación
HE=bpy.data.objects.new('HE',None); HE.location=P(0,6.75,.35); BE=bpy.data.objects.new('BE',None); BE.location=P(0,3,0); ME=bpy.data.objects.new('ME',None)
for e in (HE,BE,ME): col.objects.link(e)
bpy.context.view_layer.update()
for G_,e in ((HEADG,HE),(BODYG,BE),(MICG,ME)):
    for o in G_:
        if o.parent is None: o.parent=e; o.matrix_parent_inverse=e.matrix_world.inverted()
piv=HE.location.copy(); tw=np.clip((HX[:,2]-6.35)/.75,0,1); tw=(tw*tw*(3-2*tw))[:,None]; pv_=np.array(piv)
def pose(yaw,pitch,roll,resp,op,par=0,mira=(0,0)):
    HE.rotation_euler=Euler((math.radians(pitch),math.radians(roll),math.radians(yaw))); u=Vector((0,0,.035*resp)); HE.location=piv+u; R=HE.rotation_euler.to_matrix(); Rn=np.array(R)
    BE.scale=(1+.006*resp,1+.012*resp,1+.009*resp)
    X=HX+DB*op+DP*par; Y=(X-pv_)@Rn.T+pv_; hm.vertices.foreach_set('co',(X*(1-tw)+Y*tw+np.array(u)).ravel()); hm.update()
    for o,b,d in MO.values(): o.data.vertices.foreach_set('co',(b+d*op).ravel()); o.data.update()
    for o,st,d,e in PELO: o.data.position_data.foreach_set('vector',(st+d*op+e*par).astype(np.float32).ravel()); o.data.update_tag()
    bpy.context.view_layer.update()
    for o in OJO:
        w_=piv+R@(o.location-piv); des=(cam.location-w_).to_track_quat('-Y','Z').to_matrix()@Euler((math.radians(4+mira[1]),0,math.radians(mira[0]))).to_matrix(); o.rotation_euler=(R.inverted()@des).to_euler()
# --- luz y cámara
C_=P(0,7.6,.9); f={'gloria':1.05,'serio':.9,'furia':1.}[MOOD]
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(.05,.03,.03,1)
cd=bpy.data.cameras.new('c'); cam=bpy.data.objects.new('c',cd); col.objects.link(cam); sc.camera=cam
if CUARTO:
    luz(P(-2.6,10.6,6.2),P(0,7.7,1.2),520,.45,(1,.84,.60)); luz(P(1.6,6.0,6.8),P(0,7.8,1.3),26,.5,(1,.80,.58)); luz(P(4.5,9.5,-2.5),C_,110,1,(.5,.65,1)); luz(P(-4,8,-3),C_,45,1,(.5,.65,1)); luz(P(.4,7.0,9),P(0,7.9,1.3),9,.3,(1,.95,.85)); bg.inputs[1].default_value=.05
    cam.location=P(0,7.15,14); tgt=P(0,7.86,.8); cd.lens=165; fs_=1.4
else:
    luz(P(-5.2,9.6,8.5),C_,680*f,1.1,(1,.89,.74)); luz(P(7,7.5,6.5),C_,45*f,5,(1,.72,.60)); luz(P(5.5,11,-3.6),C_,1100,1.6,(1,.80,.58)); luz(P(-5.5,10,-3.6),C_,650,1.6,(1,.45,.34)); luz(P(.5,5.9,9),P(0,7.8,1),40,1.,(1,.85,.7)); luz(P(0,13,2),P(0,7,-5),420,5,(1,.55,.4)); bg.inputs[1].default_value=.3
    cam.location=P(-.9,6.9,17); tgt=P(0,7.28 if MOOD=='furia' else 7.66,.5); cd.lens=75 if MOOD=='furia' else 104; fs_=.55
cam.rotation_euler=(tgt-cam.location).to_track_quat('-Z','Y').to_euler(); cd.dof.use_dof=True; cd.dof.focus_distance=(P(0,7.9,1.4)-cam.location).length; cd.dof.aperture_fstop=fs_
if PU:
    def puno(x,y,z,gr): PU.location=P(x,y,z); PU.rotation_euler=(math.radians(gr),0,0)
    puno(-2.15,1,3.0,0)
sc.render.engine='CYCLES'; cy=sc.cycles; cy.samples=S; cy.use_denoising=True; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.03; cy.max_bounces=5; cy.diffuse_bounces=2; cy.glossy_bounces=2; cy.transmission_bounces=4; cy.caustics_reflective=False; cy.caustics_refractive=False
sc.render.resolution_x=W; sc.render.resolution_y=H; sc.render.use_persistent_data=True; sc.render.image_settings.file_format='PNG'; sc.render.filepath=OUT
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=float(A.get('exp',-.1))
def rend(): bpy.ops.render.render(write_still=True)
mode=A.get('anim')
if CUARTO: pose(3,4,-2,0,float(A.get('op',0))); rend()
elif not mode: pose(3,2,0,0,float(A.get('op',0))); rend()
else:
    N=int(A['n']); fr_=[int(q) for q in A['f'].split(',')] if 'f' in A else range(N); cl=cam.location.copy(); sn=math.sin
    HA=[0,.35,.75,.5,.15,.55,.9,.6,.2,0,.1,.6,.85,.4,.1,.5,.7,.25,0,0,.45,.95,.7,.3,.6,.35,.05,.4,.25,.05]; amp={'gloria':.42,'serio':.38,'furia':.70}[MOOD]
    for i in fr_:
        fn_=f"{OUT}{i:03d}.png"
        if os.path.exists(fn_): continue
        q=2*math.pi*i/N; yaw,pit,rol,res,op,par,mi=5*sn(q),2+1.3*sn(2*q+.6),1.2*sn(q+.8),sn(2*q),0,0,(0,0); dy=cs=0
        if mode=='quieto': par=1 if i==13 else 0
        if mode=='habla': op=HA[i%30]*amp; yaw=5*sn(q)+1.2*sn(3*q); pit=2+2.2*sn(3*q)+1.5*HA[i%30]; rol=1.5*sn(2*q); par={18:1,19:.35}.get(i,0)
        if mode=='golpe':
            op=HA[i%30]*.72; yaw=4*sn(q); pit=2+2*sn(2*q)
            Y={0:3.2,1:3.4,2:4.2,3:5.4,4:6.3,5:6.75,6:6.8,7:6.3,8:5.36,9:5.36,10:5.5,11:5.9,12:6.45,13:6.8,14:6.6,15:5.36,16:5.36,17:5.36,18:5.36,19:5.36,20:5.36,21:5.4,22:5.4,23:5.2,24:4.7,25:4.0,26:3.5,27:3.2,28:3.2,29:3.2}[i]
            puno(-2.2,Y,3.05,max(-16,(5.36-Y)*11) if Y>5.36 else 0)
            for h in (8,15):
                if 0<=i-h<5: k=[1,-.6,.35,-.2,.1][i-h]; pit+=8*max(k,0)+2; dy=.09*k; cs=.055*k
            if i in (5,6,13,14): pit-=5
        cam.location=cl+Vector((cs*.4,0,cs)); pose(yaw,pit,rol,res,op,par,mi); ME.location=(0,0,dy); ME.rotation_euler=(dy*.25,0,0); sc.render.filepath=fn_; rend()
