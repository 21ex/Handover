import { useId, useState, type InputHTMLAttributes } from "react";
import type { Inspection } from "../../../shared/types.ts";
import { GoButton, Sheet, tell } from "../kit/index.tsx";
import { actions, type Details } from "../store.ts";
import { Problem, useAct } from "./Page.tsx";

/** One line to fill in, with its question over it and what is wrong under it. */
export function Field({ label, hint, wrong, ...rest }: { label: string; hint?: string; wrong?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="rec-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={wrong ? true : undefined} aria-describedby={hint || wrong ? `${id}h` : undefined} {...rest} />
      {(wrong || hint) && <p id={`${id}h`} className="rec-hint" data-wrong={wrong ? "" : undefined}>{wrong || hint}</p>}
    </div>
  );
}

/** What has to be put right, by field. An apartment loaded from a file may leave out what the file left out. */
export function wrongIn(d: Details, all: boolean): Partial<Record<keyof Details, string>> {
  return {
    ...(!d.unit.trim() && { unit: "Type the apartment, such as Apartment 210." }),
    ...(all && !d.building.trim() && { building: "Type the name or address of the building." }),
    ...(all && !d.moveInDate && { moveInDate: "Choose the move-in date." }),
    ...(d.moveInDate && d.moveOutDate && d.moveOutDate < d.moveInDate && { moveOutDate: "This is before the move-in date. Change one of them." }),
  };
}

/** The apartment, its building and the two dates. The same questions when adding an apartment and when changing it. */
export function DetailsFields({ value, onChange, wrong, autoFocus }: { value: Details; onChange: (part: Partial<Details>) => void; wrong: ReturnType<typeof wrongIn>; autoFocus?: boolean }) {
  return (
    <>
      <Field label="Apartment" hint="Such as Apartment 210" wrong={wrong.unit} maxLength={80} autoComplete="off" autoFocus={autoFocus} value={value.unit} onChange={(e) => onChange({ unit: e.target.value })} />
      <Field label="Building" hint="Its name or address" wrong={wrong.building} maxLength={120} autoComplete="off" value={value.building} onChange={(e) => onChange({ building: e.target.value })} />
      <Field label="Move-in date" type="date" wrong={wrong.moveInDate} min="1900-01-01" max="2199-12-31" value={value.moveInDate} onChange={(e) => onChange({ moveInDate: e.target.value })} />
      <Field label="Move-out date" type="date" hint="Leave it empty if you don’t know it yet." wrong={wrong.moveOutDate} min="1900-01-01" max="2199-12-31" value={value.moveOutDate} onChange={(e) => onChange({ moveOutDate: e.target.value })} />
    </>
  );
}

/** "Edit details", for every apartment until its report is finished. */
export function DetailsSheet({ inspection, onClose }: { inspection: Inspection; onClose: () => void }) {
  const [value, setValue] = useState<Details>({ unit: inspection.unit, building: inspection.building, moveInDate: inspection.moveInDate, moveOutDate: inspection.moveOutDate });
  const [asked, setAsked] = useState(false);
  const { act, busy, problem } = useAct();
  const wrong = wrongIn(value, Boolean(inspection.byHand));
  return (
    <Sheet title="Edit details" onClose={onClose}>
      {(close) => (
        <form className="rec-new" noValidate onSubmit={(e) => {
          e.preventDefault();
          setAsked(true);
          if (busy || Object.keys(wrong).length) return;
          void act(() => actions.saveDetails(inspection.id, value)).then((ok) => { if (ok) { tell("Details saved", { show: true }); close(); } });
        }}>
          <DetailsFields value={value} wrong={asked ? wrong : {}} onChange={(part) => setValue({ ...value, ...part })} />
          <Problem>{problem}</Problem>
          <GoButton submit icon={null} busy={busy}>Save details</GoButton>
        </form>
      )}
    </Sheet>
  );
}
