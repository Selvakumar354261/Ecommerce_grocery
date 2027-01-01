from decimal import Decimal
from typing import Literal
from pydantic import BaseModel, Field, model_validator

Qty = Decimal

class LoginIn(BaseModel):
    email: str = Field(min_length=3,max_length=180)
    password: str = Field(min_length=1,max_length=128)

class RegisterIn(LoginIn):
    name: str = Field(min_length=2,max_length=100)
    password: str = Field(min_length=10,max_length=128)

class OTPRequestIn(BaseModel):
    phone: str = Field(pattern=r'^[6-9][0-9]{9}$')

class OTPVerifyIn(OTPRequestIn):
    otp: str = Field(pattern=r'^[0-9]{6}$')
    name: str | None = Field(default=None,max_length=100)
    email: str | None = Field(default=None,max_length=180)

class LineIn(BaseModel):
    variant_id: int = Field(gt=0)
    quantity: Decimal = Field(gt=0,le=100000,max_digits=14,decimal_places=3)

class CartIn(BaseModel):
    items: list[LineIn] = Field(min_length=1,max_length=100)
    @model_validator(mode='after')
    def unique(self):
        if len({x.variant_id for x in self.items}) != len(self.items):
            raise ValueError('Combine quantities for the same variant into one line.')
        return self

class SavedCartIn(BaseModel):
    items: list[LineIn] = Field(default_factory=list,max_length=100)
    version: int = Field(ge=0)
    @model_validator(mode='after')
    def unique_items(self):
        if len({x.variant_id for x in self.items})!=len(self.items):raise ValueError('Each selling option must appear only once.')
        return self

class CartMergeIn(BaseModel):
    items: list[LineIn] = Field(default_factory=list,max_length=100)

class EligibilityIn(CartIn):
    voucher_code: str = Field(default='',max_length=40)
    method: Literal['delivery','pickup']
    latitude: float = Field(ge=-90,le=90)
    longitude: float = Field(ge=-180,le=180)

class OrderIn(EligibilityIn):
    expected_discount: Decimal | None = Field(default=None,ge=0,max_digits=12,decimal_places=2)
    branch_id: int = Field(gt=0)
    address: str = Field(default='',max_length=500)
    phone: str = Field(pattern=r'^\+?[0-9 ()-]{8,20}$')
    expected_subtotal: Decimal | None = Field(default=None,ge=0,max_digits=12,decimal_places=2)
    expected_delivery_fee: Decimal | None = Field(default=None,ge=0,max_digits=12,decimal_places=2)

class OrderVehicleIn(BaseModel):
    vehicle_type_id: int = Field(gt=0)

class TransitionIn(BaseModel):
    action: Literal['approve_coverage','reject_coverage','reject','confirm','prepare','ready','dispatch','deliver','collect','cancel','retry_delivery','cancel_delivery']
    pickup_code: str = Field(default='',max_length=6,pattern=r'^(?:|[0-9]{6})$')
    note: str = Field(default='',max_length=500)
    delivery_charge: Decimal | None = Field(default=None,ge=0,le=100000,max_digits=12,decimal_places=2)
    estimated_delivery_days: int | None = Field(default=None,ge=1,le=60)
    vehicle_type_id: int | None = Field(default=None,gt=0)
    @model_validator(mode='after')
    def approval_details(self):
        if self.action=='approve_coverage' and (self.delivery_charge is None or self.estimated_delivery_days is None):
            raise ValueError('Delivery charge and estimated delivery days are required for approval.')
        if self.action in ('reject_coverage','reject') and len(self.note.strip())<3:
            raise ValueError('Enter a rejection reason for the customer.')
        if self.action in ('retry_delivery','cancel_delivery') and len(self.note.strip())<3:
            raise ValueError('Enter what happened with this delivery.')
        if self.action!='approve_coverage' and (self.delivery_charge is not None or self.estimated_delivery_days is not None):
            raise ValueError('Delivery details are only accepted during coverage approval.')
        if self.action!='confirm' and self.vehicle_type_id is not None:
            raise ValueError('The vehicle is chosen while accepting the order.')
        return self

class SalePaymentIn(BaseModel):
    method: Literal['cash','card','upi']
    amount: Decimal = Field(gt=0,le=10000000,max_digits=12,decimal_places=2)

