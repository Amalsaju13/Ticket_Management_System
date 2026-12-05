import React from "react";
import { Chip } from "@mui/material";
import type { TicketStatus } from "../api/types";

const STATUS_STYLE_MAP: Record<
  TicketStatus,
  { bg: string; color: string; border: string }
> = {
  PENDING_ASSIGNMENT: {
    bg: "#FEF3C7",
    color: "#92400E",
    border: "#FDE68A",
  },
  PENDING_ASSESSMENT: {
    bg: "#DBEAFE",
    color: "#1E40AF",
    border: "#BFDBFE",
  },
  PENDING_POC_REVIEW: {
    bg: "#EDE9FE",
    color: "#5B21B6",
    border: "#DDD6FE",
  },
  RESOLVED: {
    bg: "#DCFCE7",
    color: "#166534",
    border: "#BBF7D0",
  },
};

export const StatusBadge: React.FC<{ status: TicketStatus; label: string }> = ({
  status,
  label,
}) => {
  const style = STATUS_STYLE_MAP[status] || STATUS_STYLE_MAP.PENDING_ASSIGNMENT;
  return (
    <Chip
      label={label}
      size="small"
      sx={{
        bgcolor: style.bg,
        color: style.color,
        border: `1px solid ${style.border}`,
        fontWeight: 600,
        fontSize: "0.75rem",
      }}
    />
  );
};
