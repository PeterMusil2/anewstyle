import { Checkbox, NumberField, Select } from "@anew/ui/fields";
import { SURFACE_DEFAULT_FRAME, SURFACE_FRAME_COLORS } from "@anew/ar/frame";
import type { ShopCopy } from "../i18n";
import type { Selection } from "../lib/catalogue";

const frames = Object.keys(SURFACE_FRAME_COLORS).map((code) => ({ id: code, label: "RAL " + code }));

export function Dimensions({ label, selection, resize }: { label: ShopCopy; selection: Selection; resize: (axis: "width" | "height", value: number) => void }) {
  return (
    <div className="config-fields">
      <NumberField label={label.width} description={label.customHint} value={selection.width} onChange={(value) => resize("width", value)} minValue={1} maxValue={3000} />
      <NumberField label={label.height} value={selection.height} onChange={(value) => resize("height", value)} minValue={1} maxValue={3000} />
    </div>
  );
}

export function PanelSet({ label, options, value, onChange }: { label: ShopCopy; options: string[]; value: string; onChange: (value: string) => void }) {
  return (
    <Select label={label.chooseSet} options={options.map((id) => ({ id, label: id.replaceAll("+", " + ") }))} value={value || null}
      onChange={(next) => onChange(String(next ?? ""))} />
  );
}

export function Options({ label, selection, canReverse, update }: { label: ShopCopy; selection: Selection; canReverse: boolean; update: (next: Partial<Selection>) => void }) {
  return <>
    {canReverse ? <Checkbox isSelected={selection.reverse} onChange={(reverse) => update({ reverse })}>{label.reverse}</Checkbox> : null}
    {selection.version === "SLIM" ? <Checkbox isSelected={selection.mounting} onChange={(mounting) => update({ mounting })}>{label.mounting}</Checkbox> : null}
    {selection.version === "DELUXE" ? (
      <Select label={label.frame} options={frames} value={selection.frame}
        onChange={(value) => update({ frame: String(value ?? SURFACE_DEFAULT_FRAME) })} />
    ) : null}
  </>;
}
