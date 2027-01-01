from datetime import date as _date, datetime, timezone
from decimal import Decimal
from sqlalchemy import Boolean, CheckConstraint, Date as _Date, DateTime, ForeignKey, Index, Integer, JSON, LargeBinary, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from ..core.db import Base

# Register additive master tables in the shared metadata used by Alembic/tests.
from . import master_models
from . import commission_models

def now():
    return datetime.now(timezone.utc)

class Branch(Base):
    __tablename__ = 'branches'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    address: Mapped[str] = mapped_column(String(500))
    latitude: Mapped[float] = mapped_column(Numeric(10, 7))
    longitude: Mapped[float] = mapped_column(Numeric(10, 7))
    radius_km: Mapped[Decimal] = mapped_column(Numeric(8, 2), default=10)
    delivery_fee: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=30)
    delivery_slabs: Mapped[list] = mapped_column(JSON, default=list, server_default='[]')
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    accepting_orders: Mapped[bool] = mapped_column(Boolean, default=True)
    hours: Mapped[str] = mapped_column(String(120), default='09:00–21:00')
    gstin: Mapped[str] = mapped_column(String(15), default='', server_default='')


class VehicleType(Base):
    __tablename__ = 'vehicle_types'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    name_key: Mapped[str] = mapped_column(String(240), unique=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default='true')
    delivery_slabs: Mapped[list] = mapped_column(JSON, default=list, server_default='[]')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class User(Base):
    __tablename__ = 'users'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str | None] = mapped_column(String(180), unique=True)
    phone: Mapped[str | None] = mapped_column(String(20), unique=True)
    password_hash: Mapped[str | None] = mapped_column(String(256))
    role: Mapped[str] = mapped_column(String(20), default='customer')
    branch_id: Mapped[int | None] = mapped_column(ForeignKey('branches.id'))
    active: Mapped[bool] = mapped_column(Boolean, default=True)

class CustomerCart(Base):
    __tablename__='customer_carts'
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'),primary_key=True)
    items: Mapped[list] = mapped_column(JSON,default=list)
    version: Mapped[int] = mapped_column(Integer,default=0)

class CustomerAddress(Base):
    __tablename__ = 'customer_addresses'
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    label: Mapped[str] = mapped_column(String(80))
    address: Mapped[str] = mapped_column(String(500))
    phone: Mapped[str | None] = mapped_column(String(10))
    latitude: Mapped[Decimal] = mapped_column(Numeric(10,7))
    longitude: Mapped[Decimal] = mapped_column(Numeric(10,7))
    __table_args__ = (CheckConstraint('latitude >= -90 AND latitude <= 90'), CheckConstraint('longitude >= -180 AND longitude <= 180'))

class Session(Base):
    __tablename__ = 'sessions'
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    csrf: Mapped[str] = mapped_column(String(80))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))

class LoginAttempt(Base):
    __tablename__ = 'login_attempts'
    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    count: Mapped[int] = mapped_column(default=0)
    window: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class MobileOTP(Base):
    __tablename__ = 'mobile_otps'
    phone: Mapped[str] = mapped_column(String(20), primary_key=True)
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    sent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    attempts: Mapped[int] = mapped_column(default=0)

class SystemSetting(Base):
    __tablename__ = 'system_settings'
    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[str] = mapped_column(String(500))
    updated_by: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Product(Base):
    __tablename__ = 'products'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(180))
    category: Mapped[str] = mapped_column(String(80), index=True)
    description: Mapped[str] = mapped_column(String(1000), default='')
    tone: Mapped[str] = mapped_column(String(20), default='sage')
    active: Mapped[bool] = mapped_column(Boolean, default=True)

class ProductImage(Base):
    """A photo in two sizes. The lowest position is the main photo."""
    __tablename__ = 'product_images'
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey('products.id'))
    position: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64))
    small: Mapped[bytes] = mapped_column(LargeBinary)
    large: Mapped[bytes] = mapped_column(LargeBinary)
    created_by: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    __table_args__ = (UniqueConstraint('product_id', 'sha256', name='uq_product_image_once'),)

