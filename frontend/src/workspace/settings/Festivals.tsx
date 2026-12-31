import { useState } from "react";
import { Alert, Button, Dialog, FormControlLabel, MenuItem, Paper, Switch, TextField, Typography } from "@mui/material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { useApp } from "../../lib/context";
import { Loading } from "../../App";
import { amounts, banners, effects, festivalOf, festivals, pieces, places, problem, readyLook, speeds, startingPoint, stateOf, stateText, usualDates, type Current, type Look, type Piece, type Saved } from "../../lib/festivals";
import { showRange } from "../../lib/period";
import { FestivalArt } from "../../festive/art";
import { FestivalBanner, FestivalLayer, FestivalStreet } from "../../festive/Festive";
import { Heading } from "../shared";
import "./festivals.css";

type Answer = { today: string; festivals: Record<string, Saved> };

/** One choice out of a few, shown side by side. */
function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { id: T; name: string }[]; value: T; onChange: (value: T) => void }) {
  return <fieldset className="festival-choice"><legend>{label}</legend><div>{options.map((o) => <button type="button" key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.name}</button>)}</div></fieldset>;
}

/** The shop home page in small: scene, empty product cards and the street. */
function Preview({ festival }: { festival: Current }) {
  return (
    <div className="festival-frame">
      <FestivalBanner festival={festival} preview />
      <div className="festival-goods" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <span key={i}><i /><i /><i /></span>)}</div>
      {festival.street && <FestivalStreet festival={festival} />}
      <FestivalLayer festival={festival} preview />
    </div>
  );
}

