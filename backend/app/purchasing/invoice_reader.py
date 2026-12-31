"""Reads supplier bills (PDF, photo, Excel, CSV) into plain data. Never touches the database and sends nothing out.

Every file becomes pages of rows of cells, so one set of rules reads all formats.
Anything doubtful is reported as a warning for the person reviewing the invoice.
"""
import csv
import os
import re
import subprocess
from datetime import datetime
from decimal import Decimal, InvalidOperation
from io import BytesIO, StringIO
from statistics import median
from xml.etree.ElementTree import ParseError
from zipfile import BadZipFile, ZipFile

from ..importers.xlsx_import import NS, PKG_REL_NS, REL_NS, _column, _xml

MAX_BYTES = 5_000_000
MAX_PAGES = 40
MAX_ROWS = 5000
MAX_LINES = 500
MAX_PHOTOS = 6
CENT = Decimal('.01')

# First match wins, so the specific headings come before the general ones.
COLUMNS = (
    ('ignore', r'\bmrp\b|m r p|sell|sale (price|rate)|\b[csiu]\s?gst\b|gst (amt|amount|value)|tax (amt|amount)|\bcess\b|batch|expiry|\bexp\b|\bmfg\b'),
    ('hsn', r'\bhsn\b|\bsac\b'),
    ('rate_incl', r'(rate|price).*\bincl'),
    ('amount', r'(amount|amt|total|value).*\b(incl|with)'),
    ('gst', r'^(?!.*(rate .*gst|price|amount|amt|value)).*(\bgst\b|\btax( rate)?$|\bvat\b)'),
    ('discount', r'\bdisc'),
    ('taxable', r'taxable'),
    ('free', r'\bfree\b|\bscheme\b'),
    # Rice and grain bills print bags and weight side by side, with the rate for either one.
    ('bags', r'^(?!.*(rate|price|amount|amt|value|per)).*\bbags?\b'),
    ('weight', r'^(?!.*(rate|price|amount|amt|value|qty|quantity|per)).*(\bweight\b|\bwt\b|\bqtls?\b|\bquintals?\b|^kgs?$)'),
    ('quantity', r'\bqty\b|quantity|\bqnty\b|^nos$|^units$'),
    ('code', r'\bsku\b|barcode|\bean\b|(item|product|part|material) (code|no|number)|^code$'),
    ('rate', r'\brate\b|price|\bcost\b'),
    ('amount', r'\bamount\b|\bamt\b|\btotal\b|\bvalue\b'),
    ('unit', r'^unit$|\buom\b|^per$'),
    ('serial', r'^(s|sl|sr|si)\s?(no|num|number)?$|^no$|^serial'),
    ('pack', r'\bpack(ing|age)?\b|^size$|pack size'),
    ('description', r'description|particular|\bitems?\b|\bproducts?\b|\bgoods\b|^name$'),
)
SUMMARY = re.compile(r'^\W*(sub\s*-?\s*total|total|grand|net\s+(amount|total|payable|value)|gst|[csiu]\s?gst|tax|round|rounded|less|add|discount|'
                     r'freight|transport|carriage|hamali|loading|unloading|cooly|coolie|lorry|brokerage|packing (charge|and)|amount|illustrative|invoice (total|value)|bill (total|amount)|payable|balance|cess|tcs)\b', re.I)
TOTAL = re.compile(r'\btotal\b|net\s+(amount|payable|value)|amount\s+payable|bill\s+amount|invoice\s+(value|amount)', re.I)
DISCOUNT_ROW = re.compile(r'^\W*(less|discount|cash discount|trade discount|special discount)\b', re.I)
CHARGE_ROW = re.compile(r'^\W*(add|freight|transport|carriage|hamali|loading|unloading|cooly|coolie|lorry|brokerage|packing)\b', re.I)
GSTIN = re.compile(r'\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]\b')
NUMBER = re.compile(r'-?\d[\d,]*(?:\.\d+)?|-?\.\d+')
INVOICE_NUMBER = re.compile(r'\b(?:invoice|inv|bill)\.?\s*(?:no|num|number|#)\s*[.:#\-]*\s*([A-Z0-9][A-Z0-9/\-_.]{0,59})', re.I)
DATE_VALUE = (r'(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[-/. ]\d{1,2}[-/. ]\d{2,4}|\d{1,2}(?:st|nd|rd|th)?[-/. ,]*[A-Za-z]{3,9}[-/. ,]*\d{2,4}'
              r'|[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4})')
DATE = re.compile(r'(?<!due )(?<!delivery )(?<!order )\bdated?\b\s*[.:\-]*\s*' + DATE_VALUE, re.I)
SUPPLIER = re.compile(r'^\W*(?:brand\s*/\s*)?(?:supplier|vendor|seller|sold by|billed? from)(?:\s+(?:legal\s+)?name)?\s*:?\s+(.+)$', re.I)
PLACEHOLDER = re.compile(r'to be (filled|selected)|not provided|^\W*(n/?a|nil)?\W*$', re.I)


