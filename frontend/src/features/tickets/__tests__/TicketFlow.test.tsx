import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ThemeProvider } from "@mui/material";
import { vi, describe, it, expect, beforeEach } from "vitest";
import { appTheme } from "../../../theme";
import { TicketListPage } from "../TicketListPage";
import { ActionRequiredPanel } from "../ActionRequiredPanel";
import type { TicketDetail, TicketMeta, UserSummary } from "../../../api/types";

const mockClientUser: UserSummary = {
  id: 1,
  username: "chaitanya",
  full_name: "Chaitanya M",
  display_title: "Client POC",
  formatted_label: "Chaitanya M (Client POC)",
  initials: "CM",
  role: "CLIENT_POC",
  role_label: "Client POC",
  department_id: null,
  department_name: null,
  client_id: 1,
  client_name: "Harness",
  can_create_ticket: true,
};

const mockWorkerUser: UserSummary = {
  id: 4,
  username: "prakash",
  full_name: "Prakash Kumar",
  display_title: "Technician",
  formatted_label: "Prakash Kumar (Technician)",
  initials: "PK",
  role: "WORKER",
  role_label: "Worker / Technician",
  department_id: 1,
  department_name: "Technical",
  client_id: null,
  client_name: null,
  can_create_ticket: false,
};

let currentUser: UserSummary = mockClientUser;

vi.mock("../../auth/AuthContext", () => ({
  useAuth: () => ({
    user: currentUser,
    demoAccounts: [],
    isLoading: false,
    isSwitching: false,
    authError: null,
    login: vi.fn(),
    switchDemoAccount: vi.fn(),
    logout: vi.fn(),
  }),
}));

const mockGet = vi.fn();
const mockPost = vi.fn();

vi.mock("../../../api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../api/client")>("../../../api/client");
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => mockGet(...args),
      post: (...args: unknown[]) => mockPost(...args),
    },
  };
});

const mockMeta: TicketMeta = {
  creatable_offices: [
    {
      id: 1,
      name: "Harness-1317",
      client_id: 1,
      client_name: "Harness",
      property_id: 1,
      property_name: "UrbanVault Indiranagar",
      facility_manager_id: 2,
      facility_manager_label: "Chandan S (Facility Manager)",
      floors: ["1F", "2F", "3F"],
      has_multiple_floors: true,
    },
  ],
  issue_types: [
    {
      id: 1,
      name: "AC not cooling",
      department_id: 1,
      department_name: "Technical",
      is_default_quick_issue: true,
    },
  ],
  quick_issues_by_client: {
    "1": ["AC not cooling", "Internet not working", "Pantry not cleaned", "Lights flickering"],
  },
  default_quick_issues: ["AC not cooling", "Internet not working"],
  departments: [
    { id: 1, name: "Technical", code: "TECH", poc_id: 3, poc_label: "Dhananjaya Murthy (Technical Manager)" },
    { id: 2, name: "IT", code: "IT", poc_id: 5, poc_label: "Abdul Rahman (IT Manager)" },
  ],
  clients: [{ id: 1, name: "Harness" }],
  facility_managers: [{ id: 2, label: "Chandan S (Facility Manager)" }],
  workers: [
    { id: 4, label: "Prakash Kumar (Technician)", department_id: 1, department_name: "Technical" },
  ],
  statuses: [
    { value: "PENDING_ASSIGNMENT", label: "Pending Technician Assignment" },
    { value: "RESOLVED", label: "Resolved" },
  ],
};

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <ThemeProvider theme={appTheme}>
      <MemoryRouter>{ui}</MemoryRouter>
    </ThemeProvider>
  );
}