export function Festivals() {
  const { notify } = useApp(), qc = useQueryClient();
  const query = useQuery({ queryKey: ["admin-festivals"], queryFn: () => api<Answer>("/admin/festivals") });
  const [picked, setPicked] = useState<string | null>(null), [busy, setBusy] = useState(false), [full, setFull] = useState(false);
  // Edits stay here per festival until saved, so looking at another card loses nothing.
  const [drafts, setDrafts] = useState<Record<string, Saved>>({});
  const title = <Heading title="Festive animations" subtitle="Choose a festival, change how it looks, and set the days. The shop shows it by itself and stops after the last day." />;
  if (!query.data) return <>{title}{query.isError ? <Alert severity="error" action={<Button color="inherit" onClick={() => void query.refetch()}>Retry</Button>}>{query.error.message}</Alert> : <Loading />}</>;

  const { today, festivals: saved } = query.data;
  // Open on what needs attention first: showing now, then the next one planned.
  const planned = festivals.filter((f) => stateOf(saved[f.id], today) === "soon").sort((a, b) => saved[a.id].start!.localeCompare(saved[b.id].start!));
  const id = picked ?? (festivals.find((f) => stateOf(saved[f.id], today) === "on") ?? planned[0] ?? festivals[0]).id;
  const festival = festivalOf(id)!, base = saved[id] ?? startingPoint(id, today), draft = drafts[id] ?? base;
  const changed = JSON.stringify(draft) !== JSON.stringify(base), wrong = problem(draft, today), current = { ...draft, id }, usual = usualDates(id, today);
  const change = (part: Partial<Saved>) => setDrafts({ ...drafts, [id]: { ...draft, ...part } });
  const toggle = (effect: Look["effects"][number]) => change({ effects: draft.effects.includes(effect) ? draft.effects.filter((x) => x !== effect) : effects.map((x) => x.id).filter((x) => x === effect || draft.effects.includes(x)) });
  const falling = draft.effects.includes("falling");
  const forget = () => setDrafts((all) => { const { [id]: _, ...rest } = all; return rest; });

  async function save() {
    setBusy(true);
    try {
      const result = await api<Saved>(`/admin/festivals/${id}`, { method: "PUT", body: JSON.stringify(draft) });
      qc.setQueryData<Answer>(["admin-festivals"], (old) => old && { ...old, festivals: { ...old.festivals, [id]: result } });
      forget();
      void qc.invalidateQueries({ queryKey: ["festival"] });
      const state = stateOf(result, today);
      notify(state === "on" ? `${festival.name} is showing in the shop now.` : state === "soon" ? `${festival.name} is saved. It starts by itself on ${showRange({ start: result.start!, end: result.start! })}.` : `${festival.name} is saved and stays off.`);
    } catch (err) {
      notify((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {title}
      <div className="festival-cards" role="group" aria-label="Festivals">
        {festivals.map((f) => {
          const state = stateOf(saved[f.id], today), [top, middle] = f.scene.sky;
          return (
            <button type="button" key={f.id} aria-pressed={f.id === id} onClick={() => setPicked(f.id)}>
              <span className="festival-picture" style={{ background: `linear-gradient(110deg, ${top}, ${middle})` }}><FestivalArt id={f.id} /></span>
              <strong>{f.name}</strong>
              <span className={"festival-state " + state}>{stateText(saved[f.id], today)}</span>
              {drafts[f.id] && <small>Not saved yet</small>}
            </button>
          );
        })}
      </div>
      <div className="festival-editor">
        <Paper variant="outlined" className="festival-preview">
          <div className="festival-head"><Typography variant="h6" component="h2">Preview · {festival.name}</Typography><Button variant="outlined" size="small" onClick={() => setFull(true)}>See full screen</Button></div>
          {/* One preview at a time, so the hidden one does not keep drawing. */}
          {!full && <Preview key={id} festival={current} />}
        </Paper>
        <Paper variant="outlined" component="form" className="festival-form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); void save(); }}>
          <FormControlLabel control={<Switch checked={draft.enabled} onChange={(e) => change({ enabled: e.target.checked })} />} label={`Show ${festival.name} in the shop`} />
          <div className="festival-days">
            <TextField size="small" type="date" label="First day" value={draft.start ?? ""} onChange={(e) => change({ start: e.target.value || null })} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField size="small" type="date" label="Last day" value={draft.end ?? ""} onChange={(e) => change({ end: e.target.value || null })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: draft.start ?? undefined } }} />
          </div>
          <p className="festival-hint">
            {usual ? <>Usual days: {showRange(usual)}. {(draft.start !== usual.start || draft.end !== usual.end) && <button type="button" onClick={() => change(usual)}>Use these days</button>}</> : id === "celebration" ? "Use this for a shop anniversary, a new branch or any other occasion." : "This festival moves every year, so check the calendar for its date."}
          </p>
          <TextField label="Greeting" multiline maxRows={4} value={draft.greeting} onChange={(e) => change({ greeting: e.target.value.replace(/\n/g, " ") })} slotProps={{ htmlInput: { maxLength: 120 } }} helperText={`Tamil or English. A · starts a new line. Leave empty for no greeting. ${draft.greeting.length}/120`} />
          <fieldset className="festival-effects"><legend>Animations</legend>{effects.map((e) => <button type="button" key={e.id} aria-pressed={draft.effects.includes(e.id)} onClick={() => toggle(e.id)}>{e.name}</button>)}</fieldset>
          {falling && <TextField select size="small" label="What falls from the top" value={draft.piece} onChange={(e) => change({ piece: e.target.value as Piece })}>{pieces.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>}
          <Choice label="Banner on the home page" options={banners} value={draft.banner} onChange={(banner) => change({ banner })} />
          <FormControlLabel control={<Switch checked={draft.street} onChange={(e) => change({ street: e.target.checked })} />} label="Moving shop street at the bottom of the page" />
          <Choice label="How much" options={amounts} value={draft.amount} onChange={(amount) => change({ amount })} />
          <Choice label="Speed" options={speeds} value={draft.speed} onChange={(speed) => change({ speed })} />
          <TextField select size="small" label="Where to show" value={draft.where} onChange={(e) => change({ where: e.target.value as Look["where"] })} helperText="Never shown at checkout, in billing or on staff pages.">{places.map((p) => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>
          {wrong && <Alert severity="warning">{wrong}</Alert>}
          <div className="festival-foot">
            <Button type="submit" variant="contained" disabled={busy || !changed || !!wrong}>{busy ? "Saving…" : "Save"}</Button>
            <Button onClick={() => change(readyLook(id))}>Use ready-made look</Button>
            {changed && <Button onClick={forget}>Undo changes</Button>}
          </div>
        </Paper>
      </div>
      <Dialog fullScreen open={full} onClose={() => setFull(false)} aria-label={`${festival.name} preview`}>
        <div className="festival-full"><Preview festival={current} /></div>
        <Button variant="contained" className="festival-close" onClick={() => setFull(false)}>Close preview</Button>
      </Dialog>
    </>
  );
}