class OrderPaymentIn(BaseModel):
    payment_method: Literal['cash','card','upi','split']
    payments: list[SalePaymentIn] = Field(default_factory=list,max_length=3)
    amount_tendered: Decimal | None = Field(default=None,ge=0,le=10000000,max_digits=12,decimal_places=2)
    expected_total: Decimal | None = Field(default=None,ge=0,max_digits=12,decimal_places=2)

class SaleIn(CartIn):
    branch_id: int = Field(gt=0)
    customer_id:int|None=Field(default=None,gt=0)
    customer_type:Literal['retailer','wholesaler']|None=None
    reward_discount:Decimal=Field(default=Decimal('0'),ge=0,le=10000000,max_digits=12,decimal_places=2)
    voucher_code:str=Field(default='',max_length=40)
    skip_offer:bool=False
    expected_offer_discount:Decimal|None=Field(default=None,ge=0,max_digits=12,decimal_places=2)
    customer_mobile: str = Field(pattern=r'^[6-9][0-9]{9}$')
    customer_name: str | None = Field(default=None,min_length=2,max_length=100)
    payment_method: Literal['cash','card','upi','split'] = 'cash'
    payments: list[SalePaymentIn] = Field(default_factory=list,max_length=3)
    amount_tendered: Decimal | None = Field(default=None,ge=0,le=10000000,max_digits=12,decimal_places=2)
    expected_subtotal: Decimal | None = Field(default=None,ge=0,max_digits=12,decimal_places=2)


class POSCustomerPrepareIn(BaseModel):
    branch_id:int=Field(gt=0)
    customer_mobile:str=Field(pattern=r'^[6-9][0-9]{9}$')
    customer_name:str|None=Field(default=None,min_length=2,max_length=100)
    customer_address:str|None=Field(default=None,max_length=1000)
    customer_type:Literal['retailer','wholesaler']|None=None
    ration_card_number:str|None=Field(default=None,max_length=50)
    referred_by_mobile:str|None=Field(default=None,pattern=r'^[6-9][0-9]{9}$')

    @model_validator(mode='after')
    def referral_is_other_customer(self):
        if self.referred_by_mobile==self.customer_mobile:raise ValueError('A customer cannot refer themselves.')
        return self

class StockIn(BaseModel):
    branch_id: int = Field(gt=0)
    variant_id: int = Field(gt=0)
    quantity: Decimal = Field(gt=0,le=100000,max_digits=14,decimal_places=3)
    reason: str = Field(min_length=3,max_length=500)
    kind: Literal['receive','damage','adjust_up','adjust_down'] = 'receive'

class CustomerAddressIn(BaseModel):
    label: str = Field(min_length=1,max_length=80)
    address: str = Field(default='',max_length=500)
    phone: str = Field(pattern=r'^[6-9][0-9]{9}$')
    latitude: Decimal = Field(ge=-90,le=90,max_digits=10,decimal_places=7)
    longitude: Decimal = Field(ge=-180,le=180,max_digits=10,decimal_places=7)
    @model_validator(mode='after')
    def clean(self):
        self.label=self.label.strip();self.address=self.address.strip()
        if not self.label:raise ValueError('Enter a location label.')
        return self

from ..catalogue.native_details import ProductDetails as AdditionalProductDetails, PartyDetails

class QuantityPriceSlab(BaseModel):
    from_qty: Decimal = Field(gt=0,le=100000,max_digits=14,decimal_places=3)
    price: Decimal = Field(gt=0,le=1000000,max_digits=12,decimal_places=2)

