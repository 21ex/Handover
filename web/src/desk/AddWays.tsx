import { Glyph, Sheet, SheetRow } from "../kit/index.tsx";

/** The three ways to add an apartment, each with what it does. */
export function AddWays({ onLoad, onClose }: { onLoad: () => void; onClose: () => void }) {
  return (
    <Sheet title="Add an apartment" onClose={onClose}>
      {(close) => (
        <div className="g-rows add-ways">
          <SheetRow icon="pencil" to="/new">Fill it in here<small>Choose the rooms, then rate each item.</small></SheetRow>
          <SheetRow icon="table" onPress={() => { onLoad(); close(); }}>Load an Excel file<small>Your own file, or the blank one filled in.</small></SheetRow>
          <a className="g-row" href="/api/blank.xlsx" download><Glyph name="download" /><span>Download a blank Excel file<small>Fill it in, save it, then load it here.</small></span></a>
        </div>
      )}
    </Sheet>
  );
}
