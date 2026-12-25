# Fabrique tests/pdf/facture.pdf : page dessinée à l'échelle 0,75, police renommée « InvoiceInter-SemiBold »
# (comme le font certaines applications), image PNG transparente 337 × 337.
# Lancer depuis la racine du dépôt : python3 tests/pdf/fabriquer-pdf-facture.py  (reportlab, fonttools, pillow)
import io, os
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont as RLFont
from reportlab.lib.utils import ImageReader

here = os.path.dirname(os.path.abspath(__file__))
fonts = os.path.join(here, '..', '..', 'skill', 'design-to-psd', 'fonts')
tmp = os.path.join(here, '_InvoiceInter.ttf')

def renamed(src, ps, out):
    t = TTFont(os.path.join(fonts, src))
    for r in t['name'].names:
        if r.nameID == 6: r.string = ps
        if r.nameID in (1, 4, 16): r.string = ps.replace('-', ' ')
    t.save(out)

renamed('Inter-SemiBold.ttf', 'InvoiceInter-SemiBold', tmp)
renamed('Inter-Medium.ttf', 'InvoiceInter-Medium', tmp + '2')
pdfmetrics.registerFont(RLFont('InvoiceInter-SemiBold', tmp))
pdfmetrics.registerFont(RLFont('InvoiceInter-Medium', tmp + '2'))

im = Image.new('RGBA', (337, 337), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
d.ellipse((10, 10, 327, 327), fill=(239, 71, 111, 255))
d.rectangle((120, 120, 217, 217), fill=(6, 214, 160, 180))

W, H = 595.28, 841.89
c = canvas.Canvas(os.path.join(here, 'facture.pdf'), pagesize=(W, H))
c.saveState()
c.scale(0.75, 0.75)            # everything below is drawn in a space 0.75 × smaller
c.setFont('InvoiceInter-SemiBold', 40)   # → 30 pt on the page
c.setFillColorRGB(0.1, 0.15, 0.25)
c.drawString(60, H / 0.75 - 120, 'Facture n° 2027-014')
c.setFont('InvoiceInter-Medium', 24)     # → 18 pt
c.drawString(60, H / 0.75 - 180, 'Total : 125 000 FCFA – payé')
c.drawImage(ImageReader(im), 400, H / 0.75 - 700, width=337, height=337, mask='auto')  # 252.75 pt on the page
c.restoreState()
c.showPage()
c.save()
os.remove(tmp); os.remove(tmp + '2')
