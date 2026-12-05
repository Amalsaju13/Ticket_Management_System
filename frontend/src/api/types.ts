export type UserRole =
  | "CLIENT_POC"
  | "FACILITY_MANAGER"
  | "DEPT_POC"
  | "WORKER";

export type TicketStatus =
  | "PENDING_ASSIGNMENT"
  | "PENDING_ASSESSMENT"
  | "PENDING_POC_REVIEW"
  | "RESOLVED";

export type AssessmentOutcome =
  | "FULLY_RESOLVED"
  | "PARTIALLY_RESOLVED"
  | "SUGGEST_CHANGE";

export type AvailableAction =
  | "MARK_RESOLVED"
  | "ASSIGN_WORKER"
  | "CHANGE_DEPARTMENT"
  | "SUBMIT_ASSESSMENT";

export interface UserSummary {
  id: number;
  username: string;
  full_name: string;
  display_title: string;
  formatted_label: string;
  initials: string;
  role: UserRole;
  role_label: string;
  department_id: number | null;
  department_name: string | null;
  client_id: number | null;
  client_name: string | null;
  can_create_ticket: boolean;
}

export interface DemoAccount {
  id: number;
  username: string;
  full_name: string;
  formatted_label: string;
  initials: string;
  role: UserRole;
  role_label: string;
  department_name: string | null;
  client_name: string | null;
}

export interface ClientOfficeOption {
  id: number;
  name: string;
  client_id: number;
  client_name: string;
  property_id: number;
  property_name: string;
  facility_manager_id: number;
  facility_manager_label: string;
  floors: string[];
  has_multiple_floors: boolean;
}

export interface IssueTypeOption {
  id: number;
  name: string;
  department_id: number;
  department_name: string;
  is_default_quick_issue: boolean;
}

export interface DepartmentOption {
  id: number;
  name: string;
  code: string;
  poc_id: number | null;
  poc_label: string | null;
}

export interface WorkerOption {
  id: number;
  label: string;
  department_id: number | null;
  department_name: string | null;
}

export interface TicketMeta {
  creatable_offices: ClientOfficeOption[];
  issue_types: IssueTypeOption[];
  quick_issues_by_client: Record<string, string[]>;
  default_quick_issues: string[];
  departments: DepartmentOption[];
  clients: { id: number; name: string }[];
  facility_managers: { id: number; label: string }[];
  workers: WorkerOption[];
  statuses: { value: TicketStatus; label: string }[];
}

export interface TicketActivity {
  id: number;
  actor_id: number | null;
  actor_label: string;
  actor_initials: string;
  category: "ACTION" | "COMMENT";
  action_type: string;
  summary: string;
  from_value: string;
  to_value: string;
  note: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationDeliverySummary {
  id: number;
  event_type: string;
  status: "PENDING" | "SENT" | "FAILED";
  attempts: number;
  created_at: string;
  processed_at: string | null;
}

export interface TicketListItem {
  id: number;
  ticket_code: string;
  issue_title: string;
  status: TicketStatus;
  status_label: string;
  is_closed: boolean;
  client_id: number;
  client_name: string;
  client_office_name: string;
  selected_floors: string[];
  office_floors_display: string;
  concerned_department_id: number;
  concerned_department_name: string;
  concerned_facility_manager_id: number;
  concerned_facility_manager_label: string;
  created_by_label: string;
  assigned_dept_poc_label: string;
  assigned_worker_label: string | null;
  current_assignees: string[];
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface TicketDetail extends TicketListItem {
  description: string;
  property_name: string;
  assessment_outcome: AssessmentOutcome | "";
  assessment_outcome_label: string;
  available_actions: AvailableAction[];
  activities: TicketActivity[];
  notifications: NotificationDeliverySummary[];
}

export interface PaginatedTicketsResponse {
  count: number;
  page: number;
  page_size: number;
  total_pages: number;
  open_count: number;
  closed_count: number;
  next: string | null;
  previous: string | null;
  results: TicketListItem[];
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details: Record<string, unknown>;
}
