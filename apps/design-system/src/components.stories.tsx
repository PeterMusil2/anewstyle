import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";
import { Button } from "@anew/ui/button";
import { Checkbox, NumberField, Radio, RadioGroup, Select, TextField } from "@anew/ui/fields";
import { Accordion, Dialog, Tooltip } from "@anew/ui/overlays";
import { SectionHeader } from "@anew/ui/section-header";
import { ThemeToggle } from "@anew/ui/theme-toggle";

const meta = { title: "ANEW STYLE / Komponenty" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Buttons: Story = {
  name: "Tlačítka",
  render: () => <div className="flex flex-wrap gap-3">
    <Button>Přidat do košíku</Button>
    <Button variant="outline">Změnit rozměr</Button>
    <Button variant="ghost" size="sm">Zpět</Button>
    <Button size="lg" type="submit">Pokračovat k objednávce</Button>
    <Button isDisabled>Nedostupné</Button>
  </div>,
};

export const Heading: Story = {
  name: "Nadpis sekce",
  render: () => <SectionHeader layout="left" title="Vyberte dekor" eyebrow="Svítící kámen">Zvolte vzor podle skutečné fotografie.</SectionHeader>,
};

export const Fields: Story = {
  name: "Formulář",
  render: () => <div className="grid max-w-lg gap-5">
    <TextField label="E-mail" type="email" autoComplete="email" isRequired />
    <NumberField label="Šířka v milimetrech" minValue={1} maxValue={3000} />
    <Select label="Provedení" options={[{ id: "slim", label: "SLIM" }, { id: "basic", label: "BASIC" }]} />
    <RadioGroup label="Doprava"><Radio value="pickup">Osobní odběr</Radio><Radio value="shipping">Přepravce</Radio></RadioGroup>
    <Checkbox>Souhlasím s obchodními podmínkami</Checkbox>
  </div>,
};

export const Overlays: Story = {
  name: "Dialog a nápověda",
  render: () => <div className="grid max-w-lg gap-4">
    <Dialog title="Montážní sada" trigger="Zobrazit podrobnosti" close="Zavřít">Příslušenství pro provedení SLIM.</Dialog>
    <Tooltip label="Rozměry" title="Rozměry jsou uvedeny v milimetrech." />
    <Accordion items={[{ id: "sizes", title: "Jak změřit panel?", children: "Změřte šířku i výšku stěny." }]} />
  </div>,
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole("button", { name: "Zobrazit podrobnosti" });
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(trigger);
    const dialog = await body.findByRole("dialog", { name: "Montážní sada" });
    await expect(dialog).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(dialog).not.toBeInTheDocument();
    await expect(trigger).toHaveFocus();
  },
};

function ThemeStory() {
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  return <ThemeToggle label="Světlý motiv" theme={theme} onChange={(value) => {
    document.documentElement.dataset.theme = value;
    setTheme(value);
  }} />;
}

export const Theme: Story = { name: "Přepínač motivu", render: () => <ThemeStory /> };