class UnreadableInvoice(ValueError):
    """The message is shown to the person who uploaded the file."""


def number(text):
    """First number in a cell: '1,083.04', '₹ 12.00', '12 Nos'."""
    found = NUMBER.search(str(text or ''))
    if not found:
        return None
    try:
        value = Decimal(found.group().replace(',', ''))
    except InvalidOperation:
        return None
    return value if abs(value) < 10 ** 10 else None


def clean(value):
    return re.sub(r'\s+', ' ', str(value or '')).strip()


def heading(value):
    return re.sub(r'\s+', ' ', re.sub(r'[^a-z0-9]+', ' ', str(value or '').lower())).strip()


def parse_date(text):
    text = re.sub(r'(\d)(st|nd|rd|th)\b', r'\1', clean(text), flags=re.I)
    text = re.sub(r'[/., ]+', '-', text).strip('-')
    # Indian invoices write the day first.
    for style in ('%Y-%m-%d', '%d-%m-%Y', '%d-%m-%y', '%d-%b-%Y', '%d-%b-%y', '%d-%B-%Y', '%d-%B-%y', '%b-%d-%Y', '%B-%d-%Y'):
        try:
            value = datetime.strptime(text, style).date()
        except ValueError:
            continue
        if 2000 <= value.year <= 2100:
            return value
    return None


# --- Turning files into rows of cells -------------------------------------------------

def _visual_lines(words):
    """Group positioned words into printed lines."""
    lines = []
    for word in sorted(words, key=lambda w: ((w['top'] + w['bottom']) / 2, w['x0'])):
        middle = (word['top'] + word['bottom']) / 2
        if lines and abs(middle - lines[-1][0]) <= max(2.5, (word['bottom'] - word['top']) * .4):
            lines[-1][1].append(word)
        else:
            lines.append((middle, [word]))
    return [sorted(line, key=lambda w: w['x0']) for _, line in lines]


def _phrases(line):
    """Join words separated by a normal space; a wider gap starts a new cell."""
    result = []
    for word in line:
        gap = max(4.5, (word['bottom'] - word['top']) * .55)
        if result and word['x0'] - result[-1]['x1'] <= gap:
            result[-1]['text'] += ' ' + word['text']
            result[-1]['x1'] = word['x1']
        else:
            result.append({'text': word['text'], 'x0': word['x0'], 'x1': word['x1']})
    return result


def _inside(word, box):
    x, y = (word['x0'] + word['x1']) / 2, (word['top'] + word['bottom']) / 2
    return box[0] <= x <= box[2] and box[1] <= y <= box[3]


def _ruled_rows(table, words):
    """Rows of a bordered table. Some software draws one tall box around all the items,
    so a box holding several quantities is split at each quantity."""
    rows, quantity_at = [], None
    for row in table.rows:
        cells = [[w for w in words if _inside(w, box)] if box else [] for box in row.cells]
        text = [' '.join(' '.join(w['text'] for w in line) for line in _visual_lines(cell)) for cell in cells]
        found = column_map(text)
        if found:
            quantity_at = found['quantity']
            rows.append(text)
            continue
        starts = []
        if quantity_at is not None and quantity_at < len(cells):
            starts = [min(w['top'] for w in line) for line in _visual_lines(cells[quantity_at]) if number(' '.join(w['text'] for w in line)) is not None]
        if len(starts) < 2:
            rows.append(text)
            continue
        # Tax and discount entries often share the box, below the last item.
        starts += [min(w['top'] for w in line) for line in _visual_lines([w for cell in cells for w in cell])
                   if SUMMARY.match(' '.join(w['text'] for w in line)) and line[0]['top'] > starts[-1] + 3]
        for at, top in enumerate(starts):
            low = top - 3 if at else float('-inf')
            high = starts[at + 1] - 3 if at + 1 < len(starts) else float('inf')
            rows.append([' '.join(w['text'] for line in _visual_lines([w for w in cell if low <= w['top'] < high]) for w in line) for cell in cells])
    return rows