class Variant(Base):
    __tablename__ = 'variants'
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey('products.id'), index=True)
    sku: Mapped[str] = mapped_column(String(60), unique=True)
    label: Mapped[str] = mapped_column(String(80))
    unit: Mapped[str] = mapped_column(String(20))
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    wholesale_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    cost_price: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    retail_price_slabs: Mapped[list] = mapped_column(JSON,default=list,server_default='[]')
    wholesale_price_slabs: Mapped[list] = mapped_column(JSON,default=list,server_default='[]')
    min_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=1)
    step: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=1)
    max_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=100)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    __table_args__ = (CheckConstraint('price > 0 AND step > 0 AND min_qty > 0 AND max_qty >= min_qty'),CheckConstraint('wholesale_price IS NULL OR wholesale_price > 0',name='ck_variant_wholesale_price'),CheckConstraint('cost_price IS NULL OR cost_price > 0',name='ck_variant_cost_price'))

class Stock(Base):
    __tablename__ = 'stock'
    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'), index=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey('variants.id'), index=True)
    on_hand: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=0)
    reserved: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=0)
    damaged: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=0)
    reorder: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=5)
    __table_args__ = (UniqueConstraint('branch_id', 'variant_id'), CheckConstraint('on_hand >= 0 AND reserved >= 0 AND damaged >= 0 AND on_hand >= reserved + damaged'))

class Movement(Base):
    __tablename__ = 'movements'
    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'), index=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey('variants.id'))
    delta: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    kind: Mapped[str] = mapped_column(String(40))
    reference: Mapped[str] = mapped_column(String(100))
    reason: Mapped[str] = mapped_column(String(500), default='')
    actor_id: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Order(Base):
    __tablename__ = 'orders'
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'), index=True)
    method: Mapped[str] = mapped_column(String(20))
    address: Mapped[str] = mapped_column(String(500), default='')
    latitude: Mapped[Decimal | None] = mapped_column(Numeric(10, 7))
    longitude: Mapped[Decimal | None] = mapped_column(Numeric(10, 7))
    phone: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(30), default='placed')
    payment_status: Mapped[str] = mapped_column(String(20), default='unpaid')
    subtotal: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    delivery_fee: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    discount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, server_default='0')
    offer_id: Mapped[int | None] = mapped_column(ForeignKey('offers.id'))
    offer_name: Mapped[str | None] = mapped_column(String(120))
    voucher_code: Mapped[str | None] = mapped_column(String(40))
    pickup_code: Mapped[str] = mapped_column(String(8))
    reserved_active: Mapped[bool] = mapped_column(Boolean, default=True)
    coverage_approval_required: Mapped[bool] = mapped_column(Boolean, default=False)
    delivery_distance_km: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    approval_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    coverage_approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    coverage_approved_by: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    estimated_delivery_days: Mapped[int | None] = mapped_column(Integer)
    assigned_delivery_user_id: Mapped[int | None] = mapped_column(ForeignKey('users.id'),index=True)
    vehicle_type_id: Mapped[int | None] = mapped_column(ForeignKey('vehicle_types.id',name='fk_orders_vehicle_type'))
    vehicle_name: Mapped[str | None] = mapped_column(String(80))
    vehicle_priced: Mapped[bool] = mapped_column(Boolean, default=False, server_default='false')
    delivery_assigned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    driver_latitude: Mapped[Decimal | None] = mapped_column(Numeric(10, 7))
    driver_longitude: Mapped[Decimal | None] = mapped_column(Numeric(10, 7))
    driver_location_updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)

class Offer(Base):
    __tablename__ = 'offers'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    code: Mapped[str | None] = mapped_column(String(40), unique=True)
    discount_type: Mapped[str] = mapped_column(String(20))
    value: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    rules: Mapped[dict] = mapped_column(JSON, default=dict, server_default='{}')
    channel: Mapped[str] = mapped_column(String(20), default='both', server_default='both')
    customer_group: Mapped[str] = mapped_column(String(20), default='all', server_default='all')
    customer_mobiles: Mapped[list] = mapped_column(JSON, default=list, server_default='[]')
    min_spend: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, server_default='0')
    max_discount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    branch_ids: Mapped[list] = mapped_column(JSON, default=list, server_default='[]')
    categories: Mapped[list] = mapped_column(JSON, default=list, server_default='[]')
    product_ids: Mapped[list] = mapped_column(JSON, default=list, server_default='[]')
    variant_ids: Mapped[list] = mapped_column(JSON, default=list, server_default='[]')
    starts_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    total_limit: Mapped[int | None] = mapped_column(Integer)
    per_customer_limit: Mapped[int | None] = mapped_column(Integer)
    active: Mapped[bool] = mapped_column(Boolean, default=True, server_default='true')
    __table_args__ = (CheckConstraint("discount_type IN ('fixed','percent','buy_get','combo','tiers') AND (discount_type = 'tiers') = (value IS NULL) AND (value IS NULL OR value > 0) AND (discount_type != 'percent' OR value <= 99) AND (discount_type != 'buy_get' OR value <= 100) AND channel IN ('both','counter','online') AND customer_group IN ('all','new','retailer','wholesaler','selected') AND min_spend >= 0 AND (max_discount IS NULL OR max_discount > 0) AND (total_limit IS NULL OR total_limit > 0) AND (per_customer_limit IS NULL OR per_customer_limit > 0) AND (starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at)", name='ck_offer_rules'),)