class VariantIn(BaseModel):
    details: AdditionalProductDetails | None = None
    sku: str = Field(min_length=2,max_length=60)
    label: str = Field(min_length=1,max_length=80)
    unit: str = Field(min_length=1,max_length=20)
    price: Decimal = Field(gt=0,le=1000000,max_digits=12,decimal_places=2)
    wholesale_price: Decimal | None = Field(default=None,gt=0,le=1000000,max_digits=12,decimal_places=2)
    cost_price: Decimal | None = Field(default=None,gt=0,le=1000000,max_digits=12,decimal_places=2)
    retail_price_slabs: list[QuantityPriceSlab] = Field(default_factory=list,max_length=50)
    wholesale_price_slabs: list[QuantityPriceSlab] = Field(default_factory=list,max_length=50)
    min_qty: Decimal = Field(default=Decimal(1),gt=0,max_digits=14,decimal_places=3)
    step: Decimal = Field(default=Decimal(1),gt=0,max_digits=14,decimal_places=3)
    max_qty: Decimal = Field(default=Decimal(100),gt=0,max_digits=14,decimal_places=3)
    @model_validator(mode='after')
    def limits(self):
        if self.wholesale_price_slabs and self.wholesale_price is None:raise ValueError('Set a default wholesale price before adding wholesale price slabs.')
        for slabs in (self.retail_price_slabs,self.wholesale_price_slabs):
            thresholds=[s.from_qty for s in slabs]
            if thresholds!=sorted(set(thresholds)):raise ValueError('Price slab quantities must be unique and in ascending order.')
            if any(q<self.min_qty or q>self.max_qty or (q-self.min_qty)%self.step!=0 for q in thresholds):raise ValueError('Price slab thresholds must follow the selling option quantity limits and increment.')
        if 'wholesale_price' in self.model_fields_set and self.wholesale_price is None:raise ValueError('Enter a positive wholesale selling price; it cannot be cleared.')
        if self.max_qty < self.min_qty: raise ValueError('Maximum must be at least minimum.')
        if self.unit in ('pack','piece') and any(v != v.to_integral_value() for v in (self.min_qty,self.step,self.max_qty)):
            raise ValueError('Pack and piece quantities must be whole numbers.')
        return self

class ProductDetailsIn(BaseModel):
    name: str = Field(min_length=2,max_length=180)
    category: str = Field(min_length=2,max_length=80)
    description: str = Field(default='',max_length=1000)
    tone: Literal['sage','gold','rose','clay'] = 'sage'

class ProductIn(ProductDetailsIn):
    variants: list[VariantIn] = Field(min_length=1,max_length=20)

class VariantUpdateIn(VariantIn):
    id: int | None = Field(default=None,gt=0)

class ProductUpdateIn(ProductDetailsIn):
    variants: list[VariantUpdateIn] = Field(min_length=1,max_length=20)

class PriceIn(BaseModel):
    price: Decimal = Field(gt=0,le=1000000,max_digits=12,decimal_places=2)
    wholesale_price: Decimal | None = Field(default=None,gt=0,le=1000000,max_digits=12,decimal_places=2)
    cost_price: Decimal | None = Field(default=None,gt=0,le=1000000,max_digits=12,decimal_places=2)
    @model_validator(mode='after')
    def wholesale(self):
        if 'wholesale_price' in self.model_fields_set and self.wholesale_price is None:raise ValueError('Enter a positive wholesale selling price; it cannot be cleared.')
        return self

class DeliverySlabIn(BaseModel):
    up_to_km: Decimal = Field(gt=0,le=500,max_digits=5,decimal_places=2)
    fee: Decimal = Field(ge=0,le=10000,max_digits=7,decimal_places=2)

class BranchIn(BaseModel):
    gstin: str = Field(default='',max_length=30)
    stock_location_name: str | None = Field(default=None,max_length=260)
    name: str = Field(min_length=2,max_length=120)
    address: str = Field(min_length=3,max_length=500)
    latitude: float = Field(ge=-90,le=90)
    longitude: float = Field(ge=-180,le=180)
    radius_km: Decimal = Field(gt=0,le=500)
    delivery_fee: Decimal = Field(default=Decimal('30'),ge=0,le=10000)
    delivery_slabs: list[DeliverySlabIn] = Field(default_factory=list,max_length=30)
    hours: str = Field(default='09:00–21:00',max_length=120)
    accepting_orders: bool = True
    active: bool = True
    @model_validator(mode='after')
    def delivery_ranges(self):
        previous=Decimal(0)
        for slab in self.delivery_slabs:
            if slab.up_to_km<=previous:raise ValueError('Distance limits must be unique and entered in increasing order.')
            previous=slab.up_to_km
        if self.delivery_slabs and previous!=self.radius_km:
            raise ValueError('The last distance limit must equal the branch delivery radius to cover every distance.')
        return self

class StaffIn(RegisterIn):
    role: Literal['manager','cashier','inventory','delivery']
    branch_id: int = Field(gt=0)

class StaffUpdateIn(BaseModel):
    name: str = Field(min_length=2,max_length=100)
    email: str = Field(min_length=3,max_length=180)
    role: Literal['manager','cashier','inventory','delivery']
    branch_id: int = Field(gt=0)
    password: str | None = Field(default=None,min_length=10,max_length=128)

