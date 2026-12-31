import { useEffect, useRef, useState } from "react";
import { Alert, Autocomplete, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress, TextField, Tooltip } from "@mui/material";
import AddPhotoAlternateOutlined from "@mui/icons-material/AddPhotoAlternateOutlined";
import CheckCircle from "@mui/icons-material/CheckCircle";
import ChevronLeft from "@mui/icons-material/ChevronLeft";
import ChevronRight from "@mui/icons-material/ChevronRight";
import Close from "@mui/icons-material/Close";
import DeleteOutline from "@mui/icons-material/DeleteOutline";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, money, upload } from "../../lib/api";
import { photoMatcher, photoOrder, type PhotoProduct } from "../../lib/photoMatch";
import { shrink } from "../../lib/photo";
import type { Product } from "../../lib/types";
import { photoUrl, ProductArt } from "../../store/ProductArt";
import "./product-photos.css";

const MOST = 6, TYPES = "image/*", PHOTOS = ["admin-products", "catalogue", "product-photos"];
const send = async (product: number, file: File) => {
  const small = await shrink(file, 1600);
  if (small.size > 5_000_000) throw new Error("The photo must be 5 MB or smaller.");
  return (await upload<{ images: number[] }>(`/admin/products/${product}/images`, small)).images;
};
const useRefresh = () => { const qc = useQueryClient(); return () => qc.invalidateQueries({ predicate: (q) => PHOTOS.includes(String(q.queryKey[0])) }); };
const usePhotoProducts = () => useQuery({ queryKey: ["product-photos"], queryFn: () => api<PhotoProduct[]>("/admin/product-images") });

/** Area to choose, take or drop photos. */
function Drop({ children, className = "", disabled, onFiles }: { children: React.ReactNode; className?: string; disabled?: boolean; onFiles: (files: File[]) => void }) {
  const [over, setOver] = useState(false);
  return (
    <label className={`photo-drop ${className}${over ? " over" : ""}${disabled ? " off" : ""}`} onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const files = [...e.dataTransfer.files]; if (files.length && !disabled) onFiles(files); }}>
      <AddPhotoAlternateOutlined />{children}
      <input type="file" accept={TYPES} multiple disabled={disabled} onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ""; if (files.length) onFiles(files); }} />
    </label>
  );
}

