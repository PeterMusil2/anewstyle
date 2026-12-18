import type { ReactNode } from "react";
import { Checkbox as AriaCheckbox, type CheckboxProps } from "react-aria-components/Checkbox";
import { FieldError } from "react-aria-components/FieldError";
import { Input } from "react-aria-components/Input";
import { Label } from "react-aria-components/Label";
import { Text } from "react-aria-components/Text";
import { Group } from "react-aria-components/Group";
import { NumberField as AriaNumberField, type NumberFieldProps } from "react-aria-components/NumberField";
import { Radio as AriaRadio, RadioGroup as AriaRadioGroup, type RadioGroupProps, type RadioProps } from "react-aria-components/RadioGroup";
import { Button } from "react-aria-components/Button";
import { ListBox, ListBoxItem } from "react-aria-components/ListBox";
import { Popover } from "react-aria-components/Popover";
import { Select as AriaSelect, SelectValue, type SelectProps } from "react-aria-components/Select";
import { TextField as AriaTextField, type TextFieldProps } from "react-aria-components/TextField";

type FieldLabel = { label: string; description?: string };

export function Field({ label, description }: FieldLabel) {
  return <>
    <Label>{label}</Label>
    {description ? <Text slot="description" className="anew-field-note">{description}</Text> : null}
  </>;
}

export function TextField({ label, description, ...props }: TextFieldProps & FieldLabel) {
  return (
    <AriaTextField className="anew-field" {...props}>
      <Field label={label} description={description} />
      <Input className="anew-input" />
      <FieldError className="anew-field-error" />
    </AriaTextField>
  );
}

export function NumberField({ label, description, ...props }: NumberFieldProps & FieldLabel) {
  return (
    <AriaNumberField className="anew-field" {...props}>
      <Field label={label} description={description} />
      <Group>
        <Input className="anew-input" />
      </Group>
      <FieldError className="anew-field-error" />
    </AriaNumberField>
  );
}

export function Checkbox({ children, ...props }: CheckboxProps & { children: ReactNode }) {
  return (
    <AriaCheckbox className="anew-choice" {...props}>
      <span className="anew-indicator" aria-hidden="true" />
      {children}
    </AriaCheckbox>
  );
}

export function RadioGroup({ label, description, children, ...props }: RadioGroupProps & FieldLabel & { children: ReactNode }) {
  return (
    <AriaRadioGroup className="anew-field" {...props}>
      <Field label={label} description={description} />
      {children}
      <FieldError className="anew-field-error" />
    </AriaRadioGroup>
  );
}

export function Radio({ children, ...props }: RadioProps & { children: ReactNode }) {
  return (
    <AriaRadio className="anew-choice anew-radio" {...props}>
      <span className="anew-indicator" aria-hidden="true" />
      {children}
    </AriaRadio>
  );
}

interface Option { id: string; label: string }

export function Select({ label, description, options, ...props }: Omit<SelectProps<Option>, "children"> & FieldLabel & { options: Option[] }) {
  return (
    <AriaSelect className="anew-field" {...props}>
      <Field label={label} description={description} />
      <Button className="anew-input anew-select-trigger"><SelectValue /><span aria-hidden="true">⌄</span></Button>
      <Popover className="anew-popover">
        <ListBox items={options}>
          {(item) => <ListBoxItem className="anew-list-option" id={item.id}>{item.label}</ListBoxItem>}
        </ListBox>
      </Popover>
      <FieldError className="anew-field-error" />
    </AriaSelect>
  );
}
