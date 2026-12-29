"use client";

import { Checkbox, Description, Label } from "@heroui/react";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";
import { cn } from "@/lib/utils";

interface FormCheckboxProps<TFieldValues extends FieldValues> {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label: string;
  description?: string;
  isDisabled?: boolean;
  tone?: "dark" | "light";
  className?: string;
}

export function FormCheckbox<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  description,
  isDisabled,
  tone = "dark",
  className,
}: FormCheckboxProps<TFieldValues>) {
  const isLight = tone === "light";

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <div className={cn("space-y-1", className)}>
          <Checkbox
            name={field.name}
            isSelected={Boolean(field.value)}
            onChange={(checked) => field.onChange(checked)}
            onBlur={field.onBlur}
            isDisabled={isDisabled}
            isInvalid={Boolean(fieldState.error)}
          >
            <Checkbox.Control
              className={cn(
                "rounded-md border transition-colors",
                isLight
                  ? "border-[#c7d0ca] bg-white data-[selected=true]:border-[var(--fy-a,#1d7347)] data-[selected=true]:bg-[var(--fy-a,#1d7347)]"
                  : "border-white/25 bg-[#111712] data-[selected=true]:border-[var(--fy-a,#1d7347)] data-[selected=true]:bg-[var(--fy-a,#1d7347)]"
              )}
            >
              <Checkbox.Indicator className="text-white" />
            </Checkbox.Control>
            <Checkbox.Content>
              <Label
                className={cn(
                  "cursor-pointer text-[13px] font-medium",
                  isLight ? "text-[#131a15]" : "text-slate-200"
                )}
              >
                {label}
              </Label>
              {description && (
                <Description
                  className={cn("text-[11px]", isLight ? "text-[#646d67]" : "text-slate-400")}
                >
                  {description}
                </Description>
              )}
            </Checkbox.Content>
          </Checkbox>

          {fieldState.error?.message && (
            <p
              className={cn(
                "pl-6 text-[11px] font-medium",
                isLight ? "text-[#c23b3b]" : "text-rose-400"
              )}
            >
              {fieldState.error.message}
            </p>
          )}
        </div>
      )}
    />
  );
}
