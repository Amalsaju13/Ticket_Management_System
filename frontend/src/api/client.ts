import axios, { AxiosError } from "axios";
import type { ApiErrorPayload } from "./types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

export const TOKEN_STORAGE_KEY = "uv_ticketing_access_token";
export const REFRESH_STORAGE_KEY = "uv_ticketing_refresh_token";

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function extractApiError(error: unknown): ApiErrorPayload {
  if (axios.isAxiosError(error)) {
    const axiosErr = error as AxiosError<{ error?: ApiErrorPayload; detail?: string }>;
    const payload = axiosErr.response?.data?.error;
    if (payload) {
      return payload;
    }
    if (axiosErr.response?.status === 403) {
      return {
        code: "permission_denied",
        message: "You do not have permission to view or perform this action.",
        details: {},
      };
    }
    if (axiosErr.response?.status === 404) {
      return {
        code: "not_found",
        message: "The requested ticket could not be found or is outside your access scope.",
        details: {},
      };
    }
    if (axiosErr.response?.data?.detail) {
      return {
        code: "api_error",
        message: axiosErr.response.data.detail,
        details: {},
      };
    }
    return {
      code: "network_error",
      message: axiosErr.message || "Unable to reach the server. Please try again.",
      details: {},
    };
  }
  return {
    code: "unknown_error",
    message: "An unexpected error occurred.",
    details: {},
  };
}
