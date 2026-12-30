"""Publish the report and small copies of the screenshots as run annotations, readable through the GitHub API."""
import base64, glob, io, sys
from PIL import Image

part = int(sys.argv[1])
if part == 0:
    with open('shots/report.txt') as f:
        print('::notice title=report::' + f.read().replace('%', '%25').replace('\n', '%0A'))
for path in sorted(glob.glob('shots/*.png'))[part * 8:(part + 1) * 8]:
    image = Image.open(path).convert('RGB')
    image.thumbnail((360, 800))
    out = io.BytesIO()
    image.save(out, 'JPEG', quality=55)
    print(f'::notice title={path[6:-4]}::{base64.b64encode(out.getvalue()).decode()}')
