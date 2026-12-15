"""Crée les miniatures légères de la galerie : media/<nom>.png ou .mp4 -> vignettes/<nom>.webp (1280 px de large).

GitHub le lance tout seul à chaque ajout dans media/. Pour le lancer à la main : python tools/vignettes.py (demande ffmpeg).
"""
import hashlib, json, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MEDIA, MINI, OUT = ROOT / 'media', ROOT / 'media' / 'mini', ROOT / 'vignettes'
IMAGES, VIDEOS = ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'), ('.mp4', '.webm', '.mov')
INDEX = OUT / 'empreintes.json'                     # évite de refaire une miniature dont l'original n'a pas changé
OUT.mkdir(exist_ok=True)
old = json.loads(INDEX.read_text('utf-8')) if INDEX.exists() else {}
new, fail = {}, 0
covers = {p.relative_to(MINI).with_suffix('').as_posix().lower(): p for p in MINI.rglob('*') if p.suffix.lower() in IMAGES} if MINI.exists() else {}

for f in sorted(MEDIA.rglob('*')):
    if MINI in f.parents or f.suffix.lower() not in IMAGES + VIDEOS: continue
    name = f.relative_to(MEDIA).with_suffix('').as_posix()
    src = covers.get(name.lower(), f) if f.suffix.lower() in VIDEOS else f   # couverture de media/mini, sinon une image de la vidéo
    mark, out = hashlib.sha1(src.read_bytes()).hexdigest(), OUT / (name + '.webp')
    if out.exists() and old.get(name) == mark: new[name] = mark; continue
    out.parent.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src), '-frames:v', '1', '-vf', "scale='min(1280,iw)':-2:flags=lanczos", '-c:v', 'libwebp', '-quality', '82', str(out)])
    if r.returncode: fail += 1; out.unlink(missing_ok=True); print('  ! échec (la galerie montrera l\'original) :', name)
    else: new[name] = mark; print(f'  {out.stat().st_size // 1024} Ko : {name}')

for p in OUT.rglob('*.webp'):                       # création supprimée de media/ : sa miniature aussi
    if p.relative_to(OUT).with_suffix('').as_posix() not in new: p.unlink()
INDEX.write_text(json.dumps(new, ensure_ascii=False, indent=1, sort_keys=True), 'utf-8', newline='\n')
print(f'Miniatures : {len(new)} prêtes, {fail} en échec.')
