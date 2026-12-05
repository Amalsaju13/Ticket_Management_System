import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Paper,
  Skeleton,
  Snackbar,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import SendIcon from "@mui/icons-material/Send";
import { Link as RouterLink, useLocation, useParams } from "react-router-dom";
import { apiClient, extractApiError } from "../../api/client";
import type { TicketDetail, TicketMeta } from "../../api/types";
import { ErrorBanner } from "../../components/ErrorBanner";
import { StatusBadge } from "../../components/StatusBadge";
import { formatTicketDate } from "../../utils/dateFormat";
import { useAuth } from "../auth/AuthContext";
import { ActionRequiredPanel } from "./ActionRequiredPanel";
import { ActivityTimeline } from "./ActivityTimeline";

export const TicketDetailPage: React.FC<{ accountEpoch: number }> = ({ accountEpoch }) => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { user } = useAuth();

  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [meta, setMeta] = useState<TicketMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [commentBody, setCommentBody] = useState("");
  const [commentError, setCommentError] = useState<string | null>(null);
  const [postingComment, setPostingComment] = useState(false);

  const justCreated = Boolean((location.state as { justCreated?: boolean } | null)?.justCreated);
  const [bannerMessage, setBannerMessage] = useState<string | null>(
    justCreated
      ? "Ticket created successfully. If the issue is resolved, you can mark it as resolved."
      : null
  );

  const fetchDetail = useCallback(async () => {
    if (!user || !id) return;
    setLoading(true);
    setError(null);
    try {
      const [ticketRes, metaRes] = await Promise.all([
        apiClient.get<TicketDetail>(`/tickets/${id}/`),
        apiClient.get<TicketMeta>("/tickets/meta/"),
      ]);
      setTicket(ticketRes.data);
      setMeta(metaRes.data);
    } catch (err) {
      setTicket(null);
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [user, id, accountEpoch]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket || postingComment) return;
    if (!commentBody.trim()) {
      setCommentError("Please enter a comment before posting.");
      return;
    }

    setPostingComment(true);
    setCommentError(null);
    try {
      const res = await apiClient.post<TicketDetail>(`/tickets/${ticket.id}/comments/`, {
        body: commentBody.trim(),
      });
      setTicket(res.data);
      setCommentBody("");
      setBannerMessage("Comment posted.");
    } catch (err) {
      setCommentError(extractApiError(err).message);
    } finally {
      setPostingComment(false);
    }
  };

  if (!user) {
    return (
      <Alert severity="info">
        Please sign in to inspect ticket details.
      </Alert>
    );
  }

  return (
    <Box component="section" aria-label="Ticket detail" sx={{ pb: 11 }}>
      <Box sx={{ mb: 2 }}>
        <Button
          component={RouterLink}
          to="/"
          startIcon={<ArrowBackIcon />}
          size="small"
          color="inherit"
        >
          Back to Tickets
        </Button>
      </Box>

      {error && (
        <Paper sx={{ p: 3, mb: 2 }}>
          <ErrorBanner title="Cannot load ticket" message={error} onRetry={fetchDetail} />
          <Button component={RouterLink} to="/" variant="outlined">
            Return to Ticket Listing
          </Button>
        </Paper>
      )}

      {loading ? (
        <Stack spacing={2}>
          <Paper sx={{ p: 3 }}>
            <Skeleton variant="text" width="35%" height={36} />
            <Skeleton variant="text" width="70%" />
            <Skeleton variant="text" width="50%" />
          </Paper>
          <Paper sx={{ p: 3 }}>
            <Skeleton variant="rectangular" height={120} />
          </Paper>
        </Stack>
      ) : ticket ? (
        <>
          {/* Sticky top header & CTA bar per wireframe */}
          <Box
            sx={{
              position: { md: "sticky" },
              top: { md: 72 },
              zIndex: 10,
              bgcolor: "background.default",
              pt: 0.5,
            }}
          >
            <Paper sx={{ p: 2.5, mb: 2 }}>
              <Box
                sx={{
                  display: "flex",
                  flexDirection: { xs: "column", md: "row" },
                  justifyContent: "space-between",
                  alignItems: { xs: "flex-start", md: "flex-start" },
                  gap: 1.5,
                }}
              >
                <Box>
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.75 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{ fontFamily: "monospace", color: "text.secondary", fontWeight: 700 }}
                    >
                      {ticket.ticket_code}
                    </Typography>
                    <StatusBadge status={ticket.status} label={ticket.status_label} />
                    <Chip label={ticket.concerned_department_name} size="small" variant="outlined" />
                  </Stack>

                  <Typography variant="h5" component="h1" sx={{ mb: 0.5 }}>
                    {ticket.issue_title}
                  </Typography>

                  <Typography variant="body2" color="text.secondary">
                    {ticket.office_floors_display} • {ticket.property_name}
                  </Typography>
                </Box>

                <Box sx={{ textAlign: { xs: "left", md: "right" } }}>
                  <Typography variant="caption" color="text.secondary" display="block">
                    Created {formatTicketDate(ticket.created_at)}
                  </Typography>
                  <Typography variant="body2" fontWeight={600}>
                    {ticket.created_by_label}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                    Facility Manager: {ticket.concerned_facility_manager_label}
                  </Typography>
                </Box>
              </Box>

              <Divider sx={{ my: 1.5 }} />

              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                <Typography variant="body2" color="text.secondary" fontWeight={600}>
                  Current Assignee(s):
                </Typography>
                {ticket.current_assignees.map((assignee) => (
                  <Chip key={assignee} label={assignee} size="small" color="primary" variant="outlined" />
                ))}
              </Box>
            </Paper>

            <ActionRequiredPanel
              ticket={ticket}
              meta={meta}
              onUpdated={(updated, message) => {
                setTicket(updated);
                setBannerMessage(message);
              }}
            />
          </Box>

          <Paper sx={{ p: 2.5, mb: 2 }}>
            <Typography
              variant="caption"
              fontWeight={700}
              color="text.secondary"
              letterSpacing={0.6}
              display="block"
              sx={{ mb: 1 }}
            >
              ISSUE DESCRIPTION
            </Typography>
            <Typography variant="body1" sx={{ whiteSpace: "pre-wrap" }}>
              {ticket.description || "No additional description provided."}
            </Typography>
          </Paper>

          <Box sx={{ mb: 2 }}>
            <ActivityTimeline activities={ticket.activities} />
          </Box>

          {ticket.notifications.length > 0 && (
            <Paper sx={{ p: 2, bgcolor: "#FAFAFA" }}>
              <Typography variant="caption" fontWeight={700} color="text.secondary" display="block" sx={{ mb: 1 }}>
                ASYNC NOTIFICATION / AUDIT LOG (CELERY + REDIS)
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                {ticket.notifications.map((n) => (
                  <Chip
                    key={n.id}
                    size="small"
                    label={`${n.event_type}: ${n.status} (${n.attempts} attempt${n.attempts === 1 ? "" : "s"})`}
                    color={n.status === "SENT" ? "success" : n.status === "FAILED" ? "error" : "warning"}
                    variant="outlined"
                  />
                ))}
              </Stack>
            </Paper>
          )}

          {/* Sticky bottom comment bar per wireframe */}
          <Paper
            component="form"
            onSubmit={handlePostComment}
            sx={{
              position: "fixed",
              bottom: 0,
              left: 0,
              right: 0,
              zIndex: 20,
              borderRadius: 0,
              borderTop: "1px solid",
              borderColor: "divider",
              py: 1.5,
              px: 2,
              bgcolor: "background.paper",
              boxShadow: "0 -4px 14px rgba(15, 23, 42, 0.06)",
            }}
          >
            <Box
              sx={{
                maxWidth: 1152,
                mx: "auto",
                display: "flex",
                gap: 1.5,
                alignItems: "flex-start",
              }}
            >
              <TextField
                size="small"
                placeholder="Write a comment..."
                value={commentBody}
                onChange={(e) => {
                  setCommentBody(e.target.value);
                  setCommentError(null);
                }}
                error={Boolean(commentError)}
                helperText={commentError}
                fullWidth
                slotProps={{
                  input: {
                    "aria-label": "Write a comment",
                  },
                }}
              />
              <Button
                type="submit"
                variant="contained"
                disabled={postingComment}
                endIcon={postingComment ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}
                sx={{ minWidth: 96, height: 40 }}
              >
                {postingComment ? "Posting" : "Post"}
              </Button>
            </Box>
          </Paper>
        </>
      ) : null}

      <Snackbar
        open={Boolean(bannerMessage)}
        autoHideDuration={5000}
        onClose={() => setBannerMessage(null)}
        message={bannerMessage}
      />
    </Box>
  );
};