class PasswordChangeIn(BaseModel):
    current_password: str = Field(min_length=1,max_length=128)
    new_password: str = Field(min_length=10,max_length=128)

class DeliveryAssignmentIn(BaseModel):
    delivery_user_id: int = Field(gt=0)

class DeliveryCompleteIn(BaseModel):
    otp: str = Field(pattern=r'^[0-9]{6}$')

class DeliveryFailureIn(BaseModel):
    reason: str = Field(min_length=3,max_length=500)

class DeliveryLocationIn(BaseModel):
    latitude: float = Field(ge=-90,le=90)
    longitude: float = Field(ge=-180,le=180)

class TransferIn(BaseModel):
    source_id: int = Field(gt=0)
    target_id: int = Field(gt=0)
    variant_id: int = Field(gt=0)
    quantity: Decimal = Field(gt=0,le=100000,max_digits=14,decimal_places=3)

class QuantityIn(BaseModel):
    quantity: Decimal = Field(gt=0,le=100000,max_digits=14,decimal_places=3)

class SupplierIn(BaseModel):
    details: PartyDetails | None = None
    name: str = Field(min_length=2,max_length=180)
    phone: str = Field(default='',max_length=30)
    address: str = Field(default='',max_length=500)

class PurchaseIn(QuantityIn):
    supplier_id: int = Field(gt=0)
    branch_id: int = Field(gt=0)
    variant_id: int = Field(gt=0)
    unit_cost: Decimal = Field(gt=0,le=1000000,max_digits=12,decimal_places=2)

class PurchaseLineIn(QuantityIn):
    variant_id: int = Field(gt=0)
    unit_cost: Decimal = Field(gt=0,le=1000000,max_digits=12,decimal_places=2)

class PurchaseOrderIn(BaseModel):
    supplier_id: int = Field(gt=0)
    branch_id: int = Field(gt=0)
    items: list[PurchaseLineIn] = Field(min_length=1,max_length=200)

class SupplierProductsIn(BaseModel):
    variant_ids: list[int] = Field(min_length=1,max_length=500)

class PurchaseReceiveIn(QuantityIn):
    unit_cost: Decimal = Field(gt=0,le=1000000,max_digits=12,decimal_places=2)

class ReturnIn(QuantityIn):
    item_id: int = Field(gt=0)
    condition: Literal['sellable','damaged']
    reason: str = Field(min_length=3,max_length=500)

class ReturnLineIn(QuantityIn):
    item_id: int = Field(gt=0)
    condition: Literal['sellable','damaged']

class ReturnExchangeIn(BaseModel):
    returns: list[ReturnLineIn] = Field(min_length=1,max_length=50)
    replacements: list[LineIn] = Field(default_factory=list,max_length=100)
    settlement_method: Literal['cash','card','upi']
    amount_tendered: Decimal | None = Field(default=None,ge=0,le=10000000,max_digits=12,decimal_places=2)
    reason: str = Field(min_length=3,max_length=500)
    @model_validator(mode='after')
    def unique_lines(self):
        if len({x.item_id for x in self.returns})!=len(self.returns):raise ValueError('Combine duplicate return lines.')
        if len({x.variant_id for x in self.replacements})!=len(self.replacements):raise ValueError('Combine duplicate replacement products.')
        return self

class ShiftOpenIn(BaseModel):
    branch_id: int = Field(gt=0)
    cash: Decimal = Field(ge=0,le=10000000,max_digits=12,decimal_places=2)

class ShiftCloseIn(BaseModel):
    branch_id: int = Field(gt=0)
    cash: Decimal = Field(ge=0,le=10000000,max_digits=12,decimal_places=2)
    card: Decimal = Field(ge=0,le=10000000,max_digits=12,decimal_places=2)
    upi: Decimal = Field(ge=0,le=10000000,max_digits=12,decimal_places=2)
    shortage_reason: str | None = Field(default=None,max_length=500)

class CountIn(BaseModel):
    branch_id: int = Field(gt=0)
    variant_id: int = Field(gt=0)
    counted_quantity: Decimal = Field(ge=0,le=100000,max_digits=14,decimal_places=3)
    reason: str = Field(min_length=3,max_length=500)

class ReservationSettingsIn(BaseModel):
    reservation_hours: int = Field(ge=1,le=168)

