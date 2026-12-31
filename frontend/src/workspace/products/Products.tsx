import { useState } from "react";
import QuantityPriceSlabs from "./QuantityPriceSlabs";
import type { PriceSlab } from "./QuantityPriceSlabs";
import { usePagedList } from "../../components/pagination";
import { Alert, Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import Add from "@mui/icons-material/Add";
import AddPhotoAlternateOutlined from "@mui/icons-material/AddPhotoAlternateOutlined";
import DownloadOutlined from "@mui/icons-material/DownloadOutlined";
import UploadFileOutlined from "@mui/icons-material/UploadFileOutlined";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, money, post, upload } from "../../lib/api";
import { useApp } from "../../lib/context";
import type { Product } from "../../lib/types";
import { badCost } from "../../lib/profit";
import { useConfirmDialog } from "../../components/ConfirmDialog";
import { ProductAdditionalFields, emptyProductExtra } from "../AdditionalFields";
import type { ProductExtra } from "../AdditionalFields";
import { DataTable, Heading } from "../shared";
import { CostPrices, ProfitLine } from "./CostPrices";
import { PhotoProgress, ProductPhotosDialog } from "./ProductPhotos";
import { photoUrl } from "../../store/ProductArt";
import type { Unit } from "../../lib/units";
import { NEW_UNIT, UnitDialog, newUnitItem } from "./Units";


function ProductBulkActions({ filters }: { filters: string }) {
  const { notify } = useApp(),
    qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [importHelp,setImportHelp]=useState(false);
  const confirmation = useConfirmDialog();
  async function select(file: File) {
    if (!(await confirmation.ask(`Import products from ${file.name}? This creates new products and selling options with zero opening stock. Existing products are not updated.`, {title:'Import products',confirmLabel:'Import products'}))) return;
    setBusy(true);
    try {
      const result = await upload<{
        products_created: number;
        variants_created: number;
      }>("/admin/products/bulk-import", file);
      await qc.invalidateQueries();
      notify(
        `${result.products_created} products and ${result.variants_created} selling options imported.`,
      );
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {confirmation.confirmationDialog}
      <CostPrices />
      <Button onClick={()=>setImportHelp(true)}>Import instructions</Button>
      <Dialog open={importHelp} onClose={()=>setImportHelp(false)} fullWidth maxWidth="sm"><DialogTitle>Product import setup</DialogTitle><DialogContent><Stack spacing={2} sx={{pt:1}}>
        <Alert severity="info">Use the latest template. Files made before cost price was added still work.</Alert>
        <Typography>Fill the Products sheet with product name, stock group (category), packaging colour (tone), unique SKU, option label, exact selling unit, retail and wholesale prices, and minimum / increment / maximum quantities.</Typography>
        <Typography>cost_price is optional: what you pay to buy one unit. To add cost prices to products you already have, use the Cost prices button instead.</Typography>
        <Typography>Other optional columns support alternate units and conversion, aliases, HSN, tax classification and effective date, batch tracking and perishable products.</Typography>
        <Typography>The Instructions and Units sheets explain the fields and available unit symbols. Repeat product details for multiple selling options. Import creates new products with zero stock; use Inventory to receive stock.</Typography>
        <Typography>Bulk export uses these same columns. Import reads only its Products sheet; products that still need a price or unit are listed on the Needs setup sheet. Products and SKUs that already exist are not updated by an import.</Typography>
      </Stack></DialogContent><DialogActions><Button onClick={()=>setImportHelp(false)}>Close</Button></DialogActions></Dialog>
      <Button
        href="/api/v1/admin/products/import-template"
        startIcon={<DownloadOutlined />}
      >
        Download Excel template
      </Button>
      <Button
        variant="outlined"
        href={"/api/v1/admin/products/export?" + filters}
        startIcon={<DownloadOutlined />}
      >
        Bulk export Excel
      </Button>
      <Button
        component="label"
        variant="outlined"
        startIcon={<UploadFileOutlined />}
        disabled={busy}
      >
        {busy ? "Importing…" : "Bulk import Excel"}
        <input
          hidden
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void select(file);
            e.target.value = "";
          }}
        />
      </Button>
    </>
  );
}