describe("Ticket Management Frontend Flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    currentUser = mockClientUser;
    mockGet.mockImplementation((url: string) => {
      if (url === "/tickets/meta/") {
        return Promise.resolve({ data: mockMeta });
      }
      return Promise.resolve({
        data: {
          count: 1,
          page: 1,
          page_size: 8,
          total_pages: 1,
          open_count: 1,
          closed_count: 0,
          next: null,
          previous: null,
          results: [
            {
              id: 10,
              ticket_code: "#TKT-1042",
              issue_title: "AC not cooling",
              status: "PENDING_ASSIGNMENT",
              status_label: "Pending Technician Assignment",
              is_closed: false,
              client_id: 1,
              client_name: "Harness",
              client_office_name: "Harness-1317",
              selected_floors: ["2F", "3F"],
              office_floors_display: "Harness-1317; 2F, 3F",
              concerned_department_id: 1,
              concerned_department_name: "Technical",
              concerned_facility_manager_id: 2,
              concerned_facility_manager_label: "Chandan S (Facility Manager)",
              created_by_label: "Chaitanya M (Client POC)",
              assigned_dept_poc_label: "Dhananjaya Murthy (Technical Manager)",
              assigned_worker_label: null,
              current_assignees: ["Dhananjaya Murthy (Technical Manager)"],
              created_at: "2025-10-27T06:10:00Z",
              updated_at: "2025-10-27T06:10:00Z",
              resolved_at: null,
            },
          ],
        },
      });
    });
  });

  it("renders paginated listing, hides Create button for Worker, and validates Create Ticket form", async () => {
    const user = userEvent.setup();

    // Worker does not see Create New Ticket button
    currentUser = mockWorkerUser;
    const { unmount } = renderWithProviders(<TicketListPage accountEpoch={0} />);
    await waitFor(() => {
      expect(screen.getByText("#TKT-1042")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /create new ticket/i })).not.toBeInTheDocument();
    unmount();

    // Client POC sees Create New Ticket button and can autofill & validate floors
    currentUser = mockClientUser;
    renderWithProviders(<TicketListPage accountEpoch={1} />);
    const createBtn = await screen.findByRole("button", { name: /create new ticket/i });
    await user.click(createBtn);

    const dialog = await screen.findByRole("dialog");
    // Tap Quick Issue chip to autofill
    await user.click(within(dialog).getByRole("button", { name: "AC not cooling" }));

    // Submit without selecting floors -> client-side validation blocks submission
    await user.click(within(dialog).getByRole("button", { name: /^submit$/i }));
    expect(
      await within(dialog).findByText(/please select at least one floor/i)
    ).toBeInTheDocument();
    expect(mockPost).not.toHaveBeenCalled();

    // Select floor 2F and submit -> calls POST /tickets/ once
    mockPost.mockResolvedValueOnce({
      data: { id: 99, ticket_code: "#TKT-1099", assigned_dept_poc_label: "Dhananjaya Murthy (Technical Manager)" },
    });
    await user.click(within(dialog).getByLabelText(/floor\(s\)/i));
    await user.click(await screen.findByRole("option", { name: "2F" }));
    await user.keyboard("{Escape}");

    await user.click(within(dialog).getByRole("button", { name: /^submit$/i }));
    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledTimes(1);
    });
  });

  it("renders Department POC CTAs and Worker Submit Assessment options", async () => {
    const user = userEvent.setup();
    const onUpdated = vi.fn();

    const baseTicket: TicketDetail = {
      id: 10,
      ticket_code: "#TKT-1042",
      issue_title: "AC not cooling",
      description: "Warm air on 2F.",
      property_name: "UrbanVault Indiranagar",
      status: "PENDING_ASSIGNMENT",
      status_label: "Pending Technician Assignment",
      is_closed: false,
      client_id: 1,
      client_name: "Harness",
      client_office_name: "Harness-1317",
      selected_floors: ["2F"],
      office_floors_display: "Harness-1317; 2F",
      concerned_department_id: 1,
      concerned_department_name: "Technical",
      concerned_facility_manager_id: 2,
      concerned_facility_manager_label: "Chandan S (Facility Manager)",
      created_by_label: "Chaitanya M (Client POC)",
      assigned_dept_poc_label: "Dhananjaya Murthy (Technical Manager)",
      assigned_worker_label: null,
      current_assignees: ["Dhananjaya Murthy (Technical Manager)"],
      assessment_outcome: "",
      assessment_outcome_label: "",
      available_actions: ["ASSIGN_WORKER", "CHANGE_DEPARTMENT"],
      activities: [],
      notifications: [],
      created_at: "2025-10-27T06:10:00Z",
      updated_at: "2025-10-27T06:10:00Z",
      resolved_at: null,
    };

    const { rerender } = renderWithProviders(
      <ActionRequiredPanel ticket={baseTicket} meta={mockMeta} onUpdated={onUpdated} />
    );

    expect(screen.getByRole("button", { name: /assign worker/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /change department/i })).toBeInTheDocument();

    // Rerender as assigned Worker with SUBMIT_ASSESSMENT action
    rerender(
      <ThemeProvider theme={appTheme}>
        <MemoryRouter>
          <ActionRequiredPanel
            ticket={{
              ...baseTicket,
              status: "PENDING_ASSESSMENT",
              status_label: "Pending Technician Assessment",
              available_actions: ["SUBMIT_ASSESSMENT"],
            }}
            meta={mockMeta}
            onUpdated={onUpdated}
          />
        </MemoryRouter>
      </ThemeProvider>
    );

    await user.click(screen.getByRole("button", { name: /submit assessment/i }));
    expect(screen.getByText("Mark Fully Resolved")).toBeInTheDocument();
    expect(screen.getByText("Mark Partially Resolved")).toBeInTheDocument();
    expect(screen.getByText("Suggest Department/Worker Change")).toBeInTheDocument();
  });
});