class OfferRedemption(Base):
    """One use of an offer, on an online order or on a counter bill."""
    __tablename__ = 'offer_redemptions'
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int | None] = mapped_column(ForeignKey('orders.id'), unique=True)
    sale_id: Mapped[int | None] = mapped_column(ForeignKey('sales.id'), unique=True)
    offer_id: Mapped[int] = mapped_column(ForeignKey('offers.id'), index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey('users.id'), index=True)
    mobile: Mapped[str | None] = mapped_column(String(20), index=True)
    discount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    __table_args__ = (CheckConstraint('discount > 0', name='ck_offer_redemption_discount'),CheckConstraint('(order_id IS NULL) != (sale_id IS NULL)', name='ck_offer_redemption_source'))


class OrderCollection(Base):
    __tablename__ = 'order_collections'
    order_id: Mapped[int] = mapped_column(ForeignKey('orders.id'), primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    payment_method: Mapped[str] = mapped_column(String(20))
    payments: Mapped[list] = mapped_column(JSON)
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    amount_tendered: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    change_due: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class OrderItem(Base):
    __tablename__ = 'order_items'
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey('orders.id'), index=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey('variants.id'))
    name: Mapped[str] = mapped_column(String(260))
    unit: Mapped[str] = mapped_column(String(20))
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    line_total: Mapped[Decimal] = mapped_column(Numeric(12, 2))

class OrderEvent(Base):
    __tablename__ = 'order_events'
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey('orders.id'), index=True)
    status: Mapped[str] = mapped_column(String(30))
    note: Mapped[str] = mapped_column(String(500), default='')
    actor_id: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class POSCustomer(Base):
    __tablename__ = 'pos_customers'
    id: Mapped[int] = mapped_column(primary_key=True)
    mobile: Mapped[str] = mapped_column(String(10), unique=True, index=True)
    public_code: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    address: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    ration_card_number: Mapped[str | None] = mapped_column(String(50), nullable=True)
    referred_by_mobile: Mapped[str | None] = mapped_column(String(10), nullable=True)
    customer_type: Mapped[str] = mapped_column(String(20), default='retailer', server_default='retailer')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Sale(Base):
    __tablename__ = 'sales'
    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    shift_id: Mapped[int] = mapped_column(ForeignKey('shifts.id'), index=True)
    total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    subtotal: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    offer_id: Mapped[int | None] = mapped_column(ForeignKey('offers.id'))
    offer_name: Mapped[str | None] = mapped_column(String(120))
    voucher_code: Mapped[str | None] = mapped_column(String(40))
    offer_discount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, server_default='0')
    reward_discount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, server_default='0')
    refunded: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    payment_method: Mapped[str] = mapped_column(String(20), default='cash')
    amount_tendered: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    change_due: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    customer_id: Mapped[int | None] = mapped_column(ForeignKey('pos_customers.id'), index=True)
    customer_name: Mapped[str] = mapped_column(String(100))
    customer_mobile: Mapped[str] = mapped_column(String(10), index=True)
    customer_code: Mapped[str] = mapped_column(String(20))
    customer_type: Mapped[str] = mapped_column(String(20), default='retailer', server_default='retailer')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)

class SaleItem(Base):
    __tablename__ = 'sale_items'
    id: Mapped[int] = mapped_column(primary_key=True)
    sale_id: Mapped[int] = mapped_column(ForeignKey('sales.id'), index=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey('variants.id'))
    name: Mapped[str] = mapped_column(String(260))
    unit: Mapped[str] = mapped_column(String(20))
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    returned: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=0)
    price: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    line_total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    offer_discount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, server_default='0')
    reward_discount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0, server_default='0')

