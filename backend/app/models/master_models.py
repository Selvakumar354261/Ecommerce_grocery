"""Additive legacy-master storage. No import or accounting posting is performed.

Operational Product/Variant/Stock and customer login contracts remain unchanged.
External GUIDs are unique per company and master type, never global identities.
"""
from datetime import date
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, Date, ForeignKey, Integer, JSON, Numeric, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from ..core.db import Base


class MasterIdentity:
    id: Mapped[int] = mapped_column(primary_key=True)
    company_id: Mapped[int] = mapped_column(ForeignKey('master_companies.id'))
    source_guid: Mapped[str] = mapped_column(String(128))
    source_alter_id: Mapped[int | None] = mapped_column()
    source_attributes: Mapped[dict] = mapped_column(JSON, default=dict, server_default='{}')


class TallySourceRecord(Base):
    """Every exported definition, including duplicates and unsupported master types."""
    __tablename__ = 'tally_source_records'
    id: Mapped[int] = mapped_column(primary_key=True)
    source_file_hash: Mapped[str] = mapped_column(String(64), index=True)
    ordinal: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String(100))
    source_guid: Mapped[str | None] = mapped_column(String(128))
    name: Mapped[str | None] = mapped_column(Text)
    xml: Mapped[str] = mapped_column(Text)
    __table_args__ = (UniqueConstraint('source_file_hash', 'ordinal'),)


class MasterCompany(Base):
    __tablename__ = 'master_companies'
    id: Mapped[int] = mapped_column(primary_key=True)
    source_key: Mapped[str] = mapped_column(String(180), unique=True)
    name: Mapped[str] = mapped_column(String(260))
    financial_year_start: Mapped[date | None] = mapped_column(Date)
    financial_year_end: Mapped[date | None] = mapped_column(Date)
    __table_args__ = (CheckConstraint('financial_year_end IS NULL OR financial_year_start IS NULL OR financial_year_end >= financial_year_start', name='ck_master_company_dates'),)


class MasterUnit(MasterIdentity, Base):
    __tablename__ = 'master_units'
    symbol: Mapped[str] = mapped_column(String(80))
    formal_name: Mapped[str | None] = mapped_column(String(180))
    decimal_places: Mapped[int] = mapped_column(Integer, default=0, server_default='0')
    __table_args__ = (UniqueConstraint('company_id', 'source_guid'), UniqueConstraint('company_id', 'symbol'), CheckConstraint('decimal_places BETWEEN 0 AND 6', name='ck_master_unit_precision'))


class MasterStockGroup(MasterIdentity, Base):
    __tablename__ = 'master_stock_groups'
    name: Mapped[str] = mapped_column(String(260))
    parent_id: Mapped[int | None] = mapped_column(ForeignKey('master_stock_groups.id'))
    __table_args__ = (UniqueConstraint('company_id', 'source_guid'), CheckConstraint('parent_id IS NULL OR parent_id != id', name='ck_master_stock_group_parent'))


class MasterLedgerGroup(MasterIdentity, Base):
    __tablename__ = 'master_ledger_groups'
    name: Mapped[str] = mapped_column(String(260))
    parent_id: Mapped[int | None] = mapped_column(ForeignKey('master_ledger_groups.id'))
    __table_args__ = (UniqueConstraint('company_id', 'source_guid'), CheckConstraint('parent_id IS NULL OR parent_id != id', name='ck_master_ledger_group_parent'))


class MasterLedger(MasterIdentity, Base):
    __tablename__ = 'master_ledgers'
    name: Mapped[str] = mapped_column(String(260))
    group_id: Mapped[int | None] = mapped_column(ForeignKey('master_ledger_groups.id'))
    phone: Mapped[str | None] = mapped_column(String(100))
    mobile: Mapped[str | None] = mapped_column(String(100))
    email: Mapped[str | None] = mapped_column(String(260))
    address: Mapped[str | None] = mapped_column(Text)
    gstin: Mapped[str | None] = mapped_column(String(30))
    gst_registration_type: Mapped[str | None] = mapped_column(String(100))
    bill_wise: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    credit_limit: Mapped[Decimal | None] = mapped_column(Numeric(20, 4))
    credit_days: Mapped[int | None] = mapped_column(Integer)
    # Links are optional: a legacy party need not have a valid login mobile.
    customer_id: Mapped[int | None] = mapped_column(ForeignKey('pos_customers.id'))
    account_id: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    supplier_id: Mapped[int | None] = mapped_column(ForeignKey('suppliers.id'))
    __table_args__ = (UniqueConstraint('company_id', 'source_guid'), CheckConstraint('credit_limit IS NULL OR credit_limit >= 0', name='ck_master_ledger_credit_limit'), CheckConstraint('credit_days IS NULL OR credit_days >= 0', name='ck_master_ledger_credit_days'))


