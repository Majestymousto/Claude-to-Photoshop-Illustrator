# Test PDFs (dev only): native 1 page, multipage, rotated, scanned.
import sys
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.utils import ImageReader
from PIL import Image
F='/tmp/w/skill/design-to-psd/fonts/'
pdfmetrics.registerFont(TTFont('Inter-Regular', F+'Inter-Regular.ttf'))
pdfmetrics.registerFont(TTFont('Inter-Bold', F+'Inter-Bold.ttf'))
pdfmetrics.registerFont(TTFont('Montserrat-ExtraBold', F+'Montserrat-ExtraBold.ttf'))
def page1(c, W, H):
    c.setFillColorRGB(0.06,0.16,0.26); c.rect(0, H-120, W, 120, stroke=0, fill=1)   # bandeau
    c.setFillColorRGB(1,1,1); c.setFont('Montserrat-ExtraBold', 32); c.drawString(40, H-75, 'Rapport annuel 2026')
    c.setFillColorRGB(0.1,0.1,0.1); c.setFont('Inter-Bold', 16); c.drawString(40, H-170, 'Résumé')
    c.setFont('Inter-Regular', 11)
    for i, t in enumerate(['Dec 17, 2026–Jan 17, 2027', 'Chiffre d’affaires : 1 250 000 FCFA', 'Clients servis : 3 400']):
        c.drawString(40, H-200-i*18, t)
    # second column
    c.setFont('Inter-Regular', 11); c.drawString(320, H-200, 'Colonne droite')
    c.drawString(320, H-218, 'Deuxième ligne')
    c.setStrokeColorRGB(0.9,0.6,0.1); c.setLineWidth(2); c.line(40, H-270, W-40, H-270)   # filet
    img = Image.new('RGB', (120, 80))
    for x in range(120):
        for y in range(80): img.putpixel((x,y), (x*2, y*3, 150))
    c.drawImage(ImageReader(img), 40, H-380, 120, 80)
    c.setFillColorRGB(0.95,0.72,0.02); c.circle(W-90, H-340, 40, stroke=0, fill=1)
W,H=595,842
c=canvas.Canvas('natif.pdf', pagesize=(W,H)); page1(c,W,H); c.save()
c=canvas.Canvas('multi.pdf', pagesize=(W,H)); page1(c,W,H); c.showPage()
c.setFont('Inter-Bold', 24); c.drawString(40, H-80, 'Page deux'); c.showPage()
c.setFont('Inter-Regular', 14); c.drawString(40, H-80, 'Page trois'); c.save()
c=canvas.Canvas('pivote.pdf', pagesize=(W,H)); page1(c,W,H); c.save()
from pypdf import PdfReader, PdfWriter
r=PdfReader('pivote.pdf'); w=PdfWriter(); p=r.pages[0]; p.rotate(90); w.add_page(p); w.write('pivote.pdf')
# scanned: image of page only
import subprocess
subprocess.run(['pdftoppm','-r','100','-png','-singlefile','natif.pdf','scan'],check=True)
c=canvas.Canvas('scan.pdf', pagesize=(W,H)); c.drawImage('scan.png', 0, 0, W, H); c.save()
# protected
w=PdfWriter(); w.append('natif.pdf'); w.encrypt('secret'); w.write('protege.pdf')