class ReferralRewardEntry(Base):
    __tablename__='referral_reward_entries'
    id: Mapped[int] = mapped_column(primary_key=True)
    mobile: Mapped[str] = mapped_column(String(10), index=True)
    sale_id: Mapped[int] = mapped_column(ForeignKey('sales.id'), index=True)
    buyer_id: Mapped[int | None] = mapped_column(ForeignKey('pos_customers.id'), index=True)
    kind: Mapped[str] = mapped_column(String(30))
    amount: Mapped[Decimal] = mapped_column(Numeric(14,2))
    operation_key: Mapped[str] = mapped_column(String(120), unique=True)
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class SalePayment(Base):
    __tablename__ = 'sale_payments'
    __table_args__ = (UniqueConstraint('sale_id','method',name='uq_sale_payment_method'),)
    id: Mapped[int] = mapped_column(primary_key=True)
    sale_id: Mapped[int] = mapped_column(ForeignKey('sales.id',ondelete='CASCADE'),index=True)
    method: Mapped[str] = mapped_column(String(20))
    amount: Mapped[Decimal] = mapped_column(Numeric(12,2))

class ReturnExchange(Base):
    __tablename__ = 'return_exchanges'
    id: Mapped[int] = mapped_column(primary_key=True)
    sale_id: Mapped[int] = mapped_column(ForeignKey('sales.id'), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    shift_id: Mapped[int] = mapped_column(ForeignKey('shifts.id'), index=True)
    customer_code: Mapped[str] = mapped_column(String(20))
    kind: Mapped[str] = mapped_column(String(20))
    returned_items: Mapped[list] = mapped_column(JSON)
    replacement_items: Mapped[list] = mapped_column(JSON)
    return_total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    replacement_total: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    amount_due: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    refund_due: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    settlement_method: Mapped[str] = mapped_column(String(20))
    amount_tendered: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    change_due: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    reason: Mapped[str] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Transfer(Base):
    __tablename__ = 'transfers'
    id: Mapped[int] = mapped_column(primary_key=True)
    source_id: Mapped[int] = mapped_column(ForeignKey('branches.id'))
    target_id: Mapped[int] = mapped_column(ForeignKey('branches.id'))
    variant_id: Mapped[int] = mapped_column(ForeignKey('variants.id'))
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    received: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=0)
    status: Mapped[str] = mapped_column(String(30), default='in_transit')
    actor_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Supplier(Base):
    __tablename__ = 'suppliers'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(180))
    phone: Mapped[str] = mapped_column(String(30), default='')
    address: Mapped[str] = mapped_column(String(500), default='')

class Purchase(Base):
    __tablename__ = 'purchases'
    id: Mapped[int] = mapped_column(primary_key=True)
    supplier_id: Mapped[int] = mapped_column(ForeignKey('suppliers.id'))
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'))
    variant_id: Mapped[int] = mapped_column(ForeignKey('variants.id'))
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    received: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=0)
    unit_cost: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    status: Mapped[str] = mapped_column(String(30), default='ordered')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class SupplierProduct(Base):
    """What a supplier sells to the shop."""
    __tablename__ = 'supplier_products'
    supplier_id: Mapped[int] = mapped_column(ForeignKey('suppliers.id'), primary_key=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey('variants.id'), primary_key=True)

class SupplierItemMatch(Base):
    """How a supplier prints a product on its bills, remembered from the last bill."""
    __tablename__ = 'supplier_item_matches'
    supplier_id: Mapped[int] = mapped_column(ForeignKey('suppliers.id'), primary_key=True)
    item_key: Mapped[str] = mapped_column(String(400), primary_key=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey('variants.id'))
    factor: Mapped[Decimal] = mapped_column(Numeric(18, 8))

class PurchaseInvoiceFile(Base):
    __tablename__ = 'purchase_invoice_files'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    sha256: Mapped[str] = mapped_column(String(64), index=True)
    content: Mapped[bytes] = mapped_column(LargeBinary)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class PurchaseInvoice(Base):
    __tablename__ = 'purchase_invoices'
    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'), index=True)
    file_id: Mapped[int] = mapped_column(ForeignKey('purchase_invoice_files.id'))
    file_position: Mapped[int] = mapped_column(Integer)
    supplier_id: Mapped[int | None] = mapped_column(ForeignKey('suppliers.id'))
    supplier_text: Mapped[str] = mapped_column(String(180), default='')
    supplier_gstin: Mapped[str] = mapped_column(String(30), default='')
    invoice_number: Mapped[str] = mapped_column(String(60), default='')
    invoice_date: Mapped[_date | None] = mapped_column(_Date)
    total: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    status: Mapped[str] = mapped_column(String(20), default='draft')
    warnings: Mapped[list] = mapped_column(JSON, default=list)
    created_by: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    confirmed_by: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_by: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (CheckConstraint("status IN ('draft','confirmed','cancelled','removed')", name='ck_purchase_invoice_status'),)