class MasterLocation(MasterIdentity, Base):
    __tablename__ = 'master_locations'
    name: Mapped[str] = mapped_column(String(260))
    parent_id: Mapped[int | None] = mapped_column(ForeignKey('master_locations.id'))
    branch_id: Mapped[int | None] = mapped_column(ForeignKey('branches.id'))
    __table_args__ = (UniqueConstraint('company_id', 'source_guid'), CheckConstraint('parent_id IS NULL OR parent_id != id', name='ck_master_location_parent'))


class MasterStockItem(MasterIdentity, Base):
    __tablename__ = 'master_stock_items'
    name: Mapped[str] = mapped_column(String(260))
    aliases: Mapped[list] = mapped_column(JSON, default=list, server_default='[]')
    group_id: Mapped[int | None] = mapped_column(ForeignKey('master_stock_groups.id'))
    base_unit_id: Mapped[int | None] = mapped_column(ForeignKey('master_units.id'))
    alternate_unit_id: Mapped[int | None] = mapped_column(ForeignKey('master_units.id'))
    conversion_numerator: Mapped[Decimal | None] = mapped_column(Numeric(20, 8))
    conversion_denominator: Mapped[Decimal | None] = mapped_column(Numeric(20, 8))
    variant_id: Mapped[int | None] = mapped_column(ForeignKey('variants.id'), unique=True)
    batch_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    perishable: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    __table_args__ = (
        UniqueConstraint('company_id', 'source_guid'),
        CheckConstraint('(alternate_unit_id IS NULL AND conversion_numerator IS NULL AND conversion_denominator IS NULL) OR (base_unit_id IS NOT NULL AND alternate_unit_id IS NOT NULL AND alternate_unit_id != base_unit_id AND conversion_numerator IS NOT NULL AND conversion_numerator > 0 AND conversion_denominator IS NOT NULL AND conversion_denominator > 0)', name='ck_master_item_conversion'),
    )


class MasterTaxDetail(Base):
    __tablename__ = 'master_tax_details'
    id: Mapped[int] = mapped_column(primary_key=True)
    stock_item_id: Mapped[int | None] = mapped_column(ForeignKey('master_stock_items.id'))
    stock_group_id: Mapped[int | None] = mapped_column(ForeignKey('master_stock_groups.id'))
    effective_from: Mapped[date] = mapped_column(Date)
    hsn_code: Mapped[str | None] = mapped_column(String(32))
    taxability: Mapped[str | None] = mapped_column(String(100))
    source_attributes: Mapped[dict] = mapped_column(JSON, default=dict, server_default='{}')
    # Source tax details are preserved, not used as an implicit tax calculator.
    __table_args__ = (CheckConstraint('(stock_item_id IS NOT NULL AND stock_group_id IS NULL) OR (stock_item_id IS NULL AND stock_group_id IS NOT NULL)', name='ck_master_tax_owner'),)


class MasterOpeningStock(Base):
    __tablename__ = 'master_opening_stock'
    id: Mapped[int] = mapped_column(primary_key=True)
    stock_item_id: Mapped[int] = mapped_column(ForeignKey('master_stock_items.id'))
    location_id: Mapped[int | None] = mapped_column(ForeignKey('master_locations.id'))
    as_of: Mapped[date] = mapped_column(Date)
    quantity: Mapped[Decimal | None] = mapped_column(Numeric(20, 6))
    alternate_quantity: Mapped[Decimal | None] = mapped_column(Numeric(20, 6))
    rate: Mapped[Decimal | None] = mapped_column(Numeric(20, 6))
    value: Mapped[Decimal | None] = mapped_column(Numeric(20, 4))
    source_quantity: Mapped[str | None] = mapped_column(Text)
    source_rate: Mapped[str | None] = mapped_column(Text)
    source_value: Mapped[str | None] = mapped_column(Text)
    # Signed legacy values are allowed here, not in operational available stock.
    __table_args__ = (UniqueConstraint('stock_item_id', 'location_id', 'as_of', postgresql_nulls_not_distinct=True),)


class MasterOpeningBalance(Base):
    __tablename__ = 'master_opening_balances'
    id: Mapped[int] = mapped_column(primary_key=True)
    ledger_id: Mapped[int] = mapped_column(ForeignKey('master_ledgers.id'))
    as_of: Mapped[date] = mapped_column(Date)
    amount: Mapped[Decimal] = mapped_column(Numeric(20, 4))
    source_value: Mapped[str | None] = mapped_column(Text)
    __table_args__ = (UniqueConstraint('ledger_id', 'as_of'),)


class MasterVoucherType(MasterIdentity, Base):
    __tablename__ = 'master_voucher_types'
    name: Mapped[str] = mapped_column(String(260))
    parent_name: Mapped[str | None] = mapped_column(String(260))
    __table_args__ = (UniqueConstraint('company_id', 'source_guid'),)