/** The photos of one product. Every change is saved at once. */
export function ProductPhotosDialog({ product, onClose }: { product: Pick<Product, "id" | "name" | "category" | "images"> & { variants: Product["variants"] }; onClose: () => void }) {
  const refresh = useRefresh(), [images, setImages] = useState(product.images || []), [busy, setBusy] = useState(""), [error, setError] = useState(""), [removing, setRemoving] = useState<number | null>(null);
  const v = product.variants[0], room = MOST - images.length;
  async function run(what: string, work: () => Promise<number[] | void>) {
    setBusy(what); setError("");
    try { const next = await work(); if (next) setImages(next); } catch (e) { setError((e as Error).message); } finally { setBusy(""); await refresh(); }
  }
  const add = (files: File[]) => run("Adding…", async () => {
    const wrong: string[] = files.length > room ? [`Only ${MOST} photos fit, so ${files.length - room} ${files.length - room === 1 ? "was" : "were"} left out.`] : [];
    for (const file of files.slice(0, room)) { try { setImages(await send(product.id, file)); } catch (e) { wrong.push(`${file.name}: ${(e as Error).message}`); } }
    if (wrong.length) setError(wrong.join(" "));
  });
  const arrange = (ids: number[]) => run("Saving…", async () => (await api<{ images: number[] }>(`/admin/products/${product.id}/images`, { method: "PUT", body: JSON.stringify({ ids }) })).images);
  const move = (from: number, to: number) => { const ids = [...images]; ids.splice(to, 0, ...ids.splice(from, 1)); void arrange(ids); };
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="md">
      <DialogTitle>Photos of {product.name}</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <div className="photo-work">
          <div>
            <ul className="photo-list" aria-busy={!!busy}>
              {images.map((id, i) => (
                <li key={id} className={i === 0 ? "main" : ""}>
                  <img src={photoUrl(id)} alt={`Photo ${i + 1} of ${product.name}`} />
                  {i === 0 ? <b>Main photo</b> : <button type="button" className="make-main" disabled={!!busy} onClick={() => move(i, 0)}>Make main</button>}
                  <div>
                    <IconButton size="small" aria-label={`Move photo ${i + 1} earlier`} disabled={!!busy || i === 0} onClick={() => move(i, i - 1)}><ChevronLeft /></IconButton>
                    <IconButton size="small" aria-label={`Move photo ${i + 1} later`} disabled={!!busy || i === images.length - 1} onClick={() => move(i, i + 1)}><ChevronRight /></IconButton>
                    <Tooltip title="Remove"><IconButton size="small" color="error" aria-label={`Remove photo ${i + 1}`} disabled={!!busy} onClick={() => setRemoving(id)}><DeleteOutline /></IconButton></Tooltip>
                  </div>
                  {removing === id && <div className="photo-sure" role="alertdialog" aria-label={`Remove photo ${i + 1}?`}><strong>Remove this photo?</strong><Button size="small" variant="contained" color="error" autoFocus onClick={() => { setRemoving(null); void run("Removing…", async () => (await api<{ images: number[] }>(`/admin/products/${product.id}/images/${id}`, { method: "DELETE" })).images); }}>Remove</Button><Button size="small" onClick={() => setRemoving(null)}>Keep</Button></div>}
                </li>
              ))}
              {room > 0 && <li className="add"><Drop disabled={!!busy} onFiles={(files) => void add(files)}><strong>{busy || (images.length ? "Add another" : "Add photos")}</strong><span>Choose, take or drop</span></Drop></li>}
            </ul>
            <p className="photo-hint">Up to {MOST} photos, JPG, PNG or WebP. A plain, light background looks best. Changes are saved at once.</p>
          </div>
          <aside className="photo-preview" aria-label="How customers see it">
            <small>In the shop</small>
            <div className="item-card"><div className="item-image"><ProductArt product={{ ...product, images } as Product} /></div><span className="item-name">{product.name}</span>{v && <div className="item-price"><strong>{money(v.price)}</strong><span>/{v.unit}</span></div>}</div>
          </aside>
        </div>
      </DialogContent>
      <DialogActions><Button variant="contained" disabled={!!busy} onClick={onClose}>Done</Button></DialogActions>
    </Dialog>
  );
}

/** How many products have a photo, and the way to add many at once. */
export function PhotoProgress({ category }: { category: string | null }) {
  const list = usePhotoProducts(), [open, setOpen] = useState(false);
  if (!list.data) return null;
  const here = list.data.filter((p) => !category || p.category === category), done = here.filter((p) => p.photos).length, share = here.length ? (done / here.length) * 100 : 0;
  return (
    <section className="photo-progress" aria-label="Product photos">
      <AddPhotoAlternateOutlined />
      <div><strong>{done.toLocaleString("en-IN")} of {here.length.toLocaleString("en-IN")} products have a photo</strong><span>{done < here.length ? "The shop shows a drawing for the others." : "Every product has one."}</span><i aria-hidden="true"><b style={{ transform: `scaleX(${share / 100})` }} /></i></div>
      <Button variant="contained" onClick={() => setOpen(true)}>Add many photos</Button>
      {open && <ManyPhotos products={list.data} onClose={() => setOpen(false)} />}
    </section>
  );
}

type Row = { key: number; file: File; url: string; product: number | null; suggestion: number | null; state: "" | "sending" | "done" | "failed"; note: string };
const LIMIT = 200;

