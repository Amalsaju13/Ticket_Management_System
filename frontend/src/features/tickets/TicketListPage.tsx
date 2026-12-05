import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Pagination,
  Paper,
  Skeleton,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import InboxOutlinedIcon from "@mui/icons-material/InboxOutlined";
import { useNavigate } from "react-router-dom";
import { apiClient, extractApiError } from "../../api/client";
import type { PaginatedTicketsResponse, TicketDetail, TicketMeta } from "../../api/types";
import { ErrorBanner } from "../../components/ErrorBanner";
import { useAuth } from "../auth/AuthContext";
import { CreateTicketDialog } from "./CreateTicketDialog";
import { TicketCard } from "./TicketCard";
import { TicketFiltersBar, type TicketFilterState } from "./TicketFiltersBar";

const INITIAL_FILTERS: TicketFilterState = {
  search: "",
  clientId: "",
  departmentId: "",
  facilityManagerId: "",
  status: "",
  sort: "newest",
};

export const TicketListPage: React.FC<{ accountEpoch: number }> = ({ accountEpoch }) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<"open" | "closed">("open");
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<TicketFilterState>(INITIAL_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [meta, setMeta] = useState<TicketMeta | null>(null);
  const [data, setData] = useState<PaginatedTicketsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [snackbarMessage, setSnackbarMessage] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(filters.search);
    }, 250);
    return () => clearTimeout(timer);
  }, [filters.search]);

  useEffect(() => {
    setPage(1);
    setFilters(INITIAL_FILTERS);
    setDebouncedSearch("");
    setTab("open");
  }, [accountEpoch]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    apiClient
      .get<TicketMeta>("/tickets/meta/")
      .then((res) => {
        if (active) setMeta(res.data);
      })
      .catch(() => {
        // Non-fatal; list error banner handles connectivity issues
      });
    return () => {
      active = false;
    };
  }, [user, accountEpoch]);

  const fetchTickets = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string | number> = {
        tab,
        page,
        sort: filters.sort,
      };
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
      if (filters.clientId) params.client_id = filters.clientId;
      if (filters.departmentId) params.department_id = filters.departmentId;
      if (filters.facilityManagerId) params.facility_manager_id = filters.facilityManagerId;
      if (filters.status) params.status = filters.status;

      const res = await apiClient.get<PaginatedTicketsResponse>("/tickets/", { params });
      setData(res.data);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [
    user,
    tab,
    page,
    debouncedSearch,
    filters.clientId,
    filters.departmentId,
    filters.facilityManagerId,
    filters.status,
    filters.sort,
  ]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  const handleFilterChange = (next: Partial<TicketFilterState>) => {
    setFilters((prev) => ({ ...prev, ...next }));
    setPage(1);
  };

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setDebouncedSearch("");
    setPage(1);
  };

  const handleTicketCreated = (created: TicketDetail) => {
    setCreateOpen(false);
    setSnackbarMessage(
      `Ticket ${created.ticket_code} created and auto-assigned to ${created.assigned_dept_poc_label}.`
    );
    navigate(`/tickets/${created.id}`, {
      state: {
        justCreated: true,
      },
    });
  };

  if (!user) {
    return (
      <Alert severity="info">
        Please sign in using the button in the top-right corner to view and manage tickets.
      </Alert>
    );
  }

  return (
    <Box component="section" aria-label="Ticket listing">
      <Box
        sx={{
          display: "flex",
          flexDirection: { xs: "column", sm: "row" },
          justifyContent: "space-between",
          alignItems: { xs: "flex-start", sm: "center" },
          gap: 1.5,
          mb: 2,
        }}
      >
        <Box>
          <Typography variant="h5" component="h1">
            Ticket
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Viewing tickets scoped to <strong>{user.formatted_label}</strong>
          </Typography>
        </Box>

        {user.can_create_ticket && (
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setCreateOpen(true)}
          >
            Create New Ticket
          </Button>
        )}
      </Box>

      <Paper sx={{ mb: 2, px: 1 }}>
        <Tabs
          value={tab}
          onChange={(_e, value) => {
            setTab(value);
            setPage(1);
          }}
          aria-label="Ticket status tabs"
        >
          <Tab
            value="open"
            label={`Open Tickets (${data?.open_count ?? 0})`}
          />
          <Tab
            value="closed"
            label={`Closed Tickets (${data?.closed_count ?? 0})`}
          />
        </Tabs>
      </Paper>

      <TicketFiltersBar
        filters={filters}
        meta={meta}
        onChange={handleFilterChange}
        onReset={handleResetFilters}
      />

      {error && <ErrorBanner message={error} onRetry={fetchTickets} />}

      {loading ? (
        <Stack spacing={1.5}>
          {[1, 2, 3, 4].map((n) => (
            <Paper key={n} sx={{ p: 2.25 }}>
              <Skeleton variant="text" width="40%" height={28} />
              <Skeleton variant="text" width="65%" />
              <Skeleton variant="text" width="30%" />
            </Paper>
          ))}
        </Stack>
      ) : !data || data.results.length === 0 ? (
        <Paper sx={{ p: 5, textAlign: "center" }}>
          <InboxOutlinedIcon sx={{ fontSize: 44, color: "text.disabled", mb: 1 }} />
          <Typography variant="subtitle1" fontWeight={600}>
            No {tab} tickets found
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Try adjusting your search or filter criteria, or switch tabs.
          </Typography>
          {(filters.search ||
            filters.clientId ||
            filters.departmentId ||
            filters.facilityManagerId ||
            filters.status) && (
            <Button variant="outlined" onClick={handleResetFilters}>
              Reset filters
            </Button>
          )}
        </Paper>
      ) : (
        <>
          <Stack spacing={1.5}>
            {data.results.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} />
            ))}
          </Stack>

          <Box
            sx={{
              mt: 3,
              display: "flex",
              flexDirection: { xs: "column", sm: "row" },
              justifyContent: "space-between",
              alignItems: "center",
              gap: 1.5,
            }}
          >
            <Typography variant="body2" color="text.secondary">
              Showing {data.results.length} of {data.count}{" "}
              {data.count === 1 ? "ticket" : "tickets"} (Page {data.page} of {data.total_pages})
            </Typography>
            <Pagination
              count={data.total_pages}
              page={data.page}
              color="primary"
              shape="rounded"
              onChange={(_e, nextPage) => setPage(nextPage)}
            />
          </Box>
        </>
      )}

      {user.can_create_ticket && (
        <CreateTicketDialog
          open={createOpen}
          user={user}
          meta={meta}
          onClose={() => setCreateOpen(false)}
          onCreated={handleTicketCreated}
        />
      )}

      <Snackbar
        open={Boolean(snackbarMessage)}
        autoHideDuration={5000}
        onClose={() => setSnackbarMessage(null)}
        message={snackbarMessage}
      />
    </Box>
  );
};
