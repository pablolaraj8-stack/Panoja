# --- rasgos: mandíbula ancha, nariz rota y grande, pómulos altos, labios finos, ceño hundido
for n,w in [('head/head-rectangular',.45),('head/head-square',.35),('head/head-age-incr',.55),('head/head-fat-decr',.15),('chin/chin-width-incr',.6),('chin/chin-prominent-incr',.45),('chin/chin-cleft-incr',.5),('chin/chin-bones-incr',.6),
 ('nose/nose-hump-incr',.7),('nose/nose-width1-incr',.35),('nose/nose-width2-incr',.4),('nose/nose-width3-incr',.35),('nose/nose-point-down',.08),('nose/nose-flaring-incr',.4),
 ('cheek/l-cheek-bones-incr',.7),('cheek/r-cheek-bones-incr',.7),('cheek/l-cheek-inner-decr',.55),('cheek/r-cheek-inner-decr',.55),('ears/l-ear-scale-incr',.25),('ears/r-ear-scale-incr',.25),
 ('mouth/mouth-laugh-lines-in',.8),('mouth/mouth-upperlip-volume-decr',.6),('mouth/mouth-lowerlip-volume-decr',.4),('mouth/mouth-scale-horiz-incr',.35),('mouth/mouth-angles-down',.45),('neck/neck-double-incr',.15),
 ('eyebrows/eyebrows-trans-forward',.9),('eyebrows/eyebrows-trans-down',.45),('eyebrows/eyebrows-angle-down',1.1),
 ('eyes/l-eye-bag-incr',.6),('eyes/r-eye-bag-incr',.6),('eyes/l-eye-eyefold-down',.35),('eyes/r-eye-eyefold-down',.35),('eyes/l-eye-trans-in',.12),('eyes/r-eye-trans-in',.12)]: T(n,w)
E_={'gloria':[('mouth-corner-puller',1.35,1),('mouth-corner-puller',.65,-1),('mouth-retraction',.35,1),('mouth-compression',.35,0),('eyebrows-left-down',.75,0),('eyebrows-right-down',.45,0),('eyebrows-right-extern-up',.6,0),('eye-left-slit',.2,0),('eye-right-slit',.1,0),('nose-left-elevation',.35,0)],
 'serio':[('mouth-depression',.3,0),('mouth-compression',.55,0),('eyebrows-left-down',.95,0),('eyebrows-right-down',.85,0),('eye-left-slit',.08,0),('eye-right-slit',.08,0),('nose-left-elevation',.35,0),('nose-compression',.3,0)],
 'furia':[('mouth-depression-retraction',.45,0),('mouth-upward-retraction',.55,1),('mouth-upward-retraction',.3,-1),('eyebrows-left-down',1.15,0),('eyebrows-right-down',1.15,0),('nose-left-elevation',.9,0),('nose-right-elevation',.65,0),('neck-platysma',.8,0),('nose-compression',.6,0),('eye-left-opened-up',.35,0),('eye-right-opened-up',.35,0)]}[MOOD]
for n,w,l in E_: T(U+n,w,l)
dBOCA=dT(U+'mouth-open'); dPARP=dT(U+'eye-left-closure')+dT(U+'eye-right-closure')
# malla densa: la subdivisión es lineal, así que basta con subdividir reposo, boca abierta y parpadeo
NIV=int(A.get('niv',3)); cond=lambda v:v[1]>5.9 and abs(v[0])<2.2
def densa(X):
    vs,fs=sel(['body'],cond,X); o=obj('tmp',vs,fs,None,sub=NIV); o.modifiers['s'].use_limit_surface=False; dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o)
    a=np.empty(len(me.vertices)*3); me.vertices.foreach_get('co',a); return me,a.reshape(-1,3)
hm,H0=densa(V); _,H1=densa(V+dBOCA); _,H2=densa(V+dPARP); DB=H1-H0; DP=H2-H0
nn=np.empty(len(H0)*3); hm.vertices.foreach_get('normal',nn); HN=nn.reshape(-1,3)
x,y,z=H0[:,0],H0[:,2],-H0[:,1]; ax=abs(x)
# puntos de referencia medidos en la malla
def vid(cx,cy): f=z>1.0; d=(x-cx)**2+(y-cy)**2+(~f)*9; return d.argmin()
eL=np.array(sel(['helper-l-eye'],lambda v:True)[0]); eR=np.array(sel(['helper-r-eye'],lambda v:True)[0])
def esf(e): lo,hi=e.min(0),e.max(0); c=(lo+hi)/2; return c,(hi-lo)[0]/2
OJ=[esf(eL),esf(eR)]
frente=[(yy,z[(ax<.02)&(abs(y-yy)<.012)&(z>.8)].max()) for yy in np.arange(6.8,8.3,.02) if ((ax<.02)&(abs(y-yy)<.012)&(z>.8)).any()]
if A.get('mide'):
    print('OJOS',[(c.round(3),round(r,3)) for c,r in OJ],len(H0)); print('PERFIL',[(round(a,2),round(b,2)) for a,b in frente])
fn=lambda s,k=1.:np.array([noise.noise(Vector((a*s,b*s*k,c*s))) for a,b,c in zip(x,y,z)])
exec(open(os.path.join(os.path.dirname(os.path.abspath(sys.argv[0])),'detalle.py')).read())
