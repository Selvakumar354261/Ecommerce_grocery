from datetime import date
from io import StringIO
import xml.etree.ElementTree as ET
import pytest
from sqlalchemy import func,select
from app.core.db import SessionLocal
from app import models as a
from app.models import master_models as m
from app.importers.import_tally import parse,retail_price,fresh_import


def test_price_requires_retail_matching_unit_and_ignores_future():
    entry=lambda d,r: f'<FULLPRICELIST.LIST><DATE>{d}</DATE><PRICELEVEL>Retail Customer</PRICELEVEL><PRICELEVELLIST.LIST><RATE>{r}</RATE></PRICELEVELLIST.LIST></FULLPRICELIST.LIST>'
    node=ET.fromstring('<STOCKITEM><BASEUNITS>bag</BASEUNITS>'+entry('20230101','270/bag')+entry('20990101','500/bag')+entry('20240201','40/kg')+'</STOCKITEM>')
    assert retail_price(node,date(2026,12,4))==270


def test_full_import_preserves_unmapped_records_and_rolls_back():
    xml='<ENVELOPE><SVCURRENTCOMPANY>TEST</SVCURRENTCOMPANY><TALLYMESSAGE><UNIT NAME="bag"><GUID>u</GUID><DECIMALPLACES>0</DECIMALPLACES></UNIT><STOCKITEM NAME="Rice"><GUID>p</GUID><BASEUNITS>bag</BASEUNITS></STOCKITEM><COSTCENTRE NAME="Legacy"><GUID>x</GUID></COSTCENTRE></TALLYMESSAGE></ENVELOPE>'
    company,records,groups=parse(StringIO(xml))
    with SessionLocal() as db:
        before=db.scalar(select(func.count()).select_from(a.Product))
        result=fresh_import(db,company,records,groups,'a'*64,xml.encode(),date(2026,12,4))
        assert result['products_requiring_price_or_unit_review']==1
        assert db.scalar(select(func.count()).select_from(m.TallySourceRecord))==4
        assert db.scalar(select(func.count()).select_from(a.Branch))==0
        assert db.scalar(select(func.count()).select_from(a.User).where(a.User.role!='admin'))==0
        db.rollback()
        assert db.scalar(select(func.count()).select_from(a.Product))==before


def test_import_requires_company_and_rejects_entities():
    with pytest.raises(ValueError):parse(StringIO('<ENVELOPE/>'))
    with pytest.raises(ValueError):parse(StringIO('<!DOCTYPE x><ENVELOPE/>'))
