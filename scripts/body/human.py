import bpy, sys, importlib, os, math
out = sys.argv[sys.argv.index('--') + 1]
bpy.ops.preferences.addon_enable(module='bl_ext.user_default.mpfb')
M = 'bl_ext.user_default.mpfb'
HS = importlib.import_module(M + '.services.humanservice').HumanService
TS = importlib.import_module(M + '.services.targetservice').TargetService
LS = importlib.import_module(M + '.services.locationservice').LocationService
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
macro = dict(gender=1.0, age=0.5, muscle=1.0, weight=0.42, proportions=0.9, height=0.55, cupsize=0.5, firmness=0.5, race=dict(asian=.4, caucasian=.4, african=.2))
h = HS.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
T = LS.get_mpfb_data('targets')
def tgt(rel, w): TS.load_target(h, os.path.join(T, rel + '.target.gz'), weight=w, name=os.path.basename(rel))
for rel, w in [('torso/torso-muscle-pectoral-incr', .55), ('torso/torso-muscle-dorsi-incr', .5), ('torso/torso-vshape-incr', .35), ('stomach/stomach-tone-incr', .9), ('buttocks/buttocks-volume-incr', .25)]: tgt(rel, w)
for s in 'lr':
    for rel, w in [('upperarm-muscle-incr', .5), ('upperarm-shoulder-muscle-incr', .55), ('lowerarm-muscle-incr', .4)]: tgt(f'arms/{s}-{rel}', w)
    for rel, w in [('upperleg-muscle-incr', .5), ('lowerleg-muscle-incr', .5)]: tgt(f'legs/{s}-{rel}', w)
rig = HS.add_builtin_rig(h, 'game_engine')
TS.bake_targets(h)
print('VERTS', len(h.data.vertices), 'GROUPS', [g.name for g in h.vertex_groups if not g.name.startswith(('joint', 'helper'))][:140])
print('RIG', {b.name:[round(v, 3) for v in (*b.head_local, *b.tail_local)] for b in rig.data.bones if not any(k in b.name for k in ('index', 'middle', 'ring', 'pinky', 'thumb'))})
# keep only the body surface
import bmesh
body = h.vertex_groups['body'].index if 'body' in h.vertex_groups else None
print('BODY', body)
if body is not None:
    bm = bmesh.new(); bm.from_mesh(h.data); d = bm.verts.layers.deform.active
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if body not in v[d]], context='VERTS'); bm.to_mesh(h.data); bm.free()
for m in list(h.modifiers):
    if m.type != 'ARMATURE': h.modifiers.remove(m)
for p in h.data.polygons: p.use_smooth = True
print('BODYVERTS', len(h.data.vertices), 'UV', [u.name for u in h.data.uv_layers], 'MODS', [m.type for m in h.modifiers], 'DIM', h.dimensions[:])
h.name = 'body'; rig.name = 'rig'
bpy.ops.wm.save_as_mainfile(filepath=out + '/human.blend')
