"""Versioned cashier rates and immutable daily earning approvals."""
from datetime import date,datetime,timezone
from decimal import Decimal
from sqlalchemy import CheckConstraint,Date,DateTime,ForeignKey,JSON,Numeric,String,UniqueConstraint
from sqlalchemy.orm import Mapped,mapped_column
from ..core.db import Base


def now():return datetime.now(timezone.utc)


class CashierCommissionRule(Base):
    __tablename__='cashier_commission_rules'
    id: Mapped[int] = mapped_column(primary_key=True)
    cashier_id: Mapped[int] = mapped_column(ForeignKey('users.id'),index=True)
    effective_date: Mapped[date] = mapped_column(Date,index=True)
    percentage: Mapped[Decimal] = mapped_column(Numeric(5,2))
    product_ids: Mapped[list] = mapped_column(JSON,default=list,server_default='[]')
    product_rates: Mapped[list] = mapped_column(JSON,default=list,server_default='[]')
    created_by: Mapped[int] = mapped_column(ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),default=now)
    __table_args__=(CheckConstraint('percentage >= 0 AND percentage <= 100',name='ck_cashier_commission_percentage'),)


class CashierCommissionDay(Base):
    __tablename__='cashier_commission_days'
    id: Mapped[int] = mapped_column(primary_key=True)
    cashier_id: Mapped[int] = mapped_column(ForeignKey('users.id'),index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'),index=True)
    earning_date: Mapped[date] = mapped_column(Date,index=True)
    gross_sales: Mapped[Decimal] = mapped_column(Numeric(14,2))
    eligible_sales: Mapped[Decimal] = mapped_column(Numeric(14,2))
    commission: Mapped[Decimal] = mapped_column(Numeric(14,2))
    fingerprint: Mapped[str] = mapped_column(String(64))
    snapshot: Mapped[dict] = mapped_column(JSON)
    approved_by: Mapped[int] = mapped_column(ForeignKey('users.id'))
    approved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True),default=now)
    note: Mapped[str] = mapped_column(String(500),default='')
    __table_args__=(UniqueConstraint('cashier_id','branch_id','earning_date',name='uq_cashier_commission_day'),CheckConstraint('gross_sales >= 0 AND eligible_sales >= 0 AND commission >= 0',name='ck_cashier_commission_amounts'))
