from io import StringIO
import pytest
from app.importers.tally_report import inspect


def test_report_tolerates_tally_control_tokens_and_deduplicates_without_database():
    record='<STOCKITEM NAME="Rice"><GUID>one</GUID><BASEUNITS>bag</BASEUNITS><OPENINGBALANCE>1 bag = 30 kg</OPENINGBALANCE><CONVERSION>26</CONVERSION><DENOMINATOR>1</DENOMINATOR><GSTAPPLICABLE>&#4; Applicable</GSTAPPLICABLE></STOCKITEM>'
    data=f'<ENVELOPE><SVCURRENTCOMPANY>Test</SVCURRENTCOMPANY><TALLYMESSAGE>{record}{record}<LEDGER NAME="Customer"><GUID>two</GUID><PARENT>Sundry Debtors</PARENT><LEDGERMOBILE>+91 9876543210</LEDGERMOBILE><ADDRESS>Test\x05</ADDRESS></LEDGER></TALLYMESSAGE></ENVELOPE>'
    report=inspect(StringIO(data))
    assert report['raw_record_counts']['STOCKITEM']==2
    assert report['distinct_record_counts']['STOCKITEM']==1
    assert report['stock_checks']['inconsistent_dual_unit_opening_quantities']==1
    assert report['stock_checks']['items_without_positive_standard_selling_rate']==1
    assert report['ledger_checks']['customers_with_normalizable_mobile']==1
    assert report['raw_control_tokens']==1 and report['encoded_control_tokens']==2


def test_report_rejects_entity_declarations():
    with pytest.raises(ValueError):inspect(StringIO('<!DOCTYPE foo [<!ENTITY x SYSTEM "file:///secret">]><ENVELOPE/>'))


def test_report_counts_price_levels_per_item_not_historical_entry():
    entry='<FULLPRICELIST.LIST><DATE>20230401</DATE><PRICELEVEL>Retail Customer</PRICELEVEL><PRICELEVELLIST.LIST><RATE>270.00/bag</RATE></PRICELEVELLIST.LIST></FULLPRICELIST.LIST>'
    report=inspect(StringIO(f'<ENVELOPE><TALLYMESSAGE><STOCKITEM NAME="Rice"><GUID>one</GUID>{entry}{entry}</STOCKITEM></TALLYMESSAGE></ENVELOPE>'))
    assert report['items_by_positive_price_level']=={'Retail Customer':1}
    assert report['positive_price_level_entries']=={'Retail Customer':2}
    assert report['stock_checks']['items_with_positive_price_level_rate']==1
