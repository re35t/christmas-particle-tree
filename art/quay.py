# Run from project root with blender -b -P art/quay.py
import bpy as b
from math import pi, sin, cos
from mathutils import Vector
import os
b.ops.wm.read_factory_settings(use_empty=True)
scene=b.context.scene
def material(name,color,metal=0,rough=.38,emission=0):
    m=b.data.materials.new(name)
    m.use_nodes=True
    shader=m.node_tree.nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value=(*color,1)
    shader.inputs['Metallic'].default_value=metal
    shader.inputs['Roughness'].default_value=rough
    if emission:
        shader.inputs['Emission Color'].default_value=(*color,1)
        shader.inputs['Emission Strength'].default_value=emission
    return m
iron=material('Blued cast iron',(.043,.052,.078),.52)
brass=material('Aged brass',(.36,.157,.043),.65)
snow=material('Frost',(.61,.67,.84),0,.86)
light=material('Honey glass',(1,.41,.09),emission=5)
def lathe(mat,profile,n=32,x=0,y=0):
    vs=[(x+r*cos(2*pi*i/n),y+r*sin(2*pi*i/n),z) for z,r in profile for i in range(n)]
    fs=[]
    for j in range(len(profile)-1):
        for i in range(n):
            a=j*n+i
            c=j*n+(i+1)%n
            fs.append((a,c,c+n,a+n))
    mesh=b.data.meshes.new(mat.name)
    mesh.from_pydata(vs,[],fs)
    mesh.materials.append(mat)
    obj=b.data.objects.new(mat.name,mesh)
    scene.collection.objects.link(obj)
    if n>=16:
        for p in mesh.polygons: p.use_smooth=True
lathe(iron,[(0,.19),(.1,.19),(.12,.16),(.16,.165),(.195,.135),(.63,.115),(.66,.125),(.7,.115),(.79,.074),(.83,.074),(.86,.059),(2.18,.042),(2.23,.07),(2.28,.07),(2.32,.04),(2.38,.09),(2.43,.17),(2.45,.19),(2.48,.19),(2.49,0)])
for z,r in [(.69,.126),(.83,.08),(2.25,.076),(2.46,.2)]:
    lathe(brass,[(z-.012,r-.01),(z,r),(z+.016,r),(z+.02,r-.01)])
for i in range(12):
    a=i*pi/6
    lathe(iron,[(.21,.009),(.55,.009),(.61,0)],8,.115*cos(a),.115*sin(a))
lathe(light,[(2.48,.15),(2.95,.228)],6)
for i in range(6):
    a=i*pi/3
    for sign in [1]:
        b.ops.mesh.primitive_cylinder_add(vertices=10,radius=.016,depth=.49,location=(.196*cos(a),.196*sin(a),2.715))
        rod=b.context.object
        rod.rotation_euler=Vector((.08*cos(a),.08*sin(a),.47)).to_track_quat('Z','Y').to_euler()
        rod.data.materials.append(iron)
lathe(iron,[(2.94,0),(2.94,.26),(2.98,.28),(3,.29),(3.03,.26),(3.14,.08),(3.19,.06)],6)
lathe(snow,[(3.012,.284),(3.04,.28),(3.17,.072)],6)
lathe(brass,[(3.15,.052),(3.19,.045),(3.23,.067),(3.27,.046),(3.32,.025),(3.39,0)])
for side in [-1,1]:
    for j in range(3):
        x=side*(.35+j*.85)
        lathe(iron,[(0,.068),(.08,.068),(.12,.04),(.91,.04),(.94,.057),(.98,.04),(1,.064),(1.06,.064),(1.11,0)],16,x)
        lathe(snow,[(1.055,.068),(1.095,.04),(1.112,0)],16,x)
        if j==2: continue
        for k in range(23):
            t=k/22
            b.ops.mesh.primitive_torus_add(major_segments=12,minor_segments=5,major_radius=.026,minor_radius=.006,location=(x+side*.85*t,0,.91-.76*t*(1-t)),rotation=(pi/2 if k%2 else .2,side*(.76-1.52*t),0))
            b.context.object.data.materials.append(iron)
b.ops.object.select_all(action='SELECT')
b.context.view_layer.objects.active=next(iter(scene.objects))
b.ops.object.join()
b.ops.object.origin_set(type='ORIGIN_CURSOR')
b.context.object.name='Quay'
b.ops.export_scene.gltf(filepath=os.path.abspath('public/quay.glb'))
b.ops.wm.save_as_mainfile(filepath=os.path.abspath('art/Quay.blend'),compress=True)
