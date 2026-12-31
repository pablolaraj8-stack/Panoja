import bpy, numpy as np, math, random, sys, os
from mathutils import Vector, noise, Euler, Matrix
from mathutils.bvhtree import BVHTree
A=dict(a.split('=') for a in sys.argv[1:]); MOOD=A.get('mood','serio'); W=int(A.get('w',600)); H=int(A.get('h',600)); S=int(A.get('s',32)); OUT=A.get('out','/tmp/r4/o.png')
random.seed(4); np.random.seed(4)
D=os.environ.get('MH','/tmp/mh/makehuman/makehuman/data/')
V=[];F={};g_=None
for l in open(D+'3dobjs/base.obj'):
    if l[0:2]=='v ': V.append([float(x) for x in l.split()[1:4]])
    elif l[0:2]=='g ': g_=l.split()[1]; F.setdefault(g_,[])
    elif l[0:2]=='f ': F[g_].append([int(x.split('/')[0])-1 for x in l.split()[1:]])
V=np.array(V); BX=V[:,0].copy()
def dT(n,lado=0):
    d=np.zeros_like(V)
    for l in open(D+'targets/'+n+'.target'):
        if l[0]=='#' or not l.strip(): continue
        a=l.split(); d[int(a[0])]=[float(x) for x in a[1:4]]
    if lado: d*=(1/(1+np.exp(-lado*BX*14)))[:,None]
    return d
def T(n,w,lado=0): V[:]+=w*dT(n,lado)
T('macrodetails/caucasian-male-old',.62); T('macrodetails/caucasian-male-young',.38)
T('macrodetails/universal-male-old-averagemuscle-averageweight',.62); T('macrodetails/universal-male-young-maxmuscle-averageweight',.38)
U='expression/units/caucasian/'
P=lambda x,y,z:Vector((x,-z,y))
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; col=sc.collection
def obj(n,vs,fs,m=None,smooth=True,sub=0):
    me=bpy.data.meshes.new(n); me.from_pydata([tuple(v) for v in vs],[],fs); me.validate(); me.update()
    for p in me.polygons: p.use_smooth=smooth
    o=bpy.data.objects.new(n,me); col.objects.link(o)
    if m: me.materials.append(m)
    if sub: k=o.modifiers.new('s','SUBSURF'); k.levels=sub; k.render_levels=sub
    return o
def sel(names,cond,X=None):
    X=V if X is None else X; idx={};vs=[];fs=[]
    for n in names:
        for f in F[n]:
            if all(cond(V[i]) for i in f):
                for i in f:
                    if i not in idx: idx[i]=len(vs); vs.append(P(*X[i]))
                fs.append([idx[i] for i in f])
    return vs,fs
def mat(n,c,r=.5,met=0,**k):
    m=bpy.data.materials.new(n); m.use_nodes=True; b=m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value=(*c,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=met
    for a,v in k.items(): b.inputs[a.replace('_',' ')].default_value=v
    return m
def bump(m,kind,scale,st,dist=.01,det=6,coord='Object',stretch=None):
    t=m.node_tree; N=t.nodes; b=N['Principled BSDF']; tc=N.new('ShaderNodeTexCoord'); x=N.new({'noise':'ShaderNodeTexNoise','voro':'ShaderNodeTexVoronoi'}[kind]); x.inputs['Scale'].default_value=scale
    if kind=='noise': x.inputs['Detail'].default_value=det
    mp=N.new('ShaderNodeMapping')
    if coord=='REPOSO': at=N.new('ShaderNodeAttribute'); at.attribute_name='reposo'; t.links.new(at.outputs['Vector'],mp.inputs[0])
    else: t.links.new(tc.outputs[coord],mp.inputs[0])
    t.links.new(mp.outputs[0],x.inputs['Vector'])
    if stretch: mp.inputs['Scale'].default_value=stretch
    bu=N.new('ShaderNodeBump'); bu.inputs['Strength'].default_value=st; bu.inputs['Distance'].default_value=dist; t.links.new(x.outputs[0],bu.inputs['Height'])
    prev=b.inputs['Normal'].links
    if prev: t.links.new(prev[0].from_socket,bu.inputs['Normal'])
    t.links.new(bu.outputs[0],b.inputs['Normal']); return x