def _aligned_rows(lines):
    """Rows of a table without borders, using the positions of the headings."""
    rows, columns = [], None
    for line in lines:
        phrases = _phrases(line)
        if column_map([p['text'] for p in phrases]):
            columns = phrases
            rows.append([p['text'] for p in phrases])
            continue
        if columns is None:
            rows.append([p['text'] for p in phrases])
            continue
        cells = [[] for _ in columns]
        for phrase in phrases:
            def away(column):
                overlap = min(phrase['x1'], column['x1']) - max(phrase['x0'], column['x0'])
                edges = min(abs(phrase['x0'] - column['x0']), abs(phrase['x1'] - column['x1']))
                return (0, -overlap) if overlap > 0 else (1, edges)
            at = min(range(len(columns)), key=lambda i: away(columns[i]))
            cells[at].append(phrase['text'])
        # Two amounts under one heading: one of them belongs to the empty column beside it.
        for at in range(len(cells) - 1, -1, -1):
            if len(cells[at]) > 1 and all(re.fullmatch(r'[^A-Za-z]*\d[^A-Za-z]*', x) for x in cells[at][:2]):
                if at and not cells[at - 1]:
                    cells[at - 1].append(cells[at].pop(0))
                elif at + 1 < len(cells) and not cells[at + 1]:
                    cells[at + 1].append(cells[at].pop())
        rows.append([clean(' '.join(x)) for x in cells])
    return rows


def _stacked(lines):
    """Labels joined with the value printed directly below them."""
    phrases = [_phrases(line) for line in lines]
    return [f"{upper['text']} {lower['text']}" for above, below in zip(phrases, phrases[1:]) for upper in above for lower in below
            if abs(upper['x0'] - lower['x0']) <= 6]


