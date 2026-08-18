from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
PDF_DIR = ROOT / "output" / "pdf"
IMAGE_DIR = ROOT / "output" / "images"
PDF_DIR.mkdir(parents=True, exist_ok=True)
IMAGE_DIR.mkdir(parents=True, exist_ok=True)


def draw_pdf(path: Path, reference: str, title: str, metadata: list[tuple[str, str]], body: list[str]) -> None:
    page_width, page_height = letter
    doc = canvas.Canvas(str(path), pagesize=letter, pageCompression=1)
    doc.setTitle(title)
    doc.setAuthor("Northstar Bottling - synthetic challenge input")
    doc.setFillColor(HexColor("#0B2026"))
    doc.rect(0, 0, page_width, page_height, fill=1, stroke=0)
    doc.setFillColor(HexColor("#63DDC9"))
    doc.roundRect(46, page_height - 94, 34, 34, 7, fill=1, stroke=0)
    doc.setFillColor(HexColor("#09201D"))
    doc.setFont("Helvetica-Bold", 16)
    doc.drawCentredString(63, page_height - 82, "N")
    doc.setFillColor(HexColor("#E9F2F2"))
    doc.setFont("Helvetica-Bold", 18)
    doc.drawString(94, page_height - 71, "NORTHSTAR BOTTLING")
    doc.setFillColor(HexColor("#7E9AA0"))
    doc.setFont("Helvetica", 9)
    doc.drawString(94, page_height - 87, "SYNTHETIC OPERATIONS RECORD - LIVE CHALLENGE")
    doc.setStrokeColor(HexColor("#29454C"))
    doc.line(46, page_height - 111, page_width - 46, page_height - 111)

    doc.setFillColor(HexColor("#62D8C6"))
    doc.setFont("Helvetica-Bold", 8)
    doc.drawString(46, page_height - 143, reference.upper())
    doc.setFillColor(HexColor("#F1F5F5"))
    doc.setFont("Helvetica-Bold", 24)
    doc.drawString(46, page_height - 174, title)

    y = page_height - 218
    for label, value in metadata:
        doc.setFillColor(HexColor("#68878D"))
        doc.setFont("Helvetica-Bold", 8)
        doc.drawString(46, y, label.upper())
        doc.setFillColor(HexColor("#D7E6E6"))
        doc.setFont("Helvetica", 10)
        doc.drawString(160, y, value)
        y -= 24

    y -= 12
    doc.setFillColor(HexColor("#112C32"))
    doc.roundRect(46, y - 150, page_width - 92, 168, 9, fill=1, stroke=0)
    doc.setFillColor(HexColor("#72E0CF"))
    doc.setFont("Helvetica-Bold", 9)
    doc.drawString(62, y - 8, "RECORD BODY")
    doc.setFillColor(HexColor("#DCEAEA"))
    doc.setFont("Helvetica", 11)
    line_y = y - 34
    for line in body:
        doc.drawString(62, line_y, line)
        line_y -= 22

    doc.setFillColor(HexColor("#6B858B"))
    doc.setFont("Helvetica", 8)
    doc.drawString(46, 48, "Fictional data. For Shadow MOC hackathon validation only.")
    doc.drawRightString(page_width - 46, 48, "Page 1 of 1")
    doc.save()


draw_pdf(
    PDF_DIR / "northstar-unseen-shift-log.pdf",
    "OPS-L3-0813",
    "Line 3 Shift Handover",
    [("Recorded at", "2026-08-13 10:35 UTC"), ("Source", "Night shift handover"), ("Area", "Bottling Line 3")],
    [
        "After the duty pump stopped holding pressure, the crew transferred service",
        "from unit P18 to the staged spare marked P31 for the remainder of the run.",
        "Control room staff then revised LIC204 from 82 to 94 to stabilize level.",
        "No engineering change reference was attached to this handover note.",
    ],
)

draw_pdf(
    PDF_DIR / "northstar-unseen-nameplate.pdf",
    "NP-P31-REV-C",
    "Equipment Identification Record",
    [("Captured at", "2026-08-13 11:10 UTC"), ("Source", "Stores receiving"), ("Asset mark", "P31")],
    [
        "Manufacturer: Meridian Process Systems",
        "Model: MX-440C       Serial: NBS-31-8042",
        "Rated flow: 118 m3/h       Motor: 30 kW",
        "Document records equipment identity only; it does not report installation.",
    ],
)

image = Image.new("RGB", (1600, 900), "#07161B")
draw = ImageDraw.Draw(image)
font_regular = ImageFont.load_default(size=26)
font_small = ImageFont.load_default(size=20)
font_title = ImageFont.load_default(size=38)
draw.rounded_rectangle((70, 55, 1530, 845), radius=22, fill="#0D242A", outline="#31515A", width=3)
draw.text((110, 95), "NORTHSTAR CONTROL ROOM - SYNTHETIC EVENT VIEW", fill="#68DDCC", font=font_small)
draw.text((110, 145), "Controller audit detail", fill="#EEF5F5", font=font_title)
draw.line((110, 215, 1490, 215), fill="#2B4850", width=2)
rows = [
    ("LOOP", "LIC-204"),
    ("EVENT TIME", "2026-08-13 10:42:00 UTC"),
    ("PARAMETER", "LEVEL SETPOINT"),
    ("PREVIOUS", "82"),
    ("CURRENT", "94"),
    ("OPERATOR NOTE", "Temporary adjustment after transfer to spare pump."),
]
y = 260
for label, value in rows:
    draw.text((120, y), label, fill="#78979D", font=font_small)
    draw.text((470, y), value, fill="#E1EEEE" if label != "CURRENT" else "#F2C87F", font=font_regular)
    y += 80
draw.text((110, 800), "Fictional screenshot for multimodal extraction testing.", fill="#648087", font=font_small)
image.save(IMAGE_DIR / "northstar-unseen-control-audit.png", format="PNG", optimize=True)

print(PDF_DIR / "northstar-unseen-shift-log.pdf")
print(PDF_DIR / "northstar-unseen-nameplate.pdf")
print(IMAGE_DIR / "northstar-unseen-control-audit.png")
