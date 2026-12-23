import os
import re
from datetime import datetime, timedelta, timezone
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

BRIEF_FOLDER = "briefs"
MALAYSIA_TIME = timezone(timedelta(hours=8))

#Colours and text styles of the PDF
ROSE = colors.HexColor("#A8435C")
LIGHT = colors.HexColor("#FBF1F3")
GREY = colors.HexColor("#6B6B6B")
LINE = colors.HexColor("#E3CFD4")
VERDICT_COLOURS = {
    "Allowed": "#1E7B45",
    "Needs proof": "#9A6200",
    "Not allowed": "#B3261E",
    "Unclear": "#5F6368",
}
TITLE = ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=20, leading=25, textColor=ROSE)
HEADING = ParagraphStyle("heading", fontName="Helvetica-Bold", fontSize=13, leading=17,
                         textColor=ROSE, spaceBefore=12, spaceAfter=5)
TEXT = ParagraphStyle("text", fontName="Helvetica", fontSize=10, leading=14)
SMALL = ParagraphStyle("small", parent=TEXT, fontSize=8.5, leading=11.5, textColor=GREY)
HEADER = ParagraphStyle("header", parent=TEXT, fontName="Helvetica-Bold", textColor=colors.white)


def text(value, style=TEXT):
    #escape() makes signs such as & and < safe to print
    return Paragraph(escape(str(value)), style)


def make_table(rows, widths, has_header=True):
    style = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINE),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]
    if has_header:
        style.append(("BACKGROUND", (0, 0), (-1, 0), ROSE))
    else:
        style.append(("BACKGROUND", (0, 0), (0, -1), LIGHT))
    #The header row is repeated if the table continues on the next page
    return Table(rows, colWidths=widths, style=TableStyle(style), repeatRows=1 if has_header else 0)


def next_steps(check):
    #Simple rules decide the advice, not the AI
    steps = []
    if check["price_position"] == "above":
        steps.append("Your price is above the predicted range. Lower it, or give customers a clear reason to pay more.")
    elif check["price_position"] == "below":
        steps.append("Your price is below the predicted range. Check that it still covers your costs.")
    elif check["price_position"] == "inside":
        steps.append("Your price is inside the predicted range. Compare it with real Malaysian prices before you launch.")

    for item in check["claims"]:
        if item["verdict"] == "Not allowed":
            safer = item["safer_wording"]
            advice = "" if safer in ("-", "") else f" Safer wording: {safer}"
            steps.append(f"Remove \"{item['claim']}\".{advice}")
        elif item["verdict"] == "Needs proof":
            steps.append(f"Collect evidence before you use \"{item['claim']}\".")
        elif item["verdict"] == "Unclear":
            steps.append(f"Ask NPRA about \"{item['claim']}\" before you use it.")
    return steps


def create_brief(check):
    now = datetime.now(MALAYSIA_TIME)
    #File name = date, time and product name, with only safe letters
    name = re.sub(r"[^a-z0-9]+", "_", check["product_name"].lower()).strip("_")[:40]
    file_name = f"{now:%Y%m%d_%H%M%S}_{name or 'product'}.pdf"
    os.makedirs(BRIEF_FOLDER, exist_ok=True)

    price = check["price"]
    parts = [
        text("Fairmula Positioning Brief", TITLE),
        text(f"{check['product_name']}  |  {now:%d %B %Y}", SMALL),
        text("Product", HEADING),
        make_table([
            [text("Product type"), text(check["product_type"])],
            [text("Size"), text(f"{check['size_ml']:g} ml")],
            [text("Brand positioning"), text(check["brand_tier"])],
        ], [45 * mm, 125 * mm], has_header=False),
        text("Price", HEADING),
    ]

    #Price: the prediction, the range and the seller's own price
    rows = [
        [text("Predicted range"), text(f"RM{price['range_myr'][0]:.2f} to RM{price['range_myr'][1]:.2f}")],
        [text("Predicted price"), text(f"RM{price['predicted_price_myr']:.2f} (typical error {price['typical_error_percent']}%)")],
    ]
    if check["planned_price_rm"]:
        direction = "above" if check["gap_percent"] >= 0 else "below"
        rows.append([text("Your planned price"),
                     text(f"RM{check['planned_price_rm']:.2f}: {check['price_position']} the range, "
                          f"{abs(check['gap_percent']):.1f}% {direction} the predicted price")])
    reasons = "; ".join(f"{r['factor']}: {r['effect_percent']:+}%" for r in price["top_reasons"])
    rows.append([text("Main reasons"),
                 text(f"{reasons}. Compared with a typical product of RM{price['typical_product_myr']:.2f}.")])
    parts.append(make_table(rows, [45 * mm, 125 * mm], has_header=False))

    #Claims: verdict, rule and safer wording
    if check["claims"]:
        parts.append(text("Marketing claims", HEADING))
        rows = [[text(h, HEADER) for h in ["Claim", "Verdict", "Rule", "Safer wording"]]]
        for item in check["claims"]:
            colour = VERDICT_COLOURS[item["verdict"]]
            rows.append([
                text(item["claim"]),
                Paragraph(f'<font color="{colour}"><b>{item["verdict"]}</b></font>', TEXT),
                text(item["rule"]),
                text(item["safer_wording"]),
            ])
        parts.append(make_table(rows, [36 * mm, 24 * mm, 64 * mm, 46 * mm]))

    steps = next_steps(check)
    if steps:
        parts.append(text("What to do next", HEADING))
        for number, step in enumerate(steps, start=1):
            parts.append(text(f"{number}. {step}"))

    parts += [
        Spacer(1, 12),
        text("Important: this brief was generated automatically by the Fairmula app, using a price model and an AI agent. "
             "It is guidance, not legal or financial advice. "
             "The price is a benchmark from US specialty-retail prices (Sephora, 2023) converted to RM, "
             "not a Malaysian market price. The reasons show patterns in the data, not proof of what customers will pay. "
             "Check the final wording with NPRA or a regulatory expert before you advertise.", SMALL),
    ]
    SimpleDocTemplate(
        os.path.join(BRIEF_FOLDER, file_name), pagesize=A4, title="Fairmula Positioning Brief", author="Fairmula",
        leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=18 * mm,
    ).build(parts)
    return file_name