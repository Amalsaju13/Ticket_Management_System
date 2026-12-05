import React from "react";
import { Box, Button, Chip, Paper, Stack, Typography } from "@mui/material";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import BusinessOutlinedIcon from "@mui/icons-material/BusinessOutlined";
import PersonOutlineIcon from "@mui/icons-material/PersonOutline";
import ScheduleIcon from "@mui/icons-material/Schedule";
import { Link as RouterLink } from "react-router-dom";
import type { TicketListItem } from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import { formatTicketDate } from "../../utils/dateFormat";

export const TicketCard: React.FC<{ ticket: TicketListItem }> = ({ ticket }) => {
  return (
    <Paper
      component="article"
      sx={{
        p: 2.25,
        transition: "border-color 0.15s ease, box-shadow 0.15s ease",
        "&:hover": {
          borderColor: "primary.main",
          boxShadow: "0 2px 10px rgba(15, 23, 42, 0.06)",
        },
      }}
    >
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          justifyContent: "space-between",
          alignItems: { xs: "flex-start", md: "center" },
          gap: 2,
        }}
      >
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.75 }}>
            <Typography variant="subtitle1" fontWeight={700} color="text.primary">
              {ticket.issue_title}
            </Typography>
            <Chip
              label={ticket.concerned_department_name}
              size="small"
              variant="outlined"
              sx={{ height: 22, fontSize: "0.72rem" }}
            />
          </Stack>

          <Stack
            direction="row"
            spacing={2}
            flexWrap="wrap"
            useFlexGap
            sx={{ color: "text.secondary", fontSize: "0.84rem", mb: 1 }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
              <BusinessOutlinedIcon sx={{ fontSize: 16 }} />
              <Typography variant="body2" color="text.secondary">
                {ticket.office_floors_display}
              </Typography>
            </Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
              <ScheduleIcon sx={{ fontSize: 16 }} />
              <Typography variant="body2" color="text.secondary">
                Created {formatTicketDate(ticket.created_at)} • {ticket.created_by_label}
              </Typography>
            </Box>
          </Stack>

          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, flexWrap: "wrap" }}>
            <PersonOutlineIcon sx={{ fontSize: 16, color: "text.secondary" }} />
            <Typography variant="body2" color="text.secondary">
              Current Assignee(s):
            </Typography>
            {ticket.current_assignees.map((assignee) => (
              <Chip
                key={assignee}
                label={assignee}
                size="small"
                sx={{
                  height: 22,
                  bgcolor: "grey.100",
                  color: "text.primary",
                  fontWeight: 500,
                  fontSize: "0.75rem",
                }}
              />
            ))}
          </Box>
        </Box>

        <Stack
          direction={{ xs: "row", md: "column" }}
          spacing={1.25}
          alignItems={{ xs: "center", md: "flex-end" }}
          justifyContent="space-between"
          sx={{ width: { xs: "100%", md: "auto" }, flexShrink: 0 }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <Typography
              variant="caption"
              fontWeight={700}
              color="text.secondary"
              sx={{ fontFamily: "monospace", fontSize: "0.82rem" }}
            >
              {ticket.ticket_code}
            </Typography>
            <StatusBadge status={ticket.status} label={ticket.status_label} />
          </Stack>

          <Button
            component={RouterLink}
            to={`/tickets/${ticket.id}`}
            variant="outlined"
            size="small"
            endIcon={<ArrowForwardIcon />}
          >
            View
          </Button>
        </Stack>
      </Box>
    </Paper>
  );
};
