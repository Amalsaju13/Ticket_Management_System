import React, { useState } from "react";
import {
  Badge,
  Box,
  Button,
  Collapse,
  FormControl,
  Grid2 as Grid,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  TextField,
} from "@mui/material";
import ClearIcon from "@mui/icons-material/Clear";
import FilterListIcon from "@mui/icons-material/FilterList";
import SearchIcon from "@mui/icons-material/Search";
import SortIcon from "@mui/icons-material/Sort";
import IconButton from "@mui/material/IconButton";
import type { TicketMeta } from "../../api/types";

export interface TicketFilterState {
  search: string;
  clientId: string;
  departmentId: string;
  facilityManagerId: string;
  status: string;
  sort: "newest" | "oldest";
}

interface TicketFiltersBarProps {
  filters: TicketFilterState;
  meta: TicketMeta | null;
  onChange: (next: Partial<TicketFilterState>) => void;
  onReset: () => void;
}

export const TicketFiltersBar: React.FC<TicketFiltersBarProps> = ({
  filters,
  meta,
  onChange,
  onReset,
}) => {
  const [showFilters, setShowFilters] = useState(false);

  const activeFilterCount = [
    filters.clientId,
    filters.departmentId,
    filters.facilityManagerId,
    filters.status,
  ].filter(Boolean).length;

  return (
    <Paper sx={{ p: 2, mb: 2 }}>
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          gap: 1.5,
          alignItems: "center",
        }}
      >
        <TextField
          size="small"
          placeholder="Search by ticket issue text (e.g. AC not cooling)..."
          value={filters.search}
          onChange={(e) => onChange({ search: e.target.value })}
          sx={{ flex: "1 1 260px" }}
          slotProps={{
            input: {
              "aria-label": "Search tickets by issue text",
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" color="action" />
                </InputAdornment>
              ),
              endAdornment: filters.search ? (
                <InputAdornment position="end">
                  <IconButton
                    size="small"
                    aria-label="Clear search"
                    onClick={() => onChange({ search: "" })}
                  >
                    <ClearIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : undefined,
            },
          }}
        />

        <Button
          variant={showFilters || activeFilterCount > 0 ? "contained" : "outlined"}
          color={activeFilterCount > 0 ? "primary" : "inherit"}
          startIcon={
            <Badge badgeContent={activeFilterCount} color="secondary">
              <FilterListIcon />
            </Badge>
          }
          onClick={() => setShowFilters((prev) => !prev)}
          aria-expanded={showFilters}
        >
          Filters
        </Button>

        <FormControl size="small" sx={{ minWidth: 195 }}>
          <InputLabel id="ticket-sort-label">Sort by Created Time</InputLabel>
          <Select
            labelId="ticket-sort-label"
            value={filters.sort}
            label="Sort by Created Time"
            startAdornment={<SortIcon fontSize="small" sx={{ mr: 0.75, color: "text.secondary" }} />}
            onChange={(e) => onChange({ sort: e.target.value as "newest" | "oldest" })}
          >
            <MenuItem value="newest">Created: Newest First</MenuItem>
            <MenuItem value="oldest">Created: Older First</MenuItem>
          </Select>
        </FormControl>
      </Box>

      <Collapse in={showFilters}>
        <Grid container spacing={1.5} sx={{ mt: 1.5, pt: 1.5, borderTop: "1px solid", borderColor: "divider" }}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="filter-client-label">Client Name</InputLabel>
              <Select
                labelId="filter-client-label"
                value={filters.clientId}
                label="Client Name"
                onChange={(e) => onChange({ clientId: String(e.target.value) })}
              >
                <MenuItem value="">All Clients</MenuItem>
                {(meta?.clients || []).map((c) => (
                  <MenuItem key={c.id} value={String(c.id)}>
                    {c.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="filter-dept-label">Concerned Department</InputLabel>
              <Select
                labelId="filter-dept-label"
                value={filters.departmentId}
                label="Concerned Department"
                onChange={(e) => onChange({ departmentId: String(e.target.value) })}
              >
                <MenuItem value="">All Departments</MenuItem>
                {(meta?.departments || []).map((d) => (
                  <MenuItem key={d.id} value={String(d.id)}>
                    {d.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="filter-fm-label">Facility Manager</InputLabel>
              <Select
                labelId="filter-fm-label"
                value={filters.facilityManagerId}
                label="Facility Manager"
                onChange={(e) => onChange({ facilityManagerId: String(e.target.value) })}
              >
                <MenuItem value="">All Facility Managers</MenuItem>
                {(meta?.facility_managers || []).map((fm) => (
                  <MenuItem key={fm.id} value={String(fm.id)}>
                    {fm.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="filter-status-label">Ticket Status</InputLabel>
              <Select
                labelId="filter-status-label"
                value={filters.status}
                label="Ticket Status"
                onChange={(e) => onChange({ status: String(e.target.value) })}
              >
                <MenuItem value="">All Statuses</MenuItem>
                {(meta?.statuses || []).map((s) => (
                  <MenuItem key={s.value} value={s.value}>
                    {s.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          {activeFilterCount > 0 && (
            <Grid size={{ xs: 12 }} sx={{ display: "flex", justifyContent: "flex-end" }}>
              <Button size="small" onClick={onReset}>
                Clear all filters
              </Button>
            </Grid>
          )}
        </Grid>
      </Collapse>
    </Paper>
  );
};
