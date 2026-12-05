import React, { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Collapse,
  FormControl,
  FormControlLabel,
  FormHelperText,
  InputLabel,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import AssignmentIndOutlinedIcon from "@mui/icons-material/AssignmentIndOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import SwapHorizIcon from "@mui/icons-material/SwapHoriz";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import { apiClient, extractApiError } from "../../api/client";
import type { AssessmentOutcome, TicketDetail, TicketMeta } from "../../api/types";

interface ActionRequiredPanelProps {
  ticket: TicketDetail;
  meta: TicketMeta | null;
  onUpdated: (updated: TicketDetail, successMessage: string) => void;
}

type ExpandedMode = "none" | "assign_worker" | "change_department" | "submit_assessment";

export const ActionRequiredPanel: React.FC<ActionRequiredPanelProps> = ({
  ticket,
  meta,
  onUpdated,
}) => {
  const actions = ticket.available_actions || [];
  const [expanded, setExpanded] = useState<ExpandedMode>("none");
  const [workerId, setWorkerId] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [forwardingNote, setForwardingNote] = useState("");
  const [outcome, setOutcome] = useState<AssessmentOutcome>("FULLY_RESOLVED");
  const [assessmentComment, setAssessmentComment] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [apiError, setApiError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const departmentWorkers = useMemo(
    () =>
      (meta?.workers || []).filter(
        (w) => w.department_id === ticket.concerned_department_id
      ),
    [meta, ticket.concerned_department_id]
  );

  const otherDepartments = useMemo(
    () =>
      (meta?.departments || []).filter(
        (d) => d.id !== ticket.concerned_department_id
      ),
    [meta, ticket.concerned_department_id]
  );

  if (actions.length === 0) {
    return null;
  }

  const toggleMode = (mode: ExpandedMode) => {
    setApiError(null);
    setFieldError("");
    setExpanded((prev) => (prev === mode ? "none" : mode));
  };

  const handleMarkResolved = async () => {
    if (submitting) return;
    setSubmitting(true);
    setApiError(null);
    try {
      const res = await apiClient.post<TicketDetail>(`/tickets/${ticket.id}/resolve/`);
      onUpdated(res.data, "Ticket marked as resolved and moved to Closed Tickets.");
    } catch (err) {
      setApiError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!workerId) {
      setFieldError("Please select a worker to assign.");
      return;
    }
    setSubmitting(true);
    setApiError(null);
    setFieldError("");
    try {
      const res = await apiClient.post<TicketDetail>(
        `/tickets/${ticket.id}/assign-worker/`,
        { worker_id: Number(workerId) }
      );
      setExpanded("none");
      setWorkerId("");
      onUpdated(res.data, "Technician assigned successfully.");
    } catch (err) {
      setApiError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleChangeDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!departmentId) {
      setFieldError("Please select a target department.");
      return;
    }
    if (!forwardingNote.trim()) {
      setFieldError("Please provide a forwarding note.");
      return;
    }
    setSubmitting(true);
    setApiError(null);
    setFieldError("");
    try {
      const res = await apiClient.post<TicketDetail>(
        `/tickets/${ticket.id}/change-department/`,
        {
          department_id: Number(departmentId),
          forwarding_note: forwardingNote.trim(),
        }
      );
      setExpanded("none");
      setDepartmentId("");
      setForwardingNote("");
      onUpdated(res.data, "Department updated. The new Department POC now owns this ticket.");
    } catch (err) {
      setApiError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setApiError(null);
    setFieldError("");
    try {
      const res = await apiClient.post<TicketDetail>(
        `/tickets/${ticket.id}/submit-assessment/`,
        {
          outcome,
          comment: assessmentComment.trim(),
        }
      );
      setExpanded("none");
      setAssessmentComment("");
      onUpdated(res.data, "Assessment submitted. Ticket moved to Pending Department POC Review.");
    } catch (err) {
      setApiError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Paper
      sx={{
        p: 2,
        mb: 2,
        bgcolor: "#F8FAFC",
        borderColor: "#CBD5E1",
      }}
    >
      {apiError && (
        <Alert severity="error" sx={{ mb: 1.5 }} onClose={() => setApiError(null)}>
          {apiError}
        </Alert>
      )}

      {actions.includes("MARK_RESOLVED") && (
        <Box
          sx={{
            display: "flex",
            flexDirection: { xs: "column", sm: "row" },
            alignItems: { xs: "flex-start", sm: "center" },
            justifyContent: "space-between",
            gap: 1.5,
          }}
        >
          <Typography variant="body2" color="text.secondary">
            If the issue no longer persists, you can mark it resolved.
          </Typography>
          <Button
            variant="contained"
            color="success"
            startIcon={
              submitting ? <CircularProgress size={16} color="inherit" /> : <CheckCircleOutlineIcon />
            }
            disabled={submitting}
            onClick={handleMarkResolved}
          >
            {submitting ? "Resolving..." : "Mark Resolved"}
          </Button>
        </Box>
      )}

      {(actions.includes("ASSIGN_WORKER") || actions.includes("CHANGE_DEPARTMENT")) && (
        <Box>
          <Box
            sx={{
              display: "flex",
              flexDirection: { xs: "column", md: "row" },
              alignItems: { xs: "flex-start", md: "center" },
              justifyContent: "space-between",
              gap: 1.5,
            }}
          >
            <Box>
              <Typography variant="subtitle2" color="primary.main" fontWeight={700}>
                Action Required
              </Typography>
              <Typography variant="body2" color="text.secondary">
                A new ticket has been assigned to you. Review it and take the next action.
              </Typography>
            </Box>
            <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap>
              {actions.includes("ASSIGN_WORKER") && (
                <Button
                  variant={expanded === "assign_worker" ? "contained" : "outlined"}
                  startIcon={<AssignmentIndOutlinedIcon />}
                  onClick={() => toggleMode("assign_worker")}
                  disabled={submitting}
                >
                  Assign Worker
                </Button>
              )}
              {actions.includes("CHANGE_DEPARTMENT") && (
                <Button
                  variant={expanded === "change_department" ? "contained" : "outlined"}
                  color="secondary"
                  startIcon={<SwapHorizIcon />}
                  onClick={() => toggleMode("change_department")}
                  disabled={submitting}
                >
                  Change Department
                </Button>
              )}
            </Stack>
          </Box>

          <Collapse in={expanded === "assign_worker"}>
            <Box
              component="form"
              onSubmit={handleAssignWorker}
              sx={{ mt: 2, pt: 2, borderTop: "1px solid", borderColor: "divider" }}
            >
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems="flex-start">
                <FormControl size="small" sx={{ minWidth: 260, flex: 1 }} error={Boolean(fieldError)}>
                  <InputLabel id="assign-worker-select-label">Select worker *</InputLabel>
                  <Select
                    labelId="assign-worker-select-label"
                    value={workerId}
                    label="Select worker *"
                    onChange={(e) => {
                      setWorkerId(String(e.target.value));
                      setFieldError("");
                    }}
                  >
                    {departmentWorkers.map((w) => (
                      <MenuItem key={w.id} value={String(w.id)}>
                        {w.label}
                      </MenuItem>
                    ))}
                  </Select>
                  {fieldError && <FormHelperText>{fieldError}</FormHelperText>}
                </FormControl>
                <Button
                  type="submit"
                  variant="contained"
                  disabled={submitting}
                  startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
                >
                  {submitting ? "Assigning..." : "Ok"}
                </Button>
              </Stack>
              <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1.25 }}>
                1. Current Assignee(s) field will be updated.
                <br />
                2. An ACTIVITY will be added.
                <br />
                3. The Assigned Worker will start seeing the ticket.
              </Typography>
            </Box>
          </Collapse>

          <Collapse in={expanded === "change_department"}>
            <Box
              component="form"
              onSubmit={handleChangeDepartment}
              sx={{ mt: 2, pt: 2, borderTop: "1px solid", borderColor: "divider" }}
            >
              <Stack spacing={1.5}>
                <FormControl size="small" fullWidth error={Boolean(fieldError && !departmentId)}>
                  <InputLabel id="change-dept-select-label">Select department *</InputLabel>
                  <Select
                    labelId="change-dept-select-label"
                    value={departmentId}
                    label="Select department *"
                    onChange={(e) => {
                      setDepartmentId(String(e.target.value));
                      setFieldError("");
                    }}
                  >
                    {otherDepartments.map((d) => (
                      <MenuItem key={d.id} value={String(d.id)}>
                        {d.name} ({d.poc_label})
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>

                <TextField
                  size="small"
                  label="Add forwarding note *"
                  placeholder="Explain why this ticket belongs to the selected department..."
                  multiline
                  minRows={2}
                  value={forwardingNote}
                  onChange={(e) => {
                    setForwardingNote(e.target.value);
                    setFieldError("");
                  }}
                  error={Boolean(fieldError)}
                  helperText={fieldError}
                  fullWidth
                />

                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    1. Current Assignee(s) will be updated. • 2. An ACTIVITY will be added. • 3. The new Department POC will start seeing the ticket.
                  </Typography>
                  <Button
                    type="submit"
                    variant="contained"
                    color="secondary"
                    disabled={submitting}
                    startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
                  >
                    {submitting ? "Forwarding..." : "Submit"}
                  </Button>
                </Box>
              </Stack>
            </Box>
          </Collapse>
        </Box>
      )}

      {actions.includes("SUBMIT_ASSESSMENT") && (
        <Box>
          <Box
            sx={{
              display: "flex",
              flexDirection: { xs: "column", sm: "row" },
              alignItems: { xs: "flex-start", sm: "center" },
              justifyContent: "space-between",
              gap: 1.5,
            }}
          >
            <Box>
              <Typography variant="subtitle2" color="primary.main" fontWeight={700}>
                Action Required
              </Typography>
              <Typography variant="body2" color="text.secondary">
                You have been assigned this ticket. Take action.
              </Typography>
            </Box>
            <Button
              variant={expanded === "submit_assessment" ? "outlined" : "contained"}
              startIcon={<TaskAltIcon />}
              onClick={() => toggleMode("submit_assessment")}
              disabled={submitting}
            >
              Submit Assessment
            </Button>
          </Box>

          <Collapse in={expanded === "submit_assessment"}>
            <Box
              component="form"
              onSubmit={handleSubmitAssessment}
              sx={{ mt: 2, pt: 2, borderTop: "1px solid", borderColor: "divider" }}
            >
              <RadioGroup
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as AssessmentOutcome)}
              >
                <FormControlLabel
                  value="FULLY_RESOLVED"
                  control={<Radio size="small" />}
                  label={
                    <Box sx={{ py: 0.5 }}>
                      <Typography variant="body2" fontWeight={600}>
                        Mark Fully Resolved
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        The issue has been fully resolved. No further action is needed.
                      </Typography>
                    </Box>
                  }
                />
                <FormControlLabel
                  value="PARTIALLY_RESOLVED"
                  control={<Radio size="small" />}
                  label={
                    <Box sx={{ py: 0.5 }}>
                      <Typography variant="body2" fontWeight={600}>
                        Mark Partially Resolved
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        I've resolved my part of the issue. But, it also involves another Department/Worker's scope.
                      </Typography>
                    </Box>
                  }
                />
                <FormControlLabel
                  value="SUGGEST_CHANGE"
                  control={<Radio size="small" />}
                  label={
                    <Box sx={{ py: 0.5 }}>
                      <Typography variant="body2" fontWeight={600}>
                        Suggest Department/Worker Change
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        The issue is outside my scope. Please assign it to the correct Department/Worker.
                      </Typography>
                    </Box>
                  }
                />
              </RadioGroup>

              <TextField
                size="small"
                label="Assessment notes (optional)"
                placeholder="Add details about the work performed or findings..."
                multiline
                minRows={2}
                value={assessmentComment}
                onChange={(e) => setAssessmentComment(e.target.value)}
                fullWidth
                sx={{ mt: 1.5 }}
              />

              <Box sx={{ mt: 1.5, display: "flex", justifyContent: "flex-end", gap: 1 }}>
                <Button onClick={() => setExpanded("none")} disabled={submitting}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="contained"
                  disabled={submitting}
                  startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
                >
                  {submitting ? "Submitting..." : "Submit"}
                </Button>
              </Box>
            </Box>
          </Collapse>
        </Box>
      )}
    </Paper>
  );
};
