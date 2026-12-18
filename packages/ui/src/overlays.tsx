import type { ReactNode } from "react";
import { Disclosure, DisclosurePanel } from "react-aria-components/Disclosure";
import { DisclosureGroup } from "react-aria-components/DisclosureGroup";
import { Heading } from "react-aria-components/Heading";
import { Dialog as AriaDialog, DialogTrigger } from "react-aria-components/Dialog";
import { Modal, ModalOverlay } from "react-aria-components/Modal";
import { Tooltip as AriaTooltip, TooltipTrigger } from "react-aria-components/Tooltip";
import { Button } from "./button";

interface TitledContent { title: string; children: ReactNode }

export function Dialog({ title, trigger, close, children }: TitledContent & { trigger: string; close: string }) {
  return (
    <DialogTrigger>
      <Button variant="outline">{trigger}</Button>
      <ModalOverlay className="anew-overlay" isDismissable>
        <Modal className="anew-dialog">
          <AriaDialog>
            <Heading slot="title">{title}</Heading>
            {children}
            <Button variant="outline" slot="close">{close}</Button>
          </AriaDialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  );
}

export function Accordion({ items }: { items: (TitledContent & { id: string })[] }) {
  return (
    <DisclosureGroup>
      {items.map(({ id, title, children }) => (
        <Disclosure className="anew-disclosure" key={id} id={id}>
          <Heading><Button slot="trigger" variant="ghost">{title}</Button></Heading>
          <DisclosurePanel className="anew-disclosure-panel">{children}</DisclosurePanel>
        </Disclosure>
      ))}
    </DisclosureGroup>
  );
}

export function Tooltip({ title, label }: { title: string; label: string }) {
  return (
    <TooltipTrigger>
      <Button variant="ghost" size="sm">{label}</Button>
      <AriaTooltip className="anew-popover">{title}</AriaTooltip>
    </TooltipTrigger>
  );
}
