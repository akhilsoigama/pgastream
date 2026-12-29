"use client";

import { Description, Label, Switch } from "@heroui/react";
import { Controller, type Control, type FieldPath, type FieldValues } from "react-hook-form";
import { cn } from "@/lib/utils";

interface FormSwitchProps<TFieldValues extends FieldValues> {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label: string;
  description?: string;
  isDisabled?: boolean;
  tone?: "dark" | "light";
  className?: string;
}

export function FormSwitch<TFieldValues extends FieldValues>({
  control,
  name,
  label,
  description,
  isDisabled,
  tone = "dark",
  className,
}: FormSwitchProps<TFieldValues>) {
  const isLight = tone === "light";

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <div className={cn("space-y-1", className)}>
          <Switch
            name={field.name}
            isSelected={Boolean(field.value)}
            onChange={(checked) => field.onChange(checked)}
            onBlur={field.onBlur}
            isDisabled={isDisabled}
            className="w-full justify-between"
          >
            <Switch.Content>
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
            </Switch.Content>
            <Switch.Control
              className={cn(
                "transition-colors",
                isLight
                  ? "bg-[#d4dcd6] data-[selected=true]:bg-[var(--fy-a,#1d7347)]"
                  : "bg-white/20 data-[selected=true]:bg-[var(--fy-a,#1d7347)]"
              )}
            >
              <Switch.Thumb />
            </Switch.Control>
          </Switch>

          {fieldState.error?.message && (
            <p
              className={cn(
                "text-[11px] font-medium",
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
