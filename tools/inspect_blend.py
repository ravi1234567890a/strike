import bpy, sys
path = sys.argv[sys.argv.index('--')+1]
bpy.ops.wm.open_mainfile(filepath=path)
print("SCENE", bpy.context.scene.name, "objects", len(bpy.data.objects))
tot=0
for o in bpy.data.objects:
    if o.type=='MESH':
        n=len(o.data.polygons); tot+=n
        bb=[tuple(round(v,3) for v in c) for c in (o.dimensions,)]
        print(" MESH", o.name, "polys", n, "dim", bb[0], "mats", [m.name if m else None for m in o.data.materials], "mods", [m.type for m in o.modifiers], "parent", o.parent.name if o.parent else None)
    else:
        print(" ", o.type, o.name)
print("TOTAL polys", tot)
for m in bpy.data.materials:
    imgs=[]
    if m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type=='TEX_IMAGE' and n.image: imgs.append((n.image.name, n.image.size[0], n.image.size[1], n.image.source, n.image.filepath))
    print(" MAT", m.name, imgs)
print("ANIMS", [a.name for a in bpy.data.actions])
