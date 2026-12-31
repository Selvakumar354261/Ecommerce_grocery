from datetime import date
from decimal import Decimal
from io import BytesIO
from uuid import uuid4

import pytest
from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.purchasing.invoice_matching import Matcher, normalise
from app.purchasing.invoice_reader import UnreadableInvoice, column_map, parse_date, price_line, read_invoices
from app.models import Audit, Movement, Product, Purchase, PurchaseInvoice, PurchaseInvoiceFile, Stock, Supplier, SupplierItemMatch, SupplierProduct, Variant
from app.inventory.stock_import import workbook
from conftest import login

URL = '/api/v1/purchase-invoices'
API = '/api/v1/'
D = Decimal


def ok(response):
    assert response.status_code == 200, response.text
    return response.json()


def key():
    return {'Idempotency-Key': str(uuid4())}


def pdf(*pages):
    """A tiny real PDF. Each page is a list of (x, y from top, text) and (x0, y0, x1, y1) lines."""
    objects = ['<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
    kids = []
    for page in pages:
        body = []
        for item in page:
            if len(item) == 3:
                x, y, text = item
                safe = text.replace('\\', r'\\').replace('(', r'\(').replace(')', r'\)')
                body.append(f'BT /F1 9 Tf {x} {800 - y} Td ({safe}) Tj ET')
            else:
                x0, y0, x1, y1 = item
                body.append(f'{x0} {800 - y0} m {x1} {800 - y1} l S')
        stream = '\n'.join(body)
        objects.append(f'<< /Length {len(stream)} >>\nstream\n{stream}\nendstream')
        objects.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 3 0 R >> >> /Contents {len(objects)} 0 R >>')
        kids.append(f'{len(objects)} 0 R')
    objects[1] = f'<< /Type /Pages /Kids [{" ".join(kids)}] /Count {len(kids)} >>'
    out, offsets = b'%PDF-1.4\n', []
    for number, content in enumerate(objects, 1):
        offsets.append(len(out))
        out += f'{number} 0 obj\n{content}\nendobj\n'.encode('latin-1')
    xref = len(out)
    out += f'xref\n0 {len(objects) + 1}\n0000000000 65535 f \n'.encode() + b''.join(f'{o:010} 00000 n \n'.encode() for o in offsets)
    return out + f'trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF'.encode()


def grid(xs, ys):
    return [(xs[0], y, xs[-1], y) for y in ys] + [(x, ys[0], x, ys[-1]) for x in xs]


def table_page(number, supplier, rows, total, top=100):
    xs, heads = (40, 70, 260, 330, 390, 460, 550), ('S.No.', 'Product description', 'Pack', 'Qty', 'Rate', 'Amount')
    body = [heads, *([str(i), *row] for i, row in enumerate(rows, 1)), ('', 'Total', '', '', '', total)]
    ys = [top + 20 * i for i in range(len(body) + 1)]
    page = [(40, 40, f'Supplier: {supplier}'), (40, 60, f'Invoice No: {number}'), (300, 60, 'Date: 24-Dec-2026'), *grid(xs, ys)]
    return page + [(xs[c] + 3, ys[r] + 13, value) for r, row in enumerate(body) for c, value in enumerate(row) if value]


def test_pdf_with_several_invoices_is_split():
    found = read_invoices(pdf(
        table_page('A-1', 'Aachi', [('Sambar Powder', '50 g', '12', '71.25', '855.00'), ('Rasam Powder', '100 g', '8', '135.38', '1,083.04')], '1,938.04'),
        table_page('A-2', 'Parle', [('Glucose Biscuits', 'Small Pack', '10', '7.50', '75.00')], '75.00')))
    assert [(x['number'], x['supplier'], str(x['date']), x['total'], len(x['lines']), x['warnings']) for x in found] == [
        ('A-1', 'Aachi', '2026-12-24', D('1938.04'), 2, []), ('A-2', 'Parle', '2026-12-24', D('75.00'), 1, [])]
    line = found[0]['lines'][1]
    assert (line['description'], line['pack'], line['quantity'], line['rate'], line['warnings']) == ('Rasam Powder', '100 g', 8, D('135.38'), [])


def test_second_page_with_the_same_number_continues_the_invoice():
    first = [x for x in table_page('A-1', 'Aachi', [('Sambar Powder', '50 g', '2', '10.00', '20.00')], '1') if 'Total' not in x and x[2:] != ('1',)]
    found = read_invoices(pdf(first, table_page('A-1', 'Aachi', [('Rasam Powder', '50 g', '3', '10.00', '30.00')], '50.00')))
    assert len(found) == 1 and len(found[0]['lines']) == 2 and found[0]['total'] == 50


def test_accounting_software_layout_with_all_items_in_one_box():
    xs, ys = (40, 60, 230, 290, 340, 400, 430, 550), (150, 170, 300, 320)
    page = [(40, 30, 'TAX INVOICE'), (40, 45, 'Sri Murugan Traders'), (40, 57, '12 Bazaar Street'), (300, 45, 'Invoice No.'), (300, 57, 'SMT/26-27/104'),
            (420, 45, 'Dated'), (420, 57, '3-Dec-26'), *grid(xs, ys)]
    page += [(x + 2, 163, t) for x, t in zip(xs, ('Sl', 'Description of Goods', 'HSN/SAC', 'GST Rate', 'Quantity', 'Rate', 'Amount'))]
    page += [(42, 185, '1'), (62, 185, 'Ponni Rice 1kg'), (62, 196, 'Batch 7'), (232, 185, '10063010'), (292, 185, '5 %'), (342, 185, '12 Nos'), (402, 185, '60.00'), (480, 185, '720.00'),
             (42, 210, '2'), (62, 210, 'Toor Dal 500g'), (232, 210, '07136000'), (292, 210, '5 %'), (342, 210, '10 Nos'), (402, 210, '80.00'), (480, 210, '800.00'),
             (150, 240, 'CGST'), (480, 240, '38.00'), (150, 252, 'SGST'), (480, 252, '38.00'), (62, 313, 'Total'), (342, 313, '22 Nos'), (480, 313, '1,596.00')]
    invoice, = read_invoices(pdf(page))
    assert (invoice['number'], str(invoice['date']), invoice['supplier'], invoice['total']) == ('SMT/26-27/104', '2026-12-03', 'Sri Murugan Traders', 1596)
    assert [(x['quantity'], x['rate'], x['amount'], x['unit']) for x in invoice['lines']] == [(12, 60, 720, 'nos'), (10, 80, 800, 'nos')]
    assert [x['description'].split(' Batch')[0] for x in invoice['lines']] == ['Ponni Rice 1kg', 'Toor Dal 500g']


def test_pdf_without_table_borders():
    page = [(40, 40, 'Supplier: Lakshmi Agencies'), (40, 55, 'Bill No: 881'), (300, 55, 'Date: 05/12/2026')]
    page += [(x, 100, t) for x, t in ((40, 'S.No'), (80, 'Item'), (320, 'Qty'), (400, 'Rate'), (480, 'Amount'))]
    page += [(40, 115, '1'), (80, 115, 'Groundnut Oil 1 Litre Special Pouch'), (325, 115, '6'), (398, 115, '180.00'), (478, 115, '1,080.00')]
    page += [(40, 130, '2'), (80, 130, 'Salt 1 kg'), (320, 130, '20'), (402, 130, '22.50'), (484, 130, '450.00'), (400, 150, 'Grand Total'), (478, 150, '1,530.00')]
    invoice, = read_invoices(pdf(page))
    assert (invoice['number'], str(invoice['date']), invoice['total'], invoice['warnings']) == ('881', '2026-12-05', 1530, [])
    assert [(x['description'], x['quantity'], x['rate']) for x in invoice['lines']] == [('Groundnut Oil 1 Litre Special Pouch', 6, 180), ('Salt 1 kg', 20, D('22.5'))]


def test_excel_and_csv_with_free_goods_discount_and_gst():
    rows = [('1', 'Soap 100 g', '12+1', '10', '10', '18', '108'), ('2', 'Shampoo', '5', '20', '', '18', '118'), ('', 'Grand Total', '', '', '', '', '226')]
    heads = ('S No', 'Item name', 'Qty', 'Rate', 'Disc %', 'GST %', 'Amount')
    book = workbook(rows, headers=heads, sheet_name='Bill 7', numeric_columns=())
    text = '\n'.join(','.join(x) for x in (('Invoice No', 'B-7'), ('Date', '01-12-2026'), heads, *rows)).encode()
    for payload in (book, text):
        soap, shampoo = read_invoices(payload)[0]['lines']
        assert (soap['quantity'], soap['free'], soap['rate'], soap['warnings']) == (12, 1, 9, [])
        assert (shampoo['quantity'], shampoo['free'], shampoo['rate'], shampoo['warnings']) == (5, 0, 20, [])
    assert read_invoices(text)[0]['number'] == 'B-7'


def test_doubtful_figures_are_reported():
    heads = b'Product,Qty,Rate,Amount\n'
    invoice, = read_invoices(heads + b'Soap,72,10,120\nTotal,,,120\n')
    assert invoice['lines'][0]['warnings'] == ['Quantity \u00d7 rate does not match the amount.']
    invoice, = read_invoices(heads + b'Soap,12,10,120\nTotal,,,500\n')
    assert 'add up to 120.00' in invoice['warnings'][0]
    invoice, = read_invoices(heads + b'Soap,12,10,120\nLess Discount,,,20\nNet amount,,,100\n')
    assert any('separate discount of 20' in x for x in invoice['warnings'])
    invoice, = read_invoices(heads + b'Soap,12,10,120\n')
    assert 'No invoice total' in invoice['warnings'][0]


@pytest.mark.parametrize('payload, message', [
    (b'', 'empty'), (b'hello', 'No invoice items'), (b'\xff\xd8\xff\xe0abc', 'could not be opened'), (b'\xd0\xcf\x11\xe0abc', 'old Excel'), (b'PK\x03\x04junk', 'Excel file'),
    (b'%PDF-1.4 junk', 'PDF'), (pdf([]), 'No text could be read'), (pdf(*[[(10, 10, 'x')]] * 41), 'more than 40'), (b'\x00\x01\x02', 'Upload a PDF')])
def test_unreadable_files_are_explained(payload, message):
    with pytest.raises(UnreadableInvoice, match=message):
        read_invoices(payload)


def test_price_is_before_gst_and_after_discount():
    assert price_line(D(10), D(20), D(200)) == (20, [])
    assert price_line(D(10), D(20), D(210), gst=D(5)) == (20, [])
    assert price_line(D(10), D(20), D(180), discount=D(10), percent=True) == (18, [])
    assert price_line(D(10), D(20), D(150), discount=D(50)) == (15, [])
    assert price_line(D(10), None, None, rate_incl=D(105), gst=D(5)) == (100, [])
    assert price_line(D(10), None, D(200)) == (20, [])
    price, warnings = price_line(D(10), D(20), D(236))
    assert price == 20 and 'include GST' in warnings[0]
    assert price_line(None, D(20), D(236))[1]


def test_headings_and_dates():
    columns = column_map(['S.No', 'Particulars', 'HSN Code', 'MRP', 'Qty', 'Rate (Incl. GST)', 'Rate', 'GST %', 'GST Amt', 'Total Amount'])
    assert columns == {'serial': 0, 'description': 1, 'hsn': 2, 'quantity': 4, 'rate_incl': 5, 'rate': 6, 'gst': 7, 'amount': 9, 'discount_is_percent': False}
    assert column_map(['Aachi Sambar Powder', '50 g', '12', '71.25']) is None
    assert {str(parse_date(x)) for x in ('24-Dec-2026', '24/12/2026', '24.12.26', '2026-12-24', '24th December 2026', 'Dec 24, 2026')} == {'2026-12-24'}
    assert parse_date('99-99-2026') is None


def rice_bill(rows, heads, total, extra=()):
    """The usual bill of a rice mill: bags, weight and a rate per quintal."""
    xs = (40, 70, 250, 310, 380, 450, 550)
    body = [heads, *([str(i), *row] for i, row in enumerate(rows, 1)), *extra, ('', 'Grand Total', '', '', '', total)]
    ys = [150 + 22 * i for i in range(len(body) + 1)]
    return [(200, 30, 'TAX INVOICE'), (40, 50, 'Sri Murugan Rice Mill'), (40, 64, 'Kangayam Road, Tiruppur'), (40, 78, 'GSTIN: 33ABCDE1234F1Z5'),
            (380, 50, 'Bill No: SM/1042'), (380, 64, 'Date: 21-12-2026'), (40, 110, 'Bill to: Chinnu Rice Mundy'), (40, 124, 'GSTIN: 33PQRSX9876K1Z2'), *grid(xs, ys),
            *((xs[c] + 3, ys[r] + 15, value) for r, row in enumerate(body) for c, value in enumerate(row) if value)]


RICE = rice_bill([('26kg LG Brand', '50', '13.00', '3800.00', '49400.00'), ('75kg Kamadenu', '20', '15.00', '6700.00', '100500.00')],
                 ('No', 'Particulars', 'Bags', 'Wt (Qtl)', 'Rate/Qtl', 'Amount'), '150500.00', [('', 'Lorry freight', '', '', '', '600.00')])


def test_rice_bill_with_bags_weight_and_rate_per_quintal():
    bill, = read_invoices(pdf(RICE))
    assert (bill['number'], bill['date'], bill['supplier'], bill['gstins'], bill['total']) == ('SM/1042', date(2026, 12, 21), 'Sri Murugan Rice Mill', ['33ABCDE1234F1Z5', '33PQRSX9876K1Z2'], 150500)
    assert [(x['description'], x['quantity'], x['unit'], x['weight'], x['rate'], x['warnings']) for x in bill['lines']] == [
        ('26kg LG Brand', 50, 'bag', 1300, 988, []), ('75kg Kamadenu', 20, 'bag', 1500, 5025, [])]
    assert len(bill['warnings']) == 1 and '600.00 for lorry freight' in bill['warnings'][0]


def test_weight_columns_in_other_words():
    def one(text):
        return read_invoices(text.encode())[0]['lines'][0]
    line = one('Item,Bags,Kgs,Rate,Amount\n26kg LG Brand,10,260,38,9880\nTotal,,,,9880')
    assert (line['quantity'], line['unit'], line['weight'], line['rate'], line['warnings']) == (10, 'bag', 260, 988, [])
    line = one('Item,Weight (Kg),Rate,Amount\nLoose Sugar,100,42,4200\nTotal,,,4200')
    assert (line['quantity'], line['unit'], line['weight'], line['rate']) == (100, 'kg', None, 42)
    line = one('Item,Qty,Weight,Rate,Amount\nSambar Powder,12,50 g,71.25,855\nTotal,,,,855')
    assert (line['quantity'], line['pack'], line['weight'], line['rate'], line['warnings']) == (12, '50 g', None, D('71.25'), [])
    line = one('Item,No. of Bags,Rate per bag,Amount\n26kg LG Brand,10,988,9880\nTotal,,,9880')
    assert (line['quantity'], line['rate'], line['warnings']) == (10, 988, [])


def picture(page, angle=0, scan=False):
    import pypdfium2
    image = pypdfium2.PdfDocument(pdf(page))[0].render(scale=3).to_pil().convert('L')
    if angle: image = image.rotate(angle, expand=True, fillcolor=255)
    out = BytesIO(); image.convert('RGB').save(out, 'PDF' if scan else 'JPEG', **({} if scan else {'quality': 80}))
    return out.getvalue()


@pytest.mark.parametrize('angle,scan', [(0, False), (1.5, False), (-1.5, False), (0, True)])
def test_photo_and_scan_of_a_bill(angle, scan):
    bill, = read_invoices(picture(RICE, angle, scan))
    assert (bill['number'], bill['date'], bill['total'], bill['gstins'][:1]) == ('SM/1042', date(2026, 12, 21), 150500, ['33ABCDE1234F1Z5'])
    assert [(x['quantity'], x['weight'], x['rate']) for x in bill['lines']] == [(50, 1300, 988), (20, 1500, 5025)]
    assert [normalise(x['description']) for x in bill['lines']] == ['26000g lg brand', '75000g kamadenu']
    assert any('from a photo' in x for x in bill['warnings'])


def test_unreadable_pictures_say_what_to_do():
    from PIL import Image
    out = BytesIO(); Image.new('RGB', (600, 800), 'white').save(out, 'PNG')
    for payload in (out.getvalue(), b'\xff\xd8\xff' + b'broken', b'\0\0\0\x18ftypheic'):
        with pytest.raises(UnreadableInvoice): read_invoices(payload)


def test_matching_uses_remembered_names_and_the_suppliers_own_products():
    goods = [{'variant_id': i, 'product_id': i, 'sku': f'S{i}', 'name': name, 'label': label} for i, name, label in (
        (1, '26kg LG Brand', 'bag'), (2, '26kg LG Gold Brand', 'bag'), (3, 'Sona Masoori', '25 kg'), (4, 'Sona Masoori', '50 kg'))]
    matcher = Matcher(goods, {normalise('lg raw'): 2, normalise('gone'): 99}, own=[4])
    assert matcher.match('26 KGS LG BRAND') == (1, 'name', [])
    assert matcher.match('LG Raw') == (2, 'remembered', [])
    assert matcher.match('anything', code='s3') == (3, 'sku', [])
    assert matcher.match('Sona Masoori') == (4, 'name', [])  # Two sizes, but this supplier sells one.
    assert Matcher(goods).match('Sona Masoori')[0] is None
    assert matcher.match('gone')[0] is None and matcher.match('Toothpaste') == (None, 'none', [])


# --- saving ---

CSV = 'Supplier: Demo Grain & Pantry Supply\nInvoice No: INV-9\nDate: 24-12-2026\nProduct,Pack,Unit,Qty,Free,Rate,Amount\n{}\nTotal,,,,,,{}\n'


def goods():
    with SessionLocal() as db:
        return db.execute(select(Variant.id, Product.name, Variant.label).join(Product, Variant.product_id == Product.id).where(Variant.unit == 'pack').order_by(Variant.id).limit(2)).all()


def on_hand(variant, branch=1):
    with SessionLocal() as db: return db.scalar(select(Stock.on_hand).where(Stock.variant_id == variant, Stock.branch_id == branch))


def cost(variant):
    with SessionLocal() as db: return db.get(Variant, variant).cost_price


def upload(client, content, name='bill.csv', branch=1, **more):
    return client.post(f'{URL}/upload', params={'branch_id': branch, 'filename': name, **more}, content=content)


def sample(number='INV-9'):
    (_, name, label), _ = goods()
    return CSV.format(f'{name},{label},,10,2,60,600\nMystery box,,Case,3,0,240,720', 1320).replace('INV-9', number).encode()


def answer(shown, picks, **changes):
    return {**{k: shown[k] for k in ('supplier_id', 'invoice_number', 'invoice_date')}, 'lines': [
        {'id': line['id'], 'variant_id': pick and pick[0], 'quantity': pick and pick[1], 'unit_cost': pick and pick[2]} for line, pick in zip(shown['lines'], picks)], **changes}


def test_bill_adds_stock_and_cost_is_remembered_and_can_be_undone():
    admin, (first, second) = login(), goods()
    ok(admin.patch(API + f'admin/variants/{first.id}/price', json={'price': '90', 'cost_price': '44'}))
    before = on_hand(first.id), on_hand(second.id)
    ident, = ok(upload(admin, sample()))['ids']
    assert (on_hand(first.id), on_hand(second.id)) == before and upload(admin, sample()).status_code == 409
    shown = ok(admin.get(f'{URL}/{ident}'))
    assert (shown['supplier_id'], shown['invoice_number'], shown['invoice_date'], shown['status'], shown['file_kind']) == (1, 'INV-9', '2026-12-24', 'draft', 'file')
    # Ten paid and two free packs cost 50 each. A case has to be counted by a person.
    assert [(x['variant_id'], x['match'], x['stock_quantity'], x['unit_cost']) for x in shown['lines']] == [(first.id, 'name', '12', '50.00'), (None, 'none', None, None)]
    assert ok(admin.get(f"{URL}/{ident}/lines/{shown['lines'][1]['id']}/fill", params={'variant_id': second.id})) == {'stock_quantity': None, 'unit_cost': None, 'bought': None}

    body, headers = answer(shown, [(first.id, 12, 50), (second.id, 72, 10)]), key()
    assert ok(admin.post(f'{URL}/{ident}/confirm', json=body, headers=headers)) == {'ok': True, 'items': 2, 'left_out': 0}
    ok(admin.post(f'{URL}/{ident}/confirm', json=body, headers=headers))
    assert admin.post(f'{URL}/{ident}/confirm', json=body, headers=key()).status_code == 409
    assert (on_hand(first.id), on_hand(second.id)) == (before[0] + 12, before[1] + 72) and (cost(first.id), cost(second.id)) == (50, 10)
    listed = ok(admin.get(API + 'suppliers/1/products'))
    assert {x['variant_id']: x['last_price'] for x in listed} == {first.id: '50.00', second.id: '10.00'}
    assert next(s for s in ok(admin.get(API + 'suppliers')) if s['id'] == 1)['products'] == 2

    again, = ok(upload(admin, sample() + b'\n,'))['ids']
    refused = admin.post(f'{URL}/{again}/confirm', json=answer(ok(admin.get(f'{URL}/{again}')), [(first.id, 1, 1), None], invoice_number='inv-9'), headers=key())
    assert refused.status_code == 409 and 'already added' in refused.text
    line = ok(admin.get(f'{URL}/{again}'))['lines'][1]
    assert (line['variant_id'], line['match'], line['stock_quantity'], line['unit_cost']) == (second.id, 'remembered', '72', '10.00')

    ok(admin.post(f'{URL}/{ident}/undo', headers=key()))
    assert (on_hand(first.id), on_hand(second.id)) == before and (cost(first.id), cost(second.id)) == (44, None)
    assert admin.post(f'{URL}/{ident}/undo', headers=key()).status_code == 409
    with SessionLocal() as db:
        assert set(db.scalars(select(Purchase.status))) == {'cancelled'} and not db.scalar(select(func.count()).select_from(SupplierItemMatch))
        order = db.scalar(select(Purchase.id))
    assert admin.post(API + f'purchases/{order}/receive', json={'quantity': '1', 'unit_cost': '5'}, headers=key()).status_code == 409
    ok(upload(admin, sample()))


def test_same_product_twice_and_undo_restores_the_first_cost():
    admin, (first, _) = login(), goods()
    ok(admin.patch(API + f'admin/variants/{first.id}/price', json={'price': '90', 'cost_price': '44'}))
    before, content = on_hand(first.id), sample()
    ident, = ok(upload(admin, content, name='C:\\bills\\"Dec" \u0bae.csv'))['ids']
    ok(admin.post(f'{URL}/{ident}/confirm', json=answer(ok(admin.get(f'{URL}/{ident}')), [(first.id, 12, 50), (first.id, 3, 52)]), headers=key()))
    assert on_hand(first.id) == before + 15 and cost(first.id) == 52
    saved = admin.get(f'{URL}/{ident}/file')
    assert saved.content == content and saved.headers['content-disposition'].startswith('attachment;')
    ok(admin.post(f'{URL}/{ident}/undo', headers=key()))
    assert on_hand(first.id) == before and cost(first.id) == 44


def test_undo_is_refused_when_goods_are_gone():
    admin, (first, _) = login(), goods()
    ident, = ok(upload(admin, sample()))['ids']
    ok(admin.post(f'{URL}/{ident}/confirm', json=answer(ok(admin.get(f'{URL}/{ident}')), [(first.id, 12, 50), None]), headers=key()))
    with SessionLocal.begin() as db:
        stock = db.scalar(select(Stock).where(Stock.variant_id == first.id, Stock.branch_id == 1)); stock.on_hand = stock.reserved + stock.damaged + 11
    refused = admin.post(f'{URL}/{ident}/undo', headers=key())
    assert refused.status_code == 409 and first.name in refused.text


def test_one_bad_line_saves_nothing():
    admin, (first, second) = login(), goods()
    before = on_hand(first.id)
    ident, = ok(upload(admin, sample()))['ids']
    shown = ok(admin.get(f'{URL}/{ident}'))
    good = (first.id, 12, 50)
    for picks, status in (([good, (second.id, 0, 1)], 422), ([good, (second.id, '1.5', 1)], 422), ([good, (second.id, 1, 0)], 422), ([good, (second.id, None, 1)], 422), ([good, (99999, 1, 1)], 409), ([None, None], 422)):
        assert admin.post(f'{URL}/{ident}/confirm', json=answer(shown, picks), headers=key()).status_code == status, picks
    body = answer(shown, [good, None])
    for change, status in (({'lines': body['lines'][:1]}, 409), ({'lines': [body['lines'][0]] * 2}, 409), ({'supplier_id': 99}, 404)):
        assert admin.post(f'{URL}/{ident}/confirm', json={**body, **change}, headers=key()).status_code == status
    assert on_hand(first.id) == before and cost(first.id) is None
    ok(admin.post(f'{URL}/{ident}/confirm', json={**body, 'invoice_number': ''}, headers=key()))  # Handwritten bills may have no number.


def test_supplier_is_found_by_gst_number_and_units_are_converted():
    admin = login()
    made = ok(admin.post(API + 'suppliers', json={'name': 'Murugan Traders (new name)', 'details': {'gstin': '33ABCDE1234F1Z5'}}))['id']
    loose = {}
    with SessionLocal.begin() as db:
        for name, unit in (('26kg LG Brand', 'pack'), ('75kg Kamadenu', 'kg')):
            p = Product(name=name, category='Rice'); db.add(p); db.flush()
            v = Variant(product_id=p.id, sku=name[:8], label=unit, unit=unit, price=5000); db.add(v); db.flush(); loose[name] = v.id
            for b in range(1, 5): db.add(Stock(branch_id=b, variant_id=v.id, on_hand=0, reserved=0, damaged=0))
    ident, = ok(upload(admin, pdf(RICE), name='mill.pdf'))['ids']
    shown = ok(admin.get(f'{URL}/{ident}'))
    assert shown['supplier_id'] == made and shown['file_kind'] == 'pdf' and admin.get(f'{URL}/{ident}/file').headers['content-type'] == 'application/pdf'
    # Sold by kg: the weight goes into stock and the price becomes a price per kg.
    assert (shown['lines'][1]['stock_quantity'], shown['lines'][1]['unit_cost']) == ('1500', '67.00')
    other, = ok(upload(admin, b'Item,Weight (Kg),Rate,Amount\n26kg LG Brand,1300,38,49400\nTotal,,,49400', supplier_id=1))['ids']
    line = (lambda d: d['lines'][0] if d['supplier_id'] == 1 else None)(ok(admin.get(f'{URL}/{other}')))
    assert (line['stock_quantity'], line['unit_cost']) == ('50', '988.00')  # 1300 kg is 50 bags of 26 kg.


def test_supplier_products_orders_and_cancelling():
    admin, (first, second) = login(), goods()
    for x in (first, second): ok(admin.post(API + 'suppliers/1/products', json={'variant_ids': [x.id, first.id]}))
    assert {x['variant_id'] for x in ok(admin.get(API + 'suppliers/1/products'))} == {first.id, second.id}
    assert admin.post(API + 'suppliers/1/products', json={'variant_ids': [99999]}).status_code == 404
    ok(admin.delete(API + f'suppliers/1/products/{second.id}'))
    order = {'supplier_id': 1, 'branch_id': 1, 'items': [{'variant_id': first.id, 'quantity': 5, 'unit_cost': 40}, {'variant_id': second.id, 'quantity': 2, 'unit_cost': 30}]}
    bad = {**order, 'items': [order['items'][0], {**order['items'][1], 'quantity': '1.5'}]}
    assert admin.post(API + 'purchases/order', json=bad, headers=key()).status_code == 422 and ok(admin.get(API + 'purchases')) == []
    one, two = ok(admin.post(API + 'purchases/order', json=order, headers=key()))['ids']
    assert {x['variant_id'] for x in ok(admin.get(API + 'suppliers/1/products'))} == {first.id, second.id}
    ident, = ok(upload(admin, sample()))['ids']
    assert [x['id'] for x in ok(admin.get(f'{URL}/{ident}'))['waiting']] == [one, two]
    ok(admin.post(API + f'purchases/{one}/cancel'))
    ok(admin.post(API + f'purchases/{two}/receive', json={'quantity': 1, 'unit_cost': 30}, headers=key()))
    for x in (one, two): assert admin.post(API + f'purchases/{x}/cancel').status_code == 409
    assert admin.post(API + f'purchases/{one}/receive', json={'quantity': 1, 'unit_cost': 40}, headers=key()).status_code == 409


def test_who_may_use_it_and_removing():
    admin, manager, staff, shopper, cashier = (login(x + '@gmail.com') for x in ('admin', 'manager', 'inventory', 'customer', 'cashier'))
    for client in (staff, shopper, cashier):
        assert upload(client, sample()).status_code == 403 and client.get(f'{URL}?branch_id=1').status_code == 403 and client.get(f'{URL}/products').status_code == 403
        assert client.post(API + 'suppliers/1/products', json={'variant_ids': [1]}).status_code == 403
    assert upload(manager, sample(), branch=2).status_code == 403
    ident, = ok(upload(admin, sample(), branch=2))['ids']
    for response in (manager.get(f'{URL}/{ident}'), manager.get(f'{URL}/{ident}/file'), manager.delete(f'{URL}/{ident}'), manager.post(f'{URL}/{ident}/undo', headers=key())): assert response.status_code == 403
    assert ok(manager.get(URL)) == [] and len(ok(admin.get(URL))) == 1
    mine, = ok(upload(manager, sample('INV-10')))['ids']
    ok(manager.delete(f'{URL}/{mine}')); ok(admin.delete(f'{URL}/{ident}'))
    assert ok(admin.get(URL)) == []
    with SessionLocal() as db:
        assert set(db.scalars(select(PurchaseInvoice.status))) == {'removed'} and db.scalar(select(func.count()).select_from(PurchaseInvoiceFile)) == 2
    assert upload(admin, b'x' * 5_000_001).status_code == 422

def test_a_new_bill_is_compared_with_earlier_purchases():
    admin, manager, (first, second) = login(), login('manager@gmail.com'), goods()
    other = ok(admin.post(API + 'suppliers', json={'name': 'Cheaper Mill'}))['id']

    def add(number, on, price, supplier=1, branch=1, quantity=10):
        ident, = ok(upload(admin, sample(number), branch=branch))['ids']
        ok(admin.post(f'{URL}/{ident}/confirm', json=answer(ok(admin.get(f'{URL}/{ident}')), [(first.id, quantity, price), None], supplier_id=supplier, invoice_date=on), headers=key()))
        return ident
    add('A-1', '2026-11-10', 50)
    # Entered later but dated earlier, so it is not the last price.
    older = add('B-1', '2026-10-01', 44, other, 2, 30)
    undone = add('C-1', '2026-12-01', 99); ok(admin.post(f'{URL}/{undone}/undo', headers=key()))
    ok(admin.post(API + 'purchases/order', json={'supplier_id': 1, 'branch_id': 1, 'items': [{'variant_id': first.id, 'quantity': 5, 'unit_cost': 1}]}, headers=key()))  # Nothing arrived yet.
    ident, = ok(upload(admin, sample('D-1')))['ids']
    past = ok(admin.get(f'{URL}/{ident}'))['bought'][str(first.id)]
    assert [(x['date'], x['supplier'], x['bill'], x['quantity'], x['unit_cost']) for x in past['recent']] == [('2026-11-10', 'Demo Grain & Pantry Supply', 'A-1', '10', '50.00'), ('2026-10-01', 'Cheaper Mill', 'B-1', '30', '44.00')]
    assert (past['times'], past['average'], past['lowest']['supplier'], past['lowest']['unit_cost']) == (2, '45.50', 'Cheaper Mill', '44.00')
    line = ok(admin.get(f'{URL}/{ident}'))['lines'][1]['id']
    assert ok(admin.get(f'{URL}/{ident}/lines/{line}/fill', params={'variant_id': first.id}))['bought'] == past
    # A manager compares only with what the own branch paid.
    mine, = ok(upload(manager, sample('E-1')))['ids']
    seen = ok(manager.get(f'{URL}/{mine}'))['bought'][str(first.id)]
    assert (seen['times'], seen['lowest']['unit_cost'], seen['average']) == (1, '50.00', '50.00')
    # A saved bill is compared with what came before it.
    assert ok(admin.get(f'{URL}/{older}'))['bought'][str(first.id)]['times'] == 1
    for n in range(13): add(f'N{n}', f'2026-12-{n + 1:02}', 60 + n)
    long = ok(admin.get(f'{URL}/{ident}'))['bought'][str(first.id)]
    assert (long['times'], len(long['recent']), long['recent'][0]['unit_cost'], long['lowest']['unit_cost']) == (15, 12, '72.00', '44.00')