type DraftVariant = {
  details?: ProductExtra | null;
  id?: number;
  sku: string;
  label: string;
  unit: string;
  price: string;
  wholesale_price: string;
  cost_price: string;
  retail_price_slabs?: PriceSlab[];
  wholesale_price_slabs?: PriceSlab[];
  min_qty: string;
  step: string;
  max_qty: string;
};

const newVariant = (): DraftVariant => ({
  sku: "",
  label: "",
  unit: "bag",
  price: "",
  wholesale_price: "",
  cost_price: "",
  min_qty: "1",
  step: "1",
  max_qty: "100",
});

export function Products() {
  const { notify } = useApp(),
    qc = useQueryClient();
  const [selectedGroup,setSelectedGroup]=useState<string|null>(null);
  const [productSearch,setProductSearch]=useState('');
  const stockGroups=useQuery({queryKey:['admin-product-groups'],queryFn:()=>api<{name:string;product_count:number}[]>('/admin/product-groups')});
  const [withoutPhoto,setWithoutPhoto]=useState(false),[photosOf,setPhotosOf]=useState<Product|null>(null);
  const productFilters=new URLSearchParams({...(selectedGroup?{category:selectedGroup}:{}),search:productSearch.trim()}).toString();
  const productRecords=usePagedList<Product>({queryKey:['admin-products',selectedGroup,productSearch,withoutPhoto],enabled:selectedGroup!==null,url:`/admin/products?${productFilters}${withoutPhoto?'&photos=missing':''}`});
  const catalogue=productRecords.data||[];
  const categories = useQuery({
    queryKey: ["product-categories"],
    queryFn: () => api<string[]>("/admin/product-categories"),
  });
  const unitDefinitions=useQuery({queryKey:['selling-units'],queryFn:()=>api<Unit[]>('/units')});
  const [unitFor,setUnitFor]=useState<number|null>(null);
  const chooseUnit=(i:number,unit:Unit)=>setVariants(current=>current.map((x,index)=>index===i?{...x,unit:unit.symbol,min_qty:unit.default_min_qty,step:unit.default_step,max_qty:unit.default_max_qty}:x));
  const [open, setOpen] = useState(false),
    [editingProduct, setEditingProduct] = useState<Product | null>(null),
    [name, setName] = useState(""),
    [category, setCategory] = useState("Rice"),
    [description, setDescription] = useState(""),
    [tone, setTone] = useState("sage"),
    [variants, setVariants] = useState<DraftVariant[]>([newVariant()]),
    [busy, setBusy] = useState(false),
    [priceTarget, setPriceTarget] = useState<{
      id: number;
      name: string;
    } | null>(null),
    [price, setPrice] = useState(""),
    [wholesalePrice,setWholesalePrice]=useState(""),
    [costPrice,setCostPrice]=useState("");
  const confirmation = useConfirmDialog();
  function update(i: number, k: keyof DraftVariant, value: string) {
    setVariants((current) =>
      current.map((v, index) => (index === i ? { ...v, [k]: value } : v)),
    );
  }
  async function editProduct(p: Product) {
    setBusy(true);
    try {
      const details=await api<Record<string,ProductExtra|null>>(`/admin/products/${p.id}/details`);
      setEditingProduct(p);setName(p.name);setCategory(p.category);setDescription(p.description);setTone(p.tone);
      const options=p.variants.length?p.variants.map(v=>({...v,wholesale_price:v.wholesale_price||'',cost_price:v.cost_price||'',details:details[String(v.id)]||emptyProductExtra()})):
        [{...await api<DraftVariant>(`/admin/products/${p.id}/selling-draft`),cost_price:''}];
      setVariants(options);setOpen(true);
    }catch(err){notify((err as Error).message);}finally{setBusy(false);}
  }
  async function create() {
    setBusy(true);
    let made: {id:number} | null = null;
    try {
      const savedVariants=variants.map(v=>({...v,cost_price:v.cost_price.trim()||null,details:v.details?{...v.details,base_unit:undefined,unit_decimal_places:undefined}:v.details}));
      if (editingProduct) await api(`/admin/products/${editingProduct.id}`, {
        method: "PUT",
        body: JSON.stringify({name, category, description, tone, variants:savedVariants}),
      });
      else made = await post<{id:number}>("/admin/products", {
        name,
        category,
        description,
        tone,
        variants:savedVariants,
      });
      setOpen(false);
      // Straight on to the photos of a new product.
      if (made) setPhotosOf({id:made.id,code:"",name,category,description,tone,images:[],variants:savedVariants as unknown as Product["variants"]});
      setName("");
      setDescription("");
      setVariants([newVariant()]);
      await qc.invalidateQueries();
      notify(editingProduct ? "Product updated." : "Product created. Add its photos now, and receive stock before selling.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function updatePrice() {
    if (!priceTarget) return;
    setBusy(true);
    try {
      await api(`/admin/variants/${priceTarget.id}/price`, {
        method: "PATCH",
        body: JSON.stringify({ price,wholesale_price:wholesalePrice,cost_price:costPrice.trim()||null }),
      });
      setPriceTarget(null);
      await qc.invalidateQueries();
      notify("Prices updated for all branches.");
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function archive(p: Product) {
    if (
      !(await confirmation.ask(
        `Archive ${p.name}? Existing order and sale history will be retained.`,
        { title: "Archive product", confirmLabel: "Archive", danger: true },
      ))
    )
      return;
    try {
      await post(`/admin/products/${p.id}/archive`);
      await qc.invalidateQueries();
    } catch (err) {
      notify((err as Error).message);
    }
  }
  return (
    <>
      <Heading
        title={selectedGroup===null?"Stock groups":selectedGroup||"All products"}
        subtitle="Choose a stock group first, then manage the individual products inside it."
        action={
          <Stack direction={{xs:'column',sm:'row'}} spacing={1} useFlexGap flexWrap="wrap">
          <ProductBulkActions filters={productFilters} />
          <Button
            variant="contained"
            startIcon={<Add />}
            onClick={() => {
              setEditingProduct(null);
              setName(""); setCategory(selectedGroup||""); setDescription(""); setTone("sage");
              setVariants([newVariant()]); setOpen(true);
            }}
          >
            Add product
          </Button>
          </Stack>
        }
      />
      <PhotoProgress category={selectedGroup||null} />
      {selectedGroup===null ? <>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{mb:2}}>
          <Typography color="text.secondary">Stock group / category</Typography>
          <Button onClick={()=>{setSelectedGroup('');setProductSearch('');}}>View all products</Button>
        </Stack>
        {stockGroups.isPending&&<Typography>Loading stock groups...</Typography>}
        {stockGroups.isError&&<Alert severity="error">Could not load stock groups. <Button onClick={()=>void stockGroups.refetch()}>Retry</Button></Alert>}
        {stockGroups.data?.length===0&&<Alert severity="info">No stock groups yet. Add a product and enter its stock group to get started.</Alert>}
        <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',sm:'repeat(2,1fr)',lg:'repeat(3,1fr)'},gap:2}}>
          {stockGroups.data?.map(group=><Button key={group.name} variant="outlined" onClick={()=>{setSelectedGroup(group.name);setProductSearch('');}}
            sx={{p:2.5,justifyContent:'space-between',textAlign:'left',textTransform:'none',bgcolor:'background.paper',gap:2}}>
            <Box><Typography component="span" display="block" fontWeight={700}>{group.name}</Typography>
              <Typography component="span" variant="body2" color="text.secondary">Open products</Typography></Box>
            <Chip label={group.product_count+(group.product_count===1?' product':' products')} color="primary" variant="outlined" />
          </Button>)}
        </Box>
      </> : <>
      <Stack direction={{xs:'column',sm:'row'}} spacing={2} sx={{mb:2}}>
        <Button onClick={()=>{setSelectedGroup(null);setProductSearch('');}}>Back to stock groups</Button>
        <TextField size="small" label="Search product name" value={productSearch} onChange={e=>setProductSearch(e.target.value)} inputProps={{maxLength:180}} sx={{flex:1}} />
        <Button variant={withoutPhoto?'contained':'outlined'} aria-pressed={withoutPhoto} onClick={()=>setWithoutPhoto(!withoutPhoto)}>Only without a photo</Button>
      </Stack>
      {productRecords.isError&&<Alert severity="error">Could not load products. <Button onClick={()=>void productRecords.refetch()}>Retry</Button></Alert>}
      {productRecords.isPending?<Typography>Loading products...</Typography>:!productRecords.isError&&
      <DataTable
        rows={catalogue}
        columns={[
          {
            label: "Product",
            value: (p) => (
              <div className="photo-cell">
                <button type="button" className="photo-thumb" aria-label={`Photos of ${p.name}`} title={p.images?.length?"Photos":"Add a photo"} onClick={()=>setPhotosOf(p)}>
                  {p.images?.length?<><img src={photoUrl(p.images[0])} alt="" loading="lazy" />{p.images.length>1&&<span>{p.images.length}</span>}</>:<AddPhotoAlternateOutlined />}
                </button>
                <div>
                <strong>{p.name}</strong>
                <Typography variant="caption" display="block">
                  {p.description}
                </Typography>
                {p.variants.length===0&&<Typography variant="caption" color="warning.main">Imported — selling price / unit setup required. Not available for sale.</Typography>}
                </div>
              </div>
            ),
          },
          { label: "Category", value: (p) => p.category },
          {
            label: "Variants & prices",
            value: (p) => (
              <Stack spacing={0.5}>
                {p.variants.map((v) => (
                  <Stack
                    key={v.id}
                    direction="row"
                    spacing={1}
                    alignItems="center"
                  >
                    <Box>
                      <Typography variant="body2">{v.label} · Retail: {money(v.price)}/{v.unit}</Typography>
                      <Typography variant="body2" color="text.secondary">Wholesale: {v.wholesale_price?`${money(v.wholesale_price)}/${v.unit}`:'Not set'}</Typography>
                      <ProfitLine {...v} />
                    </Box>
                    <Button
                      size="small"
                      onClick={() => {
                        setPriceTarget({
                          id: v.id,
                          name: p.name + " · " + v.label,
                        });
                        setPrice(v.price);
                        setWholesalePrice(v.wholesale_price||'');
                        setCostPrice(v.cost_price||'');
                      }}
                    >
                      Edit prices
                    </Button>
                  </Stack>
                ))}
              </Stack>
            ),
          },
          {
            label: "Action",
            value: (p) => (
              <Stack direction="row" spacing={1}>
              <Button disabled={busy} onClick={() => void editProduct(p)}>Edit product</Button>
              <Button color="error" onClick={() => void archive(p)}>
                Archive
              </Button>
              </Stack>
            ),
          },
        ]}
      />
      }
      </>}
      {photosOf&&<ProductPhotosDialog key={photosOf.id} product={photosOf} onClose={()=>setPhotosOf(null)} />}
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>{editingProduct ? "Edit product" : "Add product and selling options"}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1, "& .MuiFormLabel-asterisk": { color: "error.main" } }}>
            <Typography variant="body2" color="text.secondary">
              Fields marked with * are required. Suggested values are already filled in where available.
            </Typography>
            <TextField
              label="Product name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Stack direction="row" spacing={2}>
              <Autocomplete
                freeSolo
                fullWidth
                options={categories.data || []}
                inputValue={category}
                onInputChange={(_, value) => setCategory(value)}
                onChange={(_, value) => setCategory(value || "")}
                loading={categories.isLoading}
                renderInput={(params) => <TextField {...params} label="Stock group / category" required
                  helperText={categories.isError ? "Could not load stock groups. You can still enter a new group." : "For example: 05 Kg Rice Bag. Select an existing stock group or type a new one."} />}
              />
              <TextField
                select
                label="Packaging colour"
                required
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                fullWidth
              >
                {["sage", "gold", "rose", "clay"].map((t) => (
                  <MenuItem value={t} key={t}>
                    {t}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
            <TextField
              label="Description (optional)"
              multiline
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <>
            <Alert severity="info">
              Choose a stock / selling unit and set its quantity limits below.
              Some units are sold in whole numbers only, others in parts too. Each selling
              option has its own stock; units are not automatically converted.
            </Alert>
            {unitDefinitions.isError && <Alert severity="error">Could not load units. <Button onClick={()=>void unitDefinitions.refetch()}>Retry</Button></Alert>}
            {variants.map((v, i) => (
              <Paper key={i} variant="outlined" sx={{ p: 2 }}>
                <Stack spacing={2}>
                  <Stack direction="row" spacing={2}>
                    <TextField
                      fullWidth
                      label="Unique SKU / barcode"
                      required
                      value={v.sku}
                      onChange={(e) => update(i, "sku", e.target.value)}
                    />
                    <TextField
                      fullWidth
                      label="Option label (e.g. 1 kg sealed pack)"
                      required
                      value={v.label}
                      onChange={(e) => update(i, "label", e.target.value)}
                    />
                  </Stack>
                  <Stack direction={{xs:'column',sm:'row'}} spacing={2}>
                    <TextField
                      select
                      fullWidth
                      label="Stock / selling unit"
                      required
                      value={unitDefinitions.data?.some(u=>u.symbol===v.unit)?v.unit:''}
                      helperText={unitDefinitions.data&&!unitDefinitions.data.some(u=>u.symbol===v.unit)?`Existing unit: ${v.unit}. It remains unchanged unless you select a replacement.`:undefined}
                      onChange={(e) => {
                        const value = e.target.value;
                        if(value===NEW_UNIT){setUnitFor(i);return;}
                        const definition=unitDefinitions.data?.find(u=>u.symbol===value);
                        if(definition)chooseUnit(i,definition);
                      }}
                    >
                      {unitDefinitions.data?.map((u) => (
                        <MenuItem key={u.symbol} value={u.symbol}>
                          {u.symbol} - {u.name}
                        </MenuItem>
                      ))}
                      {newUnitItem}
                    </TextField>
                    <TextField
                      fullWidth
                      label="Retail price per unit"
                      required
                      type="number"
                      value={v.price}
                      onChange={(e) => update(i, "price", e.target.value)}
                      inputProps={{min:.01,max:1000000,step:.01}}
                    />
                    <TextField fullWidth required type="number" label="Wholesale price per unit" value={v.wholesale_price} onChange={e=>update(i,'wholesale_price',e.target.value)} inputProps={{min:.01,max:1000000,step:.01}}/>
                  </Stack>
                  <Stack direction={{xs:'column',sm:'row'}} spacing={2} alignItems={{sm:'center'}}>
                    <TextField type="number" label="Cost price per unit (optional)" value={v.cost_price} onChange={e=>update(i,'cost_price',e.target.value)} inputProps={{min:.01,max:1000000,step:.01}} helperText="What you pay to buy one unit. Only admins see it." sx={{flex:1}}/>
                    <Box sx={{flex:1}}><ProfitLine {...v} /></Box>
                  </Stack>
                  <QuantityPriceSlabs title="Retail quantity prices (optional)" unit={v.unit} value={v.retail_price_slabs||[]} onChange={rows=>setVariants(current=>current.map((entry,index)=>index===i?{...entry,retail_price_slabs:rows}:entry))}/>
                  <QuantityPriceSlabs title="Wholesale quantity prices (optional)" unit={v.unit} value={v.wholesale_price_slabs||[]} onChange={rows=>setVariants(current=>current.map((entry,index)=>index===i?{...entry,wholesale_price_slabs:rows}:entry))}/>
                  <Stack direction="row" spacing={2}>
                    {(["min_qty", "step", "max_qty"] as const).map((k) => (
                      <TextField
                        key={k}
                        required
                        label={
                          {
                            min_qty: "Minimum qty",
                            step: "Quantity increment",
                            max_qty: "Maximum qty",
                          }[k]
                        }
                        type="number"
                        value={v[k]}
                        onChange={(e) => update(i, k, e.target.value)}
                        inputProps={{ min: 0.001, step: 0.001 }}
                      />
                    ))}
                  </Stack>
                  <ProductAdditionalFields unit={v.unit} value={v.details||emptyProductExtra()} onChange={details=>setVariants(current=>current.map((entry,index)=>index===i?{...entry,details}:entry))}/>
                  {variants.length > 1 && !v.id && (
                    <Button
                      color="error"
                      onClick={() =>
                        setVariants(variants.filter((_, index) => index !== i))
                      }
                    >
                      Remove option
                    </Button>
                  )}
                </Stack>
              </Paper>
            ))}
            <Button onClick={() => setVariants([...variants, newVariant()])}>
              Add another pack or loose option
            </Button>
            </>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={
              busy ||
              unitDefinitions.isPending || unitDefinitions.isError ||
              name.length < 2 ||
              category.trim().length < 2 ||
              variants.length===0 ||
              variants.some((v) => !v.sku || !v.label || !v.unit || !v.price.trim() || !Number.isFinite(Number(v.price)) || Number(v.price) <= 0 || !v.wholesale_price.trim() || !Number.isFinite(Number(v.wholesale_price)) || Number(v.wholesale_price)<=0 || badCost(v.cost_price))
            }
            onClick={() => void create()}
          >
            {editingProduct ? "Save changes" : "Create product"}
          </Button>
        </DialogActions>
      </Dialog>
      {unitFor!==null&&<UnitDialog onClose={()=>setUnitFor(null)} onSaved={unit=>chooseUnit(unitFor,unit)}/>}
      <Dialog open={!!priceTarget} onClose={() => setPriceTarget(null)}>
        <DialogTitle>Edit prices</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>{priceTarget?.name}</Typography>
          <TextField
            label="Retail price per unit"
            fullWidth
            required
            type="number"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            inputProps={{ min: 0.01, step: 0.01 }}
          />
          <TextField fullWidth required type="number" label="Wholesale price per unit" value={wholesalePrice} onChange={e=>setWholesalePrice(e.target.value)} inputProps={{min:.01,max:1000000,step:.01}} sx={{mt:2}}/>
          <TextField fullWidth type="number" label="Cost price per unit (optional)" value={costPrice} onChange={e=>setCostPrice(e.target.value)} inputProps={{min:.01,max:1000000,step:.01}} helperText="What you pay to buy one unit. Only admins see it. Receiving a purchase updates it." sx={{mt:2,mb:1}}/>
          <ProfitLine price={price} wholesale_price={wholesalePrice} cost_price={costPrice} />
          <Typography variant="caption" display="block" sx={{ mt: 2 }}>
            Existing orders and receipts retain their original prices.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPriceTarget(null)}>Cancel</Button>
          <Button
            variant="contained"
            disabled={busy || !price.trim() || !wholesalePrice.trim() || !Number.isFinite(Number(price)) || !Number.isFinite(Number(wholesalePrice)) || Number(price) <= 0 || Number(wholesalePrice)<=0 || badCost(costPrice)}
            onClick={() => void updatePrice()}
          >
            Update all branches
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
