import { Button as ButtonPrimitive, type ButtonProps as AriaButtonProps } from "react-aria-components/Button";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "./button-classes";

export type ButtonProps = Omit<AriaButtonProps, "className"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
};

// React Aria button pattern from shadcn/ui, with the site's variants and sizes.
export function Button({ className, variant = "primary", size = "md", ...props }: ButtonProps) {
  return (
    <ButtonPrimitive
      className={buttonClasses(variant, size, className)}
      data-slot="button"
      data-variant={variant}
      data-size={size}
      {...props}
    />
  );
}
