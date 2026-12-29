"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertDialog, Button } from "@heroui/react";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { logoutCurrentSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

interface LogoutConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email?: string;
  title?: string;
  redirectTo?: string;
  tone?: "dark" | "light";
  onLogout?: () => Promise<void>;
}

export function LogoutConfirmDialog({
  open,
  onOpenChange,
  email,
  title = "Log out of PgaStream?",
  redirectTo = "/login",
  tone = "dark",
  onLogout = logoutCurrentSession,
}: LogoutConfirmDialogProps) {
  const isLight = tone === "light";
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function handleConfirmLogout() {
    if (busy) return;
    setBusy(true);
    try {
      await onLogout();
      onOpenChange(false);
      toast.success("Logged out cleanly.");
      router.replace(redirectTo);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog.Backdrop
      isOpen={open}
      isDismissable={!busy}
      onOpenChange={(next) => !busy && onOpenChange(next)}
      variant="blur"
    >
      <AlertDialog.Container placement="center" size="sm">
        <AlertDialog.Dialog
          className={cn(
            "rounded-[22px] border shadow-2xl",
            isLight
              ? "border-[#e3e7e4] bg-[#fdfdfc] text-[#131a15]"
              : "border-[#243029] bg-[#172019] text-[#e7eee9]"
          )}
        >
          <AlertDialog.Header>
            <AlertDialog.Icon status="danger">
              <LogOut className="size-5" />
            </AlertDialog.Icon>
            <AlertDialog.Heading className={isLight ? "text-[#131a15]" : "text-[#e7eee9]"}>
              {title}
            </AlertDialog.Heading>
          </AlertDialog.Header>

          <AlertDialog.Body
            className={cn(
              "text-xs leading-relaxed",
              isLight ? "text-[#646d67]" : "text-[#9ba69f]"
            )}
          >
            {email ? (
              <>
                You are signed in as{" "}
                <span className={cn("font-semibold", isLight ? "text-[#131a15]" : "text-white")}>
                  {email}
                </span>
                . Are you sure you want to end this session and return to the login page?
              </>
            ) : (
              "Are you sure you want to end your current session and return to the login page?"
            )}
          </AlertDialog.Body>

          <AlertDialog.Footer className="gap-2">
            <Button
              slot="close"
              variant="outline"
              isDisabled={busy}
              className={cn(
                "rounded-full px-4",
                isLight
                  ? "border-[#cfd6d1] bg-white text-[#131a15] hover:bg-[#ebeeec]"
                  : "border-[#243029] text-[#e7eee9] hover:bg-white/5"
              )}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              isDisabled={busy}
              onPress={() => void handleConfirmLogout()}
              className="rounded-full px-5"
            >
              {busy ? "Logging out..." : "OK, Log out"}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
