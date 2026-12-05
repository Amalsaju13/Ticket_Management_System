import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormHelperText,
  InputLabel,
  ListItemText,
  MenuItem,
  OutlinedInput,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { apiClient, extractApiError } from "../../api/client";
import type {
  ClientOfficeOption,
  IssueTypeOption,
  TicketDetail,
  TicketMeta,
  UserSummary,
} from "../../api/types";

interface CreateTicketDialogProps {
  open: boolean;
  user: UserSummary;
  meta: TicketMeta | null;
  onClose: () => void;
  onCreated: (ticket: TicketDetail) => void;
}

export const CreateTicketDialog: React.FC<CreateTicketDialogProps> = ({
  open,
  user,
  meta,
  onClose,
  onCreated,
}) => {
  const offices = meta?.creatable_offices || [];
  const issueTypes = meta?.issue_types || [];
  const isInternalEmployee =
    user.role === "FACILITY_MANAGER" || user.role === "DEPT_POC";
  const showClientSelector = offices.length > 1;

  const [selectedOffice, setSelectedOffice] = useState<ClientOfficeOption | null>(null);
  const [issueInput, setIssueInput] = useState("");
  const [selectedIssueType, setSelectedIssueType] = useState<IssueTypeOption | null>(null);
  const [selectedFloors, setSelectedFloors] = useState<string[]>([]);
  const [description, setDescription] = useState("");
  const [fallbackDepartmentId, setFallbackDepartmentId] = useState<string>("");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setSelectedOffice(offices.length === 1 ? offices[0] : null);
      setIssueInput("");
      setSelectedIssueType(null);
      setSelectedFloors([]);
      setDescription("");
      setFallbackDepartmentId("");
      setFieldErrors({});
      setSubmitError(null);
    }
  }, [open, offices]);

  const quickIssues = useMemo(() => {
    if (selectedOffice && meta?.quick_issues_by_client[String(selectedOffice.client_id)]) {
      return meta.quick_issues_by_client[String(selectedOffice.client_id)];
    }
    return meta?.default_quick_issues || [];
  }, [selectedOffice, meta]);

  const matchedIssueType = useMemo(() => {
    if (selectedIssueType && selectedIssueType.name.toLowerCase() === issueInput.trim().toLowerCase()) {
      return selectedIssueType;
    }
    return (
      issueTypes.find(
        (it) => it.name.toLowerCase() === issueInput.trim().toLowerCase()
      ) || null
    );
  }, [issueInput, selectedIssueType, issueTypes]);

  const handleQuickIssueClick = (title: string) => {
    const matched =
      issueTypes.find((it) => it.name.toLowerCase() === title.toLowerCase()) || null;
    setSelectedIssueType(matched);
    setIssueInput(title);
    setFieldErrors((prev) => ({ ...prev, issue_title: "" }));
  };

  const handleOfficeChange = (office: ClientOfficeOption | null) => {
    setSelectedOffice(office);
    setSelectedFloors([]);
    setFieldErrors((prev) => ({ ...prev, client_office_id: "", selected_floors: "" }));
  };

  const validateClientSide = (): boolean => {
    const errors: Record<string, string> = {};

    if (!selectedOffice) {
      errors.client_office_id = "Please select a client office.";
    }
    if (!issueInput.trim()) {
      errors.issue_title = "Please select or enter an issue.";
    }
    if (selectedOffice?.has_multiple_floors && selectedFloors.length === 0) {
      errors.selected_floors = "Please select at least one floor where the issue is located.";
    }
    if (isInternalEmployee && !description.trim()) {
      errors.description = "Description is required when creating a ticket internally.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);

    if (!validateClientSide() || !selectedOffice) return;

    setIsSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        client_office_id: selectedOffice.id,
        issue_type_id: matchedIssueType ? matchedIssueType.id : null,
        issue_title: issueInput.trim(),
        selected_floors: selectedOffice.has_multiple_floors
          ? selectedFloors
          : selectedOffice.floors,
        description: description.trim(),
      };
      if (!matchedIssueType && fallbackDepartmentId) {
        payload.department_id = Number(fallbackDepartmentId);
      }

      const response = await apiClient.post<TicketDetail>("/tickets/", payload);
      onCreated(response.data);
    } catch (err) {
      const apiErr = extractApiError(err);
      setSubmitError(apiErr.message);
      const nextFieldErrors: Record<string, string> = {};
      for (const [key, val] of Object.entries(apiErr.details || {})) {
        if (Array.isArray(val) && val.length > 0) {
          nextFieldErrors[key] = String(val[0]);
        }
      }
      if (Object.keys(nextFieldErrors).length > 0) {
        setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={isSubmitting ? undefined : onClose} maxWidth="sm" fullWidth>
      <form onSubmit={handleSubmit} noValidate>
        <DialogTitle sx={{ pb: 1 }}>Create New Ticket</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2.25}>
            {submitError && <Alert severity="error">{submitError}</Alert>}

            {showClientSelector ? (
              <Autocomplete
                options={offices}
                value={selectedOffice}
                onChange={(_e, val) => handleOfficeChange(val)}
                getOptionLabel={(opt) => `${opt.client_name} — ${opt.name} (${opt.property_name})`}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Client *"
                    placeholder="Type or search client"
                    error={Boolean(fieldErrors.client_office_id)}
                    helperText={fieldErrors.client_office_id}
                  />
                )}
              />
            ) : selectedOffice ? (
              <Box sx={{ p: 1.25, bgcolor: "grey.50", borderRadius: 1.5, border: "1px solid", borderColor: "divider" }}>
                <Typography variant="caption" color="text.secondary">
                  Client Office
                </Typography>
                <Typography variant="body2" fontWeight={600}>
                  {selectedOffice.client_name} — {selectedOffice.name} ({selectedOffice.property_name})
                </Typography>
              </Box>
            ) : null}

            <Box>
              <Autocomplete
                freeSolo
                options={issueTypes}
                value={selectedIssueType}
                inputValue={issueInput}
                onInputChange={(_e, newInput) => {
                  setIssueInput(newInput);
                  setFieldErrors((prev) => ({ ...prev, issue_title: "" }));
                }}
                onChange={(_e, newValue) => {
                  if (typeof newValue === "string") {
                    setSelectedIssueType(null);
                    setIssueInput(newValue);
                  } else {
                    setSelectedIssueType(newValue);
                    setIssueInput(newValue ? newValue.name : "");
                  }
                }}
                getOptionLabel={(opt) => (typeof opt === "string" ? opt : opt.name)}
                renderOption={(props, opt) => (
                  <li {...props} key={opt.id}>
                    <Box sx={{ display: "flex", justifyContent: "space-between", width: "100%" }}>
                      <span>{opt.name}</span>
                      <Typography variant="caption" color="text.secondary">
                        {opt.department_name}
                      </Typography>
                    </Box>
                  </li>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Issue(s) *"
                    placeholder="Type or search issue"
                    error={Boolean(fieldErrors.issue_title)}
                    helperText={
                      fieldErrors.issue_title ||
                      (matchedIssueType
                        ? `Auto-assigns to ${matchedIssueType.department_name} Department`
                        : undefined)
                    }
                  />
                )}
              />

              {quickIssues.length > 0 && (
                <Box sx={{ mt: 1.25 }}>
                  <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.75 }}>
                    Quick Issues — tap to autofill
                  </Typography>
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    {quickIssues.map((q) => (
                      <Chip
                        key={q}
                        label={q}
                        size="small"
                        clickable
                        color={issueInput.toLowerCase() === q.toLowerCase() ? "primary" : "default"}
                        variant={issueInput.toLowerCase() === q.toLowerCase() ? "filled" : "outlined"}
                        onClick={() => handleQuickIssueClick(q)}
                      />
                    ))}
                  </Stack>
                </Box>
              )}
            </Box>

            {issueInput.trim() && !matchedIssueType && (
              <FormControl fullWidth size="small">
                <InputLabel id="custom-issue-dept-label">Concerned Department</InputLabel>
                <Select
                  labelId="custom-issue-dept-label"
                  value={fallbackDepartmentId}
                  label="Concerned Department"
                  onChange={(e) => setFallbackDepartmentId(String(e.target.value))}
                >
                  {(meta?.departments || []).map((dept) => (
                    <MenuItem key={dept.id} value={String(dept.id)}>
                      {dept.name} ({dept.poc_label})
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>
                  Custom issue text detected — choose the concerned department (defaults to Technical).
                </FormHelperText>
              </FormControl>
            )}

            {selectedOffice?.has_multiple_floors && (
              <FormControl fullWidth error={Boolean(fieldErrors.selected_floors)}>
                <InputLabel id="floors-select-label">Floor(s) *</InputLabel>
                <Select
                  labelId="floors-select-label"
                  multiple
                  value={selectedFloors}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedFloors(typeof val === "string" ? val.split(",") : val);
                    setFieldErrors((prev) => ({ ...prev, selected_floors: "" }));
                  }}
                  input={<OutlinedInput label="Floor(s) *" />}
                  renderValue={(selected) => selected.join(", ")}
                >
                  {selectedOffice.floors.map((floor) => (
                    <MenuItem key={floor} value={floor}>
                      <Checkbox checked={selectedFloors.includes(floor)} />
                      <ListItemText primary={floor} />
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>
                  {fieldErrors.selected_floors ||
                    (isInternalEmployee
                      ? "This office has multiple floors - please select where the issue is."
                      : "Your office has multiple floors - please select where the issue is.")}
                </FormHelperText>
              </FormControl>
            )}

            <TextField
              label={isInternalEmployee ? "Description *" : "Description"}
              placeholder={
                isInternalEmployee
                  ? "Describe the issue"
                  : "Describe the issue (optional)"
              }
              multiline
              minRows={3}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setFieldErrors((prev) => ({ ...prev, description: "" }));
              }}
              error={Boolean(fieldErrors.description)}
              helperText={fieldErrors.description}
              fullWidth
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={isSubmitting}
            startIcon={isSubmitting ? <CircularProgress size={16} color="inherit" /> : undefined}
          >
            {isSubmitting ? "Submitting..." : "Submit"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};