/** Many photos at once. The file name says which product; anything uncertain is chosen by hand. */
function ManyPhotos({ products, onClose }: { products: PhotoProduct[]; onClose: () => void }) {
  const refresh = useRefresh(), [rows, setRows] = useState<Row[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(""), next = useRef(0), stop = useRef(false), urls = useRef<string[]>([]);
  // The list is kept as it was on opening, so nothing jumps while photos are saved.
  const [all] = useState(products), [find] = useState(() => photoMatcher(products)), byId = new Map(all.map((p) => [p.id, p]));
  useEffect(() => { const made = urls.current; return () => { stop.current = true; made.forEach((u) => URL.revokeObjectURL(u)); }; }, []);
  const change = (key: number, more: Partial<Row>) => setRows((x) => x.map((r) => (r.key === key ? { ...r, ...more } : r)));
  function add(files: File[]) {
    const pictures = files.filter((f) => f.type.startsWith("image/")).sort((a, b) => photoOrder(a.name, b.name)), space = LIMIT - rows.length;
    setError([files.length > pictures.length && `${files.length - pictures.length} files are not pictures and were left out.`, pictures.length > space && `Add up to ${LIMIT} photos at a time. The rest were left out.`].filter(Boolean).join(" "));
    setRows((x) => [...x, ...pictures.slice(0, space).map((file) => { const url = URL.createObjectURL(file), { id, suggestion } = find(file.name); urls.current.push(url); return { key: next.current++, file, url, product: id, suggestion, state: "" as const, note: "" }; })]);
  }
  const ready = rows.filter((r) => r.product && r.state !== "done"), open = rows.filter((r) => !r.product).length, done = rows.filter((r) => r.state === "done").length;
  async function save() {
    setBusy(true); setError(""); stop.current = false;
    // One after another, so photos of the same product keep their order.
    for (const row of ready) {
      if (stop.current) break;
      change(row.key, { state: "sending", note: "" });
      try { await send(row.product!, row.file); change(row.key, { state: "done" }); } catch (e) { change(row.key, { state: "failed", note: (e as Error).message }); }
    }
    setBusy(false); await refresh();
  }
  return (
    <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="md">
      <DialogTitle>Add many photos</DialogTitle>
      <DialogContent>
        <Drop className="wide" disabled={busy} onFiles={add}><strong>{rows.length ? "Choose more photos" : "Choose the photos, or drop them here"}</strong><span>Name each file like its product, for example “26kg LG Brand.jpg”. The SKU works too. For a second photo add a number: “26kg LG Brand-2.jpg”.</span></Drop>
        {error && <Alert severity="warning" sx={{ mt: 2 }}>{error}</Alert>}
        {!!rows.length && <p className="photo-count" role="status">{done ? `${done} added. ` : ""}{ready.length ? `${ready.length} ready. ` : ""}{open ? `${open} ${open === 1 ? "needs" : "need"} a product. Photos without one are not added.` : ""}</p>}
        {busy && <LinearProgress variant="determinate" value={(done / Math.max(1, done + ready.length)) * 100} sx={{ mb: 2 }} />}
        <ul className="photo-rows">
          {rows.map((r) => { const hint = r.suggestion ? byId.get(r.suggestion) : undefined; return (
            <li key={r.key} className={r.state || (r.product ? "" : "open")}>
              <img src={r.url} alt="" />
              <div>
                <span className="file">{r.file.name}</span>
                {r.state === "done" ? <strong><CheckCircle /> Added to {byId.get(r.product!)?.name}</strong> : <Autocomplete size="small" options={all} disabled={busy} value={byId.get(r.product || 0) || null} onChange={(_, p) => change(r.key, { product: p?.id || null, state: "", note: "" })} getOptionLabel={(p) => p.name} getOptionKey={(p) => p.id} isOptionEqualToValue={(a, b) => a.id === b.id}
                  renderOption={({ key, ...props }, p) => <li key={key} {...props}><span className="photo-option">{p.name}<small>{p.category}{p.photos ? ` · ${p.photos} ${p.photos === 1 ? "photo" : "photos"}` : ""}</small></span></li>}
                  renderInput={(params) => <TextField {...params} label="Product" placeholder="Choose the product" />} />}
                {!r.product && hint && <Chip size="small" variant="outlined" color="primary" label={`Is it ${hint.name}?`} onClick={() => change(r.key, { product: hint.id })} />}
                {r.note && <em>{r.note}</em>}
              </div>
              {r.state !== "done" && <IconButton aria-label={`Leave out ${r.file.name}`} disabled={busy} onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}><Close /></IconButton>}
            </li>); })}
        </ul>
      </DialogContent>
      <DialogActions>
        {busy ? <Button onClick={() => { stop.current = true; }}>Stop</Button> : <Button onClick={onClose}>{done && !ready.length ? "Done" : "Close"}</Button>}
        {(!!ready.length || busy) && <Button variant="contained" disabled={busy} onClick={() => void save()}>{busy ? "Adding…" : `Add ${ready.length} ${ready.length === 1 ? "photo" : "photos"}`}</Button>}
      </DialogActions>
    </Dialog>
  );
}