def _clean_photo(image):
    """Cut out the sheet, even out shadows, straighten it and erase table lines, which the text reader mistakes for letters."""
    import cv2
    import numpy
    from PIL import Image
    grey = numpy.asarray(image)
    # When the whole sheet lies on something darker, keep only the sheet and square it up.
    down = 600 / max(grey.shape)
    small = cv2.GaussianBlur(cv2.resize(grey, None, fx=down, fy=down, interpolation=cv2.INTER_AREA), (0, 0), 3)
    bright = cv2.morphologyEx(cv2.threshold(small, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1], cv2.MORPH_CLOSE, numpy.ones((25, 25), numpy.uint8))
    outlines = cv2.findContours(bright, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
    if outlines:
        outline = cv2.convexHull(max(outlines, key=cv2.contourArea))
        corners = cv2.approxPolyDP(outline, .03 * cv2.arcLength(outline, True), True)
        if len(corners) == 4 and .25 * small.size < cv2.contourArea(outline) < .97 * small.size:
            points = corners.reshape(4, 2).astype(numpy.float32) / down
            total, apart = points.sum(axis=1), points[:, 0] - points[:, 1]
            points = numpy.float32([points[total.argmin()], points[apart.argmax()], points[total.argmax()], points[apart.argmin()]])
            across = int(max(numpy.linalg.norm(points[1] - points[0]), numpy.linalg.norm(points[2] - points[3])))
            along = int(max(numpy.linalg.norm(points[3] - points[0]), numpy.linalg.norm(points[2] - points[1])))
            target = numpy.float32([[0, 0], [across, 0], [across, along], [0, along]])
            grey = cv2.warpPerspective(grey, cv2.getPerspectiveTransform(points, target), (across, along), borderValue=255)
    scale = max(.2, min(3, 2400 / max(1, grey.shape[1])))
    grey = cv2.resize(grey, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC)
    # White letters on a dark heading row are turned into dark letters on white.
    small = cv2.resize(grey, None, fx=800 / grey.shape[1], fy=800 / grey.shape[1], interpolation=cv2.INTER_AREA)
    sheet = cv2.morphologyEx(small, cv2.MORPH_CLOSE, numpy.ones((71, 71), numpy.uint8))
    dark = (cv2.medianBlur(small, 9) < .6 * sheet).astype(numpy.uint8)
    dark = cv2.morphologyEx(dark, cv2.MORPH_OPEN, numpy.ones((11, 45), numpy.uint8))  # A row, not a bold word
    dark = cv2.morphologyEx(dark, cv2.MORPH_CLOSE, numpy.ones((3, 201), numpy.uint8))  # The letters belong to the row too
    dark = cv2.resize(cv2.dilate(dark, numpy.ones((3, 3), numpy.uint8)), grey.shape[::-1], interpolation=cv2.INTER_NEAREST) > 0
    light = cv2.resize(sheet, grey.shape[::-1], interpolation=cv2.INTER_LINEAR)
    grey = numpy.where(dark, 255 - cv2.divide(grey, light, scale=255), grey).astype(numpy.uint8)
    paper = cv2.medianBlur(cv2.dilate(grey, numpy.ones((15, 15), numpy.uint8)), 51)
    grey = cv2.normalize(cv2.divide(grey, paper, scale=255), None, 0, 255, cv2.NORM_MINMAX)

    def turned(picture, angle):
        height, width = picture.shape
        return cv2.warpAffine(picture, cv2.getRotationMatrix2D((width / 2, height / 2), angle, 1), (width, height), flags=cv2.INTER_LINEAR, borderValue=255)
    # The page is straight when printed lines and the gaps between them stand out most.
    small = cv2.resize(grey, None, fx=800 / grey.shape[1], fy=800 / grey.shape[1], interpolation=cv2.INTER_AREA)
    angle = 0
    for reach, step in ((6, 1), (.8, .2)):
        angle = max(numpy.arange(angle - reach, angle + reach + step / 2, step), key=lambda a: float(numpy.diff((255 - turned(small, a)).sum(axis=1, dtype=numpy.float64)).var()))
    if abs(angle) > .1:
        grey = turned(grey, angle)
    ink = cv2.threshold(grey, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
    piece = grey.shape[1] // 40
    for across in (True, False):
        shape = (piece, 1) if across else (1, piece)
        lines = cv2.morphologyEx(ink, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, shape))
        lines = cv2.dilate(lines, numpy.ones((5, piece) if across else (piece, 5), numpy.uint8))
        # A table line is long as a whole; a blurred word is not.
        count, labels, sizes, _ = cv2.connectedComponentsWithStats(lines)
        long = [i for i in range(1, count) if sizes[i][cv2.CC_STAT_WIDTH if across else cv2.CC_STAT_HEIGHT] > piece * (5 if across else 2.5)]
        lines = cv2.morphologyEx(cv2.bitwise_and(ink, numpy.isin(labels, long).astype(numpy.uint8) * 255), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, shape))
        grey[cv2.dilate(lines, numpy.ones((5, 5), numpy.uint8)) > 0] = 255
    edge = max(4, grey.shape[1] // 120)  # The rim of the sheet is not writing.
    grey[:edge], grey[-edge:], grey[:, :edge], grey[:, -edge:] = 255, 255, 255, 255
    # Paper grain becomes plain white.
    return Image.fromarray(numpy.clip((grey.astype(numpy.float32) - 40) * 255 / 160, 0, 255).astype(numpy.uint8))


def _photo_page(image):
    """Read a picture with the text reader installed beside this program, then lay it out like a PDF page."""
    from PIL import ImageOps
    if image.width * image.height > 60_000_000:
        raise UnreadableInvoice('This photo is too large. Take it again at a normal size.')
    image = _clean_photo(ImageOps.exif_transpose(image).convert('L'))
    data = BytesIO()
    image.save(data, 'PNG', compress_level=1)
    try:
        done = subprocess.run(['tesseract', 'stdin', 'stdout', '--dpi', '270', '--psm', '6', '-c', 'preserve_interword_spaces=1', 'tsv'],
                              input=data.getvalue(), capture_output=True, timeout=25, env={**os.environ, 'OMP_THREAD_LIMIT': '2'}, check=True)
    except subprocess.TimeoutExpired:
        raise UnreadableInvoice('This photo took too long to read. Crop it to the bill and try again.') from None
    except (OSError, subprocess.CalledProcessError):
        raise UnreadableInvoice('This photo could not be read. Try a clearer photo or the PDF from the supplier.') from None
    words, printed, unsure = [], {}, 0
    for line in done.stdout.decode('utf-8', 'replace').splitlines()[1:]:
        part = line.split('\t')
        if len(part) != 12 or part[0] != '5' or not re.search(r'\w', part[11]):
            continue
        x, y, w, h = (int(v) * 600 / image.width for v in part[6:10])
        word = {'text': part[11].strip(' |[]{}_'), 'x0': x, 'x1': x + w, 'top': y, 'bottom': y + h}
        if not word['text'] or h > 60:
            continue
        unsure += float(part[10]) < 60
        words.append(word)
        printed.setdefault(tuple(part[2:5]), []).append(word)
    # A bill photographed at a slight angle is straightened by moving the words.
    slopes = [((b['top'] + b['bottom']) - (a['top'] + a['bottom'])) / 2 / (b['x0'] - a['x0'])
              for a, b in ((line[0], line[-1]) for line in printed.values()) if b['x0'] - a['x0'] > 200]
    slope = median(slopes) if slopes else 0
    for line in printed.values():
        # The reader measures only the ink. Spaces are judged by the size of the type, which is taller.
        half = median(w['bottom'] - w['top'] for w in line) * .7
        for word in line:
            middle = (word['top'] + word['bottom']) / 2 - slope * word['x0']
            word['top'], word['bottom'] = middle - half, middle + half
    lines = _visual_lines(words)
    return {'rows': _aligned_rows(lines), 'text': [' '.join(w['text'] for w in line) for line in lines],
            'lead': [_phrases(line)[0]['text'] for line in lines[:6]], 'stacked': _stacked(lines), 'photo': True, 'unclear': unsure > len(words) * .15}


def photo_pages(payload):
    from PIL import Image
    try:
        image = Image.open(BytesIO(payload), formats=('JPEG', 'PNG', 'WEBP'))
        if image.width * image.height <= 60_000_000:
            image.load()
    except Exception:
        raise UnreadableInvoice('This photo could not be opened. Save it as JPG or PNG and try again.') from None
    return [_photo_page(image)]


def _scanned_page(payload, index):
    import pypdfium2
    document = pypdfium2.PdfDocument(payload)
    try:
        page = document[index]
        return _photo_page(page.render(scale=min(4, 2200 / max(1, page.get_width()))).to_pil())
    finally:
        document.close()


def pdf_pages(payload):
    import pdfplumber
    pages = []
    try:
        with pdfplumber.open(BytesIO(payload)) as document:
            if len(document.pages) > MAX_PAGES:
                raise UnreadableInvoice(f'The PDF has more than {MAX_PAGES} pages. Split it into smaller files.')
            for index, page in enumerate(document.pages):
                words = page.extract_words(use_text_flow=False, keep_blank_chars=False)
                if not words and page.images:
                    if sum('photo' in x for x in pages) >= MAX_PHOTOS:
                        raise UnreadableInvoice(f'Up to {MAX_PHOTOS} scanned pages can be read at a time. Split the file.')
                    pages.append(_scanned_page(payload, index))
                    page.close()
                    continue
                if len(words) > 20_000:
                    raise UnreadableInvoice('A page in this PDF is too large to read.')
                lines = _visual_lines(words)
                rows = [row for table in page.find_tables() for row in _ruled_rows(table, words)]
                if not any(column_map(row) for row in rows):
                    aligned = _aligned_rows(lines)
                    # A following page can continue a bordered table without repeating its headings.
                    rows = aligned if any(column_map(row) for row in aligned) or not rows else rows
                pages.append({'rows': rows, 'text': [' '.join(w['text'] for w in line) for line in lines],
                              'lead': [_phrases(line)[0]['text'] for line in lines[:6]], 'stacked': _stacked(lines)})
                page.close()
    except UnreadableInvoice:
        raise
    except Exception:  # The PDF library raises many unrelated types for damaged files.
        raise UnreadableInvoice('This PDF could not be opened. It may be damaged or password protected.') from None
    if not any(page['text'] for page in pages):
        raise UnreadableInvoice('No text could be read in this PDF. Try a clearer scan or a photo of the bill.')
    return pages


def xlsx_pages(payload):
    try:
        with ZipFile(BytesIO(payload)) as archive:
            if sum(x.file_size for x in archive.infolist()) > 25_000_000:
                raise UnreadableInvoice('The expanded workbook is too large.')
            strings = []
            if 'xl/sharedStrings.xml' in archive.namelist():
                strings = [''.join(t.text or '' for t in item.iter(f'{{{NS}}}t')) for item in _xml(archive, 'xl/sharedStrings.xml').findall(f'{{{NS}}}si')]
            targets = {r.attrib.get('Id'): r.attrib['Target'].lstrip('/') for r in _xml(archive, 'xl/_rels/workbook.xml.rels').findall(f'{{{PKG_REL_NS}}}Relationship')}
            pages = []
            for sheet in _xml(archive, 'xl/workbook.xml').findall(f'.//{{{NS}}}sheet')[:MAX_PAGES]:
                target = targets.get(sheet.attrib.get(f'{{{REL_NS}}}id'), '')
                path = target if target.startswith('xl/') else 'xl/' + target
                if sheet.attrib.get('state', 'visible') != 'visible' or '/worksheets/' not in path:
                    continue
                rows = []
                for row in _xml(archive, path).findall(f'.//{{{NS}}}row'):
                    values = {}
                    for cell in row.findall(f'{{{NS}}}c'):
                        index, kind = _column(cell.attrib.get('r', '')), cell.attrib.get('t')
                        if not 0 <= index < 60:
                            continue
                        if kind == 'inlineStr':
                            value = ''.join(t.text or '' for t in cell.iter(f'{{{NS}}}t'))
                        else:  # For a formula this is the result Excel saved.
                            node = cell.find(f'{{{NS}}}v')
                            value = node.text if node is not None and node.text else ''
                            if kind == 's' and value:
                                value = strings[int(value)]
                            elif kind in (None, 'n'):
                                value = f'{Decimal(repr(float(value))):f}' if len(value) > 15 and '.' in value else value
                        if clean(value):
                            values[index] = clean(value)
                    if values:
                        rows.append([values.get(i, '') for i in range(max(values) + 1)])
                    if len(rows) > MAX_ROWS:
                        raise UnreadableInvoice(f'The sheet has more than {MAX_ROWS:,} rows.')
                pages.append({'rows': rows, 'text': [' '.join(filter(None, row)) for row in rows]})
            return pages
    except UnreadableInvoice:
        raise
    except (BadZipFile, ParseError, KeyError, IndexError, ValueError, RuntimeError, NotImplementedError):
        raise UnreadableInvoice('This Excel file could not be opened. Save it again as .xlsx and retry.') from None


def csv_pages(payload):
    for encoding in ('utf-8-sig', 'cp1252'):
        try:
            text = payload.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        text = '\0'
    if '\0' in text:
        raise UnreadableInvoice('Upload a PDF, photo (JPG or PNG), Excel (.xlsx) or CSV bill.')
    sample = text[:5000]
    delimiter = max(',;\t', key=sample.count)
    try:
        rows = [[clean(x) for x in row] for row in csv.reader(StringIO(text), delimiter=delimiter) if any(clean(x) for x in row)]
    except csv.Error:
        raise UnreadableInvoice('This CSV file could not be read.') from None
    if len(rows) > MAX_ROWS:
        raise UnreadableInvoice(f'The file has more than {MAX_ROWS:,} rows.')
    return [{'rows': rows, 'text': [' '.join(filter(None, row)) for row in rows]}]


# --- Understanding the rows -----------------------------------------------------------

def column_map(row):
    """Column positions when the row is an item heading, otherwise None."""
    found, percent = {}, False
    for index, value in enumerate(row):
        name = heading(value)
        if not name or len(name) > 45:
            continue
        kind = next((kind for kind, pattern in COLUMNS if re.search(pattern, name)), None)
        if kind and kind != 'ignore' and kind not in found:
            found[kind] = index
            if kind == 'discount':
                percent = '%' in str(value)
    names = [heading(value) for value in row]
    if 'bags' in found:
        if 'quantity' in found:
            found.setdefault('weight', found['quantity'])
        found['quantity'], found['quantity_unit'] = found.pop('bags'), 'bag'
    elif 'weight' in found and 'quantity' not in found:
        found['quantity'] = found['weight']
    if 'weight' in found:
        found['weight_unit'] = 'qtl' if re.search(r'\bqt(?!y)\w?s?\b|quintal', names[found['weight']]) else 'kg' if re.search(r'\bkgs?\b', names[found['weight']]) else ''
        if found['quantity'] == found['weight']:
            found['quantity_unit'] = found['weight_unit']
    if 'description' not in found and 'quantity' in found and found.keys() & {'rate', 'amount'} and len(names) > 2:
        # A photo can blur this one word; the name column is the unknown one before the quantity.
        unknown = [i for i, name in enumerate(names[:min(found[k] for k in ('quantity', 'rate', 'amount') if k in found)]) if name and i not in found.values()]
        if len(unknown) == 1 and not re.search(r'\d', names[unknown[0]]) and found.keys() >= {'rate', 'amount'}:
            found['description'] = unknown[0]
    if 'description' not in found or 'quantity' not in found or not found.keys() & {'rate', 'rate_incl', 'amount', 'taxable'}:
        return None
    found['discount_is_percent'] = percent
    return found


def _close(a, b, allowance=Decimal('.05')):
    return abs(a - b) <= max(allowance, abs(b) * Decimal('.0005'))


def price_line(quantity, rate, amount, *, weight=None, discount=None, percent=False, taxable=None, gst=None, rate_incl=None):
    """Buying price of one invoice unit after line discount and before GST, plus any warnings."""
    warnings, tax = [], 1 + Decimal(gst or 0) / 100
    if not quantity or quantity <= 0:
        return rate or Decimal(0), ['The quantity could not be read.']
    if rate is None and rate_incl is not None:
        rate = rate_incl / tax
        if gst is None:
            warnings.append('The rate may include GST.')
    # The rate can be for the weight: per kg, or per quintal when the weight is in kg.
    by_weight = [weight * rate * k for k in (1, Decimal('.01'), 100)] if weight and rate is not None else []
    if taxable is not None and taxable > 0:
        if rate is not None and taxable > quantity * rate + 1 and not any(_close(taxable, x, Decimal(1)) for x in by_weight):
            warnings.append('Quantity × rate does not match the taxable value.')
        return taxable / quantity, warnings
    if rate is None:
        if amount is None:
            return Decimal(0), ['The buying price could not be read.']
        return amount / quantity, warnings
    gross = quantity * rate
    options = [gross]
    if discount:
        by_percent, by_value = gross * (1 - discount / 100), gross - discount
        options = [by_percent, by_value] if percent or discount <= 100 else [by_value]
        if percent:
            options = [by_percent]
        options = [x for x in options if x >= 0] or [gross]
    if amount is None:
        if by_weight:
            warnings.append('Check if the rate is for a bag or for the weight.')
        return options[0] / quantity, warnings
    for net in options:
        if _close(amount, net) or _close(amount, net * tax):
            return net / quantity, warnings
    for net in by_weight:
        if _close(amount, net, Decimal(1)) or _close(amount, net * tax, Decimal(1)):
            return net / quantity, warnings
    if gst is None:
        for net in options:
            if any(_close(amount, net * (1 + Decimal(r) / 100)) for r in (5, 12, 18, 28, 40)):
                return net / quantity, [*warnings, 'The amount seems to include GST. The buying price is saved without it.']
    return options[0] / quantity, [*warnings, 'Quantity × rate does not match the amount.']


def _read_line(row, columns):
    def cell(kind):
        index = columns.get(kind)
        return clean(row[index]) if index is not None and index < len(row) else ''
    description, raw = cell('description'), cell('quantity')
    quantity, rate, amount = number(raw), number(cell('rate')), number(cell('amount'))
    rate_incl, taxable = number(cell('rate_incl')), number(cell('taxable'))
    priced = any(x is not None for x in (rate, rate_incl, amount, taxable))
    if not re.search(r'[^\W\d_]', description) or not (quantity is not None or priced):
        return None
    free = number(cell('free')) or Decimal(0)
    scheme = re.fullmatch(r'\s*([\d.]+)\s*\+\s*([\d.]+)\s*\D*', raw)  # "12+1" means one free
    if scheme:
        quantity, free = number(scheme.group(1)), number(scheme.group(2)) or Decimal(0)
    unit = heading(cell('unit')) or heading(re.sub(r'[\d.,+\-]', ' ', raw)) or columns.get('quantity_unit', '')
    weight = number(cell('weight')) if columns.get('weight') != columns['quantity'] else None
    if weight is not None and weight <= 0:
        weight = None
    in_words = heading(re.sub(r'[\d.,]', ' ', cell('weight')))
    if weight and (in_words in ('g', 'gm', 'gms', 'grm', 'ml', 'l', 'ltr', 'kg') and not columns['weight_unit']):
        weight = None  # '50 g' is the size of one pack, not the weight of the goods.
    weight_unit = 'qtl' if in_words.startswith(('qtl', 'quintal')) else 'kg' if in_words.startswith('kg') else columns.get('weight_unit')
    net, warnings = price_line(quantity, rate, amount, weight=weight, discount=number(cell('discount')), taxable=taxable, rate_incl=rate_incl,
                               percent=columns['discount_is_percent'] or '%' in cell('discount'), gst=number(cell('gst')))
    if quantity is not None and quantity > 0 and net == 0:
        warnings.append('The buying price is zero.')
    if free < 0:
        free = Decimal(0)
    return {
        'description': description[:300], 'pack': (cell('pack') or (cell('weight') if in_words and weight is None and columns['weight'] != columns['quantity'] else ''))[:80], 'code': cell('code')[:60], 'unit': unit[:20],
        'quantity': max(quantity or Decimal(0), Decimal(0)).quantize(Decimal('.001')), 'free': free.quantize(Decimal('.001')),
        'rate': max(net, Decimal(0)).quantize(Decimal('.0001')),
        'amount': (amount if amount is not None else taxable if taxable is not None else net * (quantity or 0)).quantize(CENT),
        'weight': (weight * (100 if weight_unit == 'qtl' else 1)).quantize(Decimal('.001')) if weight and weight_unit else None,
        'warnings': list(dict.fromkeys(warnings)),
    }


def _details(page):
    """Invoice number, date and supplier printed on one page."""
    pairs = [clean(f'{a} {b}') for row in page['rows'] for a, b in zip(row, row[1:]) if clean(a) and clean(b)]
    sources = [*pairs, *(clean(c) for row in page['rows'] for c in row), *page['text'], *page.get('stacked', ())]
    invoice_number = invoice_date = None
    for text in sources:
        found = INVOICE_NUMBER.search(text)
        if found and invoice_number is None and re.search(r'\d', found.group(1)) and not PLACEHOLDER.search(found.group(1)):
            invoice_number = found.group(1).rstrip('.-_/')
        found = DATE.search(text)
        if found and invoice_date is None:
            invoice_date = parse_date(found.group(1))
    supplier = ''
    for text in [*page['text'], *pairs]:
        found = SUPPLIER.search(text)
        if found and not PLACEHOLDER.search(found.group(1)) and not re.match(r'(gst|address|code|invoice|phone|legal|ref|sign|authori)', found.group(1), re.I):
            supplier = found.group(1).strip()[:180]
            break
    if not supplier:  # The seller normally prints its own name at the very top.
        supplier = next((t[:180] for t in page.get('lead', page['text'][:6]) if re.search(r'[A-Za-z]{3}', t) and len(t) >= 3 and not re.search(
            r'invoice|original|duplicate|triplicate|recipient|\bcopy\b|cash bill|credit bill|\bpage\b|gstin|\bdate\b|phone|mobile', t, re.I) and not column_map([t])), '')
    return invoice_number, invoice_date, supplier


def read_invoices(payload):
    """All invoices in the file. Pages sharing an invoice number belong together."""
    if not payload:
        raise UnreadableInvoice('The file is empty.')
    if len(payload) > MAX_BYTES:
        raise UnreadableInvoice('The bill must be 5 MB or smaller.')
    if b'%PDF-' in payload[:1024]:
        pages = pdf_pages(payload)
    elif payload[:2] == b'PK':
        pages = xlsx_pages(payload)
    elif payload[:4] == b'\xd0\xcf\x11\xe0':
        raise UnreadableInvoice('This is an old Excel file. Open it in Excel, save it as .xlsx and upload it again.')
    elif payload[:3] == b'\xff\xd8\xff' or payload[:8] == b'\x89PNG\r\n\x1a\n' or payload[:4] == b'RIFF':
        pages = photo_pages(payload)
    elif payload[4:8] == b'ftyp':
        raise UnreadableInvoice('This photo format is not supported. Save it as JPG or PNG and try again.')
    else:
        pages = csv_pages(payload)

    invoices, columns = [], None
    for page in pages:
        found_number, found_date, supplier = _details(page)
        current = invoices[-1] if invoices else None
        if current is None or (found_number and current['number'] and found_number.upper() != current['number'].upper()):
            current = {'number': None, 'date': None, 'supplier': '', 'lines': [], 'totals': [], 'extras': [], 'warnings': [], 'text': []}
            invoices.append(current)
            columns = None
        current['number'] = current['number'] or found_number
        current['date'] = current['date'] or found_date
        current['supplier'] = current['supplier'] or supplier
        current['text'].extend(page['text'])
        if page.get('photo'):
            current['warnings'].append('Read from a photo that is hard to read. Check every line against the bill.' if page['unclear'] else 'Read from a photo. Compare the quantities and prices with the bill.')
        finished = False
        for row in page['rows']:
            found = column_map(row)
            if found:
                columns, finished = found, False
                continue
            if columns is None:
                continue
            label = next((clean(x) for x in row if re.search(r'[A-Za-z]', str(x))), '')
            rate_at = columns.get('rate')
            has_rate = rate_at is not None and rate_at < len(row) and number(row[rate_at]) is not None
            if SUMMARY.match(label) and not has_rate:
                values = [number(x) for x in row if number(x) is not None]
                if TOTAL.search(label):
                    finished = True
                    if values:
                        current['totals'].append(values[-1])
                elif values and not finished:
                    current['extras'].append(-abs(values[-1]) if re.match(r'^\W*(less|discount|cash|trade|special)', label, re.I) else values[-1])
                if DISCOUNT_ROW.match(label) and values and values[-1]:
                    current['warnings'].append(f'The invoice has a separate discount of {abs(values[-1])}. It is not spread over the items; change the buying prices if needed.')
                elif CHARGE_ROW.match(label) and values and values[-1]:
                    current['warnings'].append(f'The bill also charges {abs(values[-1])} for {label.lower()[:40]}. It is not included in the buying prices.')
                continue
            if finished:  # Bank details and tax summaries come after the total.
                continue
            line = _read_line(row, columns)
            if line:
                current['lines'].append(line)
                if sum(len(x['lines']) for x in invoices) > MAX_LINES:
                    raise UnreadableInvoice(f'A file supports up to {MAX_LINES} invoice lines. Split it into smaller files.')
            elif current['lines'] and label and not any(number(row[i]) is not None for k, i in columns.items() if k in ('quantity', 'rate', 'amount', 'taxable') and i < len(row)):
                # Wrapped product name continues on the next printed line.
                at = columns['description']
                extra = clean(row[at]) if at < len(row) else ''
                if extra and sum(bool(clean(x)) for x in row) == 1:
                    last = current['lines'][-1]
                    last['description'] = clean(last['description'] + ' ' + extra)[:300]

    invoices = [x for x in invoices if x['lines']]
    if not invoices:
        raise UnreadableInvoice('No invoice items were found. The file needs a table with headings for product, quantity and rate or amount.')
    for invoice in invoices:
        for text in invoice['text']:
            if TOTAL.search(text) and re.search(r'\d\.\d\d\s*$', text):
                invoice['totals'].append(number(NUMBER.findall(text)[-1]))
        lines, totals = invoice['lines'], [x for x in invoice.pop('totals') if x is not None]
        extras = sum(invoice.pop('extras'), Decimal(0))
        invoice['gstins'] = list(dict.fromkeys(GSTIN.findall(' '.join(invoice['text']).upper())))
        printed = sum((x['amount'] for x in lines), Decimal(0))
        net = sum((x['rate'] * x['quantity'] for x in lines), Decimal(0))
        invoice['total'] = max(totals) if totals else None
        if not totals:
            invoice['warnings'].append('No invoice total was found, so the items could not be checked against it.')
        elif not any(abs(value - total) <= 1 for value in (printed, net, printed + extras) for total in totals):
            invoice['warnings'].append(f'The items add up to {printed.quantize(CENT):,}, but the invoice total is {invoice["total"]:,}. Check for missing or misread items.')
        invoice['warnings'] = list(dict.fromkeys(invoice['warnings']))
    return invoices