class PurchaseInvoiceLine(Base):
    __tablename__ = 'purchase_invoice_lines'
    id: Mapped[int] = mapped_column(primary_key=True)
    invoice_id: Mapped[int] = mapped_column(ForeignKey('purchase_invoices.id'), index=True)
    # As printed on the bill; never changed afterwards.
    description: Mapped[str] = mapped_column(String(300))
    pack: Mapped[str] = mapped_column(String(80), default='')
    code: Mapped[str] = mapped_column(String(60), default='')
    unit: Mapped[str] = mapped_column(String(20), default='')
    quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    free: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=0)
    weight: Mapped[Decimal | None] = mapped_column(Numeric(14, 3))
    rate: Mapped[Decimal] = mapped_column(Numeric(16, 4))
    amount: Mapped[Decimal] = mapped_column(Numeric(16, 2))
    warnings: Mapped[list] = mapped_column(JSON, default=list)
    # What went into stock once the bill was confirmed.
    purchase_id: Mapped[int | None] = mapped_column(ForeignKey('purchases.id'))
    product_name: Mapped[str] = mapped_column(String(300), default='')
    previous_cost: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))

class Audit(Base):
    __tablename__ = 'audit'
    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    action: Mapped[str] = mapped_column(String(80))
    reference: Mapped[str] = mapped_column(String(100))
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

class Idempotency(Base):
    __tablename__ = 'idempotency'
    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    operation: Mapped[str] = mapped_column(String(80))
    key: Mapped[str] = mapped_column(String(100))
    fingerprint: Mapped[str] = mapped_column(String(64))
    response: Mapped[dict] = mapped_column(JSON)
    __table_args__ = (UniqueConstraint('actor_id','operation','key'),)

class Shift(Base):
    __tablename__ = 'shifts'
    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'), index=True)
    opening_cash: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    counted_cash: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    expected_cash: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    variance: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    counted_card: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    expected_card: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    card_variance: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    counted_upi: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    expected_upi: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    upi_variance: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closure_status: Mapped[str] = mapped_column(String(20),default='open')
    closure_requested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    shortage_reason: Mapped[str | None] = mapped_column(String(500))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approved_by: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    client_ip: Mapped[str | None] = mapped_column(String(45))
    system_info: Mapped[str | None] = mapped_column(String(200))

class Expense(Base):
    __tablename__ = 'expenses'
    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'))
    category: Mapped[str] = mapped_column(String(40))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    spent_on: Mapped[_date] = mapped_column(_Date)
    paid_to: Mapped[str] = mapped_column(String(120), default='')
    note: Mapped[str] = mapped_column(String(500), default='')
    method: Mapped[str] = mapped_column(String(10))
    # Set when the cash came out of a cashier's till.
    shift_id: Mapped[int | None] = mapped_column(ForeignKey('shifts.id'), index=True)
    created_by: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    removed_by: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    removed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    remove_reason: Mapped[str | None] = mapped_column(String(300))
    __table_args__ = (Index('ix_expenses_branch_day', 'branch_id', 'spent_on'), CheckConstraint('amount > 0', name='ck_expense_amount'), CheckConstraint("method IN ('cash','upi','card','bank')", name='ck_expense_method'), CheckConstraint("shift_id IS NULL OR method='cash'", name='ck_expense_till_cash'))

class ExpenseBill(Base):
    __tablename__ = 'expense_bills'
    expense_id: Mapped[int] = mapped_column(ForeignKey('expenses.id'), primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    content: Mapped[bytes] = mapped_column(LargeBinary)

class CountRequest(Base):
    __tablename__ = 'count_requests'
    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey('branches.id'))
    variant_id: Mapped[int] = mapped_column(ForeignKey('variants.id'))
    actor_id: Mapped[int] = mapped_column(ForeignKey('users.id'))
    approver_id: Mapped[int | None] = mapped_column(ForeignKey('users.id'))
    system_quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    counted_quantity: Mapped[Decimal] = mapped_column(Numeric(14, 3))
    reason: Mapped[str] = mapped_column(String(500))
    status: Mapped[str] = mapped_column(String(20), default='pending')
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

