import React, { useMemo, useState } from "react";
import {
  Avatar,
  Box,
  Chip,
  Paper,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import ArrowRightAltIcon from "@mui/icons-material/ArrowRightAlt";
import type { TicketActivity } from "../../api/types";
import { formatTicketDate } from "../../utils/dateFormat";

export const ActivityTimeline: React.FC<{ activities: TicketActivity[] }> = ({
  activities,
}) => {
  const [filterTab, setFilterTab] = useState<"ALL" | "ACTION" | "COMMENT">("ALL");

  const filtered = useMemo(() => {
    if (filterTab === "ALL") return activities;
    return activities.filter((a) => a.category === filterTab);
  }, [activities, filterTab]);

  return (
    <Paper sx={{ p: 2.5 }}>
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          justifyContent: "space-between",
          alignItems: { xs: "flex-start", sm: "center" },
          gap: 1,
          mb: 2,
          borderBottom: "1px solid",
          borderColor: "divider",
          pb: 1,
        }}
      >
        <Typography variant="subtitle1" fontWeight={700}>
          ACTIVITY ({activities.length} {activities.length === 1 ? "event" : "events"})
        </Typography>

        <Tabs
          value={filterTab}
          onChange={(_e, val) => setFilterTab(val)}
          aria-label="Activity filter tabs"
          sx={{ minHeight: 36 }}
        >
          <Tab label="All" value="ALL" sx={{ minHeight: 36, py: 0.5 }} />
          <Tab label="Actions" value="ACTION" sx={{ minHeight: 36, py: 0.5 }} />
          <Tab label="Comments" value="COMMENT" sx={{ minHeight: 36, py: 0.5 }} />
        </Tabs>
      </Box>

      {filtered.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
          No {filterTab === "COMMENT" ? "comments" : "activity events"} recorded yet.
        </Typography>
      ) : (
        <Stack spacing={2}>
          {filtered.map((item) => (
            <Box key={item.id} sx={{ display: "flex", gap: 1.5, alignItems: "flex-start" }}>
              <Avatar
                sx={{
                  width: 32,
                  height: 32,
                  fontSize: 12,
                  fontWeight: 700,
                  bgcolor: item.actor_id ? "primary.light" : "grey.200",
                  color: item.actor_id ? "primary.dark" : "text.primary",
                }}
              >
                {item.actor_initials}
              </Avatar>

              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    gap: 1,
                  }}
                >
                  <Typography variant="body2">
                    <strong>{item.actor_label}</strong> {item.summary}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatTicketDate(item.created_at)}
                  </Typography>
                </Box>

                {(item.from_value || item.to_value) && (
                  <Box
                    sx={{
                      mt: 0.75,
                      display: "inline-flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 0.75,
                      px: 1.25,
                      py: 0.5,
                      bgcolor: "grey.50",
                      borderRadius: 1.5,
                      border: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    <Typography variant="caption" fontWeight={700} color="text.secondary">
                      History:
                    </Typography>
                    <Chip label={item.from_value || "—"} size="small" variant="outlined" sx={{ height: 22 }} />
                    <ArrowRightAltIcon fontSize="small" color="action" />
                    <Chip label={item.to_value || "—"} size="small" color="primary" variant="outlined" sx={{ height: 22 }} />
                  </Box>
                )}

                {item.note && (
                  <Box
                    sx={{
                      mt: 0.75,
                      p: 1.25,
                      bgcolor: "#F8FAFC",
                      borderLeft: "3px solid",
                      borderColor: "primary.main",
                      borderRadius: 1,
                    }}
                  >
                    <Typography variant="caption" fontWeight={700} color="text.secondary" display="block">
                      Comment
                    </Typography>
                    <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                      {item.note}
                    </Typography>
                  </Box>
                )}
              </Box>
            </Box>
          ))}
        </Stack>
      )}
    </Paper>
  );
};
